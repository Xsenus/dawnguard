'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const World = require('../src/world');
const Battle = require('../src/battle');

test('presentation follows either campaign progress or actual forged power, capped at tier 3', () => {
  for (const [tier, n, power] of [[1, 2101, 20], [2, 6301, 45], [3, 10501, 70]]) {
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
