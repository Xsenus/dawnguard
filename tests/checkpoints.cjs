'use strict';
// Time the entire sequence of 10-second autosaves, excluding HTTP, SQL and worker scheduling.
const assert = require('node:assert/strict');
const W = require('../src/world'),
  Replay = require('../src/replay');
const { simulate } = require('./balance');
const state = W.read({
  ...W.fresh(),
  stars: Array(5399).fill(1),
  levels: W.upgrades.map((u) => u[3]),
  hero: 47,
  weapon: 55,
});
const run = Replay.create(5400, state, 'a0000000-0000-4000-8000-000000000001');
const frames = [];
const client = simulate(5400, state, true, 1 / 60, (b, cast) => {
  Replay.step(b, run, cast && !b.skill);
  if (run.steps % 600 === 0 && b.status === 'battle') frames.push(structuredClone(run));
});
frames.push(run);
assert.equal(client.status, 'won');
const times = [[], []];
for (let round = 0; round < 12; round++) {
  for (const index of [round % 2, 1 - (round % 2)]) {
    const verify = Replay.verifier();
    const t = performance.now();
    for (const frame of frames) {
      const b = index
        ? verify({ player: 'local', state, run: frame, checkpoint: frame !== run })
        : Replay.restore(frame, state);
      if (frame === run)
        for (const k of ['status', 'hp', 'kills', 'escapes', 'coins', 'time', 'dawns', 'parries', 'longest'])
          assert.equal(b[k], client[k]);
      else assert.equal(b.status, 'battle');
    }
    if (round) times[index].push(performance.now() - t);
  }
}
console.log(
  frames.length - 1,
  'checkpoints and settlement, median CPU work in ms, full replay and verified prefix',
  times.map((a) => a.sort((x, y) => x - y)[5]),
);
