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
test('the 1.9 final save continues at 3801, old expedition loans and logs survive', () => {
  const legacy = { ...W.fresh(), stars: Array(3800).fill(1), hero: 31, weapon: 39, engraving: 12, relic: 37 };
  delete legacy.heart;
  const s = W.read(legacy);
  assert.equal(s.next, 3801);
  assert.equal(s.heart, 0);
  const save = W.fresh(),
    r = { ...Replay.create(3800, save, randomUUID()), v: 7 };
  const restore = (run) => Replay.restore(run, save, undefined, ['map']);
  assert.equal(restore(r).startWeapon, 39);
  assert.equal(restore({ ...r, v: 8 }).startWeapon, 43);
  assert.throws(() => restore({ ...r, n: 3801 }));
  assert.ok(W.stage(4200).boss.includes('Элдарон'));
  assert.equal(W.regions.length, 110);
  for (const key of ['heroes', 'weapons', 'relics', 'hearts', 'engravings']) {
    assert.equal(new Set(W[key].map((item) => item[0])).size, W[key].length);
  }
});
test('all heart thresholds can be earned and rating ignores early use until earned', () => {
  for (let id = 1; id <= 4; id++) {
    const stars = Array(W.hearts[id][1] - 1).fill(1);
    const s = { ...W.fresh(), stars, heart: id };
    assert.throws(() => W.read(s));
    const early = W.read(s, ['hearts']);
    assert.ok(!W.ranked(early));
    assert.equal(W.rankedKit(early).heart, 0);
    assert.equal(W.portable(early).heart, 0);
    assert.equal(W.training(W.fresh(), 'heart', id).heart, id);
    stars.push(1);
    assert.ok(W.ranked(W.read(s)));
    assert.equal(W.read(s).heart, id);
    assert.equal(W.access(s, [], 'hearts'), id === 4);
  }
});
test('one opposite crystal every two gates, with independent timeout and replay', () => {
  const s = W.read({ ...W.fresh(), stars: Array(810).fill(2), heart: 3, hero: 29, engraving: 14 });
  const r = Replay.create(50, s, randomUUID());
  const b = new Battle(50, s);
  b.move(-0.46);
  for (let i = 0; i < 600 && !b.crystal; i++) {
    Replay.step(b, r, i === 122);
    if (b.gateIndex < 2) assert.equal(b.crystal, null);
  }
  assert.equal(b.gateIndex, 2);
  assert.equal(b.crystal.x, 0.49);
  const copy = Replay.restore(r, s);
  assert.deepEqual(copy.crystal, b.crystal);
  copy.checkCrystal(2.21);
  assert.equal(copy.crystal, null);
  assert.equal(copy.gems, 0);
  const eagles = b.eagle;
  b.move(0.5);
  for (let i = 0; i < 25; i++) Replay.step(b, r, false);
  assert.equal(b.crystal, null);
  assert.equal(b.gems, 1);
  assert.equal(b.eagle, eagles + 3);
  assert.throws(() => Replay.restore({ ...r, v: 7 }, s));
  assert.throws(() => Replay.restore(r, { ...s, heart: 1 }));
  const after = Replay.restore(r, s);
  for (const key of ['gems', 'rainCount', 'skill', 'hp', 'units']) assert.deepEqual(after[key], b[key]);
});
test('water repels the front, amber guards, shadow calls eagles and life accelerates volleys', () => {
  for (let id = 1; id <= 4; id++) {
    const b = arena(0, 0, { heart: id, engraving: 13 });
    b.hp = 40;
    b.dropCrystal(0);
    b.x = 0.49;
    b.checkCrystal(0.016);
    assert.equal(b.gems, 1);
    assert.equal(b.light, 20);
    if (id === 1) {
      assert.equal(b.hp, 52);
      assert.ok(b.units.every((u) => u.y < 0.45));
    }
    if (id === 2) {
      assert.equal(b.guard, 2);
      assert.equal(b.shield, 3);
    }
    if (id === 3) {
      assert.equal(b.eagle, 2);
      assert.equal(b.rainCount, 24);
    }
    if (id === 4) {
      assert.equal(b.cells, 1);
      assert.equal(b.growth, 6);
      b.shoot();
      assert.ok(b.shot < 1 / W.weapons[0][3]);
    }
  }
});
test('receding tides, three plates, transferable mark, and grove positions', () => {
  const n = arena(32);
  n.skillCast();
  assert.equal(n.waves, 2);
  assert.ok(n.units[0].y < 0.5);
  n.groveSkills(2);
  n.groveSkills(2);
  assert.equal(n.waves, 0);
  assert.ok(n.units[0].y <= 0.03);
  const g = arena(33);
  g.skillCast();
  g.shield = 1;
  g.hurt(10);
  assert.equal(g.plates, 3);
  g.shield = 0;
  for (let i = 0; i < 3; i++) g.hurt(50);
  assert.equal(g.hp, 100);
  assert.equal(g.rainCount, 36);
  g.hurt(50);
  assert.ok(g.hp < 100);
  const v = arena(34);
  v.units[1].hp = 9000;
  v.skillCast();
  assert.equal(v.marked, v.units[1]);
  const before = v.marked.hp;
  v.damage(v.marked, 12, 'bow');
  assert.equal(v.marked.hp, before - 24);
  v.damage(v.marked, 1e6, 'bow');
  v.groveSkills(0.02);
  assert.ok(v.marked.hp > 0);
  v.groveSkills(8);
  assert.equal(v.marked, null);
  const a = arena(35);
  a.hp = 51;
  a.skillCast();
  a.shoot();
  const inside = a.shot;
  a.shot = 0;
  a.x = 0.68;
  a.groveSkills(0.1);
  a.shoot();
  assert.equal(a.hp, 55);
  assert.ok(inside < a.shot);
});
test('relics and the four new weapons have distinct effects', () => {
  const hit = (weapon, volley) => {
    const b = arena(0, weapon);
    b.hp = 40;
    b.volley = volley - 1;
    b.shoot();
    const shot = b.shots[0],
      u = shot.u;
    u.hp = u.max * 0.3;
    const before = u.hp;
    b.strike(shot);
    return { b, u, relative: (before - u.hp) / shot.d };
  };
  assert.equal(hit(40, 3).u.frost, 1.6);
  assert.equal(hit(41, 4).u.freeze, 1);
  assert.ok(Math.abs(hit(42, 1).relative - 3) < 1e-8);
  assert.equal(hit(43, 6).b.light, 5);
  assert.equal(hit(43, 6).b.hp, 42);
  const b = arena(0, 0, { relic: 38 });
  b.cells = 3;
  b.raiseWall();
  assert.equal(b.light, 15);
  assert.equal(arena(0, 0, { relic: 39 }).plates, 1);
  const e = arena(0, 0, { relic: 40 });
  e.skillCast();
  assert.equal(e.eagle, 2);
  assert.equal(arena(0, 0, { relic: 41 }).guard, 3);
});
test('server restores heart entitlement and revokes only gear that is still locked', async (t) => {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const { shop } = db;
  for (const stars of [0, 9, 75]) {
    const name = 'Янтарь' + stars,
      id = db.register(name, name, 'x', 'y', { ...W.fresh(), stars: Array(stars).fill(1) });
    const profile = () => db.profile(id);
    const send = (type, props) =>
      db.apply(id, { id: randomUUID(), player: id, revision: profile().revision, type, ...props });
    if (stars === 75) {
      assert.throws(() => shop.checkout(profile(), 'hearts'), { code: 'owned' });
      continue;
    }
    await assert.rejects(send('equip', { slot: 'heart', value: 4 }), { code: 'save' });
    assert.throws(() => shop.checkout(profile(), 'hearts', null, 59), { code: 'price' });
    const invoice = shop.checkout(profile(), 'hearts', null, stars ? 67 : 89);
    assert.deepEqual(profile().rights, []);
    shop.demoConfirm(id, invoice.ref);
    await send('equip', { slot: 'heart', value: 1 });
    const save = profile().state;
    const run = Replay.create(1, save, randomUUID());
    Replay.step(new Battle(1, save), run, false);
    await send('checkpoint', { run });
    assert.deepEqual(profile().checkpoint, run);
    shop.revoke(invoice.invoice);
    assert.equal(profile().state.heart, stars ? 1 : 0);
    assert.deepEqual(profile().checkpoint, stars ? run : null);
    assert.equal(profile().state.stars.length, stars);
  }
});
test('early heart cannot rank the win crossing its own unlock threshold', async (t) => {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const id = db.register('Сады', 'сады', 'x', 'y', { ...W.fresh(), stars: Array(8).fill(1) });
  const p = () => db.profile(id);
  const order = db.shop.checkout(p(), 'hearts', null, 89);
  db.shop.demoConfirm(id, order.ref);
  await db.apply(id, {
    id: randomUUID(),
    player: id,
    revision: p().revision,
    type: 'equip',
    slot: 'heart',
    value: 1,
  });
  for (let i = 0; i < 2; i++) {
    const s = p().state;
    const run = Replay.create(1, s, randomUUID());
    const b = simulate(1, s, true, 1 / 60, (b, cast) => Replay.step(b, run, cast && !b.skill));
    assert.equal(b.status, 'won');
    await db.apply(id, { player: id, id: run.id, revision: p().revision, type: 'fight', run });
    assert.equal(p().victories, i);
    assert.ok(W.ranked(p().state));
  }
});
