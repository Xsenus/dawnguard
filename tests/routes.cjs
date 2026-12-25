'use strict';
// Each paid shortcut must also be winnable with no inherited gold or boosters.
const W = require('../src/world'),
  { simulate } = require('./balance');
const assert = require('node:assert/strict');
const s = W.fresh(),
  lost = [];
for (let n = 1; n <= W.limit; n++) {
  const b = simulate(n, s, true, 1 / 60);
  if (b.status !== 'won') {
    lost.push(n);
    continue;
  }
  const result = b.finish(s);
  if (n > 1) {
    assert.equal(result.away, true);
    assert.equal(s.next, 1);
    assert.equal(s.stars.length, 0);
    assert.equal(s.expeditions[n], result.stars);
    assert.equal(s.gold, 0);
  } else Object.assign(s, W.fresh());
}
assert.deepEqual(lost, []);
console.log('All ' + W.limit + ' direct entries cleared without any permanent upgrades.');
// Early Arsenal ownership. No bonus currency or expedition rewards.
const equipped = {
  ...W.fresh(),
  weapon: W.weapons.length - 1,
  rune: W.runes.length - 1,
  engraving: 16,
  heart: 4,
  hero: 39,
};
const { spend } = require('./balance');
for (let n = 1; n <= W.limit; n++) {
  spend(equipped);
  const b = simulate(n, equipped, true, 1 / 60);
  assert.equal(b.status, 'won', 'Arsenal route level ' + n);
  assert.equal(b.finish(equipped).first, true);
}
assert.equal(equipped.stars.length, W.limit);
console.log(
  'Full Arsenal route cleared with Sairen, Constellation Bow, Discharge, Anticipation and Life from level 1.',
);
