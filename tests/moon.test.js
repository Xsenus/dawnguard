'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { openProfiles } = require('../server/profile');
const { simulate } = require('./balance');
function arena(hero = 0, weapon = 0, options = {}) {
  const b = new Battle(50, { ...W.fresh(), next: 50, hero, weapon, ...options });
  b.units = [0, 0.37, -0.37, 0.7].map((x, i) => ({
    ...b.units[i],
    x,
    y: 0.66 - i * 0.01,
    max: 5000,
    hp: 5000,
    type: 0,
  }));
  b.skill = 0;
  return b;
}
test('1.8 finale, earned gear, early gear, old loan and control compatibility', () => {
  const save = W.fresh();
  delete save.banner;
  const old = W.read({ ...save, stars: Array(3400).fill(1), hero: 27, weapon: 35, engraving: 10 });
  assert.equal(old.next, 3401);
  assert.equal(old.banner, 0);
  assert.ok(W.ranked(old));
  const run = { ...Replay.create(3400, save, randomUUID()), v: 6 };
  const restore = (r) => Replay.restore(r, save, undefined, ['map']);
  assert.equal(restore(run).startWeapon, 35);
  assert.equal(restore(run).dawnEnabled, false);
  assert.equal(restore({ ...run, v: 7 }).startWeapon, 39);
  assert.throws(() => restore({ ...run, n: 3401 }));
  for (const v of [6, 7]) assert.throws(() => restore({ ...run, v, steps: 1, moves: [[0, 0, 4]] }));
  const early = W.read({ ...save, hero: 31, weapon: 39, engraving: 12, banner: 1 }, ['guild', 'banners']);
  assert.ok(!W.ranked(early));
  assert.equal(W.rankedKit(early).banner, 1);
  assert.ok(W.ranked(W.rankedKit(early)));
  assert.equal(W.portable(early).banner, 0);
  assert.ok(W.ranked(W.read({ ...early, stars: Array(3349).fill(1) })));
});
test('aimed dawn shot, charge, relics and the widening and recovery engravings', () => {
  const b = arena(0, 0, { engraving: 11 });
  b.addLight(99);
  assert.equal(b.dawnShot(), false);
  b.addLight(1);
  assert.equal(b.dawnShot(), true);
  assert.equal(b.dawnShot(), false);
  assert.equal(b.light, 0);
  assert.equal(b.units[2].freeze, 2);
  assert.ok(b.units[1].hp < 5000);
  assert.equal(b.units[3].hp, 5000);
  const c = arena(0, 0, { engraving: 12, relic: 35 });
  c.skill = 5;
  c.addLight(100);
  c.dawnShot();
  assert.equal(c.skill, 2);
  assert.equal(c.shield, 2);
  assert.equal(c.rainCount, 24);
  assert.equal(c.units[1].hp, 5000);
  assert.ok(arena(0, 0, { relic: 34 }).canDawn());
  assert.equal(arena(0, 0, { relic: 37 }).mage, 5);
  const d = arena(0, 0, { relic: 36 });
  d.hp = 50;
  d.skillCast();
  assert.equal(d.hp, 62);
  const start = (n) => new Battle(n, { ...W.fresh(), next: n });
  for (const n of [2, 3, 3800]) {
    const f = start(n);
    const required = Math.ceil(f.level.count / 4);
    for (let i = 0; i < required; i++) {
      assert.equal(f.canDawn(), false);
      f.damage({ ...f.units[0], id: 0, hp: 1 }, 50, 'skill');
    }
    assert.equal(f.canDawn(), n >= 3);
  }
});
test('server restores a simultaneous skill, wall and charged shot', async (t) => {
  const db = openProfiles(':memory:');
  t.after(() => db.close());
  const id = db.register('Лунный', 'лунный', 'x', 'y', {
    ...W.fresh(),
    stars: Array(3500).fill(3),
    levels: [80, 30, 25, 45, 10],
    hero: 31,
    weapon: 39,
    engraving: 12,
    relic: 34,
    banner: 3,
  });
  const save = db.profile(id).state;
  const b = new Battle(50, save);
  const r = Replay.create(50, save, randomUUID());
  while (!b.canWall() && r.steps < 1000) Replay.step(b, r, false);
  Replay.step(b, r, true, true, true);
  assert.equal(r.moves.at(-1)[2], 7);
  const p = await db.apply(id, { player: id, id: randomUUID(), revision: 0, type: 'checkpoint', run: r });
  const clone = Replay.restore(p.checkpoint, save);
  assert.equal(clone.dawns, 1);
  assert.equal(clone.walls, 1);
  for (const key of ['light', 'skill', 'hp', 'shield', 'units', 'pack', 'dawnTime', 'dawnX', 'banner'])
    assert.deepEqual(clone[key], b[key]);
});
test('lotus field, double gate seal and expiry, rebirth and wolf lanes', () => {
  const b = arena(28);
  b.hp = 40;
  b.skillCast();
  b.moonSkills(1);
  assert.equal(b.hp, 44);
  assert.equal(b.light, 10);
  b.x = 0.66;
  b.moonSkills(1);
  assert.equal(b.hp, 44);
  const c = arena(29);
  c.x = -0.35;
  c.skillCast();
  function take(kind, v) {
    const g = c.choices[c.gateIndex];
    g.options[0] = { kind, v };
    c.time = g.t + 3.75;
    c.activateGate();
  }
  take('add', 5);
  assert.equal(c.followers, 13);
  take('drain', 9);
  assert.equal(c.followers, 13);
  assert.equal(c.mage, 2);
  assert.equal(c.copies, 0);
  const expired = arena(29);
  expired.skillCast();
  expired.time = 12;
  expired.moonSkills(0.01);
  assert.equal(expired.copies, 0);
  const d = arena(30);
  d.skillCast();
  d.hurt(999);
  assert.equal(d.hp, 45);
  assert.equal(d.shield, 3);
  d.shield = d.immunity = 0;
  d.hurt(999);
  assert.equal(d.hp, 0);
  const e = arena(31);
  e.skillCast();
  const before = e.units.map((u) => u.hp);
  e.moonSkills(0.016);
  assert.ok(e.units[1].hp < before[1] && e.units[2].frost > 0);
  assert.equal(e.units[0].hp, before[0]);
  assert.equal(e.units[3].hp, before[3]);
});
test('crossbow binds, book launches a shower, hammer burns and axe slows nearby enemies', () => {
  const hit = (weapon, volley) => {
    const b = arena(0, weapon);
    b.volley = volley - 1;
    b.shoot();
    const p = b.shots[0],
      u = p.u;
    const adjacent = b.units.find((v) => v !== u);
    adjacent.x = u.x + 0.04;
    b.strike(p);
    return { b, p, u, adjacent };
  };
  assert.equal(hit(36, 2).u.freeze, 0);
  assert.equal(hit(36, 3).u.freeze, 1);
  assert.equal(hit(37, 5).b.rainCount, 8);
  const hammer = hit(38, 3);
  assert.ok(hammer.adjacent.dot > 0);
  assert.equal(hammer.adjacent.freeze, 0.6);
  assert.equal(hit(39, 4).adjacent.frost, 2);
});
test('paid and earned banners preserve checkpoints, scores and inventory on refund', async (t) => {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const { shop } = db;
  for (const stars of [59, 60]) {
    const name = 'Цвет' + stars;
    const id = db.register(name, name, 'x', 'y', { ...W.fresh(), stars: Array(stars).fill(1) });
    const profile = () => db.profile(id);
    const send = (type, props) =>
      db.apply(id, { id: randomUUID(), player: id, revision: profile().revision, type, ...props });
    let order;
    if (stars === 59) {
      await assert.rejects(send('banner', { value: 3 }), { code: 'save' });
      order = shop.checkout(profile(), 'banners', null, 27);
      assert.equal(profile().rights.length, 0);
      shop.demoConfirm(id, order.ref);
    }
    assert.throws(() => shop.checkout(profile(), 'banners'), { code: 'owned' });
    const s = profile().state;
    const run = Replay.create(1, s, randomUUID());
    Replay.step(new Battle(1, s), run, false);
    await send('checkpoint', { run });
    await send('banner', { value: 3 });
    assert.equal(profile().state.banner, 3);
    const plain = simulate(1, s, true, 1 / 60);
    const decorated = simulate(1, profile().state, true, 1 / 60);
    for (const k of ['time', 'hp', 'kills', 'escapes', 'status']) assert.equal(plain[k], decorated[k]);
    if (order) shop.revoke(order.invoice);
    assert.deepEqual(profile().checkpoint, run);
    assert.equal(profile().state.banner, stars === 60 ? 3 : 0);
    assert.equal(profile().score, 0);
    assert.equal(profile().state.stars.length, stars);
    assert.equal(Replay.restore(run, profile().state).status, 'battle');
  }
});
test('ad schedule reflects the same server counters used to grant and dismiss a card', (t) => {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const id = db.register('Небо', 'небо', 'x', 'y'),
    shop = db.shop;
  for (let i = 0; i < 4; i++) shop.victory(id, W.fresh());
  assert.equal(shop.options(id).adStats.wins, 4);
  assert.ok(shop.claim(id));
  assert.equal(shop.options(id).adStats.shown, 1);
  assert.equal(shop.options(id).adStats.wins, 0);
  const until = shop.quiet(id);
  assert.equal(shop.options(id).quietUntil, until);
  assert.equal(shop.options().adStats, null);
});
