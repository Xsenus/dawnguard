'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const World = require('../src/world.js');
const simulations = require('./simulation');
const { randomUUID } = require('node:crypto');

function fail(status, code) {
  throw Object.assign(new Error(code), { status, code });
}
const day = 86400000;
function openProfiles(file, options = {}) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys=ON;PRAGMA busy_timeout=3000;PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;');
  if (db.prepare('PRAGMA user_version').get().user_version > 10)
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

 COMMIT;`);
  const pool = simulations();
  let shop;
  try {
    shop = require('./shop')(db, atomic, fail, options);
  } catch (err) {
    db.close();
    throw err;
  }
  // Statements contain only static SQL. Bind values on each call, and keep each
  // cache local to its database handle (all reads finish before returning).
  const statements = new Map();
  function sql(q) {
    let statement = statements.get(q);
    if (!statement) {
      statement = db.prepare(q);
      statements.set(q, statement);
    }
    return statement;
  }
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
      'SELECT id,name,revision,modified,score,victories,c.state,checkpoint FROM players JOIN campaigns c ON c.player=id WHERE id=?',
    ).get(id);
    if (!row) fail(401, 'login');
    const rights = shop.rights(id);
    const state = World.read(JSON.parse(row.state), rights);
    return {
      ...row,
      rights,
      adDue: !World.access(state, rights, 'ads') && shop.due(id, state),
      state,
      checkpoint: JSON.parse(row.checkpoint),
    };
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
      // Keep the original allowance for retries. Late chapter rewards grow
      // quadratically in total, so include actual first-clear income.
      let income = 0;
      for (let n = 1; n <= state.stars.length; n++) income += World.stage(n).gold;
      const ceiling = 10000000 + Math.max(income, state.stars.length * 2600);
      if (state.gold > ceiling || state.kills > 100000000) fail(400, 'save');
    }
    const id = randomUUID();
    return atomic(() => {
      if (
        !sql(
          'INSERT OR IGNORE INTO players(id,name,folded,password,recovery,state,modified) VALUES(?,?,?,?,?,?,?)',
        ).run(id, name, folded, password, recovery, '{}', Date.now()).changes
      )
        fail(409, 'taken');
      sql('INSERT INTO campaigns(player,state) VALUES(?,?)').run(id, JSON.stringify(state));
      return id;
    });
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
  function revision(id) {
    return sql('SELECT id,revision FROM players WHERE id=?').get(id) || null;
  }
  function manage(id, password, token, remove) {
    atomic(() => {
      if (!sql('SELECT id FROM players WHERE id=? AND password=?').get(id, password) || resolve(token) !== id)
        fail(401, 'login');
      if (remove) {
        resumeStates.delete(id);
        sql('DELETE FROM players WHERE id=?').run(id);
      } else sql('DELETE FROM sessions WHERE player=? AND token<>?').run(id, token);
    });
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
  // Only short checkpoint replies can use this cache. Inventory, purchases and
  // progress always bump the revision. Keep neither the record book nor the input log.
  const resumeStates = new Map();
  // Checkpoints only consult stars for map and ad eligibility. Each completed
  // level contributes at least one star. A prefix up to the higher threshold
  // therefore preserves both tests, without cloning thousands of stars per tick.
  const starCap = Math.max(
    ...World.products.filter(([key]) => key === 'map' || key === 'ads').map((item) => item[4]),
  );
  function checkpointState(state) {
    return {
      ...state,
      records: {},
      expeditions: {},
      stars: state.stars.length > starCap ? state.stars.slice(0, starCap) : state.stars,
    };
  }
  // Only the active level can change its personal record or medal. Keep
  // the complete star array for first-clear rewards and expedition access.
  // Promotion is displayed locally. The server ranks by verified score.
  function battleState(state, n) {
    if (!Number.isInteger(n) || n < 1 || n > World.limit) fail(422, 'replay');
    const records = {},
      expeditions = {};
    if (state.records[n]) records[n] = state.records[n];
    if (state.expeditions[n]) expeditions[n] = state.expeditions[n];
    return { ...state, records, expeditions };
  }
  async function apply(id, op) {
    if (op.player !== id) fail(409, 'account');
    if (typeof op.id !== 'string' || !/^[a-z0-9-]{16,64}$/.test(op.id) || !Number.isSafeInteger(op.revision))
      fail(400, 'command');
    const kind = op.type,
      run = op.run;
    function inspect() {
      const seen = sql('SELECT revision FROM commands WHERE player=? AND id=?').get(id, op.id);
      if (seen) return { ...profile(id), duplicate: true, applied: seen.revision };
      if (kind === 'checkpoint' && op.ack === true) {
        const cached = resumeStates.get(id);
        if (cached?.revision === op.revision && revision(id)?.revision === op.revision) return cached;
      }
      const p = profile(id);
      if (p.revision !== op.revision) fail(409, 'changed');
      return p;
    }
    let result, snapshot, state;
    if (kind === 'fight' || kind === 'checkpoint') {
      snapshot = inspect();
      if (snapshot.duplicate) return snapshot;
      if (!run || typeof run.id !== 'string' || (kind === 'fight' && run.id !== op.id)) fail(400, 'replay');
      if (sql('SELECT id FROM commands WHERE player=? AND id=?').get(id, run.id)) fail(409, 'finished');
      state =
        kind === 'fight'
          ? battleState(snapshot.state, run.n)
          : snapshot === resumeStates.get(id)
            ? snapshot.state
            : checkpointState(snapshot.state);
      result = await pool.run({
        player: id,
        run,
        state,
        rights: snapshot.rights,
        checkpoint: kind === 'checkpoint',
      });
      if (!result) fail(422, 'replay');
    }
    return atomic(() => {
      // Another device may have finished, bought gear, or saved while we simulated.
      if (kind === 'checkpoint') {
        // A checkpoint never changes inventory, gold or medals. Only reuse the validated
        // profile while the exact same revision is locked by this write transaction.
        const current = revision(id);
        if (!current) fail(401, 'login');
        if (current.revision !== snapshot.revision) return inspect(); // duplicate or conflict
        if (snapshot.checkpoint?.id === run.id && snapshot.checkpoint.steps > run.steps) fail(409, 'changed');
        const { id: runId, v, setup, n, steps, moves } = run;
        const checkpoint = { id: runId, v, setup, n, steps, moves };
        const modified = Date.now();
        sql('UPDATE players SET checkpoint=?,revision=revision+1,modified=? WHERE id=?').run(
          JSON.stringify(checkpoint),
          modified,
          id,
        );
        sql('INSERT INTO commands VALUES(?,?,?)').run(id, op.id, current.revision + 1);
        // Opt-outs and ad claims can change without a profile revision.
        const adDue = !World.access(snapshot.state, snapshot.rights, 'ads') && shop.due(id, snapshot.state);
        const result = { id, modified, revision: current.revision + 1, adDue };
        if (op.ack === true) {
          if (resumeStates.size >= 64) resumeStates.delete(resumeStates.keys().next().value);
          resumeStates.set(id, {
            ...result,
            rights: snapshot.rights,
            state,
            checkpoint: { id: runId, steps },
          });
          return result;
        }
        return { ...snapshot, checkpoint, ...result };
      }
      // Merge the worker's single-level result only while the matching
      // revision is locked. Otherwise recheck duplicate IDs and conflicts.
      const p = kind === 'fight' && revision(id)?.revision === snapshot.revision ? snapshot : inspect();
      if (p.duplicate) return p;
      const s = result?.state ?? p.state;
      let checkpoint = p.checkpoint;
      if (kind === 'fight') {
        if (result.won) {
          // Only the difference between verified personal bests earns a replay break.
          const prior = p.state.stars[run.n - 1] || 0;
          shop.victory(id, s, run.n, run.n > p.state.stars.length, s.stars[run.n - 1] - prior);
        } else if (run.n === p.state.stars.length + 1) shop.retry(id, p.state, run.n);
        if (result.won && World.ranked(p.state)) {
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
      } else if (kind === 'buy') {
        const i = op.index;
        if (!Number.isInteger(i) || !World.upgrades[i]) fail(400, 'command');
        const cost = World.cost(i, s.levels[i]);
        if (s.levels[i] >= World.upgrades[i][3] || s.gold < cost) fail(409, 'gold');
        s.gold -= cost;
        s.levels[i]++;
        checkpoint = null;
      } else if (kind === 'rankedKit') {
        Object.assign(s, World.rankedKit(s));
        checkpoint = null;
      } else if (kind === 'banner') {
        // Cosmetic only. The saved inputs and the competitive loadout stay valid.
        if (!Number.isInteger(op.value)) fail(400, 'command');
        s.banner = op.value;
      } else if (kind === 'equip') {
        if (
          !['hero', 'weapon', 'relic', 'rune', 'engraving', 'heart'].includes(op.slot) ||
          !Number.isInteger(op.value)
        )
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
        // Validate changes before reattaching untouched, already validated
        // books. These belong to a fresh profile, never a cached checkpoint.
        const { records, expeditions } = p.state;
        if (kind === 'fight') {
          canonical = World.read(s, p.rights);
          const n = run.n;
          if (canonical.records[n]) records[n] = canonical.records[n];
          if (canonical.expeditions[n]) expeditions[n] = canonical.expeditions[n];
        } else canonical = World.read({ ...s, records: undefined, expeditions: undefined }, p.rights);
        canonical.records = records;
        canonical.expeditions = expeditions;
      } catch {
        fail(400, 'save');
      }
      sql('UPDATE campaigns SET state=? WHERE player=?').run(JSON.stringify(canonical), id);
      // Return the canonical state we just persisted. RETURNING reads the
      // final leaderboard counters without parsing the entire campaign twice.
      const row = sql(
        'UPDATE players SET checkpoint=?,revision=revision+1,modified=? WHERE id=? RETURNING revision,modified,score,victories',
      ).get(checkpoint ? JSON.stringify(checkpoint) : null, Date.now(), id);
      sql('INSERT INTO commands VALUES(?,?,?)').run(id, op.id, row.revision);
      const adDue = !World.access(canonical, p.rights, 'ads') && shop.due(id, canonical);
      return { ...p, ...row, state: canonical, checkpoint, adDue };
    });
  }
  return {
    shop,
    find,
    profile,
    manage,
    revision,
    register,
    recover,
    session,
    resolve,
    logout,
    leaderboard,
    apply,
    close: () => {
      pool.close();
      db.close();
    },
  };
}
module.exports = { openProfiles, fail };
