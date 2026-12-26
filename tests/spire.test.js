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
test('spire boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 8300; n <= 8600; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions21');
    assert.equal(b.level.bossSprite, 12 + (n - 8300) / 100);
    assert.equal(W.relics[b.level.chapter][2], 88 + (n - 8300) / 100);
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
test('the 1.20 finale save continues, old battles retain the old equipment pool and no pact gates', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(8200).fill(3),
    hero: 75,
    weapon: 83,
    relic: 81,
    engraving: 34,
  });
  assert.equal(state.next, 8201);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(8200, s, randomUUID());
  assert.equal(run.v, 21);
  const old = Replay.restore({ ...run, v: 18 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 83);
  assert.ok(!old.choices.some((g) => g.pact));
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 87);
  assert.throws(() => Replay.restore({ ...run, n: 8201, v: 18 }, s, undefined, ['map']));
  for (const part of [{ hero: 76 }, { weapon: 84 }, { relic: 82 }, { engraving: 35 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 18 }, variant));
  }
  const early = W.read({ ...s, hero: 79, weapon: 87, engraving: 36 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(8149).fill(1) })), true);
});

test('seals reward exactly one uninterrupted hold, with a neutral strip and a hard timeout', () => {
  assert.ok(!new Battle(12, W.fresh()).choices.some((g) => g.pact));
  for (const n of [13, 36, 8600]) {
    const gates = new Battle(n, W.fresh()).choices.filter((g) => g.pact);
    assert.ok(gates.length && gates.every((g) => !g.paired && !g.thread && !g.tidal && !g.perch));
  }
  const b = arena({ engraving: 36, relic: 83 });
  b.gateIndex = 4;
  b.time = b.choices[4].t + 0.751 / b.gateSpeed;
  b.activateGate();
  const arrows = b.rainCount,
    eagles = b.eagle;
  b.skill = 5;
  b.x = -0.5;
  b.holdSeal(0.3);
  b.x = 0.6;
  b.holdSeal(0.2);
  b.x = 0;
  b.holdSeal(0.1);
  b.x = -0.6;
  b.holdSeal(0.3);
  assert.equal(b.assaults + b.refuges, 0);
  b.holdSeal(0.1);
  assert.equal(b.pact, null);
  assert.equal(b.assaults, 1);
  assert.equal(b.rainCount - arrows, 30);
  assert.equal(b.eagle - eagles, 5);
  assert.equal(b.plates, 1);
  assert.equal(b.skill, 3);
  const a = arena({ engraving: 35, relic: 84 });
  const pact = () => ({ side: 0, held: 0, life: 1.75 });
  a.hp = 35;
  a.pact = pact();
  a.x = 0;
  a.holdSeal(1.7);
  a.x = 0.4;
  a.holdSeal(0.2);
  assert.equal(a.refuges, 0);
  assert.equal(a.pact, null);
  a.pact = pact();
  a.holdSeal(0.2);
  assert.equal(a.hp, 55);
  assert.equal(a.shield, 4);
  assert.equal(a.refuges, 1);
  a.pact = pact();
  a.boss = {};
  a.holdSeal(0.4);
  assert.equal(a.refuges, 1);
});
test('tailwind, hammer, ice trails and charged lightning respond to movement and volleys', () => {
  const cast = (hero) => {
    const b = arena({ hero });
    b.skillCast();
    return b;
  };
  const wind = cast(76);
  wind.x = 0.55;
  wind.spireSkills(1);
  assert.equal(wind.sigilBonus, 1);
  assert.ok(wind.units.every((u) => u.y < 0.7));
  wind.spireSkills(1);
  assert.equal(wind.sigilBonus, 1);
  const fire = cast(77);
  fire.volley = 2;
  fire.spireSkills(2);
  assert.equal(fire.plates, 0);
  fire.volley = 5;
  fire.spireSkills(2);
  assert.equal(fire.plates, 1);
  const ice = cast(78);
  for (const x of [0, 0.5, -0.5, 0.1]) {
    ice.x = x;
    ice.spireSkills(1);
  }
  assert.deepEqual(ice.spikes, [0.5, -0.5, 0.1]);
  assert.ok(ice.units.every((u) => u.freeze > 0));
  const storm = cast(79);
  const hp = storm.units[0].hp;
  storm.spireSkills(1);
  assert.equal(storm.units[0].hp, hp);
  storm.moving = 0.12;
  storm.spireSkills(0.01);
  assert.ok(Math.abs(hp - storm.units[0].hp - storm.power() * 3) < 1e-6);
  storm.spireSkills(0.2);
  assert.equal(storm.spellHits, 1);
  storm.moving = 0;
  storm.spellLife = 0.5;
  storm.spireSkills(0.5);
  assert.equal(storm.spellHits, 2);
});
test('the four new weapons and storm relics have distinct volley effects', () => {
  const a = arena({ weapon: 84, relic: 82 });
  assert.equal(a.eagle, 8);
  assert.equal(a.light, 30);
  a.volley = 2;
  a.shoot();
  assert.equal(a.rainCount, 12);
  const b = arena({ weapon: 85 });
  b.volley = 3;
  b.shoot();
  b.strike(b.shots[0]);
  assert.equal(b.plates, 1);
  assert.ok(b.units.every((u) => u.burn > 0));
  const c = arena({ weapon: 86 });
  c.volley = 2;
  c.shoot();
  c.strike(c.shots[0]);
  assert.equal(c.light, 10);
  assert.ok(c.units.every((u) => u.freeze > 0));
  const d = arena({ weapon: 87, relic: 85 });
  d.cells = 0;
  d.volley = 4;
  d.shoot();
  assert.equal(d.cells, 1);
  d.skillCast();
  assert.equal(d.rainCount, 40);
  assert.equal(d.light, 20);
});
