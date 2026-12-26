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
    Object.assign(u, { x: i * 0.08, y: 0.68, max: 50000, hp: 50000, type: 0 });
  b.skill = 0;
  b.shot = 0;
  return b;
}
test('jade boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 6700; n <= 7000; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions17');
    assert.equal(b.level.bossSprite, 12 + (n - 6700) / 100);
    assert.equal(W.relics[b.level.chapter][2], 72 + (n - 6700) / 100);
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
test('the 1.16 finale save continues, old battles retain the old equipment pool and no lanterns', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(6600).fill(3),
    hero: 59,
    weapon: 67,
    relic: 65,
    engraving: 26,
  });
  assert.equal(state.next, 6601);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(6600, s, randomUUID());
  assert.equal(run.v, 28);
  const old = Replay.restore({ ...run, v: 14 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 67);
  assert.equal(old.nextLantern, Infinity);
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 71);
  assert.throws(() => Replay.restore({ ...run, n: 6601, v: 14 }, s, undefined, ['map']));
  for (const part of [{ hero: 60 }, { weapon: 68 }, { relic: 66 }, { engraving: 27 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 14 }, variant));
  }
  const early = W.read({ ...s, hero: 63, weapon: 71, engraving: 28 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(6549).fill(1) })), true);
});
test('lanterns allow changing sides and skipping a flash, with distinct bonuses per engraving', () => {
  const b = arena({ engraving: 27, relic: 66 });
  b.x = -0.56;
  b.followLantern(1.75);
  assert.equal(b.shield, 3);
  b.x = 0.56;
  b.followLantern(1.75);
  assert.equal(b.lit, 2);
  assert.equal(b.eagle, 6);
  assert.equal(b.rainCount, 10);
  assert.equal(b.light, 20);
  const c = arena({ engraving: 28 });
  c.x = 0;
  c.followLantern(1.75);
  assert.equal(c.lit, 0);
  assert.equal(c.shield, 0);
  c.x = -0.56;
  c.followLantern(1.75);
  assert.equal(c.shield, 2);
  assert.equal(c.rainCount, 10);
  c.time = c.level.seconds + 1;
  c.followLantern(1.75);
  assert.equal(c.nextLantern, Infinity);
  assert.equal(c.lit, 1);
});
test('mirror lanes, focus, delayed swarm and ring discharge depend on movement', () => {
  const a = arena({ hero: 60 });
  a.x = 0.5;
  a.units[0].x = -0.5;
  a.units[1].x = 0.5;
  a.skillCast();
  a.jadeSkills(1 / 60);
  assert.ok(a.units[0].hp < 50000);
  assert.equal(a.units[0].hp, a.units[1].hp);
  const f = arena({ hero: 61 });
  f.skillCast();
  for (let i = 0; i < 60; i++) f.jadeSkills(1 / 60);
  assert.equal(f.focusTime, 1);
  f.moving = 0.1;
  f.jadeSkills(1 / 60);
  assert.equal(f.focusTime, 0);
  const b = arena({ hero: 62 });
  b.hp = 20;
  b.skillCast();
  b.jadeSkills(1);
  assert.equal(b.hp, 26);
  b.x = -0.6;
  b.jadeSkills(1);
  b.x = 0.6;
  b.jadeSkills(1);
  assert.equal(b.hp, 26);
  const d = arena({ hero: 63 });
  d.skillCast();
  d.moving = 0.1;
  d.jadeSkills(1.25);
  assert.equal(d.rings, 5);
  d.moving = 0;
  d.jadeSkills(0.01);
  assert.ok(d.units.every((u) => u.hp < 50000));
  assert.equal(d.rings, 0);
});
test('jade weapons reward volley timing, stored charges and edge positioning', () => {
  const b = arena({ weapon: 68 });
  b.volley = 2;
  b.shoot();
  b.strike(b.shots[0]);
  assert.equal(b.light, 6);
  assert.ok(b.units.every((u) => u.y < 0.64));
  const c = arena({ weapon: 69 });
  c.cells = 2;
  c.volley = 4;
  c.shoot();
  assert.equal(c.cells, 3);
  const d = arena({ weapon: 69 });
  d.cells = 3;
  d.volley = 4;
  d.shoot();
  assert.ok(Math.abs(d.shots[0].d - 3 * c.shots[0].d) < 1e-10);
  const e = arena({ weapon: 70 });
  e.volley = 3;
  e.shoot();
  assert.equal(e.rainCount, 12);
  e.strike(e.shots[0]);
  assert.ok(e.units.some((u) => u.freeze === 0.7));
  const f = arena({ weapon: 71 }),
    g = arena({ weapon: 71 });
  f.x = 0.62;
  f.units.length = g.units.length = 1;
  f.units[0].x = g.units[0].x = 0.31;
  f.shoot();
  g.shoot();
  assert.equal(f.shots[0].d, g.shots[0].d * 2);
});
test('limits reserve only once across devices, honor pending bills, release refunds and reject stale edits', (t) => {
  const { db, shop, create } = ledger(t),
    a = create(0),
    b = create(0),
    p = db.profile(a);
  const set = (revision, budget, oneAd = true) => shop.configure(a, { budget, revision, oneAd }).limits;
  assert.equal(set(0, 200).available, 200);
  assert.throws(() => set(0, null), { code: 'preferences' });
  assert.throws(() => set(1, -1), { code: 'command' });
  const ord = shop.checkout(p, 'map', null, 199, null);
  assert.equal(shop.options(a).limits.reserved, 199);
  assert.throws(() => shop.checkout(p, 'banners', null, 79, null), { code: 'budget' });
  assert.equal(shop.options(b).limits.budget, null);
  assert.equal(set(1, 0).available, 0);
  assert.deepEqual(shop.checkout(p, 'map', null, 199, ord.invoice), ord);
  shop.demoConfirm(a, ord.ref);
  assert.equal(shop.options(a).limits.spent, 199);
  assert.equal(set(2, 200).available, 1);
  shop.revoke(ord.invoice);
  assert.equal(shop.options(a).limits.available, 200);
});
test('an optional single daily ad resets on the next day', (t) => {
  let now = Date.UTC(2026, 1, 1, 12);
  t.mock.method(Date, 'now', () => now);
  const { shop, create } = ledger(t),
    a = create(0);
  shop.configure(a, { budget: null, revision: 0, oneAd: true });
  const play = () => {
    for (let i = 0; i < 4; i++) shop.victory(a, W.fresh());
    return shop.claim(a);
  };
  assert.ok(play());
  now += 200000;
  assert.equal(play(), null);
  now += 86400000;
  assert.ok(play());
});
test('upgrading a v5 profile retains the campaign and persists budget preferences on reopen', (t) => {
  const fs = require('node:fs'),
    path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dawn-jade-')),
    file = path.join(dir, 'profile.db');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const open = () => openProfiles(file, { env: { DAWN_PAY_MODE: 'demo' } });
  let db = open();
  const a = db.register('Anna', 'anna', 'x', 'y', { ...W.fresh(), stars: Array(6600).fill(3) });
  db.close();
  const sql = new (require('node:sqlite').DatabaseSync)(file);
  sql.exec('DROP TABLE shop_settings;PRAGMA user_version=5;');
  sql.close();
  db = open();
  db.shop.configure(a, { revision: 0, budget: 0, oneAd: true });
  db.close();
  db = open();
  try {
    assert.equal(db.shop.options(a).limits.budget, 0);
    assert.equal(db.shop.options(a).limits.oneAd, true);
    assert.equal(db.profile(a).state.next, 6601);
  } finally {
    db.close();
  }
});
test('drops retain collection order and missed pickups expire after passing the squad', () => {
  const b = arena();
  const coin = (x, y, v) => ({ kind: 'coin', x, y, v });
  const a = coin(0, 0.62, 1),
    c = coin(0.8, 0.8, 4);
  b.drops = [coin(0, 0.755, 10), a, coin(0.7, 0.87, 2), c, coin(-0.2, 0.78, 20)];
  const before = b.coins;
  b.advanceDrops(1 / 60);
  assert.deepEqual(b.drops, [a, c]);
  assert.equal(b.coins, before + 30);
  b.sand = 1;
  b.advanceDrops(1 / 60);
  assert.deepEqual(b.drops, [a]);
  assert.equal(b.coins, before + 34);
});
