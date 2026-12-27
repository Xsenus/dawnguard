'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');

function arena(kit = {}) {
  const b = new Battle(50, { ...W.fresh(), next: 50, ...kit });
  b.units = b.units.slice(0, 4);
  for (const [i, u] of b.units.entries())
    Object.assign(u, { x: i * 0.08, y: 0.76, max: 50000, hp: 50000, type: 0 });
  b.skill = 0;
  b.shot = 0;
  return b;
}
test('plume boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 11100; n <= 11400; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions28');
    assert.equal(b.level.bossSprite, 12 + (n - 11100) / 100);
    assert.equal(W.relics[b.level.chapter][2], 116 + (n - 11100) / 100);
    const hits = b.threats;
    patterns.add(JSON.stringify(hits.map((a) => [a.x, a.life, a.radius])));
    const lanes = Array.from({ length: 47 }, (_, i) => (i - 22) * 0.04);
    let positions = [0],
      last = 0;
    for (const time of [...new Set(hits.map((a) => a.life))].sort((a, b) => a - b)) {
      const active = hits.filter((a) => a.life === time);
      if (active.length === 2) {
        const [left, right] = active.slice().sort((a, b) => a.x - b.x);
        const gap = right.x - right.radius - (left.x + left.radius);
        assert.ok(gap >= 0.26, 'pinched corridor on ' + n);
      }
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
test('the 1.27 finale save continues, old battles retain the old equipment pool and no feathers', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(11000).fill(3),
    hero: 103,
    weapon: 111,
    relic: 109,
    engraving: 48,
  });
  assert.equal(state.next, 11001);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(11000, s, randomUUID());
  assert.equal(run.v, 29);
  const old = Replay.restore({ ...run, v: 25 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 111);
  old.startDrill();
  old.skill = 0;
  old.skillCast();
  old.resolveThreats(0.1);
  assert.equal(old.nextPlume, Infinity);
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 115);
  assert.throws(() => Replay.restore({ ...run, n: 11001, v: 25 }, s, undefined, ['map']));
  for (const part of [{ hero: 104 }, { weapon: 112 }, { relic: 110 }, { engraving: 49 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 25 }, variant));
  }
  const early = W.read({ ...s, hero: 107, weapon: 115, engraving: 50 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(10949).fill(1) })), true);
});

test('plumes alternate even on a miss, activate once and allow the last tick to reach safety', () => {
  const b = arena({ relic: 111 });
  assert.equal(new Battle(31, W.fresh()).nextPlume, Infinity);
  assert.equal(new Battle(32, W.fresh()).nextPlume, 13);
  b.time = 13;
  for (let i = 0; i < 144; i++) b.flyPlume(1 / 60);
  assert.deepEqual([b.plumeLife, b.carry, b.nextPlume, b.wards, b.flares], [0, 0, 29, 0, 0]);
  const prev = b.plumeX;
  b.time = 29;
  b.x = -prev;
  b.hp = 1;
  b.flyPlume(1 / 60);
  assert.equal(b.carry, 0.8);
  for (let i = 0; i < 47; i++) b.flyPlume(1 / 60);
  assert.equal(b.flares, 0);
  b.x = 0.2;
  b.flyPlume(1 / 60);
  assert.deepEqual([b.wards, b.flares, b.shield, b.mage, b.carry, b.wingShots], [1, 0, 3, 3, 0, 6]);
  assert.equal(b.hp, 1 + 0.18 * b.maxHP);
  b.tick(1 / 60);
  assert.equal(b.wards, 1);
});
test('feather gear extends the timer or charges the wall, relics grant distinct bonuses', () => {
  for (const [engraving, n] of [
    [49, 84],
    [50, 48],
  ]) {
    const b = arena({ engraving, relic: 112 }),
      hp = b.units[0].hp;
    b.x = -b.plumeX;
    b.flyPlume(1 / 60);
    for (let i = 1; i < n; i++) b.flyPlume(1 / 60);
    assert.equal(b.flares, 0);
    b.flyPlume(1 / 60);
    assert.deepEqual(
      [b.flares, b.wards, b.rainCount, b.cells, b.light],
      [1, 0, 24, engraving === 50 ? 1 : 0, engraving === 50 ? 20 : 0],
    );
    assert.ok(b.units.every((u) => u.hp < hp));
  }
  const w = arena({ relic: 113 });
  w.carry = 0.5;
  w.flyPlume(1 / 60);
  assert.deepEqual([w.eagle, w.cells], [3, 3]);
  const r = arena({ relic: 110 });
  assert.deepEqual([r.mage, r.shield], [8, 3]);
});
test('scales follow the larger army and the spring draws in regular enemies only', () => {
  const a = arena({ hero: 104 });
  a.units[0].x = -0.4;
  a.skillCast();
  const before = a.units[0].hp;
  a.plumeSkills(1);
  assert.equal(a.light, 8);
  assert.equal(a.units[0].hp, before);
  a.units[1].x = -0.2;
  a.plumeSkills(1);
  assert.ok(a.units[0].hp < before);
  assert.equal(a.scales, 0);
  const b = arena({ hero: 105 });
  b.units[0].x = 0.6;
  b.units[1].boss = true;
  b.hp = 1;
  b.skillCast();
  b.x = 0.5;
  b.plumeSkills(2);
  assert.equal(b.units[0].x, 0.3);
  assert.equal(b.units[1].x, 0.08);
  assert.equal(b.hp, 1 + 0.08 * b.maxHP);
});
test('constellation remembers and reverses the three lanes, wings reward fighting on both sides', () => {
  const s = arena({ hero: 106 });
  s.skillCast();
  for (const x of [-0.6, 0.6, 0, 0, 0.6, -0.6]) {
    s.x = x;
    s.plumeSkills(1);
  }
  assert.deepEqual(s.constellation, [-0.6, 0.6, 0]);
  assert.equal(s.sigilBonus, 3);
  const w = arena({ hero: 107 });
  w.units[0].x = -0.4;
  w.units[3].x = 0.4;
  w.skillCast();
  const hp = w.units[1].hp;
  for (let i = 0; i < 5; i++) w.plumeSkills(1);
  assert.equal(w.sigilBonus, 5);
  assert.equal(w.units[1].hp, hp);
  w.plumeSkills(1);
  assert.ok(Math.abs((hp - w.units[1].hp) / w.power() - 8) < 1e-6);
});
test('new weapon boosts and free relics apply at the correct thresholds', () => {
  const shoot = (weapon, volley, props = {}) => {
    const b = arena({ weapon });
    Object.assign(b, { volley: volley - 1, ...props });
    let max = 0;
    b.fire = (_, d) => {
      max = Math.max(max, d);
    };
    b.shoot();
    return { b, max };
  };

  assert.equal(new Set(W.weapons.map((w) => w[6])).size, W.weapons.length);
  const hit = shoot(112, 1).max;
  assert.ok(Math.abs(shoot(112, 2).max - 2 * hit) < 1e-7);
  assert.ok(Math.abs(shoot(112, 2, { hp: 10 }).max - 3 * hit) < 1e-7);
  assert.equal(shoot(113, 4).b.light, 6);
  assert.ok(shoot(113, 4, { hp: 1 }).b.hp > 1);
  assert.equal(shoot(114, 3, { skill: 3 }).b.skill, 2.5);
  const boosted = shoot(115, 2, { wingShots: 6 });
  assert.equal(boosted.b.wingShots, 5);
  assert.ok(Math.abs(boosted.max - 3 * shoot(115, 2).max) < 1e-7);
});
