'use strict';
// Less frequent decisions, inexact lane targeting and occasional missed casts.
// This is a deterministic stress case, not an estimate of human win rates.
const assert = require('node:assert/strict');
const W = require('../src/world');
const { simulate } = require('./balance');
for (const early of [false, true]) {
  const state = W.read({
    ...W.fresh(),
    stars: Array(11800).fill(1),
    levels: W.upgrades.map((u) => u[3]),
    ...(early ? { weapon: 123, hero: 115, engraving: 54, rune: 6, heart: 4 } : {}),
  });
  let min = 1,
    breaches = 0,
    losses = [],
    steps = 0;
  for (let n = 11801; n <= W.limit; n++) {
    if (!early) state.weapon = W.weapons.findLastIndex((w) => w[1] <= n);
    let target = 0;
    let frames = 0;
    const b = simulate(n, state, true, 1 / 60, (battle, cast) => {
      // The usual route helper proposes a move every four ticks. Act on
      // every fourth proposal, snapping to one of seven positions.
      if (frames % 16 === 0) {
        const offset = Math.round(battle.target * 3);
        target = offset / 3;
        if (cast && Math.floor(frames / 16) % 5 !== 0) battle.skillCast();
      }
      battle.move(target);
      frames++;
      battle.tick(1 / 60);
    });
    assert.equal(b.away, false);
    if (b.status !== 'won') {
      losses.push(n);
      state.stars.push(1);
      state.next = n + 1;
    } else b.finish(state);
    min = Math.min(min, b.hp / b.maxHP);
    breaches = Math.max(breaches, b.escapes);
    steps++;
  }
  console.log(early ? 'Arsenal' : 'Campaign', {
    steps,
    min,
    breaches,
    losses: losses.length,
    first: losses.slice(0, 10),
  });
  assert.deepEqual(losses, []);
}
