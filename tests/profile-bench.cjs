'use strict';
// Compare the database path on a mature profile, with the same current simulation
// worker on both sides. No file I/O, network or payment service in the timed part.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const previous = execFileSync('git', ['show', 'v1.16.0:server/profile.js'], { encoding: 'utf8' });
const loaded = { exports: {} };
require('node:vm').compileFunction(previous, ['module', 'require'])(
  loaded,
  require('node:module').createRequire(require.resolve('../server/profile')),
);
const W = require('../src/world'),
  Replay = require('../src/replay');
const data = W.fresh();
for (let i = 1; i <= 6600; i++) {
  data.stars.push(3);
  data.records[i] = [W.baseScore(i, 3) + 100, 47, 55, 101000, 75 + i];
  if (i > 1) data.expeditions[i] = 2;
}
data.levels = W.upgrades.map((u) => u[3]);
data.weapon = 55;
const samples = [[], []];
async function batch(index) {
  const db = (index ? require('../server/profile') : loaded.exports).openProfiles(':memory:');
  try {
    const player = db.register('Test', 'test', 'x', 'y', data);
    const original = db.profile(player);
    let p = original;
    const run = Replay.create(6600, p.state, randomUUID());
    run.v = 14;
    for (let i = 0; i < 11; i++) {
      const op = {
        type: 'checkpoint',
        ack: true,
        player,
        revision: p.revision,
        id: randomUUID(),
        run: { ...run, steps: 120 + i * 12 },
      };
      const t = performance.now();
      p = await db.apply(player, op);
      if (i > 1) samples[index].push(performance.now() - t);
      const full = db.profile(player);
      assert.deepEqual(full.checkpoint, op.run);
      assert.deepEqual(full.state, original.state);
      assert.equal(p.id, player);
      assert.equal(full.revision, p.revision);
      assert.equal(p.revision, i + 1);
    }
    assert.equal(db.profile(player).modified, p.modified);
  } finally {
    db.close();
  }
}
(async () => {
  for (const index of [0, 1, 1, 0]) await batch(index);
  console.log(
    'Compact checkpoint on mature profile ms, v1.16.0 and current database path',
    samples.map((list) => {
      list.sort((a, b) => a - b);
      return (list[8] + list[9]) / 2;
    }),
  );
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
