'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { simulate } = require('./balance');
const { openProfiles } = require('../server/profile');
const fresh = () => ({ ...W.fresh(), stars: Array(17).fill(3), next: 18 });
const foe = (x = 0, hp = 100) => ({
  x,
  y: 0.65,
  hp,
  max: hp,
  id: 3,
  type: 0,
  freeze: 0,
  dot: 0,
  frost: 0,
  flash: 0,
  attack: 0,
  speed: 0,
  incoming: 0,
});
function cast(hero) {
  const b = new Battle(18, { ...fresh(), hero });
  b.units = [foe(), foe(0.7)];
  b.skill = 0;
  b.skillCast();
  return b;
}
test('three gate charges, double charging, knockback, healing and immunity are deterministic', () => {
  const b = new Battle(18, { ...fresh(), engraving: 8 });
  const pass = (x) => {
    b.time = b.choices[b.gateIndex].t + 4;
    b.x = x;
    b.activateGate();
  };
  assert.equal(new Battle(17, fresh()).wallEnabled, false);
  assert.equal(b.raiseWall(), false);
  pass(-0.2);
  assert.equal(b.cells, 1);
  pass(0.55);
  assert.equal(b.cells, 3);
  pass(0.2);
  assert.equal(b.cells, 3);
  b.units = [foe(), { ...foe(), boss: true }];
  b.hp = 60;
  b.relic = 28;
  b.engraving = 7;
  const rain = b.rainCount;
  assert.ok(b.raiseWall());
  assert.equal(b.raiseWall(), false);
  assert.equal(b.rainCount, rain + 16);
  assert.equal(b.units[0].y, 0.33);
  assert.equal(b.units[1].y, 0.65);
  b.hurt(20, true);
  assert.equal(b.hp, 75);
  assert.equal(b.walls, 1);
});
test('wall and hero share one input tick and survive a server checkpoint', async (t) => {
  const db = openProfiles(':memory:');
  t.after(() => db.close());
  const id = db.register('Финн', 'финн', 'unused', 'unused', { ...fresh(), levels: W.expedition(18).levels });
  const s = db.profile(id).state;
  const run = Replay.create(18, s, randomUUID());
  const b = new Battle(18, s);
  const old = structuredClone(run);
  while (!b.canWall() && run.steps < 900) Replay.step(b, run, false);
  assert.ok(b.canWall());
  Replay.step(b, run, true, true);
  assert.equal(run.moves.at(-1)[2], 3);
  const p = await db.apply(id, { player: id, id: randomUUID(), revision: 0, type: 'checkpoint', run });
  const copy = Replay.restore(p.checkpoint, s);
  for (const field of ['hp', 'skill', 'walls', 'wallTime', 'shield', 'cells', 'kills', 'time'])
    assert.equal(copy[field], b[field]);
  assert.deepEqual(copy.units, b.units);
  assert.throws(() => Replay.restore({ ...run, v: 4 }, s));
  assert.throws(() => Replay.restore({ ...old, steps: 1, moves: [[0, 0, 2]] }, s));
  assert.throws(() => Replay.restore({ ...old, steps: 1, moves: [[0, 0, 4]] }, s));
});
test('1.6 campaign completion and borrowed weapons survive the expansion', () => {
  const save = W.read({ ...W.fresh(), stars: Array(2600).fill(3) });
  assert.equal(save.next, 2601);
  const guest = W.fresh();
  const log = Replay.create(2600, guest, randomUUID());
  const old = Replay.restore({ ...log, v: 4 }, guest, undefined, ['map']);
  assert.equal(old.startWeapon, 27);
  assert.equal(old.wallEnabled, false);
  assert.equal(Replay.restore(log, guest, undefined, ['journey']).startWeapon, 31);
  assert.throws(() => Replay.restore({ ...log, v: 4, n: 2601 }, guest, undefined, ['journey']));
});
test('clockwork, ice lane, thorn trap and six swords have distinct effects', () => {
  const finn = cast(20);
  assert.equal(finn.cells, 1);
  assert.equal(finn.overdrive, 6);
  const ice = cast(21);
  const inside = foe(),
    outside = foe(0.7);
  ice.damage(inside, 10, 'bow');
  ice.damage(outside, 10, 'bow');
  assert.equal(inside.hp, 80);
  assert.equal(outside.hp, 90);
  const rose = cast(22);
  rose.units = [foe(), foe(0.06)];
  rose.damage(rose.units[0], 110, 'bow');
  assert.equal(rose.units[1].freeze, 0.65);
  const knight = cast(23);
  knight.units = [foe(), foe(0.8, 1000)];
  knight.shot = 10;
  knight.tick(1 / 60);
  assert.equal(knight.swords, 5);
  assert.equal(knight.units[0].hp, 100);
  assert.ok(knight.units[1].hp < 1000);
  assert.ok(knight.shield > 2.9);
});
test('all four new weapon procs and last campaign equipment unlocks', () => {
  const b = new Battle(18, { ...fresh(), weapon: 28 });
  b.units = [foe(), foe(0.05)];
  b.volley = 2;
  b.shoot();
  assert.ok(b.shots.every((p) => p.shrapnel));
  b.strike(b.shots[0]);
  assert.ok(b.units.every((u) => u.freeze > 0));
  const u = foe();
  b.strike({ u, d: 10, kind: 'glacier' });
  b.strike({ u, d: 10, kind: 'glacier' });
  assert.equal(u.hp, 60);
  b.strike({ u, d: 10, kind: 'briar' });
  assert.ok(u.dot > 0 && b.units[1].dot > 0);
  b.weapon = 31;
  b.volley = 4;
  b.shoot();
  assert.equal(b.shots.filter((p) => p.origin === 'sky').length, 2);
  const early = { ...fresh(), hero: 23, weapon: 31, engraving: 8 };
  assert.equal(W.ranked(W.read(early, ['guild'])), false);
  assert.throws(() => W.read(early));
  assert.ok(W.ranked(W.read({ ...early, stars: Array(2549).fill(1) })));
});
test('journey includes both rewards and a refund clears only the unearned expedition', async (t) => {
  const store = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => store.close());
  const { shop } = store;
  const id = store.register('Фьорд', 'фьорд', 'unused', 'unused');
  const profile = () => store.profile(id);
  assert.throws(() => shop.checkout(profile(), 'journey', null, 199), { code: 'price' });
  const o = shop.checkout(profile(), 'journey', null, 239);
  for (const key of ['map', 'ads']) assert.throws(() => shop.checkout(profile(), key), { code: 'pending' });
  shop.demoConfirm(id, o.ref);
  assert.equal(shop.options(id).ad, null);
  for (const key of ['map', 'ads', 'journey'])
    assert.throws(() => shop.checkout(profile(), key), { code: 'owned' });
  const run = Replay.create(3000, profile().state, randomUUID());
  await store.apply(id, { id: randomUUID(), player: id, revision: 1, type: 'checkpoint', run });
  assert.equal(profile().checkpoint.n, 3000);
  shop.revoke(o.invoice);
  assert.equal(profile().checkpoint, null);
  assert.equal(profile().state.next, 1);
  assert.ok(shop.options(id).ad);
  const v = store.register('Замок', 'замок', 'unused', 'unused', { ...W.fresh(), stars: Array(100).fill(1) });
  assert.throws(() => shop.checkout(store.profile(v), 'journey'), { code: 'owned' });
  const m = shop.checkout(profile(), 'map');
  assert.throws(() => shop.checkout(profile(), 'journey'), { code: 'pending' });
  shop.demoConfirm(id, m.ref);
  assert.throws(() => shop.checkout(profile(), 'journey'), { code: 'owned' });
});
test('free ad pause persists until UTC midnight on a second device and across SQLite migration', (t) => {
  const { DatabaseSync } = require('node:sqlite');
  const fs = require('node:fs'),
    path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dawn-quiet-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'game.sqlite');
  const open = () => openProfiles(file, { env: { DAWN_PAY_MODE: 'demo' } });
  const before = open();
  const id = before.register('Часы', 'часы', 'unused', 'unused');
  for (let i = 0; i < 4; i++) before.shop.victory(id, W.fresh());
  before.close();
  const db = new DatabaseSync(file);
  db.exec('DROP TABLE ad_quiet;PRAGMA user_version=4;');
  db.close();
  let time = Date.UTC(2026, 1, 1, 23, 55);
  t.mock.method(Date, 'now', () => time);
  const first = open();
  t.after(() => first.close());
  assert.ok(first.shop.claim(id));
  assert.equal(first.shop.quiet(id), Date.UTC(2026, 1, 2));
  for (let i = 0; i < 4; i++) first.shop.victory(id, W.fresh());
  time += 240000;
  const second = open();
  t.after(() => second.close());
  assert.equal(second.profile(id).adDue, false);
  assert.equal(second.shop.claim(id), null);
  time += 60000;
  assert.equal(second.shop.claim(id), null);
  for (let i = 0; i < 4; i++) second.shop.victory(id, W.fresh());
  assert.ok(second.shop.claim(id));
  assert.equal(first.shop.claim(id), null);
});
