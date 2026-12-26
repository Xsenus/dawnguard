'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { join } = require('node:path');
const { randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { openProfiles } = require('../server/profile');
const World = require('../src/world'),
  Replay = require('../src/replay');

test('schema 7 preserves mature profiles and resumable battles without rewriting the campaign', async (t) => {
  const dir = fs.mkdtempSync(join(require('node:os').tmpdir(), 'dawn-upgrade-'));
  const file = join(dir, 'upgrade.sqlite');
  let db = openProfiles(file);
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const data = {
    ...World.fresh(),
    stars: Array(7800).fill(3),
    weapon: 79,
    hero: 71,
    relic: 77,
    engraving: 32,
  };
  data.records[7800] = [World.baseScore(7800, 3) + 100, 47, 55, 101000, 8200];
  const player = db.register('Test', 'test', 'x', 'y', data);
  const guest = db.register('New', 'new', 'p', 'q');
  const run = { ...Replay.create(7800, db.profile(player).state, randomUUID()), v: 17 };
  const save = (revision, steps) =>
    db.apply(player, {
      player,
      id: randomUUID(),
      type: 'checkpoint',
      ack: true,
      revision,
      run: { ...run, steps },
    });
  await save(0, 120);
  const before = db.profile(player),
    other = db.profile(guest);
  db.close();
  const raw = new DatabaseSync(file);
  raw.exec(`UPDATE players SET state=(SELECT state FROM campaigns WHERE player=players.id);
    DROP TABLE campaigns;
    DROP TABLE IF EXISTS shop_controls;
    PRAGMA user_version=7;`);
  db = openProfiles(file);
  assert.deepEqual(db.profile(player), before);
  assert.deepEqual(db.profile(guest), other);
  assert.equal(db.profile(player).state.stars.length, 7800);
  assert.equal(raw.prepare('PRAGMA user_version').get().user_version, 10);
  raw.exec(
    "CREATE TRIGGER detect_write BEFORE UPDATE ON campaigns BEGIN SELECT RAISE(FAIL,'unexpected rewrite'); END;",
  );
  await save(1, 132);
  db.close();
  db = openProfiles(file);
  assert.equal(db.profile(player).checkpoint.steps, 132);
  assert.deepEqual(db.profile(player).state, before.state);
  assert.deepEqual(raw.prepare('PRAGMA foreign_key_check').all(), []);
  raw.close();
});
