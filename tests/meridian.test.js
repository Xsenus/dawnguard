'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { openProfiles } = require('../server/profile');

function arena(kit = {}) {
  const b = new Battle(50, { ...W.fresh(), next: 50, ...kit });
  b.units = b.units.slice(0, 4);
  for (const [i, u] of b.units.entries())
    Object.assign(u, { x: i * 0.08, y: 0.72, max: 50000, hp: 50000, type: 0 });
  b.skill = 0;
  b.shot = 0;
  return b;
}
test('meridian boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 7100; n <= 7400; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions18');
    assert.equal(b.level.bossSprite, 12 + (n - 7100) / 100);
    assert.equal(W.relics[b.level.chapter][2], 76 + (n - 7100) / 100);
    const hits = b.threats;
    patterns.add(JSON.stringify(hits.map((a) => [a.x, a.life, a.radius])));
    const lanes = Array.from({ length: 43 }, (_, i) => (i - 21) * 0.04);
    let positions = [0],
      last = 0;
    for (const time of [...new Set(hits.map((a) => a.life))].sort((a, b) => a - b)) {
      const active = hits.filter((a) => a.life === time);
      positions = lanes.filter(
        (x) =>
          active.every((a) => Math.abs(a.x - x) >= a.radius + 0.04) &&
          positions.some((p) => Math.abs(x - p) < (time - last - 0.18) * 2.8),
      );
      assert.ok(positions.length, 'no reachable safe lane on ' + n + ' at ' + time);
      last = time;
    }
    assert.ok(b.boss.attack + 0.83 - last > 0.7);
  }
  assert.equal(patterns.size, 4);
});
function ledger(t) {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  function create(n) {
    const name = randomUUID();
    return db.register(name, name, 'x', 'y', { ...W.fresh(), stars: Array(n).fill(1) });
  }
  return { db, shop: db.shop, create };
}
test('the 1.17 finale save continues, old battles retain the old equipment pool and no falcon gates', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(7000).fill(3),
    hero: 63,
    weapon: 71,
    relic: 69,
    engraving: 28,
  });
  assert.equal(state.next, 7001);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(7000, s, randomUUID());
  assert.equal(run.v, 30);
  const old = Replay.restore({ ...run, v: 15 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 71);
  assert.ok(!old.choices.some((g) => g.perch));
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 75);
  assert.throws(() => Replay.restore({ ...run, n: 7001, v: 15 }, s, undefined, ['map']));
  for (const part of [{ hero: 64 }, { weapon: 72 }, { relic: 70 }, { engraving: 29 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 15 }, variant));
  }
  const early = W.read({ ...s, hero: 67, weapon: 75, engraving: 30 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(6949).fill(1) })), true);
});
test('a falcon requires a continuous hold, triggers once, and can be missed safely', () => {
  const b = arena({ engraving: 29, relic: 70 });
  assert.ok(b.choices[2].perch);
  b.gateIndex = 2;
  b.time = b.choices[2].t + 0.751 / b.gateSpeed;
  b.activateGate();
  assert.ok(b.perch);
  b.x = 0.31;
  b.holdPerch(0.27);
  assert.ok(b.perch.held > 0);
  b.x = 0.5;
  b.holdPerch(0.1);
  assert.equal(b.perch.held, 0);
  b.x = 0;
  const eagle = b.eagle,
    rain = b.rainCount;
  b.holdPerch(0.35);
  assert.equal(b.summons, 1);
  assert.equal(b.eagle, eagle + 3);
  assert.equal(b.rainCount, rain + 14);
  assert.equal(b.perch, null);
  b.perch = { life: 0.3, held: 0 };
  b.holdPerch(1);
  assert.equal(b.perch, null);
  assert.equal(b.summons, 1);
  b.perch = { life: 1.75, held: 0 };
  b.boss = {};
  b.holdPerch(1);
  assert.equal(b.perch, null);
  assert.equal(b.summons, 1);
});
test('Solar Feather restores HP and charges the wall only on completion', () => {
  const b = arena({ engraving: 30 });
  b.hp = 40;
  b.perch = { life: 1.75, held: 0 };
  b.x = 0;
  b.holdPerch(0.59);
  assert.equal(b.hp, 40);
  b.holdPerch(0.01);
  assert.equal(b.hp, 48);
  assert.equal(b.cells, 1);
});
test('meridian skills reward crossing, following a pillar, changing flanks, and aligning with a star', () => {
  const r = arena({ hero: 64 });
  r.x = -0.5;
  r.skillCast();
  let hp = r.units.map((u) => u.hp);
  r.x = 0.5;
  r.meridianSkills(0.7);
  assert.ok(r.units.every((u, i) => u.hp < hp[i]));
  assert.equal(r.sigilBonus, 1);
  const g = arena({ hero: 65 });
  g.skillCast();
  g.x = 0.55;
  g.meridianSkills(1);
  assert.ok(g.units.every((u) => u.freeze === 0.75));
  assert.equal(g.shield, 1);
  const z = arena({ hero: 66 });
  z.x = -0.6;
  z.skillCast();
  hp = z.units.map((u) => u.hp);
  z.x = 0.6;
  z.meridianSkills(0.02);
  assert.equal(z.vortex, 2);
  assert.equal(z.sigilBonus, 1);
  assert.ok(z.units.every((u, i) => u.hp < hp[i]));
  const e = arena({ hero: 67 });
  e.skillCast();
  e.x = -0.56;
  e.meridianSkills(1.5);
  assert.equal(e.sigilX, 0);
  assert.equal(e.light, 25);
  e.meridianSkills(1.5);
  assert.equal(e.light, 25);
});
test('new weapons apply their own periodic bonuses', () => {
  const b = arena({ weapon: 72 });
  b.volley = 2;
  b.shoot();
  assert.equal(b.eagle, 1);
  b.eagle = 6;
  b.volley = 5;
  b.shoot();
  assert.equal(b.rainCount, 14);
  const m = arena({ weapon: 73 });
  m.volley = 3;
  m.shoot();
  m.strike(m.shots[0]);
  assert.ok(m.units.some((u) => u.freeze === 0.7));
  const f = arena({ weapon: 74 });
  f.volley = 2;
  f.shoot();
  assert.ok(f.shots[0].scorch);
  f.strike(f.shots[0]);
  assert.ok(f.units.some((u) => u.dot > 0));
  const o = arena({ weapon: 75 });
  o.volley = 4;
  o.shoot();
  assert.equal(o.light, 12);
  const charged = arena({ weapon: 75 });
  charged.volley = 4;
  charged.light = 100;
  charged.shoot();
  assert.ok(Math.abs(charged.shots[0].d - 3 * o.shots[0].d) < 1e-8);
});
test('new lands protect the opening before the skill is ready, including early Arsenal level 7357', () => {
  assert.equal(new Battle(7000, W.fresh()).shield, 0);
  const b = new Battle(7100, W.fresh());
  assert.equal(b.shield, 2.2);
  const { simulate } = require('./balance');
  const run = simulate(
    7357,
    {
      ...W.fresh(),
      levels: W.upgrades.map((u) => u[3]),
      hero: 67,
      weapon: 75,
      engraving: 30,
      heart: 4,
      rune: 6,
      next: 7357,
    },
    true,
    1 / 60,
  );
  assert.equal(run.status, 'won');
});
test('a 30-day break needs 75 earned stars, survives a new order and cannot be shortened', (t) => {
  const now = Date.UTC(2026, 1, 25, 16);
  t.mock.method(Date, 'now', () => now);
  const { db, shop, create } = ledger(t);
  assert.throws(() => shop.quiet(create(74), 720), { code: 'locked' });
  const id = create(75),
    until = now + 720 * 3600000;
  assert.equal(shop.quiet(id, 720), until);
  assert.equal(shop.quiet(id, 24), until);
  shop.checkout(db.profile(id), 'map');
  assert.equal(shop.options(id).quietUntil, until);
});
test('creating a new invoice clears queued ads and grants one half-hour pause across devices', (t) => {
  let now = Date.UTC(2026, 1, 25, 16);
  t.mock.method(Date, 'now', () => now);
  const { db, shop, create } = ledger(t),
    a = create(0);
  for (let i = 0; i < 4; i++) shop.victory(a, W.fresh());
  assert.ok(shop.due(a));
  const o = shop.checkout(db.profile(a), 'map', null, 199, null),
    until = now + 1800000;
  assert.equal(shop.claim(a), null);
  assert.equal(shop.options(a).quietUntil, until);
  now += 60000;
  shop.checkout(db.profile(a), 'map', null, 199, o.invoice);
  assert.equal(shop.options(a).quietUntil, until);
  for (let i = 0; i < 4; i++) shop.victory(a, W.fresh());
  now = until + 1;
  assert.equal(shop.claim(a), null);
  for (let i = 0; i < 4; i++) shop.victory(a, W.fresh());
  assert.ok(shop.claim(a));
});
test('invoice pages isolate players, hide provider references and keep their cursor through concurrent orders', (t) => {
  const { db, shop, create } = ledger(t),
    a = create(0),
    b = create(0);
  for (let i = 0; i < 15; i++) {
    const o = shop.checkout(db.profile(a), 'banners');
    shop.demoConfirm(a, o.ref);
    shop.revoke(o.invoice);
  }
  const first = shop.orderHistory(a);
  assert.equal(first.orders.length, 12);
  assert.ok(first.orders.every((o) => o.status === 'revoked' && !('ref' in o)));
  shop.checkout(db.profile(a), 'map');
  const revoked = shop.orderHistory(a, null, 'revoked');
  assert.deepEqual(revoked.orders, first.orders);
  assert.equal(revoked.next, first.next);
  assert.equal(revoked.totals.pending, 199);
  assert.equal(revoked.totals.returned, 15 * 79);
  assert.equal(shop.orderHistory(a, revoked.next, 'revoked').orders.length, 3);
  assert.equal(shop.orderHistory(a, null, 'pending').orders.length, 1);
  assert.equal(shop.orderHistory(b, null, 'pending').orders.length, 0);
  assert.equal(shop.orderHistory(a, null, 'paid').orders.length, 0);
  for (const status of [true, 'cancelled', 0, []])
    assert.throws(() => shop.orderHistory(a, null, status), { code: 'command' });
  const last = shop.orderHistory(a, first.next);
  assert.equal(last.orders.length, 3);
  assert.equal(last.next, null);
  assert.equal(new Set([...first.orders, ...last.orders].map((o) => o.invoice)).size, 15);
  assert.deepEqual(shop.orderHistory(b), {
    orders: [],
    next: null,
    totals: { paid: 0, recent: 0, pending: 0, returned: 0 },
  });
  assert.throws(() => shop.orderHistory(a, -1), { code: 'command' });
});
test('invoice lookup is account scoped and totals distinguish reservations, old payments and refunds', (t) => {
  let now = Date.UTC(2026, 1, 1);
  t.mock.method(Date, 'now', () => now);
  const { db, shop, create } = ledger(t),
    a = create(0),
    b = create(0);
  const first = shop.checkout(db.profile(a), 'heroes');
  shop.demoConfirm(a, first.ref);
  const second = shop.checkout(db.profile(a), 'map');
  const lookup = (id, n) => shop.orderHistory(id, null, 'all', n);
  assert.deepEqual(lookup(a, first.invoice).totals, { paid: 129, recent: 129, pending: 199, returned: 0 });
  assert.equal(lookup(a, first.invoice).orders[0].status, 'paid');
  assert.equal(lookup(a, second.invoice).orders[0].status, 'pending');
  assert.deepEqual(lookup(b, first.invoice), shop.orderHistory(b));
  assert.deepEqual(shop.orderHistory(a, null, 'paid', second.invoice).orders, []);
  for (const n of [0, -5, 1.1, '1', Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => lookup(a, n), { code: 'command' });
  assert.throws(() => shop.orderHistory(a, 2, 'all', 1), { code: 'command' });
  now += 30 * 86400000;
  assert.equal(lookup(a, first.invoice).totals.recent, 0);
  shop.revoke(first.invoice);
  const after = lookup(a, first.invoice);
  assert.deepEqual(after.totals, { paid: 0, recent: 0, pending: 199, returned: 129 });
  assert.equal(after.orders[0].status, 'revoked');
  assert.ok(!('ref' in after.orders[0]));
});
test('confirmed new stars automatically start the longest newly earned sponsor break once', (t) => {
  let now = Date.UTC(2026, 1, 1);
  t.mock.method(Date, 'now', () => now);
  const { shop, create } = ledger(t),
    day = 86400000;
  for (const [goal, days] of [
    [25, 7],
    [50, 14],
    [75, 30],
  ]) {
    for (const first of [true, false]) {
      const id = create(goal + 1),
        state = { ...W.fresh(), stars: Array(goal + 1).fill(1) };
      const n = first ? goal + 1 : 5;
      shop.victory(id, state, n, first, 2);
      const deadline = now + days * day;
      assert.equal(shop.options(id).quietUntil, deadline);
      now += 1000;
      shop.victory(id, state, n, false, 0);
      assert.equal(shop.quietUntil(id), deadline);
      shop.victory(id, { ...state, stars: [...state.stars, 1] }, n + 1, true, 1);
      assert.equal(shop.quietUntil(id), deadline);
    }
  }
  assert.equal(W.victoryQuietMinutes(10, true, 3, 25), 7 * 1440);
  assert.equal(W.victoryQuietMinutes(5, false, 2, 75), 30 * 1440);
  assert.equal(W.victoryQuietMinutes(5, false, 0, 75), 0);
  assert.equal(W.victoryQuietMinutes(10, true, 2, 24), 60);
  assert.equal(W.victoryQuietMinutes(8, true, 3, 28), 0);
});
test('product history filters before pagination, keeps totals across status and excludes other players', (t) => {
  const { db, shop, create } = ledger(t),
    a = create(0),
    b = create(0);
  for (let i = 0; i < 14; i++) {
    const o = shop.checkout(db.profile(a), 'banners');
    shop.demoConfirm(a, o.ref);
    shop.revoke(o.invoice);
  }
  const last = shop.checkout(db.profile(a), 'banners');
  shop.checkout(db.profile(a), 'map');
  const history = shop.orderHistory(a, null, 'revoked', null, 'banners');
  assert.equal(history.orders.length, 12);
  assert.deepEqual(history.totals, { paid: 0, recent: 0, pending: 79, returned: 14 * 79 });
  assert.ok(history.orders.every((x) => x.sku === 'banners' && x.status === 'revoked'));
  const next = shop.orderHistory(a, history.next, 'revoked', null, 'banners');
  assert.equal(next.orders.length, 2);
  assert.deepEqual(next.totals, history.totals);
  assert.equal(shop.orderHistory(b, null, 'all', null, 'banners').orders.length, 0);
  assert.equal(shop.orderHistory(a, null, 'all', null, 'map').totals.pending, 199);
  assert.throws(() => shop.orderHistory(a, null, 'all', last.invoice, 'map'), { code: 'command' });
  for (const key of [true, '', 'missing', 3, [], {}])
    assert.throws(() => shop.orderHistory(a, null, 'all', null, key), { code: 'command' });
});
test('a fortnight requires 50 earned stars, honours a longer break and clears queued ads', (t) => {
  const { shop, create } = ledger(t),
    id = create(50);
  const now = Date.UTC(2026, 1, 1);
  t.mock.method(Date, 'now', () => now);
  assert.throws(() => shop.quiet(create(49), 336), { code: 'locked' });
  const until = shop.quiet(id, 336);
  assert.equal(until, now + 14 * 86400000);
  assert.equal(shop.quiet(id, 168), until);
  const veteran = create(75);
  assert.equal(shop.quiet(veteran, 720), shop.quiet(veteran, 336));
  assert.equal(W.victoryQuietMinutes(20, false, 1, 50), 14 * 1440);
  assert.equal(W.victoryQuietMinutes(20, false, 1, 51), 10);
});
test('ledger window uses settlement time, excludes older pending bills and preserves product totals across pages', (t) => {
  const { db, shop, create } = ledger(t);
  let now = Date.UTC(2026, 1, 1);
  t.mock.method(Date, 'now', () => now);
  const a = create(0),
    b = create(0),
    day = 86400000;
  const bill = shop.checkout(db.profile(a), 'heroes');
  shop.checkout(db.profile(a), 'banners');
  const stale = shop.checkout(db.profile(a), 'map');
  shop.demoConfirm(a, stale.ref);
  now += 40 * day;
  shop.demoConfirm(a, bill.ref);
  const period = (days, status = 'all', sku = null) => shop.orderHistory(a, null, status, null, sku, days);
  assert.deepEqual(period(7).totals, { paid: 129, recent: 129, pending: 0, returned: 0 });
  assert.equal(period(90).totals.paid, 328);
  assert.equal(period(30, 'paid').orders[0].invoice, bill.invoice);
  assert.equal(period(30, 'pending').orders.length, 0);
  assert.equal(period(90, 'pending').orders.length, 1);
  assert.deepEqual(period(30, 'pending').totals, period(30, 'paid').totals);
  assert.equal(shop.orderHistory(b, null, 'all', null, null, 90).orders.length, 0);
  now += 7 * day;
  assert.equal(period(7).orders.length, 0);
  shop.revoke(bill.invoice);
  assert.equal(period(7, 'revoked', 'heroes').totals.returned, 129);
  assert.equal(period(7, 'revoked', 'map').orders.length, 0);
  for (let i = 0; i < 13; i++) {
    const o = shop.checkout(db.profile(a), 'heroes');
    shop.demoConfirm(a, o.ref);
    shop.revoke(o.invoice);
  }
  const first = period(7, 'revoked', 'heroes');
  assert.equal(first.orders.length, 12);
  const last = shop.orderHistory(a, first.next, 'revoked', null, 'heroes', 7);
  assert.equal(last.orders.length, 2);
  assert.deepEqual(last.totals, first.totals);
  for (const days of ['30', true, null, -1, 8, 183]) assert.throws(() => period(days), { code: 'command' });
  assert.throws(() => shop.orderHistory(a, null, 'all', bill.invoice, null, 30), { code: 'command' });
});
test('a one-star first clear resets sponsor progress without shortening other breaks', (t) => {
  const { create, shop } = ledger(t),
    id = create(0),
    s = W.fresh();
  let now = Date.UTC(2026, 1, 1);
  t.mock.method(Date, 'now', () => now);
  for (let i = 0; i < 4; i++) shop.victory(id, s);
  assert.ok(shop.due(id));
  shop.victory(id, { ...s, stars: [1] }, 1, true, 1);
  const until = now + 1200000;
  assert.equal(shop.quietUntil(id), until);
  assert.equal(shop.options(id).adStats.wins, 0);
  assert.equal(shop.claim(id), null);
  now += 1000;
  shop.victory(id, { ...s, stars: [1] }, 1, false, 0);
  assert.equal(shop.quietUntil(id), until);
  assert.equal(W.victoryQuietMinutes(5, true, 1, 10), 20);
  assert.equal(W.victoryQuietMinutes(10, true, 1, 11), 60);
  assert.equal(W.victoryQuietMinutes(100, true, 1, 100), 1440);
  assert.equal(W.victoryQuietMinutes(7, true, 1, 25), 7 * 1440);
  assert.equal(W.victoryQuietMinutes(7, false, 1, 15), 10);
  assert.equal(W.victoryQuietMinutes(7, true, 2, 10), 0);
});
