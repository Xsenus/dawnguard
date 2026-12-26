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
test('carillon boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 9500; n <= 9800; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions24');
    assert.equal(b.level.bossSprite, 12 + (n - 9500) / 100);
    assert.equal(W.relics[b.level.chapter][2], 100 + (n - 9500) / 100);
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
test('the 1.23 finale save continues, old battles retain the old equipment pool and no bells', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(9400).fill(3),
    hero: 87,
    weapon: 95,
    relic: 93,
    engraving: 40,
  });
  assert.equal(state.next, 9401);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(9400, s, randomUUID());
  assert.equal(run.v, 28);
  const old = Replay.restore({ ...run, v: 21 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 95);
  old.startDrill();
  old.cells = 3;
  assert.equal(old.raiseWall(), true);
  old.resolveThreats(0.1);
  assert.equal(old.chimeLife, 0);
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 99);
  assert.throws(() => Replay.restore({ ...run, n: 9401, v: 21 }, s, undefined, ['map']));
  for (const part of [{ hero: 88 }, { weapon: 96 }, { relic: 94 }, { engraving: 41 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 21 }, variant));
  }
  const early = W.read({ ...s, hero: 91, weapon: 99, engraving: 42 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(9349).fill(1) })), true);
});
test('one heal per wall, opposite bell completes a pair, expiration and reactivation reset both sides', () => {
  for (const side of [-1, 1]) {
    const b = arena({ engraving: 42, relic: 96 });
    b.hp = b.maxHP * 0.5;
    b.cells = 3;
    b.skill = 7;
    assert.ok(b.raiseWall());
    b.x = 0.61 * side;
    for (let i = 0; i < 60; i++) b.ringBells(1 / 60);
    assert.equal(b.chimes, 1);
    assert.ok(Math.abs(b.hp - b.maxHP * 0.58) < 1e-8);
    assert.equal(b.peals, 0);
    b.x *= -1;
    b.ringBells(1 / 60);
    assert.deepEqual(
      [b.peals, b.eagle, b.cells, b.skill, b.plates, b.light, b.rainCount],
      [1, 2, 1, 4, 4, 30, 24],
    );
    b.cells = 3;
    b.raiseWall();
    b.x = 0;
    b.ringBells(2.5);
    b.x = 0.61;
    b.ringBells(1 / 60);
    assert.equal(b.chimes, 1);
  }
  const c = arena({ engraving: 41, relic: 95 });
  c.cells = 3;
  c.raiseWall();
  c.hp = c.maxHP * 0.5;
  c.x = 0.6;
  c.ringBells(3);
  assert.ok(Math.abs(c.hp - c.maxHP * 0.7) < 1e-8);
  const early = new Battle(19, W.fresh());
  early.cells = 3;
  early.raiseWall();
  assert.equal(early.chimeLife, 0);
});
test('hive placement, attracting frozen enemies, four stacked shards and alternating broadsides', () => {
  function cast(hero) {
    const b = arena({ hero });
    b.skillCast();
    return b;
  }
  const a = cast(88);
  const hp = a.units[0].hp;
  a.carillonSkills(1);
  const after = a.units[0].hp;
  a.x = 0.7;
  a.carillonSkills(1);
  assert.equal(a.mage, 1);
  assert.ok(Math.abs(2 * (hp - after) - (after - a.units[0].hp)) < 1e-7);
  const u = cast(89);
  u.units[1].freeze = 0.1;
  u.carillonSkills(2);
  assert.equal(u.units[0].freeze, 1);
  assert.ok(u.units[1].x < 0.04 && u.units[1].hp < u.units[0].hp);
  const r = cast(90);
  const base = r.units[0].hp;
  for (let i = 0; i < 3; i++) r.carillonSkills(1.5);
  assert.equal(r.units[0].hp, base);
  r.carillonSkills(1.5);
  assert.ok(Math.abs(base - r.units[0].hp - r.power() * 3.2 * 4) < 1e-6);
  const s = cast(91);
  s.x = 0.4;
  s.carillonSkills(1);
  s.x = -0.4;
  s.carillonSkills(1);
  assert.equal(s.sigilBonus, 1);
  for (let i = 0; i < 240; i++) s.carillonSkills(1 / 60);
  assert.equal(s.spellHits, 6);
});
test('new weapon effects and relics have distinct triggers', () => {
  function shoot(weapon, n, extra = {}) {
    const b = arena({ weapon });
    Object.assign(b, { volley: n - 1, ...extra });
    b.shoot();
    return b;
  }
  assert.equal(shoot(96, 4, { shield: 1 }).mage, 2);
  assert.equal(shoot(96, 4).mage, 1);
  const ice = shoot(97, 3),
    p = ice.shots[0];
  assert.ok(p.honey);
  ice.strike(p);
  assert.equal(p.u.freeze, 1);
  const axe = shoot(98, 5);
  assert.ok(Math.abs(axe.shots[0].d - 3 * shoot(98, 1).shots[0].d) < 1e-8);
  assert.equal(shoot(99, 4).light, 15);
  assert.equal(shoot(99, 4, { skill: 3, light: 100 }).skill, 1);
  assert.equal(arena({ relic: 94 }).mage, 8);
  const s = arena({ relic: 97 });
  s.skillCast();
  assert.equal(s.eagle, 3);
  assert.equal(s.cells, 1);
});
