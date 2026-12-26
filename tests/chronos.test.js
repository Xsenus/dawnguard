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
test('chronos boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 9100; n <= 9400; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions23');
    assert.equal(b.level.bossSprite, 12 + (n - 9100) / 100);
    assert.equal(W.relics[b.level.chapter][2], 96 + (n - 9100) / 100);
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
    assert.ok(b.boss.attack + 0.87 - last > 0.7);
  }
  assert.equal(patterns.size, 4);
});
test('the 1.22 finale save continues, old battles retain the old equipment pool and no boss traces', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(9000).fill(3),
    hero: 83,
    weapon: 91,
    relic: 89,
    engraving: 38,
  });
  assert.equal(state.next, 9001);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(9000, s, randomUUID());
  assert.equal(run.v, 22);
  const old = Replay.restore({ ...run, v: 20 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 91);
  old.startDrill();
  old.warn(0.65, 0.3, 0.1, 1, old.boss);
  old.resolveThreats(0.1);
  assert.equal(old.traceLife, 0);
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 95);
  assert.throws(() => Replay.restore({ ...run, n: 9001, v: 20 }, s, undefined, ['map']));
  for (const part of [{ hero: 84 }, { weapon: 92 }, { relic: 90 }, { engraving: 39 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 20 }, variant));
  }
  const early = W.read({ ...s, hero: 87, weapon: 95, engraving: 40 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(8949).fill(1) })), true);
});

test('the last boss strike must miss, simultaneous hits, interruptions, ordinary and expired threats give no reward', () => {
  const b = arena({ engraving: 39, relic: 92 });
  b.startDrill();
  b.x = 0;
  b.warn(0.6, 0.32, 0.5, 1, null);
  b.resolveThreats(0.5);
  assert.equal(b.traceLife, 0);
  b.warn(0.6, 0.2, 0.5, 1, b.boss);
  b.warn(0, 0.3, 0.5, 1, b.boss);
  b.resolveThreats(0.5);
  assert.equal(b.traceLife, 0);
  b.warn(-0.6, 0.33, 1, 1, b.boss);
  b.warn(0.6, 0.33, 2, 1, b.boss);
  b.resolveThreats(1);
  assert.equal(b.traceLife, 0);
  b.resolveThreats(1);
  assert.equal(b.traceX, 0.6);
  assert.equal(b.traceLife, 2.5);
  b.collectTrace(2.51);
  assert.equal(b.reclaims, 0);
  b.warn(0.6, 0.3, 0.5, 1, b.boss);
  b.resolveThreats(0.5);
  b.x = 0.4;
  b.collectTrace(0.1);
  assert.equal(b.reclaims, 1);
  assert.equal(b.mage, 7);
  assert.equal(b.light, 25);
  assert.equal(b.shield, 1.5);
  assert.equal(b.rainCount, 18);
  assert.equal(b.traceLife, 0);
  b.warn(0.8, 0.25, 0.5, 1, b.boss);
  b.skillCast();
  b.resolveThreats(0.5);
  assert.equal(b.traceLife, 0);
  const c = arena({ engraving: 40, relic: 91 });
  c.startDrill();
  c.skill = 5;
  c.hp = c.maxHP * 0.5;
  c.x = 0;
  c.warn(0.7, 0.4, 0.3, 1, c.boss);
  c.resolveThreats(0.31);
  assert.equal(c.traceLife, 1.6);
  c.x = 0.7;
  c.collectTrace(0.1);
  assert.equal(c.skill, 2);
  assert.equal(c.plates, 1);
  assert.ok(Math.abs(c.hp / c.maxHP - 0.65) < 1e-8);
});
test('sky, maple, moth and hourglass spells reward travel, wide cuts, crowds and survival', () => {
  function cast(hero) {
    const b = arena({ hero });
    b.x = -0.8;
    b.skillCast();
    return b;
  }
  const boat = cast(84);
  boat.chronosSkills(0.2);
  assert.equal(boat.eagle, 0);
  boat.x = 0.1;
  boat.chronosSkills(0.2);
  assert.equal(boat.eagle, 1);
  assert.equal(boat.units[0].y, 0.62);
  for (let i = 0; i < 20; i++) {
    boat.x = i % 2 ? 0.8 : -0.8;
    boat.chronosSkills(0.2);
  }
  assert.equal(boat.eagle, 6);
  const sword = cast(85);
  sword.chronosSkills(1.5);
  const hp = sword.units[0].hp;
  sword.x = 0.8;
  sword.chronosSkills(1.5);
  assert.ok(sword.units[0].hp < hp);
  assert.equal(sword.cutFrom, -0.8);
  assert.equal(sword.cutTo, 0.8);
  const moth = cast(86);
  moth.hp = moth.maxHP * 0.5;
  moth.chronosSkills(1);
  assert.equal(moth.sigilBonus, 0);
  moth.x = 0;
  moth.chronosSkills(1);
  assert.equal(moth.sigilBonus, 1);
  assert.ok(Math.abs(moth.hp / moth.maxHP - 0.54) < 1e-8);
  const saved = cast(87),
    perfect = cast(87);
  saved.hp = 1;
  const before = perfect.units[0].hp;
  for (const b of [saved, perfect]) for (let i = 0; i < 181; i++) b.chronosSkills(1 / 60);
  assert.equal(saved.hp, saved.maxHP);
  assert.equal(perfect.spellHits, 1);
  assert.ok(Math.abs(before - perfect.units[0].hp - 2 * (before - saved.units[0].hp)) < 1e-7);
});
test('all four weapons change volley effects at the specified interval, without paid-only stats', () => {
  function shoot(weapon, n, extra = {}) {
    const b = arena({ weapon });
    Object.assign(b, { volley: n - 1, ...extra });
    b.shoot();
    return b;
  }
  const wind = shoot(92, 3, { moving: 0.1 });
  assert.equal(wind.shots[0].gale, true);
  assert.equal(wind.eagle, 1);
  assert.equal(shoot(92, 2, { moving: 0.1 }).eagle, 0);
  assert.ok(Math.abs(shoot(93, 4).shots[0].d - shoot(93, 1).shots[0].d * 3) < 1e-10);
  assert.equal(shoot(93, 1, { counter: 1 }).shots[0].d, shoot(93, 4, { counter: 1 }).shots[0].d);
  assert.equal(shoot(94, 3).mage, 1);
  assert.ok(shoot(94, 3, { hp: 10 }).hp > 10);
  assert.equal(shoot(95, 5, { skill: 2 }).skill, 1);
  assert.equal(shoot(95, 5).light, 20);
  assert.equal(arena({ relic: 90 }).eagle, 8);
  const clock = arena({ relic: 93 });
  clock.skillCast();
  assert.equal(clock.light, 30);
  assert.equal(clock.plates, 2);
});
