'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const W = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { simulate } = require('./balance');
const { openProfiles } = require('../server/profile');

function arena(opts = {}, version = 9) {
  const b = new Battle(50, { ...W.fresh(), next: 50, ...opts }, undefined, version);
  b.units = [0, -0.32, 0.41, 0.83].map((x, i) => ({
    ...b.units[i],
    x,
    y: 0.67 - i * 0.01,
    max: 50000,
    hp: 50000,
    type: 0,
  }));
  b.skill = 0;
  b.shot = 0;
  return b;
}
test('legacy saves and loans retain the old final weapon in v8 replays', () => {
  const legacy = W.read({
    ...W.fresh(),
    stars: Array(4200).fill(1),
    hero: 35,
    weapon: 43,
    relic: 41,
    engraving: 14,
  });
  assert.equal(legacy.next, 4201);
  const s = W.fresh(),
    run = Replay.create(4200, s, randomUUID());
  assert.equal(run.v, 30);
  const restore = (r) => Replay.restore(r, s, undefined, ['map']);
  assert.equal(restore({ ...run, v: 8 }).startWeapon, 43);
  assert.equal(restore(run).startWeapon, 47);
  assert.throws(() => restore({ ...run, n: 4201, v: 8 }));
  const gear = { ...s, hero: 39, weapon: 47, engraving: 16 };
  assert.throws(() => Replay.restore({ ...Replay.create(1, gear, randomUUID()), v: 8 }, gear));
  assert.equal(W.ranked(gear), false);
  assert.equal(W.ranked(W.read({ ...gear, stars: Array(4149).fill(1) })), true);
});
test('four final encounters preserve their individual telegraphs, legends and relics', () => {
  const patterns = new Set();
  for (let n = 4300; n <= 4600; n += 100) {
    const b = new Battle(n, W.fresh());
    b.startDrill();
    b.bossAttack(b.boss);
    assert.ok(b.threats.length >= 4 && b.threats.every((a) => a.source === b.boss && a.life >= 0.83));
    patterns.add(JSON.stringify(b.threats.map((a) => [a.x, a.life, a.radius])));
    assert.ok(b.level.hazard);
    assert.equal(b.level.bossSprite, 12 + (n - 4300) / 100);
    assert.equal(W.relics[b.level.chapter][2], 48 + (n - 4300) / 100);
  }
  assert.equal(patterns.size, 4);
  assert.equal(W.stage(4600).region[0], 'Звёздная гавань');
});
test('aimed interruption clears boss warnings only, with different engraving rewards', () => {
  for (const engraving of [0, 15, 16]) {
    const b = arena({ engraving, relic: 42 });
    b.startDrill();
    b.skill = 9;
    b.hp = 60;
    b.light = 100;
    const archer = { x: 0 };
    b.warn(0.4, 0.1, 0.65, 1, archer);
    b.warn(-0.4, 0.1, 0.55, 2, null);
    assert.ok(!b.interruptWindow());
    b.bossAttack(b.boss);
    assert.ok(b.interruptWindow());
    assert.ok(b.dawnShot());
    assert.deepEqual(
      b.threats.map((a) => a.source),
      [archer, null],
    );
    assert.equal(b.interrupts, 1);
    assert.equal(b.hp, 75);
    assert.equal(b.boss.freeze, 1.5);
    assert.equal(b.shield, engraving === 16 ? 4 : 0);
    assert.equal(b.skill, engraving === 16 ? 4 : 9);
    assert.equal(b.light, engraving === 15 ? 35 : 0);
    assert.equal(b.rainCount, engraving === 15 ? 16 : 0);
    assert.ok(!b.dawnShot());
  }
});
test('no interrupt on a miss, before level 10, or during a legacy replay', () => {
  for (const [x, v, level] of [
    [0.72, 9, 10],
    [0, 9, 9],
    [0, 8, 50],
  ]) {
    const b = new Battle(level, { ...W.fresh(), next: 50 }, undefined, v);
    b.startDrill();
    b.bossAttack(b.boss);
    b.x = x;
    b.light = 100;
    assert.ok(b.dawnShot());
    assert.equal(b.interrupts, 0);
    assert.ok(b.threats.length && b.boss.freeze === 0);
  }
});
test('timed heal, four directional slashes, third-volley impact and seven star bolts', () => {
  const time = arena({ hero: 36 });
  time.hp = 78;
  time.skillCast();
  assert.ok(time.units.every((u) => u.freeze === 2));
  time.hp = 10;
  time.astralSkills(4);
  assert.equal(time.hp, 10);
  time.astralSkills(1);
  assert.equal(time.hp, 90);
  const wind = arena({ hero: 37 });
  wind.skillCast();
  const far = wind.units[3].hp,
    near = wind.units[0].hp;
  for (const x of [0.36, 0.42, -0.45, 0.42, -0.39, 0.42]) {
    wind.x = x;
    wind.astralSkills(0.52);
  }
  assert.equal(wind.shield, 4);
  assert.equal(wind.slashes, 0);
  assert.equal(wind.units[3].hp, far);
  assert.ok(wind.units[0].hp < near);
  const lava = arena({ hero: 38 });
  lava.skillCast();
  lava.shoot();
  lava.shoot();
  assert.equal(lava.units[0].dot, 0);
  lava.shoot();
  assert.equal(lava.units[0].burn, 2);
  assert.equal(lava.units[3].burn, 0);
  const sky = arena({ hero: 39 });
  sky.hp = 60;
  sky.skillCast();
  for (let i = 0; i < 8; i++) sky.astralSkills(0.7);
  assert.equal(sky.shots.length, 7);
  assert.ok(sky.shots.every((p) => p.u === sky.units[3] && p.kind === 'comet'));
  assert.equal(sky.light, 28);
  assert.equal(sky.hp, 74);
});
test('the new weapons and four collectible relics work without purchases', () => {
  for (const [weapon, volley] of [
    [44, 3],
    [45, 4],
    [46, 3],
    [47, 5],
  ]) {
    const b = arena({ weapon });
    b.volley = volley - 1;
    b.shoot();
    const p = b.shots[0],
      u = p.u;
    b.strike(p);
    if (weapon === 44) assert.equal(u.freeze, 1);
    if (weapon === 45) assert.equal(b.shots.filter((p) => p.kind === 'sickle').length, 2);
    if (weapon === 46) assert.ok(u.burn === 2 && u.freeze === 0.6);
    if (weapon === 47) assert.equal(b.light, 6);
  }
  const b = arena({ relic: 43 });
  assert.deepEqual([b.shield, b.eagle], [5, 5]);
  const c = arena({ relic: 44 });
  c.cells = 3;
  c.raiseWall();
  assert.equal(c.rainCount, 36);
  const d = arena({ relic: 45 });
  d.skillCast();
  assert.equal(d.light, 25);
});
test('heart price tracks each star milestone independently of cosmetic and guild prices', (t) => {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  for (const [stars, price] of [
    [0, 89],
    [8, 89],
    [9, 67],
    [23, 67],
    [24, 45],
    [44, 45],
    [45, 23],
    [74, 23],
    [75, 0],
  ]) {
    const name = 'Цены' + stars;
    const id = db.register(name, name, 'x', 'y', { ...W.fresh(), stars: Array(stars).fill(1) });
    const p = db.profile(id),
      products = db.shop.options(id).products;
    for (const i of [2, 3, 4]) assert.deepEqual(products[i], W.products[i]);
    if (stars < 60) assert.equal(products[6][3], W.bannerOffer(p.state).price);
    assert.equal(W.heartOffer(p.state).price, price);
    if (!price) {
      assert.throws(() => db.shop.checkout(p, 'hearts'), { code: 'owned' });
      continue;
    }
    assert.equal(products.at(-1)[3], price);
    assert.throws(() => db.shop.checkout(p, 'hearts', null, price + 1), { code: 'price' });
    assert.deepEqual(db.shop.options(id).history, []);
    const a = db.shop.checkout(p, 'hearts', null, price);
    db.shop.demoConfirm(id, a.ref);
    assert.deepEqual(db.profile(id).rights, ['hearts']);
    assert.equal(db.shop.options(id).history[0].price, price);
  }
});
test('a pending heart invoice keeps its original price while another device wins stars', async (t) => {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const id = db.register('Счёт', 'счёт', 'x', 'y', { ...W.fresh(), stars: Array(23).fill(1) });
  const profile = () => db.profile(id);
  const ticket = db.shop.checkout(profile(), 'hearts', null, 67);
  const p = profile(),
    s = p.state,
    run = Replay.create(1, s, randomUUID());
  const b = simulate(1, s, true, 1 / 60, (b, cast) => Replay.step(b, run, cast && !b.skill));
  assert.equal(b.status, 'won');
  await db.apply(id, { id: run.id, player: id, revision: p.revision, type: 'fight', run });
  assert.equal(W.heartOffer(profile().state).price, 45);
  assert.equal(db.shop.options(id).products.at(-1)[3], 67);
  assert.deepEqual(db.shop.checkout(profile(), 'hearts', null, 67, ticket.invoice, 45), ticket);
  assert.equal(db.shop.options(id).history.length, 1);
});
