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
test('version 12 logs keep original gates, loan, stars and a completed 1.14 profile continues', () => {
  assert.equal(new Set(W.regions.map(([name]) => name)).size, W.regions.length);
  const past = W.read({
    ...W.fresh(),
    stars: Array(5800).fill(1),
    hero: 51,
    weapon: 59,
    engraving: 22,
    relic: 57,
  });
  assert.equal(past.next, 5801);
  assert.ok(W.ranked(past));
  const s = W.fresh(),
    run = Replay.create(5800, s, randomUUID());
  assert.equal(run.v, 29);
  const old = Replay.restore({ ...run, v: 12 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 59);
  assert.equal(old.nextStar, Infinity);
  assert.equal(old.gateSpeed, 0.207);
  assert.equal(old.choices.length, Math.ceil(W.stage(5800).seconds / (4.35 - 5800 * 0.00058)));
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 63);
  assert.throws(() => Replay.restore({ ...run, n: 5801, v: 12 }, s, undefined, ['map']));
  for (const extra of [{ hero: 52 }, { weapon: 60 }, { engraving: 23 }, { relic: 58 }]) {
    const kit = { ...past, ...extra };
    assert.throws(() => Replay.restore({ ...Replay.create(2, kit, randomUUID()), v: 12 }, kit));
  }
  const trial = W.read({ ...s, hero: 55, weapon: 63, engraving: 24 }, ['guild']);
  assert.ok(!W.ranked(trial) && W.ranked(W.rankedKit(trial)));
  assert.ok(W.ranked(W.read({ ...trial, stars: Array(5749).fill(1) })));
});
test('a moving star rewards sustained contact only, expires, and never drains an existing shield', () => {
  assert.equal(new Battle(41, W.fresh()).nextStar, Infinity);
  for (const [engraving, steps, light] of [
    [0, 54, 20],
    [23, 33, 40],
    [24, 54, 20],
  ]) {
    const b = arena({ engraving, relic: 58 });
    b.hp = 60;
    b.time = b.nextStar;
    b.x = -0.68;
    for (let i = 0; i < steps; i++) {
      assert.equal(b.catches, 0);
      b.followStar(1 / 60);
      b.x = b.star?.x ?? 0;
    }
    assert.equal(b.catches, 1);
    assert.equal(b.light, light);
    assert.equal(b.mage, 3);
    assert.equal(b.shield, 2);
    assert.equal(b.hp, engraving === 24 ? 75 : 60);
    assert.equal(b.rainCount, engraving === 24 ? 24 : 0);
    assert.equal(b.star, null);
    assert.equal(b.nextStar, 26);
    b.time = 26;
    b.x = -0.86;
    for (let i = 0; i < 242 && b.nextStar === 26; i++) b.followStar(1 / 60);
    assert.equal(b.catches, 1);
    assert.equal(b.shield, 2);
    assert.equal(b.nextStar, 42);
  }
});
test('frost sweeps, following the serpent, attack delay and eclipse distance change outcomes', () => {
  const ice = arena({ hero: 52 });
  ice.units[0].x = -0.81;
  ice.skillCast();
  ice.auroraSkills(1 / 60);
  assert.ok(ice.units[0].freeze > 0);
  assert.equal(ice.units[1].freeze, 0);
  const serpent = arena({ hero: 53 });
  serpent.skillCast();
  serpent.auroraSkills(1 / 60);
  assert.equal(serpent.light, 5);
  serpent.x = -0.8;
  serpent.auroraSkills(0.5);
  assert.equal(serpent.light, 5);
  const time = arena({ hero: 54, relic: 60 });
  time.skillCast();
  assert.equal(time.cells, 2);
  for (let i = 0; i < 10; i++) time.warn(0, 0.2, 1.3, 1, null);
  assert.ok(time.threats.every((a) => a.life === 2.3));
  assert.equal(time.skill, time.skillMax - 4);
  time.auroraSkills(7);
  time.warn(0, 0.2, 1, 1, null);
  assert.equal(time.threats.at(-1).life, 1);
  const orb = arena({ hero: 55 });
  orb.units[0].x = 0.6;
  orb.skillCast();
  const before = orb.units[0].hp;
  orb.auroraSkills(1 / 60);
  assert.ok(orb.units[0].x < 0.6);
  assert.equal(orb.units[0].hp, before);
  orb.x = -0.7;
  orb.auroraSkills(0.5);
  assert.ok(orb.units[0].hp < before);
  assert.equal(orb.sigilWidth, 0.56);
});
test('four weapons trigger at their intended volleys and late relics are available without payment', () => {
  for (const [weapon, volley] of [
    [60, 3],
    [61, 1],
    [62, 4],
    [63, 5],
  ]) {
    const b = arena({ weapon });
    b.volley = volley - 1;
    b.shoot();
    b.strike(b.shots[0]);
    if (weapon === 60) assert.ok(b.units.every((u) => u.freeze === 1));
    if (weapon === 61) assert.ok(b.units.every((u) => u.dot > 0 && u.burn === 3));
    if (weapon === 62) {
      assert.ok(b.units.every((u) => u.y < 0.64));
      assert.equal(b.light, 8);
    }
    if (weapon === 63) assert.equal(b.rainCount, 8);
  }
  const army = arena({ relic: 59 });
  assert.deepEqual([army.guard, army.eagle], [4, 5]);
  const b = arena({ relic: 61 });
  b.light = 100;
  b.dawnShot();
  assert.equal(b.shield, 4);
  assert.equal(b.rainCount, 30);
});
test('the duel does not overlap a delayed wave, and a single warned hit leaves a healthy party alive', () => {
  for (const n of [4873, 6057, 6200]) {
    const b = new Battle(n, W.fresh());
    b.threats.length = 0;
    b.warn(0, 0.6, 3, 2000, null);
    b.spawnBoss();
    assert.ok(b.boss.attack >= 3);
    b.resolveThreats(3.1);
    assert.ok(b.hp > 0 && b.hp < b.maxHP * 0.5);
    b.immunity = 0;
    b.hurt(9999, true);
    assert.equal(b.hp, 0);
  }
});
test('aurora campaign boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 5900; n <= 6200; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions15');
    assert.equal(b.level.bossSprite, 12 + (n - 5900) / 100);
    assert.equal(W.relics[b.level.chapter][2], 64 + (n - 5900) / 100);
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
test('24 hour opt-out spans midnight, another tab cannot shorten it, muted wins never accumulate', (t) => {
  const { db, shop, create } = ledger(t);
  let now = Date.UTC(2026, 1, 11, 23, 59);
  t.mock.method(Date, 'now', () => now);
  const id = create(1),
    play = () => {
      for (let i = 0; i < 4; i++) shop.victory(id, W.fresh());
    };
  play();
  assert.ok(db.profile(id).adDue);
  const until = shop.quiet(id, 24);
  assert.equal(until, now + 86400000);
  assert.equal(shop.quiet(id), until);
  now = until - 1;
  play();
  assert.equal(shop.options(id).quietUntil, until);
  assert.equal(shop.claim(id), null);
  now = until;
  assert.equal(shop.claim(id), null);
  play();
  assert.ok(shop.claim(id));
});
test('upcoming server quotes skip flat milestones, respect partner credit and never reprice pending orders', (t) => {
  const { db, shop, create } = ledger(t);
  for (const [from, sku, remaining, price] of [
    [19, 'banners', 1, 53],
    [24, 'hearts', 21, 23],
    [75, 'ads', 25, 49],
    [1499, 'guild', 1, 79],
    [2000, 'heroes', 50, 19],
    [5349, 'arms', 1, 10],
  ]) {
    const id = create(from);
    const offer = shop.options(id).upcoming[sku];
    assert.equal(offer.price, price);
    assert.equal(offer.remaining, remaining);
    assert.equal(shop.options(create(from + remaining)).products.find((item) => item[0] === sku)[3], price);
    shop.checkout(db.profile(id), sku);
    assert.equal(shop.options(id).upcoming[sku], undefined);
  }
  const id = create(0),
    p = db.profile(id),
    order = shop.checkout(p, 'map');
  shop.demoConfirm(id, order.ref);
  assert.equal(shop.options(id).upcoming.ads.price, 30);
  assert.throws(() => shop.checkout(p, 'arms'), { code: 'changed' });
  assert.equal(shop.options(create(3548)).upcoming.guild.price, 29);
  assert.equal(shop.options(create(4500)).upcoming.guild.free, 'heroes');
  assert.equal(shop.options(create(5748)).upcoming.arms.free, 'arms');
  assert.equal(shop.options(create(59)).upcoming.banners.free, 'banners');
});
