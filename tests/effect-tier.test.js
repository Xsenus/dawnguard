'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const World = require('../src/world');
const Battle = require('../src/battle');

test('presentation follows either campaign progress or actual forged power, capped at tier 3', () => {
  for (const [tier, n, power] of [
    [1, 2101, 20],
    [2, 6301, 45],
    [3, 10501, 70],
  ]) {
    assert.equal(World.effectTier(n - 1, 1), tier - 1);
    assert.equal(World.effectTier(n, 1), tier);
    for (const offset of [-1, 0]) {
      const save = World.fresh();
      save.levels[0] = power + offset;
      const battle = new Battle(1, save);
      assert.equal(World.effectTier(battle.level.n, battle.base), tier + offset);
    }
  }
  assert.equal(World.effectTier(World.limit, 6.6), 3);
});

test('warning feedback observes the right threat, including simultaneous lanes', () => {
  const events = [];
  const battle = new Battle(1, World.fresh(), (name, x) => {
    if (name === 'warn') events.push([x, battle.threats.at(-1)]);
  });
  const archer = { type: 2 };
  battle.warn(-1, 0.3, 0.8, 1, archer);
  battle.warn(0.45, 0.2, 1.1, 1, null);
  assert.deepEqual(events, [
    [-1, battle.threats[0]],
    [0.45, battle.threats[1]],
  ]);
  assert.equal(events[0][1].source, archer);
  assert.equal(events[0][1].x, -0.86);
  assert.equal(events[1][1].radius, 0.2);
});
