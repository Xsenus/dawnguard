'use strict';
// Each starter gets the same free forge budget and relic from the preceding boss.
const assert = require('node:assert/strict');
const W = require('../src/world');
const { simulate } = require('./balance');
for (let n = 12300; n <= W.limit; n += 100) {
  for (let weapon = 0; weapon < W.weapons.length; weapon++) {
    const s = {
      ...W.fresh(),
      next: n,
      stars: Array(n - 1).fill(3),
      weapon,
      levels: W.upgrades.map((u) => u[3]),
      relic: n / 100 - 2,
    };
    const b = simulate(n, W.read(s), true, 1 / 60);
    assert.equal(b.status, 'won', n + ' — ' + W.weapons[weapon][0]);
  }
  console.log(n, W.weapons.length, 'winning starting weapons');
}
// Test every hero with no rune, engraving, wall, or relic. Match the four new heroes to their weapons.
for (let n = 12300; n <= W.limit; n += 100) {
  for (let hero = 0; hero < W.heroes.length; hero++) {
    const s = W.read({
      ...W.fresh(),
      stars: Array(n - 1).fill(3),
      hero,
      weapon: hero < 116 ? 127 : hero + 8,
      levels: W.upgrades.map((u) => u[3]),
    });
    assert.equal(simulate(n, s, true, 1 / 60).status, 'won', n + ' — ' + W.heroes[hero][0]);
  }
  console.log(n, W.heroes.length, 'winning heroes');
}
