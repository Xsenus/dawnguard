'use strict';
// Verify the exact client log and server reconstruction over the full campaign.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { simulate, spend } = require('./balance');
const World = require('../src/world');
const Replay = require('../src/replay');
const s = World.fresh();
let maxSize = 0;
for (let n = 1; n <= World.limit; n++) {
  spend(s);
  s.weapon = World.weapons.findLastIndex((w) => w[1] <= n);
  const run = Replay.create(n, s, randomUUID());
  const client = simulate(n, s, true, 1 / 60, (b, cast) => Replay.step(b, run, cast && b.skill <= 0));
  const json = JSON.stringify(run);
  maxSize = Math.max(maxSize, Buffer.byteLength(json));
  const serverSave = World.read(s);
  const server = Replay.restore(JSON.parse(json), serverSave);
  assert.equal(client.status, 'won', 'Level ' + n);
  assert.deepEqual(client.finish(s), server.finish(serverSave));
  assert.deepEqual(s, serverSave);
  if (n % 100 === 0) console.log(n, 'levels passed');
}
assert.ok(maxSize < 359000);
console.log('Maximum bot replay bytes:', maxSize);
