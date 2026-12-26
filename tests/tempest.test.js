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
    Object.assign(u, { x: i * 0.08, y: 0.64, max: 50000, hp: 50000, type: 0 });
  b.skill = 0;
  b.shot = 0;
  return b;
}
test('citadel boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 6300; n <= 6600; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions16');
    assert.equal(b.level.bossSprite, 12 + (n - 6300) / 100);
    assert.equal(W.relics[b.level.chapter][2], 68 + (n - 6300) / 100);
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
test('the 1.15 finale save continues, old battles retain the old equipment pool and no pearls', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(6200).fill(3),
    hero: 55,
    weapon: 63,
    relic: 61,
    engraving: 24,
  });
  assert.equal(state.next, 6201);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(6200, s, randomUUID());
  assert.equal(run.v, 15);
  const old = Replay.restore({ ...run, v: 13 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 63);
  assert.equal(old.nextPearl, Infinity);
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 67);
  assert.throws(() => Replay.restore({ ...run, n: 6201, v: 13 }, s, undefined, ['map']));
  for (const part of [{ hero: 56 }, { weapon: 64 }, { relic: 62 }, { engraving: 25 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 13 }, variant));
  }
  const early = W.read({ ...s, hero: 59, weapon: 67, engraving: 26 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(6149).fill(1) })), true);
});
test('pearl pairs pay only after crossing and expire safely with no penalty', () => {
  assert.equal(new Battle(47, W.fresh()).nextPearl, Infinity);
  for (const engraving of [0, 25, 26]) {
    const b = arena({ engraving, relic: 62 });
    b.time = 4;
    b.x = -0.62;
    b.cells = 0;
    b.followPearl(1 / 60);
    assert.ok(b.pearl.second);
    assert.equal(b.pearl.life, engraving === 25 ? 4.1 : 2.1);
    b.followPearl(1 / 60);
    assert.equal(b.pearls, 0);
    b.x = 0.62;
    b.followPearl(1 / 60);
    assert.equal(b.pearls, 1);
    assert.equal(b.pearl, null);
    assert.equal(b.light, 25);
    assert.equal(b.shield, engraving === 25 ? 5 : 2);
    assert.equal(b.eagle, 4);
    assert.equal(b.mage, engraving === 26 ? 5 : 0);
    assert.equal(b.cells, engraving === 26 ? 3 : 0);
    b.time = 20;
    b.followPearl(0.1);
    b.followPearl(5);
    assert.equal(b.nextPearl, 36);
    assert.equal(b.pearls, 1);
    assert.equal(b.light, 25);
    assert.equal(b.hp, b.maxHP);
  }
});
test('wave crests, persistent fire lanes, linked flowers and lightning crossings', () => {
  const sea = arena({ hero: 56 });
  sea.skillCast();
  for (let i = 0; i < 360; i++) sea.citadelSkills(1 / 60);
  assert.equal(sea.spellHits, 3);
  assert.equal(sea.shield, 3);
  assert.ok(sea.units[0].y < 0.24);
  const fire = arena({ hero: 57 });
  fire.skillCast();
  fire.citadelSkills(0.01);
  assert.ok(fire.units[0].dot > 0);
  assert.equal(fire.units[3].dot, 0);
  fire.x = 0.23;
  fire.citadelSkills(0.5);
  assert.ok(fire.units[3].dot > 0);
  const bloom = arena({ hero: 58 });
  bloom.units[0].x = -0.56;
  bloom.hp = 30;
  bloom.skillCast();
  bloom.x = 0.56;
  bloom.citadelSkills(0.02);
  assert.equal(bloom.hp, 34);
  assert.equal(bloom.units[0].freeze, 1.25);
  bloom.x = 0;
  bloom.citadelSkills(1);
  assert.equal(bloom.hp, 34);
  const bolt = arena({ hero: 59 });
  bolt.x = -0.62;
  bolt.skillCast();
  bolt.x = 0.62;
  bolt.citadelSkills(0.01);
  assert.equal(bolt.light, 10);
  bolt.citadelSkills(0.5);
  assert.equal(bolt.light, 10);
  bolt.x = -0.65;
  bolt.citadelSkills(0.5);
  assert.equal(bolt.light, 20);
});
test('each new weapon triggers on the right volley, stormblade needs real movement', () => {
  const surf = arena({ weapon: 64 });
  surf.volley = 2;
  surf.shoot();
  surf.strike(surf.shots[0]);
  assert.equal(surf.mage, 2);
  assert.ok(surf.units.every((u) => u.y < 0.64));
  const kiln = arena({ weapon: 65 });
  kiln.volley = 3;
  kiln.shoot();
  kiln.strike(kiln.shots[0]);
  assert.ok(kiln.units.every((u) => u.freeze === 0.7));
  const bow = arena({ weapon: 66 });
  bow.volley = 4;
  bow.shoot();
  assert.equal(bow.rainCount, 16);
  bow.hp = 42;
  bow.volley = 9;
  bow.shoot();
  assert.equal(bow.hp, 46);
  const blade = arena({ weapon: 67 }),
    moving = arena({ weapon: 67 });
  moving.moving = 0.1;
  blade.shoot();
  moving.shoot();
  assert.equal(moving.shots[0].d, blade.shots[0].d * 2);
  const guard = arena({ relic: 63 });
  assert.equal(guard.guard, 5);
  assert.equal(guard.dwarf, 5);
  const heal = arena({ relic: 64 });
  heal.hp = 20;
  heal.skillCast();
  assert.equal(heal.hp, 40);
  const sky = arena({ relic: 65 });
  sky.light = 100;
  sky.dawnShot();
  assert.equal(sky.light, 30);
});
test('week-long free pause uses earned stars, a shorter request cannot undo it', (t) => {
  const { db, shop, create } = ledger(t);
  let now = Date.UTC(2026, 1, 13, 23, 58);
  t.mock.method(Date, 'now', () => now);
  const locked = create(24),
    id = create(25);
  assert.throws(() => shop.quiet(locked, 168), { code: 'locked' });
  assert.throws(() => shop.quiet(id, 169), { code: 'command' });
  const until = shop.quiet(id, 168);
  assert.equal(until, now + 7 * 86400000);
  assert.equal(shop.quiet(id, 24), until);
  now = until - 1;
  for (let i = 0; i < 6; i++) shop.victory(id, db.profile(id).state);
  assert.equal(shop.options(id).quietUntil, until);
  assert.equal(shop.claim(id), null);
  assert.equal(W.starsOf(db.profile(id).state), 25);
  now++;
  assert.equal(shop.claim(id), null);
  for (let i = 0; i < 4; i++) shop.victory(id, db.profile(id).state);
  assert.ok(shop.claim(id));
});
test('stale tab cannot silently resume a checkout and another account cannot pick up the invoice', (t) => {
  const { db, shop, create } = ledger(t);
  const a = create(0),
    b = create(0),
    p = db.profile(a);
  const order = shop.checkout(p, 'map', null, 199, null);
  assert.throws(() => shop.checkout(p, 'map', null, 199, null), { code: 'pending' });
  assert.throws(() => shop.checkout(db.profile(b), 'map', null, 199, order.invoice), { code: 'pending' });
  assert.equal(shop.options(b).history.length, 0);
  assert.deepEqual(shop.checkout(p, 'map', null, 199, order.invoice), order);
  shop.demoConfirm(a, order.ref);
  assert.throws(() => shop.checkout(db.profile(a), 'map', null, 199, order.invoice), { code: 'owned' });
  assert.equal(shop.options(a).history.length, 1);
});
