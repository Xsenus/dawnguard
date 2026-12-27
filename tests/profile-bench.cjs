'use strict';
// Compare the database path on a mature profile, with the same current simulation
// worker on both sides. No file I/O, network or payment service in the timed part.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const previous = execFileSync('git', ['show', 'v1.31.0:server/profile.js'], { encoding: 'utf8' });
// The historical shop initializes its own matching schema. Keep the simulation identical.
const previousShop = execFileSync('git', ['show', 'v1.31.0:server/shop.js'], { encoding: 'utf8' });
const oldShop = { exports: {} };
const localRequire = require('node:module').createRequire(require.resolve('../server/profile'));
require('node:vm').compileFunction(previousShop, ['module', 'require'])(oldShop, localRequire);
const loaded = { exports: {} };
require('node:vm').compileFunction(previous, ['module', 'require'])(loaded, (key) =>
  key === './shop' ? oldShop.exports : localRequire(key),
);
const W = require('../src/world'),
  Replay = require('../src/replay');
const data = W.fresh();
for (let i = 1; i <= 12200; i++) {
  data.stars.push(3);
  data.records[i] = [W.baseScore(i, 3) + 100, 47, 55, 101000, 75 + i];
  if (i > 1) data.expeditions[i] = 2;
}
data.levels = W.upgrades.map((u) => u[3]);
data.weapon = 55;
const samples = [[], []];
// The amount of WAL produced matters more than an in-memory UPDATE timing on low-end servers.
async function logBytes(api) {
  const fs = require('node:fs'),
    path = require('node:path');
  const folder = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dawn-log-'));
  const file = path.join(folder, 'db.sqlite');
  const db = api.openProfiles(file);
  try {
    const player = db.register('Test', 'test', 'x', 'y', data);
    // Sample before the first unopposed wave can defeat an idle squad.
    const run = Replay.create(12200, db.profile(player).state, randomUUID());
    run.v = 28;
    const observer = new (require('node:sqlite').DatabaseSync)(file);
    try {
      observer.exec('PRAGMA wal_checkpoint(TRUNCATE); BEGIN; SELECT count(*) FROM players;');
      for (let revision = 0; revision < 10; revision++) {
        const result = await db.apply(player, {
          player,
          id: randomUUID(),
          type: 'checkpoint',
          ack: true,
          revision,
          run: { ...run, steps: 60 + revision * 12 },
        });
        assert.equal(result.revision, revision + 1);
      }
      assert.equal(db.profile(player).checkpoint.steps, 168);
      return fs.statSync(file + '-wal').size;
    } finally {
      observer.close();
    }
  } finally {
    db.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
async function batch(index) {
  const db = (index ? require('../server/profile') : loaded.exports).openProfiles(':memory:');
  try {
    const player = db.register('Test', 'test', 'x', 'y', data);
    const original = db.profile(player);
    let p = original;
    // Sample before the first unopposed wave can defeat an idle squad.
    const run = Replay.create(12200, p.state, randomUUID());
    run.v = 28;
    for (let i = 0; i < 11; i++) {
      const op = {
        type: 'checkpoint',
        ack: true,
        player,
        revision: p.revision,
        id: randomUUID(),
        run: { ...run, steps: 60 + i * 12 },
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
// Include a whole-profile write and reply, not just small autosave acknowledgements.
async function settle(api) {
  const db = api.openProfiles(':memory:');
  try {
    const player = db.register('Test', 'test', 'x', 'y', data),
      samples = [];
    const { simulate } = require('./balance');
    const run = Replay.create(1, data, randomUUID());
    const expected = structuredClone(data);
    const local = simulate(1, expected, true, 1 / 60, (b, cast) => Replay.step(b, run, cast && !b.skill));
    assert.equal(local.status, 'won');
    for (let i = 0; i < 11; i++) {
      const id = randomUUID(),
        start = performance.now();
      const p = await db.apply(player, { player, id, revision: i, type: 'fight', run: { ...run, id } });
      if (i > 1) samples.push(performance.now() - start);
      const replay = Replay.restore({ ...run, id }, expected);
      replay.finish(expected);
      assert.deepEqual(p.state, W.read(expected));
    }
    return samples.sort((a, b) => a - b)[4];
  } finally {
    db.close();
  }
}
async function equip(api) {
  const db = api.openProfiles(':memory:');
  try {
    const player = db.register('Test', 'test', 'x', 'y', data),
      samples = [];
    for (let i = 0; i < 11; i++) {
      const t = performance.now();
      const p = await db.apply(player, {
        player,
        id: randomUUID(),
        revision: i,
        type: 'equip',
        slot: 'weapon',
        value: i % 2 ? 54 : 55,
      });
      const elapsed = performance.now() - t;
      assert.equal(p.state.weapon, i % 2 ? 54 : 55);
      assert.deepEqual(p, db.profile(player));
      if (i > 1) samples.push(elapsed);
    }
    return samples.sort((a, b) => a - b)[4];
  } finally {
    db.close();
  }
}
function shopRead(api) {
  const db = api.openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  try {
    const player = db.register('Test', 'test', 'x', 'y', data);
    const reference = db.shop.options(player);
    const samples = [];
    for (let i = 0; i < 17; i++) {
      const start = performance.now();
      const options = db.shop.options(player);
      const elapsed = performance.now() - start;
      assert.deepEqual(options, reference);
      if (i > 1) samples.push(elapsed);
    }
    return samples.sort((a, b) => a - b)[7];
  } finally {
    db.close();
  }
}
(async () => {
  console.log(
    'SQLite WAL bytes for ten checkpoints, v1.31.0 and current',
    await logBytes(loaded.exports),
    await logBytes(require('../server/profile')),
  );
  for (const index of [0, 1, 1, 0]) await batch(index);
  console.log(
    'Compact checkpoint on mature profile ms, v1.31.0 and current database path',
    samples.map((list) => {
      list.sort((a, b) => a - b);
      return (list[8] + list[9]) / 2;
    }),
  );
  console.log(
    'Repeated shop read on mature profile ms, v1.31.0 and current',
    shopRead(loaded.exports),
    shopRead(require('../server/profile')),
  );
  console.log(
    'Equipment save with complete records ms, v1.31.0 and current',
    await equip(loaded.exports),
    await equip(require('../server/profile')),
  );
  console.log(
    'Verified settlement on mature profile ms, v1.31.0 and current',
    await settle(loaded.exports),
    await settle(require('../server/profile')),
  );
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
