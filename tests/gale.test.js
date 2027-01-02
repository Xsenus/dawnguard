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
test('wind boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 10700; n <= 11000; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions27');
    assert.equal(b.level.bossSprite, 12 + (n - 10700) / 100);
    assert.equal(W.relics[b.level.chapter][2], 112 + (n - 10700) / 100);
    const hits = b.threats;
    patterns.add(JSON.stringify(hits.map((a) => [a.x, a.life, a.radius])));
    const lanes = Array.from({ length: 47 }, (_, i) => (i - 22) * 0.04);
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
test('the 1.26 finale save continues, old battles retain the old equipment pool and no wind', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(10600).fill(3),
    hero: 99,
    weapon: 107,
    relic: 105,
    engraving: 46,
  });
  assert.equal(state.next, 10601);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(10600, s, randomUUID());
  assert.equal(run.v, 30);
  const old = Replay.restore({ ...run, v: 24 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 107);
  old.startDrill();
  old.skill = 0;
  old.skillCast();
  old.resolveThreats(0.1);
  assert.equal(old.nextGust, Infinity);
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 111);
  assert.throws(() => Replay.restore({ ...run, n: 10601, v: 24 }, s, undefined, ['map']));
  for (const part of [{ hero: 100 }, { weapon: 108 }, { relic: 106 }, { engraving: 47 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 24 }, variant));
  }
  const early = W.read({ ...s, hero: 103, weapon: 111, engraving: 48 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(10549).fill(1) })), true);
});

test('wind time accumulates across dodges, expires, alternates and only pays once', () => {
  const b = arena({ relic: 107 });
  assert.equal(new Battle(27, W.fresh()).nextGust, Infinity);
  assert.equal(new Battle(28, W.fresh()).nextGust, 8);
  b.time = 8;
  const follow = (n, inside = true) => {
    for (let i = 0; i < n; i++) {
      b.x = inside ? (i === 0 && !b.gustLife ? b.gustDir * 0.66 : b.gustX) : 0.98;
      b.followWind(1 / 60);
    }
  };
  follow(36);
  follow(24, false);
  follow(35);
  assert.equal(b.gusts, 0);
  follow(1);
  assert.deepEqual([b.gusts, b.tailwind, b.plates, b.nextGust, b.gustLife], [1, 5, 4, 24, 0]);
  const d = b.gustDir;
  b.time = 24;
  follow(180, false);
  assert.equal(b.gustDir, -d);
  assert.deepEqual([b.gusts, b.gustLife, b.plates], [1, 0, 4]);
});
test('sail and squall each have their own timing, relics work without paid gear', () => {
  for (const [engraving, n, seconds] of [
    [47, 42, 5],
    [48, 72, 8],
  ]) {
    const b = arena({ engraving, relic: 108 });
    b.hp = 1;
    for (let i = 0; i < n; i++) {
      b.x = i === 0 ? b.gustDir * 0.66 : b.gustX;
      b.followWind(1 / 60);
    }
    assert.deepEqual([b.gusts, b.mage, b.tailwind], [1, 4, seconds]);
    assert.ok(b.hp > 1);
  }
  const w = arena({ relic: 109 });
  w.skillCast();
  assert.equal(w.tailwind, 5);
  const r = arena({ relic: 106 });
  assert.deepEqual([r.eagle, r.cells], [7, 2]);
});
test('captain crosses the deck, smith holds the forge, moon sweeps and roar charges', () => {
  const cast = (hero) => {
    const b = arena({ hero });
    b.skillCast();
    return b;
  };
  const l = cast(100);
  l.x = -0.45;
  l.galeSkills(1);
  assert.equal(l.rainCount, 8);
  l.galeSkills(1);
  assert.equal(l.rainCount, 8);
  const d = cast(101);
  d.galeSkills(2);
  d.x = 0.8;
  d.galeSkills(2);
  assert.equal(d.plates, 2);
  const e = cast(102);
  e.units[0].x = -0.58;
  e.units[1].x = -0.58;
  e.units[1].boss = true;
  e.galeSkills(1);
  assert.equal(e.units[0].freeze, 1);
  assert.equal(e.units[1].freeze, 0);
  const a = cast(103),
    u = a.units[0],
    hp = u.hp;
  for (let i = 0; i < 6; i++) a.galeSkills(1);
  assert.ok(Math.abs((hp - u.hp) / a.power() - 12) < 1e-6);
  assert.equal(a.sigilBonus, 5);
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

  assert.ok(
    Math.abs(shoot(108, 2, { x: 0.6, lastBoard: -1 }).max - 3 * shoot(108, 1, { x: 0.6 }).max) < 1e-8,
  );
  assert.equal(shoot(109, 4).b.plates, 1);
  assert.equal(shoot(109, 4, { plates: 3 }).b.plates, 3);
  assert.equal(shoot(110, 3).b.light, 8);
  assert.equal(shoot(110, 3, { tailwind: 2 }).b.light, 16);
  const bow = shoot(111, 2),
    fast = shoot(111, 2, { tailwind: 3 });
  assert.ok(Math.abs(fast.max - 3 * bow.max) < 1e-8);
  assert.ok(Math.abs(bow.b.shot - 1.5 * fast.b.shot) < 1e-8);
});
test('area support respects the old first two tiers and changes on chapter boundaries only', () => {
  const tiers = [
    [4200, 0, 12],
    [4201, 16, 12],
    [5000, 16, 12],
    [5001, 48, 14],
    [5400, 48, 14],
  ];
  for (let n = 5401, j = 0; n <= W.limit; n += 400, j++)
    for (const k of [n, n + 399]) tiers.push([k, 56 + 4 * j, 15 + j]);
  for (const [n, before, targets] of tiers) {
    const b = new Battle(n, W.fresh());
    assert.deepEqual([b.supportBefore, b.supportTargets], [before, targets], 'level ' + n);
  }
});
