'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { openProfiles } = require('../server/profile');

const tick = 1 / 60;
function battle(choices = {}) {
  const b = new Battle(50, { ...W.fresh(), next: 50, ...choices });
  b.units = [0.6, 0.65, -0.65].map((x, i) => ({
    ...b.units[i],
    x,
    y: 0.75 - i * 0.02,
    hp: 5000,
    max: 5000,
    type: 0,
  }));
  b.skill = 0;
  b.x = -0.64;
  return b;
}
test('legacy finale becomes 3001 and 1.7 checkpoints use their original rules and loan', () => {
  const full = W.read({ ...W.fresh(), stars: Array(3000).fill(3), hero: 23, weapon: 31, engraving: 8 });
  assert.equal(full.next, 3001);
  assert.equal(W.ranked(full), true);
  const old = Replay.create(3000, W.fresh(), randomUUID());
  old.v = 5;
  const before = Replay.restore(old, W.fresh(), undefined, ['map']);
  assert.equal(before.startWeapon, 31);
  assert.equal(before.nextBeacon, Infinity);
  assert.equal(Replay.restore({ ...old, v: 6 }, W.fresh(), undefined, ['map']).startWeapon, 35);
  assert.throws(() => Replay.restore({ ...old, n: 3001 }, W.fresh(), undefined, ['map']));
  assert.throws(() =>
    Replay.restore({ ...old, setup: Replay.setup({ ...full, hero: 24 }) }, { ...full, hero: 24 }),
  );
  assert.ok(
    W.ranked(W.read({ ...W.fresh(), stars: Array(2949).fill(1), weapon: 35, hero: 27, engraving: 10 })),
  );
});
test('alternate beacons are optional, have one reward each and support both engravings', () => {
  const b = battle({ engraving: 9, relic: 30 });
  b.x = -0.44;
  b.hp = 50;
  b.time = 5;
  b.signal(tick);
  assert.equal(b.beacons, 0);
  b.signal(1);
  assert.equal(b.eagle, 2);
  assert.equal(b.cells, 1);
  assert.equal(b.hp, 60);
  assert.equal(b.nextBeacon, 16);
  b.x = 0.77;
  b.time = 16;
  b.signal(1.1);
  assert.equal(b.mage, 2);
  assert.equal(b.shield, 2);
  assert.equal(b.cells, 2);
  assert.equal(b.beacons, 2);
  assert.equal(b.beacon, null);
  const m = battle({ engraving: 10 });
  m.x = -0.44;
  m.time = 5;
  m.signal(3.5);
  assert.equal(m.beacons, 0);
  m.time = 16;
  m.x = 0.73;
  m.signal(1.1);
  assert.equal(m.eagle, 2);
  assert.equal(m.monsoon, 8);
  assert.equal(new Battle(23, W.fresh()).nextBeacon, Infinity);
});
test('recorded beacon and thunder steps survive the server checkpoint', async (t) => {
  const db = openProfiles(':memory:');
  t.after(() => db.close());
  const id = db.register('Гроза', 'гроза', 'unused', 'unused', {
    ...W.fresh(),
    stars: Array(1119).fill(3),
    levels: W.upgrades.map((u) => u[3]),
    hero: 27,
    engraving: 9,
  });
  const save = db.profile(id).state;
  const run = Replay.create(50, save, randomUUID());
  const b = new Battle(50, save);
  while (run.steps < 385) {
    b.move(run.steps < 180 ? 0.72 : -0.73);
    Replay.step(b, run, run.steps === 150);
  }
  assert.equal(b.beacons, 1);
  assert.equal(b.arcs, 3);
  const result = await db.apply(id, { player: id, revision: 0, id: randomUUID(), type: 'checkpoint', run });
  const saved = Replay.restore(result.checkpoint, save);
  for (const key of ['beacons', 'cells', 'arcs', 'bank', 'hp', 'kills', 'shield', 'nextBeacon', 'thunder'])
    assert.equal(b[key], saved[key], key);
  assert.deepEqual(b.units, saved.units);
});
test('maelstrom pulls to cast position and five dives strike the leading lane', () => {
  const sea = battle({ hero: 24 });
  sea.skillCast();
  sea.x = 0.86;
  sea.tempestSkills(tick);
  assert.ok(sea.units[0].x < 0.6);
  const sky = battle({ hero: 25 });
  sky.skillCast();
  const prior = sky.units.map((u) => u.hp);
  for (let i = 0; i < 6; i++) sky.tempestSkills(0.88);
  assert.equal(sky.dives, 0);
  assert.ok(sky.units[0].hp < prior[0] && sky.units[1].hp < prior[1]);
  assert.equal(sky.units[2].hp, prior[2]);
});
test('prism requires opposite sides and samurai strikes require actual crossings', () => {
  const gem = battle({ hero: 26 });
  gem.skillCast();
  gem.shoot();
  assert.ok(gem.shots.every((p) => p.origin !== 'echo'));
  gem.x = 0.3;
  gem.shoot();
  assert.ok(gem.shots.some((p) => p.origin === 'echo' && Math.abs(p.startX + 0.64) < 1e-8));
  const storm = battle({ hero: 27 });
  storm.skillCast();
  storm.x = 0.58;
  storm.tempestSkills(tick);
  storm.tempestSkills(tick);
  assert.equal(storm.arcs, 3);
  assert.ok(storm.units.every((u) => u.freeze > 0));
  for (const x of [-0.7, 0.7, -0.7, 0.7]) {
    storm.x = x;
    storm.tempestSkills(tick);
  }
  assert.equal(storm.arcs, 0);
});
test('anchor, falcon, echo and katana support distinct weapon effects', () => {
  const hook = battle({ weapon: 32 });
  hook.volley = 3;
  hook.shoot();
  const shot = hook.shots[0],
    y = shot.u.y;
  assert.ok(shot.hook);
  hook.strike(shot);
  assert.ok(shot.u.y < y);
  const wing = battle({ weapon: 33 });
  wing.volley = 2;
  wing.shoot();
  assert.equal(wing.shots.filter((p) => p.origin === 'sky').length, 2);
  const prism = battle({ weapon: 34 });
  const u = prism.units[0];
  for (let i = 0; i < 2; i++) prism.strike({ u, d: 10, kind: 'prism' });
  assert.equal(u.hp, 4960);
  assert.equal(prism.units[1].hp, 4972);
  const blade = battle({ weapon: 35 });
  blade.volley = 3;
  blade.shoot();
  assert.ok(blade.shots.every((p) => p.arc));
  const moving = battle({ weapon: 35 });
  moving.moving = 0.12;
  moving.volley = 3;
  moving.shoot();
  assert.ok(Math.abs(moving.shots[0].d / blade.shots[0].d - 1.35) < 1e-8);
});
test('both purchase orders reach the same bundle total, with isolated accounts and no duplicate pending charge', (t) => {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const { shop } = db;
  for (const [first, second, due, total] of [
    ['map', 'ads', 40, 239],
    ['ads', 'map', 140, 239],
    ['arms', 'heroes', 70, 219],
    ['heroes', 'arms', 90, 219],
  ]) {
    const id = db.register(first, first, 'unused', 'unused');
    const order = (key, price) => shop.checkout(db.profile(id), key, null, price);
    const quote = () => shop.options(id).products.find((p) => p[0] === second)[3];
    assert.equal(quote(), due + 59);
    const o = order(first);
    assert.throws(() => order(second), { code: 'pending' });
    shop.demoConfirm(id, o.ref);
    assert.equal(quote(), due);
    assert.throws(() => order(second, due + 59), { code: 'price' });
    const next = order(second, due);
    assert.equal(order(second, due).invoice, next.invoice);
    shop.demoConfirm(id, next.ref);
    assert.equal(
      shop.options(id).history.reduce((s, x) => s + x.price, 0),
      total,
    );
    assert.deepEqual(db.profile(id).rights, [first, second].sort());
    shop.revoke(next.invoice);
    assert.equal(quote(), due);
    shop.revoke(o.invoice);
    assert.equal(quote(), due + 59);
  }
  const guest = db.register('Звёзды', 'звёзды', 'unused', 'unused', {
    ...W.fresh(),
    stars: Array(100).fill(1),
  });
  assert.equal(shop.options(guest).products[0][3], 99);
});
