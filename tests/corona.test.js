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
test('corona boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 9900; n <= 10200; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions25');
    assert.equal(b.level.bossSprite, 12 + (n - 9900) / 100);
    assert.equal(W.relics[b.level.chapter][2], 104 + (n - 9900) / 100);
    const hits = b.threats;
    patterns.add(JSON.stringify(hits.map((a) => [a.x, a.life, a.radius])));
    const lanes = Array.from({ length: 43 }, (_, i) => (i - 22) * 0.04);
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
test('the 1.24 finale save continues, old battles retain the old equipment pool and no sundial', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(9800).fill(3),
    hero: 91,
    weapon: 99,
    relic: 97,
    engraving: 42,
  });
  assert.equal(state.next, 9801);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(9800, s, randomUUID());
  assert.equal(run.v, 24);
  const old = Replay.restore({ ...run, v: 22 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 99);
  old.startDrill();
  old.light = 100;
  assert.equal(old.dawnShot(), true);
  old.resolveThreats(0.1);
  assert.equal(old.sunLife, 0);
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 103);
  assert.throws(() => Replay.restore({ ...run, n: 9801, v: 22 }, s, undefined, ['map']));
  for (const part of [{ hero: 92 }, { weapon: 100 }, { relic: 98 }, { engraving: 43 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 22 }, variant));
  }
  const early = W.read({ ...s, hero: 95, weapon: 103, engraving: 44 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(9749).fill(1) })), true);
});
test('a sundial makes one choice per shot, ignores movement outside the ring and keeps the solar gate separate', () => {
  for (const sign of [-1, 1]) {
    const b = arena({ engraving: 44, relic: 99 });
    b.sunX = -0.72;
    b.x = 0.51 * sign;
    b.skill = 7;
    b.light = 100;
    assert.ok(b.dawnShot());
    assert.equal(b.sunX, -0.72);
    assert.equal(b.dialX, 0.51 * sign);
    for (let i = 0; i < 48; i++) b.sundial(1 / 60);
    b.x = 0.14 * sign;
    b.sundial(1 / 60);
    assert.equal(b.sunFocus, 0);
    b.x = -0.44 * sign;
    b.sundial(1 / 60);
    assert.deepEqual([b.sunWaves, b.sunBeams, b.skill, b.cells, b.light, b.plates], [1, 0, 3, 1, 35, 2]);
    assert.ok(b.units.every((u) => u.freeze === 2));
    b.sundial(1 / 60);
    assert.equal(b.sunWaves, 1);
    b.light = 100;
    b.x = 0;
    assert.ok(b.dawnShot());
    const before = b.units[0].hp;
    for (let i = 0; i < 60; i++) b.sundial(1 / 60);
    assert.ok(b.units[0].hp < before);
    assert.deepEqual([b.sunWaves, b.sunBeams, b.sunLife], [1, 1, 0]);
  }
});
test('short shadow, timeout, boss immunity and unlock threshold', () => {
  const b = arena({ engraving: 43, relic: 100 });
  b.light = 100;
  b.dawnShot();
  b.x = 0.25;
  for (let i = 0; i < 145; i++) b.sundial(1 / 60);
  assert.deepEqual([b.sunLife, b.sunBeams, b.sunWaves], [0, 0, 0]);
  b.light = 100;
  b.x = 0;
  b.dawnShot();
  for (let i = 0; i < 36; i++) b.sundial(1 / 60);
  assert.equal(b.sunBeams, 1);
  b.hp = b.maxHP * 0.5;
  b.light = 100;
  b.dawnShot();
  b.units[0].boss = true;
  b.x = 0.57;
  b.sundial(1 / 60);
  assert.equal(b.units[0].freeze, 0);
  assert.equal(b.plates, 5);
  assert.ok(Math.abs(b.hp / b.maxHP - 0.65) < 1e-8);
  const old = new Battle(23, W.fresh());
  old.light = 100;
  old.dawnShot();
  assert.equal(old.sunLife, 0);
});
test('all four new skills react to positioning and spend a reward once', () => {
  const cast = (hero) => {
    const b = arena({ hero });
    b.x = -0.54;
    b.skillCast();
    return b;
  };
  const m = cast(92);
  m.x = 0.6;
  m.coronaSkills(1.5);
  assert.equal(m.sigilBonus, 1);
  assert.ok(m.units.every((u) => u.hp < 50000));
  const f = cast(93);
  f.coronaSkills(1);
  f.coronaSkills(1);
  f.x = 0.6;
  f.coronaSkills(1);
  assert.equal(f.springCharge, 0);
  assert.equal(f.sigilBonus, 2);
  f.coronaSkills(1);
  assert.equal(f.sigilBonus, 0);
  const s = cast(94);
  s.hp = s.maxHP / 2;
  s.coronaSkills(2);
  assert.equal(s.mage, 0);
  s.x = 0;
  s.coronaSkills(2);
  assert.equal(s.mage, 1);
  assert.equal(s.units[0].freeze, 1.2);
  const g = cast(95);
  for (let i = 0; i < 6; i++) {
    g.x = g.sigilX;
    g.coronaSkills(1);
  }
  assert.equal(g.eagle, 3);
  assert.equal(g.sigilBonus, 6);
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
  assert.ok(Math.abs(shoot(100, 3, { x: 0.5, bladeSide: -1 }).max - shoot(100, 1).max * 3) < 1e-8);
  assert.equal(shoot(101, 4).b.rainCount, 8);
  assert.ok(shoot(102, 5, { hp: 10 }).b.hp > 10);
  assert.ok(Math.abs(shoot(103, 2, { sunLife: 0.5 }).max - shoot(103, 1).max * 3) < 1e-8);
  const b = arena({ relic: 98 });
  assert.deepEqual([b.cells, b.eagle], [2, 5]);
  const s = arena({ relic: 101 });
  s.light = 100;
  s.dawnShot();
  assert.deepEqual([s.mage, s.shield], [4, 2]);
});
test('regional attacks leave a safe interval after an outgoing wave', () => {
  const b = new Battle(10042, W.fresh());
  b.hazardTimer = 0;
  b.waveTimer = 3;
  b.warn(0, 0.29, 0.63, 18, null);
  b.regionalWaves(1 / 60);
  assert.equal(b.threats.length, 1);
  b.threats[0].life = 0.4;
  b.regionalWaves(1 / 60);
  assert.ok(b.threats.length > 1);
  assert.ok(b.threats.slice(1).every((w) => w.life >= 1.3));
});
