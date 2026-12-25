'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const World = require('../src/world.js');
const Replay = require('../src/replay.js');
const { randomUUID } = require('node:crypto');

function fail(status, code) {
  throw Object.assign(new Error(code), { status, code });
}
const day = 86400000;
function openProfiles(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=3000;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;');
  if (db.prepare('PRAGMA user_version').get().user_version > 1)
    throw Error('Database schema newer than server');
  db.exec(`BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS players(
 id TEXT PRIMARY KEY, name TEXT NOT NULL, folded TEXT NOT NULL UNIQUE,
 password TEXT NOT NULL, recovery TEXT NOT NULL, state TEXT NOT NULL, checkpoint TEXT,
 revision INTEGER NOT NULL DEFAULT 0, modified INTEGER NOT NULL,
 score INTEGER NOT NULL DEFAULT 0, victories INTEGER NOT NULL DEFAULT 0
 ) STRICT;
 CREATE INDEX IF NOT EXISTS leaders ON players(score DESC,folded);
 CREATE TABLE IF NOT EXISTS sessions(
 token TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL
 ) STRICT;
 CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
 CREATE TABLE IF NOT EXISTS results(
 player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,level INTEGER NOT NULL,
 score INTEGER NOT NULL,PRIMARY KEY(player,level)
 ) STRICT;
 CREATE TABLE IF NOT EXISTS commands(
 player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, id TEXT NOT NULL,
 revision INTEGER NOT NULL, PRIMARY KEY(player,id)
 ) STRICT;
 PRAGMA user_version=1;
 COMMIT;`);
  const sql = (q) => db.prepare(q);
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  const find = (key) => sql('SELECT id,password,recovery FROM players WHERE folded=?').get(key);
  function profile(id) {
    const row = sql(
      'SELECT id,name,revision,modified,score,victories,state,checkpoint FROM players WHERE id=?',
    ).get(id);
    if (!row) fail(401, 'login');
    return { ...row, state: JSON.parse(row.state), checkpoint: JSON.parse(row.checkpoint) };
  }
  function register(name, folded, password, recovery, guest) {
    let state = World.fresh();
    if (guest) {
      try {
        state = World.read(guest);
      } catch {
        fail(400, 'save');
      }
      // Legacy stars and records are personal only. Keep the economy within campaign bounds.
      if (state.gold > 10000000 || state.kills > 100000000) fail(400, 'save');
    }
    const id = randomUUID();
    if (
      !sql(
        'INSERT OR IGNORE INTO players(id,name,folded,password,recovery,state,modified) VALUES(?,?,?,?,?,?,?)',
      ).run(id, name, folded, password, recovery, JSON.stringify(state), Date.now()).changes
    )
      fail(409, 'taken');
    return id;
  }
  function recover(id, previous, password, recovery) {
    atomic(() => {
      if (
        !sql('UPDATE players SET password=?, recovery=? WHERE id=? AND recovery=?').run(
          password,
          recovery,
          id,
          previous,
        ).changes
      )
        fail(401, 'credentials');
      sql('DELETE FROM sessions WHERE player=?').run(id);
    });
  }
  function session(id, hash) {
    const now = Date.now();
    sql('DELETE FROM sessions WHERE expires<=?').run(now);
    sql('INSERT INTO sessions VALUES(?,?,?)').run(hash, id, now + 30 * day);
    sql(
      'DELETE FROM sessions WHERE player=? AND token NOT IN (SELECT token FROM sessions WHERE player=? ORDER BY expires DESC, rowid DESC LIMIT 12)',
    ).run(id, id);
  }
  function resolve(hash) {
    return sql('SELECT player FROM sessions WHERE token=? AND expires>?').get(hash, Date.now())?.player;
  }
  function logout(hash) {
    sql('DELETE FROM sessions WHERE token=?').run(hash);
  }
  function leaderboard(id) {
    const top = sql(
      'SELECT name,score,victories FROM players WHERE score>0 ORDER BY score DESC,folded LIMIT 50',
    ).all();
    const me = id && sql('SELECT name,folded,score,victories FROM players WHERE id=?').get(id);
    const place = me?.score
      ? 1 +
        sql('SELECT count(*) AS n FROM players WHERE score>? OR (score=? AND folded<?)').get(
          me.score,
          me.score,
          me.folded,
        ).n
      : null;
    return { top, place, me: me ? { name: me.name, score: me.score, victories: me.victories } : null };
  }
  function apply(id, op) {
    if (op.player !== id) fail(409, 'account');
    if (typeof op.id !== 'string' || !/^[a-z0-9-]{16,64}$/.test(op.id) || !Number.isSafeInteger(op.revision))
      fail(400, 'command');
    return atomic(() => {
      const p = profile(id),
        s = p.state;
      const seen = sql('SELECT revision FROM commands WHERE player=? AND id=?').get(id, op.id);
      if (seen) return { ...p, duplicate: true, applied: seen.revision };
      if (p.revision !== op.revision) fail(409, 'changed');
      const kind = op.type;
      let checkpoint = p.checkpoint;
      if (kind === 'fight' || kind === 'checkpoint') {
        const run = op.run;
        if (!run || typeof run.id !== 'string' || (kind === 'fight' && run.id !== op.id)) fail(400, 'replay');
        if (sql('SELECT id FROM commands WHERE player=? AND id=?').get(id, run.id)) fail(409, 'finished');
        let b;
        try {
          b = Replay.restore(run, s);
        } catch {
          fail(422, 'replay');
        }
        if (kind === 'checkpoint') {
          if (b.status !== 'battle' || (checkpoint?.id === run.id && checkpoint.steps > run.steps))
            fail(409, 'changed');
          checkpoint = { id: run.id, v: 1, setup: run.setup, n: run.n, steps: run.steps, moves: run.moves };
        } else {
          const result = b.finish(s);
          if (!result) fail(422, 'replay');
          if (result.won) {
            const best = sql('SELECT score FROM results WHERE player=? AND level=?').get(id, run.n);
            if (!best || best.score < result.score) {
              sql(
                'INSERT INTO results VALUES(?,?,?) ON CONFLICT(player,level) DO UPDATE SET score=excluded.score',
              ).run(id, run.n, result.score);
              sql('UPDATE players SET score=score+?,victories=victories+? WHERE id=?').run(
                result.score - (best?.score || 0),
                best ? 0 : 1,
                id,
              );
            }
          }
          checkpoint = null;
        }
      } else if (kind === 'buy') {
        const i = op.index;
        if (!Number.isInteger(i) || !World.upgrades[i]) fail(400, 'command');
        const cost = World.cost(i, s.levels[i]);
        if (s.levels[i] >= World.upgrades[i][3] || s.gold < cost) fail(409, 'gold');
        s.gold -= cost;
        s.levels[i]++;
        checkpoint = null;
      } else if (kind === 'equip') {
        if (!['hero', 'weapon', 'relic'].includes(op.slot) || !Number.isInteger(op.value))
          fail(400, 'command');
        s[op.slot] = op.value;
        checkpoint = null;
      } else if (kind === 'settings') {
        for (const key of ['volumes', 'quality', 'muted', 'shake', 'tips']) s[key] = op.prefs?.[key];
      } else if (kind === 'discard') {
        checkpoint = null;
      } else fail(400, 'command');
      let canonical;
      try {
        canonical = World.read(s);
      } catch {
        fail(400, 'save');
      }
      sql('UPDATE players SET state=?,checkpoint=?,revision=revision+1,modified=? WHERE id=?').run(
        JSON.stringify(canonical),
        checkpoint ? JSON.stringify(checkpoint) : null,
        Date.now(),
        id,
      );
      sql('INSERT INTO commands VALUES(?,?,?)').run(id, op.id, p.revision + 1);
      return profile(id);
    });
  }
  return {
    find,
    profile,
    register,
    recover,
    session,
    resolve,
    logout,
    leaderboard,
    apply,
    close: () => db.close(),
  };
}
module.exports = { openProfiles, fail };
