'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const World = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { createServer } = require('../server');

async function launch(t, file = ':memory:') {
  const server = createServer({ file });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => (server.listening ? new Promise((r) => server.close(r)) : undefined));
  const root = 'http://127.0.0.1:' + server.address().port;
  function device() {
    let cookie = '';
    return async (route, body, expected = 200) => {
      const resp = await fetch(root + '/api/' + route, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, 'Content-Type': 'application/json', 'X-Dawn': '1' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const result = await resp.json();
      if (resp.headers.has('set-cookie')) {
        const header = resp.headers.get('set-cookie');
        assert.match(header, /HttpOnly/);
        cookie = header.split(';')[0];
      }
      assert.equal(resp.status, expected, route + ' ' + result.error);
      return result;
    };
  }
  return { device, server };
}
function play(save, n = 1) {
  const b = new Battle(n, save),
    r = Replay.create(n, save, randomUUID());
  while (b.status === 'battle' && r.steps < 7200) {
    b.move(r.steps % 170 < 85 ? -0.28 : 0.41);
    Replay.step(b, r, b.skill <= 0);
  }
  return { r, b };
}
const op = (p, values) => ({ player: p.id, revision: p.revision, id: randomUUID(), ...values });
test('second device resumes a fight, server calculates rewards and rejects stale writes', async (t) => {
  const { device } = await launch(t);
  const a = device(),
    b = device(),
    guest = device();
  const account = { name: 'Маг_1', password: randomUUID() };
  const { profile: p, code } = await a('register', account);
  assert.ok(code);
  assert.equal(p.score, 0);
  assert.equal(p.password, undefined);
  await guest('register', { ...account, name: 'маг_1' }, 409);
  const { r, b: battle } = play(p.state);
  assert.equal(battle.status, 'won');
  const cut = { ...r, steps: 850, moves: r.moves.filter((m) => m[0] < 850) };
  const { profile: p1 } = await a('sync', op(p, { type: 'checkpoint', run: cut }));
  const remote = (await b('login', account)).profile;
  assert.deepEqual(remote, p1);
  const resumed = Replay.restore(remote.checkpoint, remote.state);
  assert.ok(Math.abs(resumed.time - 850 / 60) < 0.00001);
  const cmd = op(p1, { id: r.id, type: 'fight', run: r });
  const { profile: win } = await b('sync', cmd);
  const expected = battle.finish(p.state);
  assert.deepEqual(win.state, p.state);
  assert.equal(win.checkpoint, null);
  assert.equal(win.score, expected.score);
  assert.equal(win.victories, 1);
  const again = await a('sync', cmd);
  assert.ok(again.profile.duplicate);
  assert.equal(again.profile.state.gold, win.state.gold);
  await a('sync', op(p1, { type: 'buy', index: 0 }), 409);
  const other = await a('me');
  assert.deepEqual(other.profile, win);
  const { profile: newest } = await a('sync', op(win, { type: 'buy', index: 0 }));
  assert.equal(newest.state.gold, win.state.gold - 60);
  assert.deepEqual((await b('me')).profile, newest);
  const board = await guest('leaderboard');
  assert.deepEqual(board.top, [{ name: account.name, score: expected.score, victories: 1 }]);
  assert.equal((await a('leaderboard')).place, 1);
  await guest('sync', cmd, 401);
  await b('logout', {});
  assert.equal((await b('me')).profile, null);
  assert.equal((await a('me')).profile.id, p.id);
});
test('imported history stays personal, only server replay contributes to the leaderboard', async (t) => {
  const { device } = await launch(t);
  const a = device(),
    b = device();
  const guest = { ...World.fresh(), stars: [3, 3], gold: 110 };
  const { profile: p } = await a('register', { name: 'Raven', password: randomUUID(), guest });
  assert.equal(p.state.next, 3);
  assert.equal(p.score, 0);
  assert.deepEqual((await b('leaderboard')).top, []);
  const { r } = play(p.state);
  const { profile: first } = await a('sync', op(p, { id: r.id, type: 'fight', run: r }));
  assert.ok(first.score > 0);
  const repeat = { ...r, id: randomUUID() };
  const { profile: second } = await a('sync', op(first, { id: repeat.id, type: 'fight', run: repeat }));
  assert.equal(second.score, first.score);
  assert.equal(second.victories, 1);
  const { profile: other } = await b('register', { name: 'April', password: randomUUID(), guest });
  const { r: run } = play(other.state);
  await b('sync', op(other, { id: run.id, type: 'fight', run }));
  const board = await a('leaderboard');
  assert.deepEqual(
    board.top.map((v) => v.name),
    ['April', 'Raven'],
  );
  assert.equal(board.place, 2);
});
test('recovery rotates the private code, retains the save and ends old sessions', async (t) => {
  const { device } = await launch(t);
  const a = device(),
    b = device();
  const name = 'Новичок',
    password = randomUUID();
  const { profile: p, code } = await a('register', { name, password });
  assert.equal((await a('me')).code, undefined);
  const updated = { name, password: randomUUID() };
  const restored = await b('recover', { ...updated, code });
  assert.notEqual(restored.code, code);
  assert.equal(restored.profile.id, p.id);
  assert.equal((await a('me')).profile, null);
  await a('recover', { ...updated, code }, 401);
  await a('login', updated);
});
test('database survives restart, explicit backup can be restored separately', async (t) => {
  const temp = fs.mkdtempSync(path.resolve('data-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const file = path.join(temp, 'db.sqlite');
  const s = await launch(t, file),
    user = { name: 'Клён', password: randomUUID() };
  const a = s.device(),
    p = (await a('register', user)).profile;
  const { r } = play(p.state);
  const { profile: win } = await a('sync', op(p, { type: 'fight', run: r, id: r.id }));
  require('node:child_process').execFileSync(process.execPath, ['scripts/backup.js'], {
    env: { ...process.env, DAWN_DB: file, DAWN_BACKUPS: path.join(temp, 'backup') },
  });
  await new Promise((resolve) => s.server.close(resolve));
  for (const source of [file, path.join(temp, 'backup', fs.readdirSync(path.join(temp, 'backup'))[0])]) {
    const restored = await launch(t, source);
    try {
      assert.deepEqual((await restored.device()('login', user)).profile, win);
    } finally {
      await new Promise((resolve) => restored.server.close(resolve));
    }
  }
});
test('the owner can close other sessions and remove the profile and rank', async (t) => {
  const { device } = await launch(t);
  const a = device(),
    b = device();
  const account = { name: 'Ветер', password: randomUUID() };
  const { profile: p } = await a('register', account);
  await b('login', account);
  const { r } = play(p.state);
  await a('sync', op(p, { id: r.id, type: 'fight', run: r }));
  assert.deepEqual((await b('revision')).profile, { id: p.id, revision: 1 });
  await a('close-others', { ...account, player: p.id });
  assert.equal((await b('me')).profile, null);
  assert.equal((await a('leaderboard')).place, 1);
  await a('delete', { ...account, player: p.id }, 400);
  await a('delete', { ...account, player: p.id, confirm: p.name });
  assert.equal((await a('me')).profile, null);
  assert.deepEqual((await b('leaderboard')).top, []);
  const fresh = (await b('register', account)).profile;
  assert.notEqual(fresh.id, p.id);
  assert.equal(fresh.score, 0);
});
test('concurrent submissions of the same replay grant one reward', async (t) => {
  const { device } = await launch(t);
  const a = device(),
    b = device(),
    account = { name: 'Молния', password: randomUUID() };
  const { profile: p } = await a('register', account);
  await b('login', account);
  const { r, b: battle } = play(p.state);
  const command = op(p, { type: 'fight', run: r, id: r.id });
  const replies = await Promise.all([a('sync', command), b('sync', command)]);
  assert.equal(replies.filter((v) => v.profile.duplicate).length, 1);
  const expected = battle.finish(p.state);
  const { profile: end } = await a('me');
  assert.equal(end.state.gold, expected.gold);
  assert.equal(end.revision, 1);
});

test('compact checkpoint acknowledges late campaign without repeating the record book', async (t) => {
  const { device } = await launch(t);
  const a = device();
  const guest = {
    ...World.fresh(),
    stars: Array(12199).fill(3),
    levels: World.upgrades.map((u) => u[3]),
    weapon: 123,
    hero: 115,
    expeditions: {},
    records: {},
  };
  for (let n = 1; n <= 12199; n++) {
    guest.records[n] = [World.baseScore(n, 3) + 100, 115, 123, 1000000000, 10000000];
    if (n > 1) guest.expeditions[n] = 3;
  }
  assert.ok(Buffer.byteLength(JSON.stringify(guest)) > 320000);
  const { profile: p } = await a('register', { name: 'Aurora', password: randomUUID(), guest });
  const run = Replay.create(12200, p.state, randomUUID());
  run.steps = 120;
  const cmd = op(p, { type: 'checkpoint', ack: true, run });
  const small = await a('sync', cmd);
  const full = await a('me');
  const { id, revision, modified, adDue } = full.profile;
  assert.equal(revision, p.revision + 1);
  assert.deepEqual(small, { ack: { id, revision, modified, adDue } });
  assert.deepEqual(full.profile.checkpoint, run);
  const bytes = (x) => Buffer.byteLength(JSON.stringify(x));
  console.log('Full and compact checkpoint bytes', bytes(full), bytes(small));
  assert.ok(bytes(full) > 100000);
  assert.ok(bytes(small) < 200);
  const retry = await a('sync', cmd);
  assert.equal(retry.profile.duplicate, true);
  assert.equal(retry.profile.revision, revision);
  assert.deepEqual(full.profile.state.expeditions, guest.expeditions);
  assert.deepEqual(full.profile.state.records, guest.records);
  const own = await a(
    'sync',
    op(full.profile, { type: 'checkpoint', ack: true, run: { ...run, steps: 240 } }),
  );
  assert.equal(own.ack.revision, revision + 1);
  const next = await a('me');
  assert.equal(next.profile.checkpoint.steps, 240);
  await a('sync', op(next.profile, { type: 'checkpoint', ack: true, run }), 409);
  await a('sync', op(next.profile, { type: 'discard' }));
  await a('sync', op(next.profile, { type: 'checkpoint', ack: true, run: { ...run, steps: 360 } }), 409);
  assert.equal((await a('me')).profile.checkpoint, null);
});
test('worker settlement preserves personal bests and unrelated expedition medals on both routes', async (t) => {
  const { device } = await launch(t),
    a = device();
  const guest = {
    ...World.fresh(),
    stars: [3, ...Array(109).fill(2)],
    levels: World.upgrades.map((u) => u[3]),
    records: { 1: [500, 0, 0, 1, 1], 2: [300, 0, 0, 123, 3] },
    expeditions: { 190: 2, 220: 1 },
  };
  let { profile: p } = await a('register', { name: 'Клён', password: randomUUID(), guest });
  for (const n of [1, 2, 111, 190, 224]) {
    const expected = structuredClone(p.state);
    const { b, r } = play(expected, n);
    assert.equal(b.status, 'won');
    b.finish(expected);
    ({ profile: p } = await a('sync', op(p, { id: r.id, type: 'fight', run: r })));
    assert.deepEqual(p.state, World.read(expected));
    assert.deepEqual((await a('me')).profile.state, p.state);
    assert.equal(p.state.records[1][3], 1);
    assert.equal(p.state.expeditions[220], 1);
  }
});
