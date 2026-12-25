'use strict';
// Exercise real input recording in all four new regions, with only gear available at level 4601.
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const W = require('../src/world');
const Replay = require('../src/replay');
const { simulate } = require('./balance');
const s = W.read({ ...W.fresh(), stars: Array(4600).fill(1), levels: W.upgrades.map((u) => u[3]) });
let parries = 0,
  interrupts = 0,
  crystals = 0,
  shots = 0,
  walls = 0;
for (let n = 4601; n <= W.limit; n++) {
  const i = Math.floor((n - 4601) / 100);
  Object.assign(s, {
    hero: 40 + i,
    weapon: 48 + i,
    heart: i + 1,
    banner: 1 + (i % 3),
    engraving: i % 2 ? 18 : 17,
  });
  assert.ok(W.ranked(s));
  const run = Replay.create(n, s, randomUUID());
  const copy = W.read(s);
  const battle = simulate(n, s, true, 1 / 60, (b, cast) => {
    const lane = b.units.some((u) => u.hp > 0 && u.y > 0.36 && Math.abs(u.x - b.x) <= b.dawnWidth);
    const danger = b.threats.some((a) => a.life < 0.34 && Math.abs(a.x - b.x) <= a.radius);
    if (b.crystal && !b.threats.some((a) => a.life < 0.6)) b.move(b.crystal.x);
    // Bank a shot in the closing wave. Aim when the boss telegraphs a strike.
    const duel = b.boss?.hp > 0;
    if (duel && b.canDawn()) b.move(b.boss.x);
    const interrupt = duel && b.interruptWindow() && Math.abs(b.x - b.boss.x) <= b.dawnWidth;
    Replay.step(
      b,
      run,
      cast && b.skill === 0 && (!duel || !b.canDawn()),
      danger,
      duel ? interrupt : lane && b.time < b.level.seconds * 0.5,
    );
  });
  assert.equal(battle.status, 'won', 'Level ' + n);
  const restored = Replay.restore(run, copy);
  assert.equal(battle.interrupts, restored.interrupts);
  assert.equal(restored.parries, battle.parries);
  parries += battle.parries;
  interrupts += battle.interrupts;
  assert.equal(battle.dawns, restored.dawns);
  assert.equal(battle.gems, restored.gems);
  assert.ok(battle.gems > 0);
  crystals += battle.gems;
  assert.deepEqual(battle.finish(s), restored.finish(copy));
  assert.deepEqual(s, copy);
  shots += battle.dawns;
  walls += battle.walls;
  if (n % 100 === 0)
    console.log(
      n,
      W.heroes[s.hero][0],
      'completed',
      shots,
      'shots,',
      walls,
      'walls and',
      crystals,
      'crystals and',
      parries,
      'parries',
      interrupts,
      'interrupts so far',
    );
}
assert.ok(parries > 0 && shots > 0 && walls > 0 && interrupts > 0);
