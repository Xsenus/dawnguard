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
test('sky boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 12300; n <= 12600; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions31');
    assert.equal(b.level.bossSprite, 12 + (n - 12300) / 100);
    assert.equal(W.relics[b.level.chapter][2], 128 + (n - 12300) / 100);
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
        assert.ok(gap >= 0.26 - 1e-8, 'pinched corridor on ' + n);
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

test('v28 keeps old gear, continuation and controls without airships', () => {
  const s = W.read({
    ...W.fresh(),
    stars: Array(12200).fill(3),
    hero: 115,
    weapon: 123,
    engraving: 54,
    relic: 121,
  });
  assert.equal(s.next, 12201);
  const guest = W.fresh(),
    run = Replay.create(12200, guest, randomUUID());
  const prev = Replay.restore({ ...run, v: 28 }, guest, undefined, ['map']);
  assert.equal(prev.startWeapon, 123);
  assert.equal(prev.nextFlight, Infinity);
  assert.equal(Replay.restore(run, guest, undefined, ['map']).startWeapon, 127);
  assert.throws(() => Replay.restore({ ...run, v: 28, n: 12201 }, guest, undefined, ['map']));
  for (const part of [{ hero: 116 }, { weapon: 124 }, { relic: 122 }, { engraving: 55 }]) {
    const kit = { ...s, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, kit, randomUUID()), v: 28 }, kit));
  }
  assert.equal(new Battle(39, s).nextFlight, Infinity);
  assert.equal(new Battle(40, s).nextFlight, 14);
});

test('flight resolves exactly once, sweeps in both directions and keeps armor and damage exclusive', () => {
  const b = arena({ engraving: 55, relic: 124 });
  b.skill = 5;
  b.flight(1 / 60);
  assert.equal(b.airRadius, 0.5);
  assert.equal(b.airX, 0.86);
  b.flight(2);
  assert.ok(Math.abs(b.airX) < 1e-8);
  b.units[3].x = 0.6;
  assert.ok(b.bombard());
  assert.equal(b.airHits, 3);
  assert.equal(b.units[3].hp, 50000);
  assert.ok(b.units[0].hp < 50000);
  assert.equal(b.skill, 2);
  assert.equal(b.plates, 0);
  assert.equal(b.orbitShots, 5);
  assert.equal(b.bombard(), false);
  b.flight(1 / 60);
  assert.equal(b.airX, -0.86);
  for (let i = 0; i < 240; i++) b.flight(1 / 60);
  assert.equal(b.bombard(), false);
  assert.deepEqual([b.plates, b.airShots, b.cargo], [3, 1, 1]);
  const load = arena({ engraving: 56, relic: 123 });
  load.hp = load.maxHP / 2;
  load.flight(0.1);
  load.flight(4);
  assert.equal(load.plates, 9);
  assert.ok(Math.abs(load.hp / load.maxHP - 0.55) < 1e-7);
  const last = arena({ engraving: 56, relic: 125 });
  const { rainCount, shield, eagle } = last;
  last.flight(0.1);
  last.bombard();
  assert.deepEqual([last.rainCount, last.shield, last.eagle], [rainCount + 24, shield + 4, eagle + 6]);
});
test('resume in flight, reject premature, duplicate, or pre-v29 air commands', () => {
  const s = W.read({ ...W.fresh(), stars: Array(40).fill(3) });
  const run = Replay.create(40, s, randomUUID());
  const b = Replay.restore(run, s);
  for (let i = 0; i < 920; i++) Replay.step(b, run, false);
  assert.equal(b.canBombard(), true);
  assert.equal(Replay.restore(run, s).airX, b.airX);
  Replay.step(b, run, false, false, false, false, true);
  assert.equal(run.moves.at(-1)[2], 32);
  assert.equal(Replay.restore(run, s).airShots, 1);
  assert.throws(() => Replay.restore({ ...run, v: 28 }, s));
  assert.throws(() => Replay.restore({ ...run, steps: 1, moves: [[0, 0, 32]] }, s));
  assert.throws(() =>
    Replay.restore({ ...run, steps: run.steps + 1, moves: [...run.moves, [run.steps, 0, 32]] }, s),
  );
});
test('hero abilities use flank, anchor distance, crowd density and the star path', () => {
  const skill = (hero) => {
    const b = arena({ hero });
    b.x = -0.5;
    b.skillCast();
    return b;
  };
  const tess = skill(116);
  tess.x = 0.55;
  tess.skySkills(1);
  tess.skySkills(1);
  assert.equal(tess.sigilBonus, 1);
  const malik = skill(117);
  malik.x = 0.5;
  malik.skySkills(2);
  assert.equal(malik.plates, 3);
  const viola = skill(118);
  viola.x = 0;
  viola.skySkills(1);
  assert.equal(viola.sigilBonus, 0);
  viola.units.push({ ...viola.units[0] }, { ...viola.units[1] });
  viola.skySkills(1);
  assert.equal(viola.sigilBonus, 1);
  const star = skill(119);
  const start = star.rainCount;
  for (let j = 0; j < 6; j++) {
    star.x = -star.orbitX();
    star.skySkills(1);
  }
  assert.deepEqual([star.sigilBonus, star.rainCount], [6, start + 24]);
});
test('sky weapons reward edges, anchoring, movement and the five orbit charges', () => {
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

  assert.equal(shoot(124, 2, { x: 0.7 }).b.rainCount - shoot(124, 2).b.rainCount, 4);
  assert.equal(shoot(125, 3, { plates: 7 }).b.plates, 8);
  assert.equal(shoot(125, 3, { moving: 0.1 }).b.plates, 0);
  assert.equal(shoot(126, 4, { skill: 3, moving: 0.1 }).b.skill, 2);
  const boost = shoot(127, 3, { orbitShots: 5 });
  assert.equal(boost.b.orbitShots, 4);
  assert.ok(Math.abs(boost.max - 5 * shoot(127, 1).max) < 1e-7);
});
