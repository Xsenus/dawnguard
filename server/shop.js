'use strict';
const { createHash, timingSafeEqual, randomUUID } = require('node:crypto');
const World = require('../src/world');
const sign = (...fields) => createHash('sha256').update(fields.join(':'), 'utf8').digest('hex');
const secureUrl = (value) => {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
};
function setup(db, atomic, fail, { env = {}, origin }) {
  const mode = env.DAWN_PAY_MODE || 'off',
    demo = mode === 'demo',
    test = mode === 'test';
  const merchant = env.DAWN_RK_LOGIN,
    prefix = test ? 'DAWN_RK_TEST_' : 'DAWN_RK_LIVE_';
  const pass1 = env[prefix + 'PASSWORD1'],
    pass2 = env[prefix + 'PASSWORD2'];
  const operator = env.DAWN_SELLER,
    support = env.DAWN_SUPPORT,
    terms = secureUrl(env.DAWN_TERMS),
    privacy = secureUrl(env.DAWN_PRIVACY);
  const sponsored = !!(
    env.DAWN_AD_TITLE &&
    env.DAWN_AD_COPY &&
    env.DAWN_AD_LABEL &&
    secureUrl(env.DAWN_AD_URL)
  );
  if (!['off', 'demo', 'test', 'live', 'drain'].includes(mode)) throw Error('Unknown DAWN_PAY_MODE');
  if (!demo && mode !== 'off' && (!merchant || !pass1 || !pass2 || pass1 === pass2))
    throw Error('Robokassa credentials missing or invalid');
  if (
    mode === 'live' &&
    (!secureUrl(origin) || env.DAWN_RECEIPTS !== 'confirmed' || !operator || !support || !terms || !privacy)
  )
    throw Error(
      'Configure HTTPS, seller, support, terms, privacy and receipt service before enabling payments',
    );
  const ad = demo
    ? {
        title: 'Путеводитель по рунам',
        copy: 'Соберите серию из 30 побед над врагами с руной Сияния, чтобы получить защиту.',
        label: 'Демонстрация · без перехода',
      }
    : sponsored
      ? {
          title: env.DAWN_AD_TITLE,
          copy: env.DAWN_AD_COPY,
          label: env.DAWN_AD_LABEL,
          url: secureUrl(env.DAWN_AD_URL),
        }
      : null;
  db.exec(`BEGIN IMMEDIATE;
  CREATE TABLE IF NOT EXISTS orders(
    invoice INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT UNIQUE NOT NULL, player TEXT REFERENCES players(id) ON DELETE SET NULL,
    sku TEXT NOT NULL, price INTEGER NOT NULL, mode TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','paid','revoked')),
    created INTEGER NOT NULL, updated INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS orders_by_player ON orders(player,mode,invoice);
  CREATE UNIQUE INDEX IF NOT EXISTS active_order ON orders(player,sku,mode) WHERE status IN ('pending','paid');
  CREATE TABLE IF NOT EXISTS ad_pacing(
    player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    wins INTEGER NOT NULL, last INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS ad_daily(
    player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    shown INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS ad_quiet(
    player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    until_ms INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS shop_settings(
    player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    budget INTEGER CHECK(budget BETWEEN 0 AND 9999),
    one_ad INTEGER NOT NULL CHECK(one_ad IN(0,1)),
    revision INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS checkout_locks(
    player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    until_ms INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS shop_controls(
    player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    per_order INTEGER CHECK(per_order BETWEEN 0 AND 9999),
    weekly INTEGER NOT NULL CHECK(weekly IN(0,1))
  ) STRICT;
  -- Keep the large record book out of the hot row that changes on every autosave.
  -- Existing saves move atomically. The legacy NOT NULL column remains a placeholder.
  CREATE TABLE IF NOT EXISTS campaigns(
    player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    state TEXT NOT NULL
  ) STRICT;
  ${
    db.prepare('PRAGMA user_version').get().user_version < 8
      ? `
  INSERT INTO campaigns(player,state) SELECT id,state FROM players WHERE state<>'{}';
  UPDATE players SET state='{}' WHERE state<>'{}';`
      : ''
  }
  CREATE TABLE IF NOT EXISTS shop_periods(
    player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    rolling INTEGER CHECK(rolling BETWEEN 0 AND 9999),
    monthly INTEGER NOT NULL CHECK(monthly IN(0,1))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS orders_by_recency ON orders(player,mode,(status='pending') DESC,invoice DESC);
  CREATE INDEX IF NOT EXISTS orders_by_status ON orders(player,mode,status,invoice);
  CREATE TABLE IF NOT EXISTS daily_checkout(
    player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE
  ) STRICT;
  PRAGMA user_version=10;
  COMMIT;`);
  // Statements contain only static SQL. Bind values on each call, and keep each
  // cache local to its database handle (all reads finish before returning).
  const statements = new Map();
  function query(q) {
    let statement = statements.get(q);
    if (!statement) {
      statement = db.prepare(q);
      statements.set(q, statement);
    }
    return statement;
  }
  const ledger = demo || test ? mode : 'live';
  if (query('SELECT 1 FROM orders WHERE mode<>? LIMIT 1').get(ledger))
    throw Error('Use separate DAWN_DB files for demo, test and live orders.');
  const enabled = mode !== 'off' && mode !== 'drain';
  const rights = (id) =>
    query("SELECT sku FROM orders WHERE player=? AND status='paid' AND mode=? ORDER BY sku")
      .all(id, ledger)
      .map((r) => r.sku);
  // A budget is a voluntary ceiling on purchases over the life of this profile.
  // Reserve issued invoices until settlement. Never count them again on resume.
  // The account owner can pause payment links across devices. A provider page
  // already opened can still settle, so the callback must remain independent.
  const lockUntil = (id) =>
    query('SELECT until_ms FROM checkout_locks WHERE player=?').get(id)?.until_ms || 0;
  const controls = (id) =>
    query(
      'SELECT per_order,weekly,rolling,monthly FROM shop_controls LEFT JOIN shop_periods USING(player) WHERE player=?',
    ).get(id);
  const quietUntil = (id) => query('SELECT until_ms FROM ad_quiet WHERE player=?').get(id)?.until_ms || 0;
  const rollingPeriod = 30 * 86400000;
  function limits(id, orders = activeOrders(id), now = Date.now()) {
    const prefs =
      query(`SELECT budget,one_ad,revision,per_order,weekly,rolling,monthly,until_ms,daily_checkout.player IS NOT NULL as oneInvoice
      FROM shop_settings LEFT JOIN shop_controls USING(player)
      LEFT JOIN shop_periods USING(player) LEFT JOIN checkout_locks USING(player) LEFT JOIN daily_checkout USING(player)
      WHERE player=?`).get(id);
    const totals = { spent: 0, reserved: 0 };
    // All open invoices reserve their face value until settlement. Paid
    // invoices age out exactly 30 days after confirmation, not creation.

    let recent = 0,
      nextRelease = 0;
    for (const o of orders) {
      if (o.status === 'pending') {
        totals.reserved += o.price;
        continue;
      }
      totals.spent += o.price;
      const expires = o.updated + rollingPeriod;
      if (expires > now) {
        recent += o.price;
        if (!nextRelease || expires < nextRelease) nextRelease = expires;
      }
    }
    // Opt-in follows the account. The last invoice belongs to this provider
    // mode even after settlement or refund. Resuming never moves its timestamp.
    const oneInvoice = !!prefs?.oneInvoice;
    const latest =
      oneInvoice &&
      query('SELECT created FROM orders WHERE player=? AND mode=? ORDER BY invoice DESC LIMIT 1').get(
        id,
        ledger,
      );
    const newOrderAfter = latest && latest.created + 86400000 > now ? latest.created + 86400000 : 0;
    const budget = prefs?.budget ?? null,
      rolling = prefs?.rolling ?? null;
    const autoDays = prefs?.monthly ? 30 : prefs?.weekly ? 7 : 0;
    return {
      budget,
      perOrder: prefs?.per_order ?? null,
      oneInvoice,
      newOrderAfter,
      weekly: autoDays === 7,
      autoDays,
      rolling,
      recent,
      nextRelease,
      rollingAvailable: rolling === null ? null : Math.max(0, rolling - recent - totals.reserved),
      oneAd: !!prefs?.one_ad,
      lockedUntil: prefs?.until_ms ?? 0,
      revision: prefs?.revision ?? 0,
      ...totals,
      available: budget === null ? null : Math.max(0, budget - totals.spent - totals.reserved),
    };
  }
  function configure(
    id,
    {
      revision,
      budget,
      oneAd,
      lockDay = false,
      lockDays = 0,
      perOrder,
      weekly,
      rolling,
      autoDays,
      oneInvoice,
    },
  ) {
    if (
      !Number.isSafeInteger(revision) ||
      revision < 0 ||
      typeof oneAd !== 'boolean' ||
      (oneInvoice !== undefined && typeof oneInvoice !== 'boolean') ||
      (weekly !== undefined && typeof weekly !== 'boolean') ||
      (autoDays !== undefined && ![0, 7, 30].includes(autoDays)) ||
      (rolling != null && (!Number.isSafeInteger(rolling) || rolling < 0 || rolling > 9999)) ||
      (perOrder != null && (!Number.isSafeInteger(perOrder) || perOrder < 0 || perOrder > 9999)) ||
      typeof lockDay !== 'boolean' ||
      ![0, 1, 7, 30].includes(lockDays) ||
      (lockDay && lockDays !== 0) ||
      (budget !== null && (!Number.isSafeInteger(budget) || budget < 0 || budget > 9999))
    )
      fail(400, 'command');
    atomic(() => {
      const current = limits(id);
      if (current.revision !== revision) fail(409, 'preferences');
      if (oneInvoice === true) query('INSERT OR IGNORE INTO daily_checkout(player) VALUES(?)').run(id);
      if (oneInvoice === false) query('DELETE FROM daily_checkout WHERE player=?').run(id);
      // Preserve a longer opt-out when a legacy client submits its weekly checkbox.
      const duration =
        autoDays ?? (weekly === undefined || current.autoDays === 30 ? current.autoDays : weekly ? 7 : 0);
      query(`INSERT INTO shop_periods(player,rolling,monthly) VALUES(?,?,?)
        ON CONFLICT(player) DO UPDATE SET rolling=excluded.rolling,monthly=excluded.monthly`).run(
        id,
        rolling === undefined ? current.rolling : rolling,
        Number(duration === 30),
      );
      query(`INSERT INTO shop_controls(player,per_order,weekly) VALUES(?,?,?)
        ON CONFLICT(player) DO UPDATE SET per_order=excluded.per_order,weekly=excluded.weekly`).run(
        id,
        perOrder === undefined ? current.perOrder : perOrder,
        Number(duration === 7),
      );
      const days = lockDay ? 1 : lockDays,
        now = Date.now();
      // An active lock cannot be shortened or inadvertently restarted by an
      // older client. The paused ad counter and checkout share a transaction.
      if (days && current.lockedUntil <= now) {
        const until = now + days * 86400000;
        query(
          'INSERT INTO checkout_locks(player,until_ms) VALUES(?,?) ON CONFLICT(player) DO UPDATE SET until_ms=excluded.until_ms',
        ).run(id, until);
        if (ad) extendQuiet(id, until);
      }
      query(`INSERT INTO shop_settings(player,budget,one_ad,revision) VALUES(?,?,?,1)
        ON CONFLICT(player) DO UPDATE SET budget=excluded.budget,one_ad=excluded.one_ad,revision=revision+1`).run(
        id,
        budget,
        Number(oneAd),
      );
    });
    return options(id);
  }
  // Count only verified campaign wins, in the same transaction as the reward.
  function retry(id, state, level) {
    const minutes = World.retryQuietMinutes(level, state.stars.length);
    if (minutes && ad && !World.access(state, rights(id), 'ads'))
      extendQuiet(id, Date.now() + minutes * 60000);
  }
  function victory(id, state, level = 0, first = false, gainedStars = 0) {
    if (!ad || World.access(state, rights(id), 'ads')) return;
    const minutes = World.victoryQuietMinutes(level, first, gainedStars, World.starsOf(state));
    if (minutes) return extendQuiet(id, Date.now() + minutes * 60000);
    // Replays never count towards a sponsor break. If a previous offer went
    // unclaimed, retire it on a replay before an older client can request it.
    if (level > 0 && !first) {
      query('UPDATE ad_pacing SET wins=0 WHERE player=? AND wins>=?').run(
        id,
        World.adWins(World.starsOf(state)),
      );
      return;
    }
    if (quietUntil(id) > Date.now()) return;
    query('INSERT INTO ad_pacing VALUES(?,1,0) ON CONFLICT(player) DO UPDATE SET wins=min(wins+1,?)').run(
      id,
      World.adWins(World.starsOf(state)),
    );
  }
  // The caller holds the transaction. An invoice must never shorten an existing opt-out.
  function extendQuiet(id, until) {
    const row = query(
      'INSERT INTO ad_quiet(player,until_ms) VALUES(?,?) ON CONFLICT(player) DO UPDATE SET until_ms=max(until_ms,excluded.until_ms) RETURNING until_ms',
    ).get(id, until);
    query('UPDATE ad_pacing SET wins=0 WHERE player=?').run(id);
    return row.until_ms;
  }
  function quiet(id, hours = 0) {
    return atomic(() => {
      const now = Date.now();
      if (hours !== 0 && hours !== 24 && hours !== 168 && hours !== 336 && hours !== 720)
        fail(400, 'command');
      if (hours === 168 && World.starsOf(savedState(id)) < World.adWeekStars) fail(409, 'locked');
      if (hours === 336 && World.starsOf(savedState(id)) < World.adFortnightStars) fail(409, 'locked');
      if (hours === 720 && World.starsOf(savedState(id)) < World.adMonthStars) fail(409, 'locked');
      return extendQuiet(id, hours ? now + hours * 3600000 : (World.adDay(now) + 1) * 86400000);
    });
  }
  const pacing = (id) =>
    query(
      'SELECT wins,last,COALESCE(shown,0) as shown, COALESCE(until_ms,0) AS until_ms,COALESCE(one_ad,0) AS oneAd FROM ad_pacing LEFT JOIN ad_daily USING(player) LEFT JOIN ad_quiet USING(player) LEFT JOIN shop_settings USING(player) WHERE player=?',
    ).get(id);
  // A shop visit needs only milestones. Do not retain records, credentials, rights
  // or settings. Recheck the revision even for changes committed by other processes.
  const milestones = new Map();
  const summarize = (s) => World.shopProgress(s.next, s.stars.length, World.starsOf(s));
  function savedState(id) {
    const row = query('SELECT revision FROM players WHERE id=?').get(id);
    if (!row) fail(401, 'login');
    const hit = milestones.get(id);
    if (hit?.revision === row.revision) return hit.progress;
    const full = query('SELECT revision,c.state FROM players JOIN campaigns c ON c.player=id WHERE id=?').get(
      id,
    );
    if (!full) fail(401, 'login');
    const progress = summarize(JSON.parse(full.state));
    if (milestones.size >= 32) milestones.delete(milestones.keys().next().value);
    milestones.set(id, { revision: full.revision, progress });
    return progress;
  }
  function due(id, state, stat = id && ad && pacing(id)) {
    if (!ad || !id) return false;
    return (
      !!stat &&
      stat.until_ms <= Date.now() &&
      World.dueAd(stat, Date.now(), World.starsOf(state || savedState(id)))
    );
  }
  function canShow(id, state, orders) {
    if (!ad) return false;
    if (!id) return true;
    const paid = orders ? orders.filter((o) => o.status === 'paid').map((o) => o.sku) : rights(id);
    return !World.access(state || savedState(id), paid, 'ads');
  }
  function claim(id, level) {
    if (!ad) return null;
    return atomic(() => {
      const progress = savedState(id);
      if (level !== undefined && progress.completed !== level) return null;
      const previous = pacing(id);
      if (!due(id, progress, previous) || !canShow(id, progress)) return null;
      const stat = World.adShown(previous, Date.now());
      query('UPDATE ad_pacing SET wins=0,last=? WHERE player=?').run(stat.last, id);
      query(
        'INSERT INTO ad_daily(player,shown) VALUES(?,?) ON CONFLICT(player) DO UPDATE SET shown=excluded.shown',
      ).run(id, stat.shown);
      const pref = controls(id);
      const days = pref?.monthly ? 30 : pref?.weekly ? 7 : 0;
      if (days) extendQuiet(id, stat.last + days * 86400000);
      return ad;
    });
  }
  // Only a settled payment grants the second-item discount. Campaign discounts are separate.
  // Never count a free milestone, another account, or an earlier refunded order.
  // Completed campaign stages only. A replay or a borrowed expedition cannot move this tier.
  const gearRates = [
    [0, 149, 129],
    [100, 139, 109],
    [500, 119, 89],
    [1000, 99, 69],
    [1500, 69, 39],
    [2000, 59, 39],
    [2050, 59, 19],
    [3500, 39, 19],
    [4500, 19, 19],
    [5350, 10, 19],
  ];
  function gearQuote(state) {
    const [completed, arms, heroes] = gearRates.findLast(([n]) => state.completed >= n);
    // Keep either purchase order equal to the combined offer, with at least 10 ₽ left to pay.
    return { completed, arms, heroes, guild: arms + heroes - Math.min(59, arms - 10, heroes - 10) };
  }
  function activeOrders(id) {
    return query(
      "SELECT sku,price,status,updated FROM orders WHERE player=? AND mode=? AND status IN ('paid','pending')",
    ).all(id, ledger);
  }
  function catalog(id, state, ordersOverride) {
    if (!id) return World.products;
    const orders = ordersOverride || activeOrders(id);
    // The authenticated save determines the discount, even for first-time buyers.
    const progress = state || savedState(id);
    const gear = gearQuote(progress);
    const hearts = World.heartOffer(progress),
      banners = World.bannerOffer(progress);
    const travel = World.travelOffer(progress);
    // Existing invoices stay immutable. If gameplay earned a better price,
    // compare with the no-pending catalogue, including paid partner credit.
    const current = orders.some((o) => o.status === 'pending')
      ? catalog(
          id,
          progress,
          orders.filter((o) => o.status === 'paid'),
        )
      : null;
    return World.products.map((item, i) => {
      const sku = item[0];
      const existing = orders.find((o) => o.sku === sku);
      // A pending invoice keeps its original receipt and total when the shop is reopened.
      if (existing) {
        const fixed = [sku, item[1], item[2], existing.price, item[4]];
        if (existing.status === 'pending' && current[i][3] < existing.price)
          fixed.push({ currentPrice: current[i][3] });
        return fixed;
      }
      const offer = sku === 'hearts' ? hearts : sku === 'banners' ? banners : null;
      if (offer?.earned && offer.remaining) {
        return [
          sku,
          item[1],
          item[2],
          offer.price,
          item[4],
          { earned: offer.earned, remaining: offer.remaining, discount: item[3] - offer.price },
        ];
      }
      if (sku === 'map' || sku === 'ads' || sku === 'journey') {
        const earned = travel[sku];
        if (!earned) return item;
        const other = sku === 'map' ? 'ads' : 'map';
        const paidPartner =
          sku !== 'journey' && ad && orders.some((o) => o.sku === other && o.status === 'paid');
        const discount = paidPartner ? Math.min(59, earned - 10) : 0;
        const price = earned - discount;
        if (price === item[3]) return item;
        return [
          sku,
          item[1],
          item[2],
          price,
          item[4],
          {
            milestone: travel.milestone,
            starsDiscount: item[3] - earned,
            bundle: paidPartner ? World.products.find((p) => p[0] === 'journey')[1] : null,
            discount,
          },
        ];
      }
      if (!['arms', 'heroes', 'guild'].includes(sku)) return item;
      const companion = sku === 'heroes' ? 'arms' : 'heroes';
      const paidPartner = sku !== 'guild' && orders.some((o) => o.sku === companion && o.status === 'paid');
      const rate = gear[sku];
      const discount = paidPartner ? gear.arms + gear.heroes - gear.guild : 0;
      const price = rate - discount;
      if (price === item[3]) return item;
      return [
        sku,
        item[1],
        item[2],
        price,
        item[4],
        {
          completed: gear.completed,
          levelDiscount: item[3] - rate,
          bundle: paidPartner ? World.products.find((p) => p[0] === 'guild')[1] : null,
          discount,
        },
      ];
    });
  }
  const gearGoals = [
    ...gearRates.map((r) => r[0]),
    World.heroes.at(-1)[2] - 1,
    World.weapons.at(-1)[1] - 1,
  ].sort((a, b) => a - b);
  // Show the next strictly cheaper milestone, including partner credit. A pending
  // invoice is fixed. Never advertise that it can be repriced by playing another round.
  function upcoming(id, state, products, orders, limits) {
    if (!id || !enabled) return {};
    const paid = orders.filter((o) => o.status === 'paid').map((o) => o.sku);
    const offers = {};
    // Project the same catalogue used by checkout. Pending prices stay fixed.
    const cap = Math.min(
      limits.available ?? Infinity,
      limits.perOrder ?? Infinity,
      limits.rollingAvailable ?? Infinity,
    );
    const stars = World.starsOf(state),
      completed = state.completed;
    const prices = new Map();
    for (const [i, [sku, , , current]] of products.entries()) {
      if (World.access(state, paid, sku) || orders.some((o) => o.sku === sku)) continue;
      const parts = World.bundles[sku] || [sku];
      if (parts.some((key) => World.access(state, paid, key))) continue;
      const byLevel = ['heroes', 'arms', 'guild'].includes(sku);
      const goals = byLevel
        ? gearGoals
        : sku === 'banners'
          ? World.bannerGoals
          : sku === 'hearts'
            ? World.hearts.map((h) => h[1])
            : World.travelRates.map((row) => row[0]);
      const have = byLevel ? completed : stars;
      for (const goal of goals) {
        if (goal <= have) continue;
        // Only the length, next level and star total enter the pricing rules.
        const future = byLevel
          ? World.shopProgress(goal + 1, goal, stars + (goal - completed))
          : World.shopProgress(state.next, completed, goal);
        const free = parts.filter((key) => World.access(future, paid, key));
        if (free.length) {
          const offer = { goal, remaining: goal - have, byLevel, free: free[0] };
          if (!offers[sku]) offers[sku] = offer;
          else offers[sku].withinLimit = offer;
          break;
        }
        const key = Number(byLevel) + ':' + goal;
        if (!prices.has(key)) prices.set(key, catalog(id, future, orders));
        const price = prices.get(key)[i][3];
        if (price < current) {
          const offer = { goal, remaining: goal - have, byLevel, price };
          if (!offers[sku]) {
            offers[sku] = offer;
            if (price <= cap) break;
          } else if (price <= cap) {
            offers[sku].withinLimit = offer;
            break;
          }
        }
      }
    }
    return offers;
  }
  // A first expiring charge may only free part of the amount needed. Pending
  // invoices reserve their full price indefinitely. Never guess a settlement date.
  function rollingDates(prefs, orders, products, state, now) {
    const dates = {};
    if (!enabled || prefs?.rolling == null || !prefs.recent) return dates;
    const releases = orders
      .filter((o) => o.status === 'paid' && o.updated + rollingPeriod > now)
      .sort((a, b) => a.updated - b.updated);
    const held = orders.map((o) => o.sku);
    for (const [sku, , , price] of products) {
      if (
        price <= prefs.rollingAvailable ||
        price > prefs.rolling - prefs.reserved ||
        price > (prefs.available ?? Infinity) ||
        price > (prefs.perOrder ?? Infinity) ||
        World.access(state, held, sku) ||
        World.bundles[sku]?.some((k) => World.access(state, held, k)) ||
        (!ad && (sku === 'journey' || sku === 'ads'))
      )
        continue;
      let need = price + prefs.reserved + prefs.recent - prefs.rolling;
      for (const row of releases) {
        need -= row.price;
        if (need <= 0) {
          dates[sku] = Math.max(row.updated + rollingPeriod, prefs.newOrderAfter, prefs.lockedUntil);
          break;
        }
      }
    }
    return dates;
  }
  function options(id) {
    const history = id
      ? query(
          "SELECT invoice,sku,price,status,created,updated FROM orders WHERE player=? AND mode=? ORDER BY status='pending' DESC,invoice DESC LIMIT 12",
        ).all(id, ledger)
      : [];
    const state = id ? savedState(id) : null,
      // When the history fits on one page it contains every active order.
      // Older paid items outside a full page must still count toward access.
      orders = history.length === 12 ? activeOrders(id) : history.filter((o) => o.status !== 'revoked'),
      products = catalog(id, state, orders),
      now = Date.now(),
      prefs = id ? limits(id, orders, now) : null,
      show = canShow(id, state, orders),
      stats = id && ad ? pacing(id) : null;
    return {
      mode,
      enabled,
      operator,
      support,
      terms,
      privacy,
      history: history.map(({ invoice, sku, price, status, created }) => ({
        invoice,
        sku,
        price,
        status,
        created,
      })),
      limits: prefs,
      rollingDates: rollingDates(prefs, orders, products, state, now),
      ad: show ? ad : null,
      products,
      upcoming: upcoming(id, state, products, orders, prefs),
      adStats: id && ad ? stats || { wins: 0, last: 0, shown: 0 } : null,
      quietUntil: id && ad ? (stats?.until_ms ?? quietUntil(id)) : 0,
    };
  }
  // One owner may have a pending bundle OR individual orders. Reopening its own invoice is idempotent.
  function conflict(id, sku) {
    const parts = World.bundles[sku] || [sku];
    // Two pending individual orders would miss the discount on the second one.
    const pair = Object.values(World.bundles).find((p) => p.includes(sku));
    const rows = query(
      "SELECT sku,status FROM orders WHERE player=? AND mode=? AND status IN ('paid','pending')",
    ).all(id, ledger);
    return rows.some(
      (o) =>
        o.sku !== sku &&
        ((o.status === 'pending' && pair?.includes(o.sku)) ||
          (World.bundles[o.sku] || [o.sku]).some((p) => parts.includes(p))),
    );
  }
  function checkout(profile, sku, email, expectedPrice, resumeInvoice, reviewedPrice) {
    const item = catalog(profile.id, summarize(profile.state)).find((p) => p[0] === sku);
    if (!enabled || !item || ((sku === 'ads' || sku === 'journey') && !ad)) fail(400, 'unavailable');
    if (expectedPrice !== undefined && expectedPrice !== item[3]) fail(409, 'price');
    if (World.access(profile.state, profile.rights, sku)) fail(409, 'owned');
    if (World.bundles[sku]?.some((key) => World.access(profile.state, profile.rights, key)))
      fail(409, 'owned');
    if (
      !demo &&
      (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    )
      fail(400, 'email');
    const order = atomic(() => {
      // A second tab may have crossed a free threshold after the checkout form opened.
      const current = query('SELECT revision FROM players WHERE id=?').get(profile.id);
      if (!current || current.revision !== profile.revision) fail(409, 'changed');
      if (lockUntil(profile.id) > Date.now()) fail(409, 'checkoutLocked');
      if (conflict(profile.id, sku)) fail(409, 'pending');
      // A stale tab must review an invoice created by another device, even at the same price.
      // Within this transaction, distinguish starting a new purchase from visibly resuming one.
      const previous = query(
        "SELECT invoice FROM orders WHERE player=? AND sku=? AND mode=? AND status='pending'",
      ).get(profile.id, sku, ledger);
      if (resumeInvoice !== undefined && (previous?.invoice ?? null) !== resumeInvoice) fail(409, 'pending');
      // A stale tab must review the new comparison even if the invoice itself
      // never changed. An already opened provider page can still settle.
      if (
        item[5]?.currentPrice != null &&
        (!previous || resumeInvoice !== previous.invoice || reviewedPrice !== item[5].currentPrice)
      )
        fail(409, 'price');
      const { available, perOrder, rollingAvailable, newOrderAfter } = limits(profile.id);
      if (!previous && newOrderAfter > Date.now()) fail(409, 'invoiceDay');
      if (perOrder !== null && item[3] > perOrder) fail(409, 'perOrder');
      if (!previous && available !== null && item[3] > available) fail(409, 'budget');
      if (!previous && rollingAvailable !== null && item[3] > rollingAvailable) fail(409, 'rolling');
      const now = Date.now();
      if (ad && !previous) extendQuiet(profile.id, now + 1800000);
      query(
        "INSERT OR IGNORE INTO orders(ref,player,sku,price,mode,status,created,updated) VALUES(?,?,?,?,?,'pending',?,?)",
      ).run(randomUUID(), profile.id, sku, item[3], ledger, now, now);
      return query("SELECT * FROM orders WHERE player=? AND sku=? AND mode=? AND status='pending'").get(
        profile.id,
        sku,
        ledger,
      );
    });
    if (!order || order.price !== item[3]) fail(409, 'pending');
    if (demo) return { demo: true, invoice: order.invoice, ref: order.ref };
    const amount = order.price.toFixed(2),
      description = 'Стражи Рассвета · ' + item[1];
    const receipt = encodeURIComponent(
      JSON.stringify({ items: [{ name: description, quantity: 1, sum: order.price, tax: 'none' }] }),
    );
    return {
      fields: {
        MerchantLogin: merchant,
        InvId: String(order.invoice),
        OutSum: amount,
        Description: description,
        Email: email,
        IsTest: test ? '1' : '0',
        Culture: 'ru',
        Encoding: 'utf-8',
        Shp_order: order.ref,
        Receipt: receipt,
        SignatureValue: sign(merchant, amount, order.invoice, receipt, pass1, 'Shp_order=' + order.ref),
      },
    };
  }
  function transition(order, status) {
    if (!order) fail(404, 'order');
    if (order.status === status || order.status === 'revoked') return;
    if (status === 'revoked' && order.status !== 'paid') fail(409, 'pending');
    const now = Date.now();
    query('UPDATE orders SET status=?,updated=? WHERE invoice=?').run(status, now, order.invoice);
    if (!order.player) return;
    // Only the first successful settlement starts the break. A duplicate
    // notification or reversal never changes its expiration.
    if (status === 'paid' && ad && !['ads', 'journey'].includes(order.sku))
      extendQuiet(order.player, now + 7 * 86400000);
    if (status === 'paid') {
      query('UPDATE players SET revision=revision+1,modified=? WHERE id=?').run(now, order.player);
      return;
    }
    const player = query(
      'SELECT c.state,checkpoint FROM players JOIN campaigns c ON c.player=id WHERE id=?',
    ).get(order.player);
    const state = JSON.parse(player.state),
      checkpoint = JSON.parse(player.checkpoint);
    let cancel = false;
    if (order.sku === 'banners' && !World.bannerOpen(state, rights(order.player), state.banner))
      state.banner = 0;
    if (['arms', 'heroes', 'guild', 'hearts'].includes(order.sku)) {
      const sanitized = World.portable(state, rights(order.player));
      cancel = ['hero', 'weapon', 'rune', 'engraving', 'heart'].some((k) => sanitized[k] !== state[k]);
      Object.assign(state, sanitized);
    }
    if (
      ['map', 'journey'].includes(order.sku) &&
      checkpoint?.n > state.next &&
      !World.access(state, rights(order.player), 'map')
    )
      cancel = true;
    query('UPDATE campaigns SET state=? WHERE player=?').run(JSON.stringify(state), order.player);
    query(
      'UPDATE players SET revision=revision+1,modified=?,checkpoint=CASE WHEN ? THEN NULL ELSE checkpoint END WHERE id=?',
    ).run(now, Number(cancel), order.player);
  }
  function demoConfirm(id, ref) {
    if (!demo) fail(404, 'route');
    return atomic(() =>
      transition(query("SELECT * FROM orders WHERE ref=? AND player=? AND mode='demo'").get(ref, id), 'paid'),
    );
  }
  function confirm(params) {
    if (demo || mode === 'off') fail(404, 'route');
    const data = new Map();
    for (const [k, v] of params) {
      const name = k.toLowerCase();
      if (data.has(name) || (name.startsWith('shp_') && k !== 'Shp_order')) fail(400, 'payment');
      data.set(name, v);
    }
    const inv = data.get('invid'),
      amount = data.get('outsum'),
      ref = data.get('shp_order'),
      sig = data.get('signaturevalue');
    if (
      !/^[1-9]\d{0,14}$/.test(inv) ||
      !/^\d{1,8}(?:\.0{1,6})?$/.test(amount) ||
      !/^[a-f0-9]{64}$/i.test(sig || '') ||
      !ref ||
      !timingSafeEqual(
        Buffer.from(sig, 'hex'),
        Buffer.from(sign(amount, inv, pass2, 'Shp_order=' + ref), 'hex'),
      ) ||
      (data.has('istest') && data.get('istest') !== (test ? '1' : '0'))
    )
      fail(403, 'payment');
    atomic(() => {
      const order = query('SELECT * FROM orders WHERE invoice=? AND ref=? AND mode=?').get(
        Number(inv),
        ref,
        ledger,
      );
      if (!order || order.price !== Number(amount)) fail(409, 'payment');
      transition(order, 'paid');
    });
    return 'OK' + inv;
  }
  function revoke(invoice) {
    return atomic(() =>
      transition(query('SELECT * FROM orders WHERE invoice=? AND mode=?').get(invoice, ledger), 'revoked'),
    );
  }
  function orderHistory(id, before = null, status = 'all', invoice = null, sku = null, days = 0) {
    if (![0, 7, 30, 90].includes(days) || (days && invoice !== null)) fail(400, 'command');
    if (sku !== null && (!World.products.some((p) => p[0] === sku) || invoice !== null)) fail(400, 'command');
    if (invoice !== null && (!Number.isSafeInteger(invoice) || invoice < 1 || before !== null))
      fail(400, 'command');
    if (!['all', 'paid', 'pending', 'revoked'].includes(status)) fail(400, 'command');
    if (before !== null && (!Number.isSafeInteger(before) || before < 1)) fail(400, 'command');
    const cursor = before ?? Number.MAX_SAFE_INTEGER;
    const select =
      'SELECT invoice,sku,price,status,created,updated FROM orders WHERE player=? AND mode=? AND invoice<?';
    const page = ' ORDER BY invoice DESC LIMIT 13';
    // Filter in SQLite before slicing. Cursors stay stable when a new invoice is issued.
    const product = sku === null ? '' : ' AND sku=?';
    // A payment or refund can happen long after the invoice was issued.
    // Scope both the ledger and its totals to the last status update.
    const now = Date.now();
    const scope = product + (days ? ' AND updated>?' : '');
    const filters = sku === null ? [] : [sku];
    if (days) filters.push(now - days * 86400000);
    const search = invoice === null ? scope : ' AND invoice=?';
    const args = invoice === null ? [id, ledger, cursor] : [id, ledger, cursor, invoice];
    args.push(...filters);
    const rows =
      status === 'all'
        ? query(select + search + page).all(...args)
        : query(select + search + ' AND status=?' + page).all(...args, status);
    const orders = rows.slice(0, 12);
    // Status and pagination do not alter the subtotals for the selected period and product.
    const totals = query(`SELECT
      coalesce(sum(price) FILTER(WHERE status='paid'),0) AS paid,
      coalesce(sum(price) FILTER(WHERE status='paid' AND updated>?),0) AS recent,
      coalesce(sum(price) FILTER(WHERE status='pending'),0) AS pending,
      coalesce(sum(price) FILTER(WHERE status='revoked'),0) AS returned
      FROM orders WHERE player=? AND mode=?${scope}`).get(now - rollingPeriod, id, ledger, ...filters);
    return { orders, next: rows.length > 12 ? orders.at(-1).invoice : null, totals: { ...totals } };
  }
  return {
    orderHistory,
    victory,
    retry,
    due,
    quiet,
    claim,
    quietUntil,
    configure,
    options,
    rights,
    checkout,
    confirm,
    demoConfirm,
    revoke,
  };
}
module.exports = setup;
