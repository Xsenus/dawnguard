'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openProfiles } = require('../server/profile');
function ledger(t) {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const id = db.register('Test', 'test', 'x', 'y');
  return { id, shop: db.shop, profile: db.profile(id) };
}
const settings = { revision: 0, perOrder: 150, oneAd: false, budget: 300, weekly: true };
test('per-order cap checks new and pending invoices without invalidating existing payment pages', (t) => {
  const { id, shop, profile } = ledger(t);
  for (const value of [-1, 0.5, 10000, '10'])
    assert.throws(() => shop.configure(id, { ...settings, perOrder: value }), { code: 'command' });
  assert.throws(() => shop.configure(id, { ...settings, weekly: 1 }), { code: 'command' });
  shop.configure(id, settings);
  assert.throws(() => shop.checkout(profile, 'map'), { code: 'perOrder' });
  const pending = shop.checkout(profile, 'heroes', null, 129, null);
  assert.throws(() => shop.configure(id, settings), { code: 'preferences' });
  const limits = shop.configure(id, { ...settings, revision: 1, perOrder: 128 }).limits;
  assert.equal(limits.reserved, 129);
  assert.throws(() => shop.checkout(profile, 'heroes', null, 129, pending.invoice), { code: 'perOrder' });
  const viaOldClient = shop.configure(id, { revision: 2, oneAd: true, budget: null }).limits;
  assert.equal(viaOldClient.perOrder, 128);
  assert.equal(viaOldClient.weekly, true);
  shop.demoConfirm(id, pending.ref);
  assert.deepEqual(shop.rights(id), ['heroes']);
  shop.configure(id, { ...settings, perOrder: null, budget: null, revision: 3 });
  assert.ok(shop.checkout({ ...profile, revision: 1 }, 'map'));
});
test('a sponsor card starts a full week of quiet across devices with no stored wins', (t) => {
  let now = Date.UTC(2026, 1, 6, 23, 59);
  t.mock.method(Date, 'now', () => now);
  const { id, shop, profile } = ledger(t);
  shop.configure(id, settings);
  const earn = () => {
    for (let i = 0; i < 4; i++) shop.victory(id, profile.state);
  };
  earn();
  assert.ok(shop.claim(id));
  const deadline = now + 7 * 86400000;
  assert.equal(shop.options(id).quietUntil, deadline);
  assert.equal(shop.claim(id), null);
  shop.configure(id, { ...settings, weekly: false, revision: 1 });
  now = deadline - 1;
  earn();
  assert.equal(shop.quietUntil(id), deadline);
  now = deadline;
  assert.equal(shop.claim(id), null);
  earn();
  assert.ok(shop.claim(id));
  assert.equal(shop.quietUntil(id), deadline);
});
test('a spending ceiling shows a later affordable tier or free gear without repricing a pending order', (t) => {
  const { id, shop, profile } = ledger(t);
  const quote = shop.configure(id, { ...settings, perOrder: 100 }).upcoming;
  assert.equal(quote.map.price, 159);
  assert.deepEqual(quote.map.withinLimit, { goal: 75, remaining: 75, byLevel: false, price: 79 });
  assert.equal(quote.guild.withinLimit.price, 79);
  assert.equal(quote.arms.withinLimit.goal, 1000);
  assert.equal(quote.heroes.withinLimit.price, 89);
  assert.equal(quote.ads.withinLimit, undefined);
  const pending = shop.checkout(profile, 'hearts');
  const limited = shop.configure(id, { ...settings, revision: 1, perOrder: null, budget: 89 }).upcoming;
  assert.equal(limited.hearts, undefined);
  assert.equal(limited.arms.withinLimit.free, 'arms');
  assert.equal(limited.guild.withinLimit.free, 'heroes');
  assert.equal(limited.map.withinLimit.goal, 100);
  assert.equal(limited.ads.withinLimit.goal, 150);
  assert.equal(shop.checkout(profile, 'hearts', null, 89, pending.invoice).invoice, pending.invoice);
});
test('a verified first boss win removes ad pressure for an hour, repeats cannot extend it', async (t) => {
  const W = require('../src/world'),
    Battle = require('../src/battle'),
    Replay = require('../src/replay');
  const { randomUUID } = require('node:crypto');
  let now = Date.UTC(2026, 1, 7);
  t.mock.method(Date, 'now', () => now);
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const s = { ...W.fresh(), stars: Array(9).fill(1), levels: W.upgrades.map((u) => u[3]) };
  const player = db.register('Hero', 'hero', 'x', 'y', s);
  const win = async () => {
    const { revision, state } = db.profile(player);
    const b = new Battle(10, state),
      run = Replay.create(10, state, randomUUID());
    while (b.status === 'battle' && run.steps < 7200) Replay.step(b, run, b.skill <= 0);
    assert.equal(b.status, 'won');
    return db.apply(player, { player, revision, id: run.id, type: 'fight', run });
  };
  for (let i = 0; i < 4; i++) db.shop.victory(player, s);
  assert.ok(db.shop.due(player));
  const p = await win();
  assert.equal(p.adDue, false);
  assert.equal(db.shop.claim(player), null);
  const until = now + 3600000;
  assert.equal(db.shop.options(player).quietUntil, until);
  now += 60000;
  await win();
  assert.equal(db.shop.quietUntil(player), until);
  assert.equal(db.shop.options(player).adStats.wins, 0);
  assert.equal(W.bossQuietHours(99, true), 0);
  assert.equal(W.bossQuietHours(100, false), 0);
  db.shop.victory(player, p.state, 100, true);
  assert.equal(db.shop.quietUntil(player), now + 86400000);
  db.shop.victory(player, p.state, 110, true);
  assert.equal(db.shop.quietUntil(player), now + 86400000);
});
test('cached quotes follow a second server after a campaign victory', async (t) => {
  const W = require('../src/world'),
    Battle = require('../src/battle'),
    Replay = require('../src/replay');
  const { randomUUID } = require('node:crypto'),
    fs = require('node:fs'),
    path = require('node:path');
  const folder = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dawn-tier-'));
  const open = () => openProfiles(path.join(folder, 'db.sqlite'), { env: { DAWN_PAY_MODE: 'demo' } });
  const a = open(),
    b = open();
  t.after(() => {
    a.close();
    b.close();
    fs.rmSync(folder, { recursive: true, force: true });
  });
  const player = a.register('Player', 'player', 'x', 'y', {
    ...W.fresh(),
    stars: Array(24).fill(1),
    levels: W.upgrades.map((u) => u[3]),
  });
  assert.equal(a.shop.options(player).products[1][3], 199);
  const { state, revision } = b.profile(player);
  const battle = new Battle(25, state),
    run = Replay.create(25, state, randomUUID());
  while (battle.status === 'battle' && run.steps < 7200) Replay.step(battle, run, battle.skill <= 0);
  assert.equal(battle.status, 'won');
  await b.apply(player, { player, revision, id: run.id, type: 'fight', run });
  assert.equal(a.shop.options(player).products[1][3], 159);
  assert.throws(() => a.shop.checkout(a.profile(player), 'map', null, 199, null), { code: 'price' });
});

test('a spending break silences ads for the same period, clears queued wins and preserves longer opt-outs', (t) => {
  let now = Date.UTC(2026, 1, 6, 23, 59);
  t.mock.method(Date, 'now', () => now);
  const { id, shop, profile } = ledger(t);
  const opts = { ...settings, weekly: false, perOrder: null, lockDays: 7 };
  for (const lockDays of [true, '7', 0.5, -1, 3, 8, null])
    assert.throws(() => shop.configure(id, { ...opts, lockDays }), { code: 'command' });
  assert.throws(() => shop.configure(id, { ...opts, lockDay: true }), { code: 'command' });
  for (let i = 0; i < 4; i++) shop.victory(id, profile.state);
  assert.ok(shop.due(id));
  const until = now + 7 * 86400000;
  const shopView = shop.configure(id, opts);
  assert.equal(shopView.limits.lockedUntil, until);
  assert.equal(shopView.quietUntil, until);
  assert.equal(shopView.adStats.wins, 0);
  assert.throws(() => shop.checkout(profile, 'map'), { code: 'checkoutLocked' });
  now += 86400000;
  for (let i = 0; i < 10; i++) shop.victory(id, profile.state);
  const updated = shop.configure(id, { ...opts, revision: 1, lockDays: 1 });
  assert.equal(updated.limits.lockedUntil, until);
  assert.equal(updated.quietUntil, until);
  assert.equal(shop.claim(id), null);
  now = until;
  assert.equal(shop.claim(id), null);
  assert.ok(shop.checkout(profile, 'map'));
  const paid = shop.checkout(profile, 'banners');
  shop.demoConfirm(id, paid.ref);
  const later = shop.quietUntil(id);
  const locked = shop.configure(id, { ...opts, revision: 2, lockDays: 1 });
  assert.equal(locked.limits.lockedUntil, now + 86400000);
  assert.equal(locked.quietUntil, later);
  assert.equal(later, now + 7 * 86400000);
});
test('a price projection only accepts a computed star total and uses no campaign-sized array', () => {
  const W = require('../src/world');
  const progress = W.shopProgress(8601, 8600, 12000);
  assert.equal(W.starsOf(progress), 12000);
  assert.equal(progress.stars, undefined);
  assert.ok(Object.isFrozen(progress));
  assert.equal(W.starsOf({ stars: [2, 1], total: 9000, projectedTotal: 9000 }), 3);
  assert.equal(W.access(W.shopProgress(4600, 4599, 4599), [], 'heroes'), true);
  assert.equal(W.access(W.shopProgress(12149, 12148, 12148), [], 'arms'), false);
});
test('a first win halfway to the next commander clears queued ads for 15 minutes on the profile', async (t) => {
  const W = require('../src/world'),
    Battle = require('../src/battle'),
    Replay = require('../src/replay');
  const { randomUUID } = require('node:crypto');
  let now = Date.UTC(2026, 1, 7);
  t.mock.method(Date, 'now', () => now);
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const s = { ...W.fresh(), stars: Array(4).fill(1), levels: W.upgrades.map((u) => u[3]) };
  const player = db.register('Test', 'test', 'x', 'y', s);
  const win = async () => {
    const { revision, state } = db.profile(player);
    const b = new Battle(5, state),
      run = Replay.create(5, state, randomUUID());
    while (b.status === 'battle' && run.steps < 7200) Replay.step(b, run, b.skill <= 0);
    assert.equal(b.status, 'won');
    return db.apply(player, { player, revision, id: run.id, type: 'fight', run });
  };
  for (let i = 0; i < 4; i++) db.shop.victory(player, s);
  assert.ok(db.shop.due(player));
  assert.equal((await win()).adDue, false);
  const deadline = now + 900000;
  assert.equal(db.shop.quietUntil(player), deadline);
  now += 60000;
  await win();
  assert.equal(db.shop.quietUntil(player), deadline);
  assert.equal(db.shop.claim(player), null);
  now = deadline;
  const stats = db.shop.options(player).adStats;
  assert.equal(stats.wins, 0);
  assert.equal(W.victoryQuietMinutes(15, true), 15);
  assert.equal(W.victoryQuietMinutes(15, false), 0);
  assert.equal(W.victoryQuietMinutes(10, true), 60);
  assert.equal(W.victoryQuietMinutes(100, true), 1440);
  const long = db.shop.quiet(player, 24);
  db.shop.victory(player, s, 25, true);
  assert.equal(db.shop.quietUntil(player), long);
});
test('a verified star improvement clears queued ads once, unchanged personal best never extends the break', async (t) => {
  const W = require('../src/world'),
    Battle = require('../src/battle'),
    Replay = require('../src/replay');
  const { randomUUID } = require('node:crypto');
  let now = Date.UTC(2026, 1, 7);
  t.mock.method(Date, 'now', () => now);
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const s = { ...W.fresh(), stars: [1], levels: W.upgrades.map((u) => u[3]) };
  const player = db.register('Test', 'test', 'x', 'y', s);
  for (let i = 0; i < 4; i++) db.shop.victory(player, s);
  assert.ok(db.shop.due(player));
  const win = async () => {
    const { revision, state } = db.profile(player),
      b = new Battle(1, state),
      run = Replay.create(1, state, randomUUID());
    while (b.status === 'battle' && run.steps < 7200) Replay.step(b, run, b.skill <= 0);
    assert.equal(b.status, 'won');
    return db.apply(player, { player, revision, id: run.id, type: 'fight', run });
  };
  const improved = await win();
  assert.equal(improved.state.stars[0], 3);
  assert.equal(improved.adDue, false);
  const deadline = now + 1200000;
  assert.equal(db.shop.quietUntil(player), deadline);
  now += 60000;
  await win();
  assert.equal(db.shop.quietUntil(player), deadline);
  now = deadline + 1;
  assert.equal(db.shop.claim(player), null);
  assert.equal(W.victoryQuietMinutes(3, false, 1), 10);
  assert.equal(W.victoryQuietMinutes(3, false, 0), 0);
  assert.equal(W.victoryQuietMinutes(3, true, 3), 0);
  assert.equal(W.victoryQuietMinutes(5, true, 3), 15);
});
test('30 day purchase pause survives shorter requests, stops checkout and ads, and allows settlement', (t) => {
  let now = Date.UTC(2026, 1, 7);
  t.mock.method(Date, 'now', () => now);
  const { id, shop, profile } = ledger(t);
  const old = shop.checkout(profile, 'banners');
  const until = now + 30 * 86400000;
  const view = shop.configure(id, { ...settings, lockDays: 30 });
  assert.equal(view.limits.lockedUntil, until);
  assert.equal(view.quietUntil, until);
  now += 86400000;
  assert.equal(shop.configure(id, { ...settings, revision: 1, lockDays: 1 }).limits.lockedUntil, until);
  assert.throws(() => shop.checkout(profile, 'banners'), { code: 'checkoutLocked' });
  shop.demoConfirm(id, old.ref);
  assert.ok(shop.rights(id).includes('banners'));
  assert.equal(shop.quietUntil(id), until);
});
test('thirty-day cap reserves older invoices, dates by settlement, releases refunds and never double counts', (t) => {
  let now = Date.UTC(2026, 1, 1);
  t.mock.method(Date, 'now', () => now);
  const { id, shop, profile } = ledger(t);
  const prefs = { ...settings, rolling: 150, autoDays: 30, budget: null, perOrder: null };
  for (const rolling of [-1, 1.3, 10000, '90'])
    assert.throws(() => shop.configure(id, { ...prefs, rolling }), { code: 'command' });
  assert.throws(() => shop.configure(id, { ...prefs, autoDays: 31 }), { code: 'command' });
  shop.configure(id, prefs);
  const a = shop.checkout(profile, 'hearts');
  now += 40 * 86400000;
  assert.equal(shop.options(id).limits.rollingAvailable, 61);
  assert.throws(() => shop.checkout(profile, 'banners'), { code: 'rolling' });
  assert.equal(shop.checkout(profile, 'hearts', null, 89, a.invoice).invoice, a.invoice);
  shop.demoConfirm(id, a.ref);
  const expiry = now + 30 * 86400000;
  now = expiry - 1;
  shop.demoConfirm(id, a.ref);
  const limit = shop.options(id).limits;
  assert.deepEqual(
    [limit.recent, limit.nextRelease, limit.reserved, limit.rollingAvailable],
    [89, expiry, 0, 61],
  );
  assert.throws(() => shop.checkout({ ...profile, revision: 1, rights: ['hearts'] }, 'banners'), {
    code: 'rolling',
  });
  now++;
  const b = shop.checkout({ ...profile, revision: 1, rights: ['hearts'] }, 'banners');
  assert.equal(shop.options(id).limits.recent, 0);
  shop.demoConfirm(id, b.ref);
  assert.equal(shop.options(id).limits.rollingAvailable, 71);
  shop.revoke(b.invoice);
  assert.equal(shop.options(id).limits.rollingAvailable, 150);
  assert.equal(shop.options(id).limits.spent, 89);
});
test('legacy settings preserve a month after each sponsor, charging only actual impressions', (t) => {
  let now = Date.UTC(2026, 2, 1);
  t.mock.method(Date, 'now', () => now);
  const { id, shop, profile } = ledger(t);
  shop.configure(id, { ...settings, rolling: 0, autoDays: 30 });
  const old = shop.configure(id, { revision: 1, budget: null, oneAd: false, weekly: false });
  assert.equal(old.limits.rollingAvailable, 0);
  assert.equal(old.limits.autoDays, 30);
  assert.equal(old.quietUntil, 0);
  assert.throws(() => shop.checkout(profile, 'banners'), { code: 'rolling' });
  for (let i = 0; i < 4; i++) shop.victory(id, profile.state);
  assert.ok(shop.claim(id));
  const deadline = now + 30 * 86400000;
  assert.equal(shop.options(id).quietUntil, deadline);
  const revised = shop.configure(id, { ...settings, revision: 2, rolling: null, autoDays: 0 });
  assert.equal(revised.limits.autoDays, 0);
  assert.equal(revised.limits.rollingAvailable, null);
  assert.equal(revised.quietUntil, deadline);
  now = deadline - 1;
  for (let i = 0; i < 4; i++) shop.victory(id, profile.state);
  now++;
  assert.equal(shop.claim(id), null);
});
test('daily checkout follows invoice creation across tabs and midnight, including after refunds', (t) => {
  let now = Date.UTC(2026, 1, 1, 23, 59);
  t.mock.method(Date, 'now', () => now);
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const id = db.register('One', 'one', 'x', 'y'),
    profile = () => db.profile(id),
    { shop } = db;
  assert.throws(() => shop.configure(id, { ...settings, oneInvoice: '1' }), { code: 'command' });
  const open = shop.checkout(profile(), 'heroes');
  const end = now + 86400000;
  now += 120000;
  const opts = { ...settings, oneInvoice: true, budget: null, perOrder: null };
  assert.equal(shop.configure(id, opts).limits.newOrderAfter, end);
  assert.throws(() => shop.checkout(profile(), 'banners'), { code: 'invoiceDay' });
  assert.equal(shop.checkout(profile(), 'heroes', null, 129, open.invoice).invoice, open.invoice);
  assert.equal(shop.options(id).history.length, 1);
  assert.equal(shop.configure(id, { revision: 1, oneAd: false, budget: null }).limits.oneInvoice, true);
  shop.demoConfirm(id, open.ref);
  assert.equal(shop.options(id).limits.newOrderAfter, end);
  shop.revoke(open.invoice);
  now = end - 1;
  assert.throws(() => shop.checkout(profile(), 'hearts'), { code: 'invoiceDay' });
  now++;
  assert.equal(shop.options(id).limits.newOrderAfter, 0);
  assert.ok(shop.checkout(profile(), 'banners').invoice > open.invoice);
  shop.configure(id, { ...opts, revision: 2, oneInvoice: false });
  assert.ok(shop.checkout(profile(), 'map'));
});
test('replays never accrue sponsor wins or show an old pending card, even when the profile is due', (t) => {
  const W = require('../src/world'),
    { id, shop } = ledger(t);
  const s = W.fresh();
  for (let i = 0; i < 8; i++) shop.victory(id, s, 1, false, 0);
  assert.equal(shop.due(id), false);
  for (let n = 1; n < 5; n++) shop.victory(id, s, n, true, 3);
  assert.equal(shop.due(id), true);
  assert.equal(shop.claim(id, 1), null);
  shop.victory(id, s, 2, false, 0);
  assert.equal(shop.claim(id), null);
  assert.equal(shop.options(id).adStats.wins, 0);
  assert.equal(shop.quietUntil(id), 0);
});

test('the 30-day forecast accumulates settlements, respects unpaid reservations and removes refunded charges', (t) => {
  const day = 86400000;
  let now = Date.UTC(2026, 1, 1);
  t.mock.method(Date, 'now', () => now);
  const { id, shop, profile } = ledger(t);
  const p = (revision) => ({ ...profile, revision, rights: shop.rights(id) });
  shop.configure(id, { ...settings, budget: null, perOrder: null, rolling: 200 });
  const a = shop.checkout(p(0), 'banners');
  shop.demoConfirm(id, a.ref);
  const first = now + 30 * day;
  now += day;
  const b = shop.checkout(p(1), 'hearts');
  shop.demoConfirm(id, b.ref);
  const second = now + 30 * day;
  const view = () => shop.options(id);
  assert.equal(view().limits.nextRelease, first);
  assert.equal(view().rollingDates.map, second);
  assert.equal(view().rollingDates.ads, first);
  assert.equal(view().rollingDates.guild, undefined);
  assert.equal(view().rollingDates.hearts, undefined);
  now = first - 1;
  assert.throws(() => shop.checkout(p(2), 'ads'), { code: 'rolling' });
  now = first;
  assert.equal(view().rollingDates.ads, undefined);
  const c = shop.checkout(p(2), 'ads');
  assert.ok(c.invoice);
  assert.equal(view().rollingDates.map, undefined);
  assert.equal(view().rollingDates.ads, undefined);
  shop.revoke(b.invoice);
  assert.equal(view().limits.recent, 0);
  assert.deepEqual(view().rollingDates, {});
});
test('a budget lowered below recent spending requires the true shortfall and a later account pause takes priority', (t) => {
  const day = 86400000;
  let now = Date.UTC(2026, 1, 1);
  t.mock.method(Date, 'now', () => now);
  const { shop, id, profile } = ledger(t);
  const a = shop.checkout(profile, 'banners');
  shop.demoConfirm(id, a.ref);
  now += day;
  const b = shop.checkout({ ...profile, revision: 1, rights: ['banners'] }, 'hearts');
  shop.demoConfirm(id, b.ref);
  const opts = { ...settings, rolling: 110, perOrder: null, budget: null };
  assert.equal(shop.configure(id, opts).rollingDates.ads, now + 30 * day);
  now += 5 * day;
  assert.equal(shop.configure(id, { ...opts, revision: 1, lockDays: 30 }).rollingDates.ads, now + 30 * day);
  assert.equal(shop.configure(id, { ...opts, revision: 2, perOrder: 95 }).rollingDates.ads, undefined);
  assert.equal(shop.configure(id, { ...opts, revision: 3, budget: 200 }).rollingDates.ads, undefined);
  assert.deepEqual(shop.options(null).rollingDates, {});
});
test('verified defeat clears sponsor progress for ten minutes, replaying the same request grants no extension', async (t) => {
  const W = require('../src/world'),
    Battle = require('../src/battle'),
    Replay = require('../src/replay');
  const { randomUUID } = require('node:crypto');
  let now = Date.UTC(2026, 1, 1);
  t.mock.method(Date, 'now', () => now);
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const player = db.register('Wind', 'wind', 'x', 'y', { ...W.fresh(), stars: [1, 1] });
  const state = db.profile(player).state;
  for (let i = 0; i < 4; i++) db.shop.victory(player, state);
  assert.equal(db.shop.due(player), true);
  const run = Replay.create(3, state, randomUUID()),
    battle = new Battle(3, state);
  while (battle.status === 'battle' && run.steps < 6000) Replay.step(battle, run, false);
  assert.equal(battle.status, 'lost');
  const op = { type: 'fight', player, id: run.id, run, revision: 0 };
  assert.equal((await db.apply(player, op)).adDue, false);
  const deadline = now + 600000;
  assert.equal(db.shop.options(player).quietUntil, deadline);
  assert.equal(db.shop.options(player).adStats.wins, 0);
  now += 3000;
  assert.equal((await db.apply(player, op)).duplicate, true);
  assert.equal(db.shop.quietUntil(player), deadline);
  db.shop.retry(player, state, 2);
  db.shop.retry(player, state, 4);
  assert.equal(db.shop.quietUntil(player), deadline);
  const longer = db.shop.quiet(player, 24);
  db.shop.retry(player, state, 3);
  assert.equal(db.shop.quietUntil(player), longer);
});
