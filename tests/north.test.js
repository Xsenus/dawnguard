'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const World = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const { openProfiles } = require('../server/profile');

test('northern heroes cast roots, counter volleys, a turret and mirrored shots', () => {
  const cast = (hero) => {
    const b = new Battle(1, { ...World.fresh(), hero });
    b.skill = 0;
    b.warn(0.4, 0.1, 1, 1, null);
    b.warn(-0.4, 0.1, 1, 1, null);
    b.skillCast();
    assert.ok(b.skill > 0);
    return b;
  };
  const ilva = cast(8);
  assert.equal(ilva.roots, 6);
  assert.ok(ilva.units.some((u) => u.freeze === 4));
  const vesta = cast(9);
  assert.equal(vesta.shield, 4);
  assert.equal(vesta.rainCount, 48);
  const borin = cast(10);
  assert.equal(borin.turret, 8);
  const silvan = cast(11);
  assert.equal(silvan.mirror, 6);
  assert.ok(silvan.units.some((u) => u.freeze === 2));
});

test('the two turret mounts fire separate projectiles without triggering the dwarf pose', () => {
  const b = new Battle(1, { ...World.fresh(), hero: 10 });
  b.startDrill();
  b.skill = 0;
  b.skillCast();
  const shots = [];
  b.emit = (event, origin) => {
    if (event === 'ally') {
      const p = b.shots.at(-1);
      shots.push([origin, p.kind, p.startX]);
    }
  };
  b.tick(1 / 60);
  assert.deepEqual(shots.filter(([origin]) => origin === 'turret'), [
    ['turret', 'blast', -0.32],
    ['turret', 'blast', 0.32],
  ]);
  assert.equal(shots.some(([origin]) => origin === 'dwarf'), false);
});

test('ward revives once, discharge adds a chain on the fifth volley', () => {
  const ward = new Battle(1, { ...World.fresh(), rune: 5 });
  ward.hurt(200);
  assert.equal(ward.hp, 25);
  assert.equal(ward.shield, 4);
  ward.hurt(200, true);
  assert.equal(ward.hp, 25);
  ward.shield = 0;
  ward.hurt(200, true);
  assert.equal(ward.hp, 0);
  const chain = new Battle(1, { ...World.fresh(), rune: 6 });
  chain.units[0].y = 0.55;
  chain.units[0].hp = 10000;
  chain.volley = 3;
  chain.shoot();
  assert.ok(!chain.shots.some((s) => s.kind === 'chain'));
  chain.shoot();
  assert.equal(chain.shots.filter((s) => s.kind === 'chain').length, 1);
});

test('a moving near miss boosts exactly two volleys and keeps legacy replays unchanged', () => {
  function run(target, version = 2) {
    const b = new Battle(1, World.fresh(), undefined, version);
    b.shot = 10;
    b.move(target);
    b.warn(0, 0.2, 0.1, 10, null);
    b.tick(0.1);
    assert.equal(b.hp, 100);
    return b;
  }
  const normal = run(0.27, 1),
    counter = run(0.27);
  assert.equal(normal.counter, 0);
  assert.equal(counter.counter, 2);
  assert.equal(counter.dodges, 1);
  for (const b of [normal, counter]) {
    b.units[0].hp = 10000;
    b.units[0].y = 0.55;
    for (let i = 0; i < 3; i++) b.shoot();
  }
  assert.equal(counter.counter, 0);
  assert.equal(counter.shots.length, 3);
  for (let i = 0; i < 3; i++) assert.equal(counter.shots[i].d, normal.shots[i].d * (i < 2 ? 1.6 : 1));
});

test('1.3 saves continue beyond 1400 and old expeditions use their original equipment', () => {
  const save = World.read({ ...World.fresh(), next: 1400, stars: Array(1400).fill(3) });
  assert.equal(save.next, 1401);
  const guest = World.fresh();
  const run = Replay.create(1400, guest, randomUUID());
  run.steps = 60;
  run.v = 1;
  const legacy = Replay.restore(run, guest, undefined, ['map']);
  assert.equal(legacy.startWeapon, 15);
  assert.equal(legacy.version, 1);
  run.v = 2;
  assert.equal(Replay.restore(run, guest, undefined, ['map']).startWeapon, 19);
  assert.throws(() => Replay.restore(run, guest));
  const early = World.read({ ...guest, weapon: 19, rune: 6 }, ['arms']);
  assert.equal(World.ranked(early), false);
  assert.equal(World.ranked(World.read({ ...early, stars: Array(1349).fill(1) })), true);
});

test('ad claims are shared, throttled and suppressed by purchases or 150 stars', (t) => {
  const store = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => store.close());
  const id = store.register('Тест', 'тест', 'unused', 'unused');
  const shop = store.shop;
  const win = () => shop.victory(id, store.profile(id).state);
  assert.throws(() => shop.checkout(store.profile(id), 'map', null, 198), { code: 'price' });
  for (let i = 0; i < 3; i++) win();
  assert.equal(shop.claim(id), null);
  win();
  assert.equal(store.profile(id).adDue, true);
  assert.ok(shop.claim(id));
  assert.equal(shop.claim(id), null);
  for (let i = 0; i < 4; i++) win();
  assert.equal(shop.claim(id), null);
  assert.equal(World.dueAd({ wins: 4, last: 123 }, 180122), false);
  assert.equal(World.dueAd({ wins: 4, last: 123 }, 180123), true);
  const earned = store.register('Луна', 'луна', 'unused', 'unused', {
    ...World.fresh(),
    stars: Array(50).fill(3),
  });
  assert.equal(shop.options(earned).ad, null);
  assert.throws(() => shop.checkout(store.profile(earned), 'ads', null), { code: 'owned' });
  const paid = store.register('Орион', 'орион', 'unused', 'unused');
  for (let i = 0; i < 4; i++) shop.victory(paid, World.fresh());
  assert.equal(store.profile(paid).adDue, true);
  shop.demoConfirm(paid, shop.checkout(store.profile(paid), 'ads', null).ref);
  assert.equal(store.profile(paid).adDue, false);
  assert.equal(shop.options(paid).ad, null);
  assert.equal(shop.claim(paid), null);
});
