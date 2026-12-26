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
test('ember boss telegraphs leave space and time to reach it before every impact', () => {
  const patterns = new Set();
  for (let n = 8700; n <= 9000; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.equal(b.level.region[2], 'regions22');
    assert.equal(b.level.bossSprite, 12 + (n - 8700) / 100);
    assert.equal(W.relics[b.level.chapter][2], 92 + (n - 8700) / 100);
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
test('the 1.21 finale save continues, old battles retain the old equipment pool and no drum gates', () => {
  const state = W.read({
    ...W.fresh(),
    stars: Array(8600).fill(3),
    hero: 79,
    weapon: 87,
    relic: 85,
    engraving: 36,
  });
  assert.equal(state.next, 8601);
  assert.ok(W.ranked(state));
  const s = W.fresh(),
    run = Replay.create(8600, s, randomUUID());
  assert.equal(run.v, 20);
  const old = Replay.restore({ ...run, v: 19 }, s, undefined, ['map']);
  assert.equal(old.startWeapon, 87);
  assert.ok(!old.choices.some((g) => g.drum));
  assert.equal(Replay.restore(run, s, undefined, ['map']).startWeapon, 91);
  assert.throws(() => Replay.restore({ ...run, n: 8601, v: 19 }, s, undefined, ['map']));
  for (const part of [{ hero: 80 }, { weapon: 88 }, { relic: 86 }, { engraving: 37 }]) {
    const variant = { ...state, ...part };
    assert.throws(() => Replay.restore({ ...Replay.create(50, variant, randomUUID()), v: 19 }, variant));
  }
  const early = W.read({ ...s, hero: 83, weapon: 91, engraving: 38 }, ['guild']);
  assert.equal(W.ranked(early), false);
  assert.equal(W.ranked(W.read({ ...early, stars: Array(8549).fill(1) })), true);
});

test('drums only use empty gates, give one reward and respect both margins of the timing window', () => {
  for (const n of [14, 15, 36, 9000]) {
    const gates = new Battle(n, W.fresh()).choices.filter((g) => g.drum);
    assert.equal(gates.length > 0, n >= 15);
    assert.ok(gates.every((g) => !g.paired && !g.pact && !g.tidal && !g.perch && !g.thread));
  }
  for (const [engraving, window] of [
    [37, 0.4],
    [38, 0.2],
  ]) {
    for (const delta of [-window - 0.01, -window, 0, window, window + 0.01]) {
      const b = arena({ engraving, relic: 88 });
      b.drumLife = 1 + delta;
      assert.ok(b.beatDrum());
      assert.equal(b.beatDrum(), false);
      const perfect = Number(Math.abs(delta) <= window);
      assert.equal(b.perfectBeats, perfect);
      assert.equal(b.beats, 1);
      assert.equal(b.rainCount, 12);
      assert.equal(b.mage, 7 * perfect);
      assert.equal(b.shield, 2 * perfect);
      assert.equal(b.plates, engraving === 38 ? perfect : 0);
      assert.equal(b.light, b.plates * 25);
    }
  }
  const b = arena({ relic: 87 });
  b.hp = b.maxHP * 0.5;
  b.drumLife = 0.015;
  b.tick(1 / 60);
  assert.equal(b.beatDrum(), false);
  b.drumLife = 1.6;
  b.beatDrum();
  assert.ok(Math.abs(b.hp / b.maxHP - 0.62) < 1e-8);
  b.drumLife = 1;
  b.boss = {};
  assert.equal(b.beatDrum(), false);
});

test('server restores an unfinished beat, verifies the input and rejects double hits or pre-release commands', () => {
  const s = W.read({ ...W.fresh(), stars: Array(14).fill(1), engraving: 37 });
  const run = Replay.create(15, s, randomUUID()),
    b = new Battle(15, s);
  for (let i = 0; i < 600 && !b.inTime(); i++) Replay.step(b, run, false);
  assert.ok(b.inTime());
  const restored = Replay.restore(run, s);
  assert.equal(restored.drumLife, b.drumLife);
  Replay.step(b, run, false, false, false, true);
  assert.equal(run.moves.at(-1)[2], 16);
  assert.equal(Replay.restore(run, s).perfectBeats, 1);
  assert.throws(() =>
    Replay.restore({ ...run, moves: [...run.moves, [run.steps, 0, 16]], steps: run.steps + 1 }, s),
  );
  const invalid = Replay.create(1, W.fresh(), randomUUID());
  invalid.steps = 1;
  invalid.moves = [[0, 0, 16]];
  for (const v of [19, 20]) assert.throws(() => Replay.restore({ ...invalid, v }, W.fresh()));
});

test('heroes pull into a grove, alternate shores, split the shadow lane and spend flame charges', () => {
  const cast = (hero) => {
    const b = arena({ hero });
    b.x = -0.55;
    b.hp = b.maxHP * 0.5;
    b.skillCast();
    return b;
  };
  const grove = cast(80);
  grove.units[0].x = -0.1;
  grove.emberSkills(1);
  assert.equal(grove.units[0].freeze, 0.75);
  assert.ok(grove.units[0].x < -0.3);
  assert.equal(grove.units.at(-1).freeze, 0);
  const queen = cast(81);
  queen.x = 0.6;
  queen.emberSkills(1.5);
  queen.emberSkills(1.5);
  assert.equal(queen.mage, 2);
  queen.x = -0.5;
  queen.emberSkills(1.5);
  assert.equal(queen.mage, 4);
  const shadow = cast(82);
  shadow.x = 0.55;
  const hp = shadow.units[0].hp;
  shadow.emberSkills(1);
  assert.ok(shadow.units[0].hp < hp);
  assert.equal(shadow.sigilBonus, 1);
  const phoenix = cast(83);
  phoenix.kills = 18;
  phoenix.emberSkills(2);
  assert.equal(phoenix.emberPower, 3);
  assert.equal(phoenix.plumes(), 0);
  assert.ok(Math.abs(phoenix.hp / phoenix.maxHP - 0.605) < 1e-8);
});

test('ember weapons distinguish movement, health and edge shots', () => {
  const shot = (weapon, volley, x, moving = 0, hp = 1) => {
    const b = arena({ weapon });
    for (const u of b.units) u.x += x; // Hold the accuracy bonus constant.
    b.x = x;
    b.volley = volley - 1;
    b.moving = moving;
    b.hp *= hp;
    b.shoot();
    return b;
  };
  const oak = shot(88, 3, 0);
  assert.equal(oak.rainCount, 16);
  assert.equal(shot(88, 3, 0, 0.1).shots[0].d, oak.shots[0].d * 2);
  assert.equal(shot(89, 4, 0).light, 15);
  const reef = shot(89, 4, 0, 0, 0.5);
  assert.ok(Math.abs(reef.hp / reef.maxHP - 0.56) < 1e-8);
  assert.ok(Math.abs(shot(90, 3, 0.6).shots[0].d / shot(90, 3, 0).shots[0].d - 1.5) < 1e-8);
  const flame = shot(91, 5, 0, 0, 0.3);
  flame.strike(flame.shots[0]);
  assert.ok(flame.units.every((u) => u.burn > 0));
  assert.equal(flame.plates, 1);
  const oakSeed = arena({ relic: 86 });
  assert.equal(oakSeed.guard, 6);
  assert.equal(oakSeed.plates, 2);
  const heart = arena({ relic: 89 });
  heart.skillCast();
  assert.equal(heart.shield, 3);
  assert.equal(heart.rainCount, 48);
});
