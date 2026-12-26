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
test('prism boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 10300; n <= 10600; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions26');
    assert.equal(b.level.bossSprite, 12 + (n - 10300) / 100);
    assert.equal(W.relics[b.level.chapter][2], 108 + (n - 10300) / 100);
    const hits = b.threats;
    patterns.add(JSON.stringify(hits.map((a) => [a.x, a.life, a.radius])));
    const lanes = Array.from({ length: 45 }, (_, i) => (i - 22) * 0.04);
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
test('the 1.25 finale save continues, old battles retain the old equipment pool and no facets', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(10200).fill(3),
    hero: 95,
    weapon: 103,
    relic: 101,
    engraving: 44,
  });
  assert.equal(state.next, 10201);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(10200, s, randomUUID());
  assert.equal(run.v, 27);
  const old = Replay.restore({ ...run, v: 23 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 103);
  old.startDrill();
  old.skill = 0;
  old.skillCast();
  old.resolveThreats(0.1);
  assert.equal(old.facetLife, 0);
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 107);
  assert.throws(() => Replay.restore({ ...run, n: 10201, v: 23 }, s, undefined, ['map']));
  for (const part of [{ hero: 96 }, { weapon: 104 }, { relic: 102 }, { engraving: 45 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 23 }, variant));
  }
  const early = W.read({ ...s, hero: 99, weapon: 107, engraving: 46 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(10149).fill(1) })), true);
});

test('each lane pays once, the third lane triggers a single pulse and skills reset the mask', () => {
  for (const order of [
    [0, 1, -1],
    [-1, 0, 1],
    [1, -1, 0],
  ]) {
    const b = arena({ engraving: 46, relic: 103 });
    b.skillCast();
    for (const lane of order) {
      b.x = lane * 0.64;
      b.collectFacets(1 / 60);
      b.collectFacets(1 / 60);
    }
    assert.deepEqual(
      [b.collectedFacets, b.spectra, b.facetCount(), b.eagle, b.cells, b.plates, b.light, b.rainCount],
      [3, 1, 3, 3, 3, 2, 20, 30],
    );
    b.skill = 0;
    b.skillCast();
    assert.equal(b.facetMask, 0);
    b.collectFacets(4.1);
    assert.equal(b.collectedFacets, 3);
  }
  const b = arena({ engraving: 45 });
  b.skillCast();
  assert.equal(b.facetLife, 6);
  const old = new Battle(25, W.fresh());
  old.skill = 0;
  old.skillCast();
  assert.equal(old.facetLife, 0);
});
test('a new cast cannot corrupt Rubina’s existing cut crystal targets', () => {
  const b = arena({ hero: 90 });
  b.skillCast();
  b.collectFacets(0.1);
  for (let i = 0; i < 360; i++) b.carillonSkills(1 / 60);
  assert.ok(b.facets instanceof Float64Array);
  assert.equal(b.collectedFacets, 1);
});
test('spring movement, double shadow, consecutive prey and delayed detonation', () => {
  const cast = (hero) => {
    const b = arena({ hero });
    b.skillCast();
    return b;
  };
  const n = cast(96);
  n.hp = 10;
  n.x = 0.6;
  n.glassSkills(2);
  assert.ok(n.hp > 10);
  const l = cast(97),
    u = l.units[0],
    hp = u.hp;
  l.glassSkills(1);
  assert.ok(Math.abs((hp - u.hp) / l.power() - 4) < 1e-6);
  const r = cast(98);
  r.units[0].hp = 1e7;
  for (let i = 0; i < 3; i++) r.glassSkills(1);
  assert.equal(r.rainCount, 36);
  const k = cast(99),
    v = k.units[0],
    start = v.hp;
  k.glassSkills(2);
  k.glassSkills(2);
  assert.equal(v.hp, start);
  k.glassSkills(2);
  assert.ok(Math.abs((start - v.hp) / k.power() - 15) < 1e-6);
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

  assert.equal(shoot(104, 3).b.light, 6);
  assert.ok(Math.abs(shoot(105, 2, { x: 0.6 }).max - 3 * shoot(105, 1, { x: 0.6 }).max) < 1e-8);
  assert.equal(shoot(106, 4, { facetMask: 7 }).b.rainCount, 24);
  assert.ok(Math.abs(shoot(107, 3, { facetMask: 7 }).max - 3.5 * shoot(107, 1).max) < 1e-8);
  const b = arena({ relic: 102 });
  assert.deepEqual([b.mage, b.plates], [6, 3]);
  const w = arena({ relic: 105 });
  w.skillCast();
  assert.deepEqual([w.shield, w.light], [3, 40]);
});
