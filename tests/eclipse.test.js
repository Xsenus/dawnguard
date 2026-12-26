'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { openProfiles } = require('../server/profile');
const World = require('../src/world'),
  Battle = require('../src/battle'),
  Replay = require('../src/replay');
const fight = (gear = {}) => new Battle(72, { ...World.fresh(), next: 72, ...gear });
const target = () => ({
  id: 3,
  x: 0.4,
  y: 0.65,
  hp: 500,
  max: 1000,
  freeze: 0,
  dot: 0,
  incoming: 0,
  type: 0,
});
test('precision rewards are optional and count only the marked gate aperture', () => {
  const b = fight({ engraving: 5, relic: 24 });
  b.choices = b.choices.slice(0, 4);
  for (const [i, x] of [0.55, -0.24, 0.76, -0.55].entries()) {
    const gate = b.choices[i];
    gate.options = [
      { kind: 'add', v: 3 },
      { kind: 'add', v: 2 },
    ];
    b.x = x;
    b.time = gate.t + 4;
    b.activateGate();
  }
  assert.equal(b.precision, 2);
  assert.equal(b.rainCount, 30);
  assert.equal(b.shield, 3);
  assert.equal(b.guard, 4);
  assert.equal(new Battle(11, World.fresh()).seals, false);
  assert.equal(new Battle(12, World.fresh()).seals, true);
});
test('Ren, Maren, Sei and Veira have independent effects', () => {
  const cast = (hero) => {
    const b = fight({ hero });
    b.skill = 0;
    b.threats = Array.from({ length: 7 }, () => ({ life: 0.5 }));
    b.units = [target()];
    b.skillCast();
    assert.equal(b.threats.length, 0);
    return b;
  };
  const fox = cast(16);
  assert.equal(fox.fox, 9);
  fox.shoot();
  assert.equal(fox.shots[0].kind, 'flame');
  assert.equal(fox.fox, 8);
  const wave = cast(17);
  assert.equal(wave.shield, 10);
  assert.equal(wave.units[0].y, 0.4);
  const jade = cast(18);
  assert.ok(jade.units[0].x < 0.1);
  assert.equal(jade.focus, 8);
  const moon = cast(19);
  moon.hp = 50;
  for (let i = 0; i < 10; i++) moon.damage(target(), 250, 'bow');
  assert.equal(moon.kills, 10);
  assert.equal(moon.hp, 53);
  const ordinary = fight({ engraving: 6 });
  ordinary.hp = 50;
  for (let i = 0; i < 40; i++) ordinary.damage(target(), 500, 'bow');
  assert.equal(ordinary.hp, 54);
});
test('new weapons apply burn, tidal surges, two flanking chains and low-health damage', () => {
  const b = fight(),
    u = target();
  b.strike({ u, d: 10, kind: 'fan' });
  b.strike({ u, d: 10, kind: 'fan' });
  assert.equal(u.hp, 470);
  assert.equal(u.burn, 2);
  const trident = fight({ weapon: 25 });
  trident.volley = 2;
  trident.units = [u];
  trident.shoot();
  assert.ok(trident.shots.every((p) => p.surge));
  trident.strike(trident.shots[0]);
  assert.equal(u.frost, 2);
  assert.ok(u.x > 0.4);
  const glaive = fight({ weapon: 26 });
  glaive.units = [target()];
  glaive.volley = 3;
  glaive.shoot();
  assert.equal(glaive.shots.filter((p) => p.kind === 'chain').length, 2);
  const marked = { ...target(), hp: 340 };
  b.strike({ u: marked, d: 10, kind: 'reaper' });
  assert.equal(marked.hp, 300);
});
test('1.5 completion continues at 2201 and old expeditions retain their weapon and gate rules', () => {
  const s = World.read({ ...World.fresh(), stars: Array(2200).fill(3), next: 2200 });
  assert.equal(s.next, 2201);
  const guest = World.fresh();
  const run = Replay.create(2200, guest, randomUUID());
  const restore = (r) => Replay.restore(r, guest, undefined, ['map']);
  const old = restore({ ...run, v: 3 });
  assert.equal(old.startWeapon, 23);
  assert.equal(old.seals, false);
  assert.equal(restore(run).startWeapon, 27);
  assert.throws(() => restore({ ...run, n: 2201, v: 3 }));
});
test('overlapping orders and already earned packs cannot be purchased twice', async (t) => {
  const store = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => store.close());
  const { shop } = store;
  const user = (name) => store.register(name, name, 'unused', 'unused');
  const id = user('Вейра');
  const profile = () => store.profile(id);
  const equip = (slot, value) =>
    store.apply(id, {
      player: id,
      id: randomUUID(),
      revision: profile().revision,
      type: 'equip',
      slot,
      value,
    });
  const purchase = shop.checkout(profile(), 'guild', null, 219);
  assert.equal(shop.checkout(profile(), 'guild', null, 219).invoice, purchase.invoice);
  for (const sku of ['heroes', 'arms'])
    assert.throws(() => shop.checkout(profile(), sku), { code: 'pending' });
  shop.demoConfirm(id, purchase.ref);
  shop.demoConfirm(id, purchase.ref);
  assert.equal(profile().revision, 1);
  for (const sku of ['heroes', 'arms', 'guild'])
    assert.throws(() => shop.checkout(profile(), sku), { code: 'owned' });
  await equip('hero', 19);
  await equip('weapon', 27);
  await equip('engraving', 6);
  assert.equal(World.ranked(profile().state), false);
  assert.equal(profile().state.next, 1);
  assert.equal(profile().score, 0);
  assert.equal(World.portable(profile().state).hero, 0);
  shop.revoke(purchase.invoice);
  assert.equal(profile().state.hero, 0);
  assert.equal(profile().state.weapon, 0);
  assert.equal(profile().state.engraving, 0);
  for (const sku of ['heroes', 'arms']) {
    const p = user(sku);
    const individual = shop.checkout(store.profile(p), sku);
    assert.throws(() => shop.checkout(store.profile(p), 'guild'), { code: 'pending' });
    shop.demoConfirm(p, individual.ref);
    assert.throws(() => shop.checkout(store.profile(p), 'guild'), { code: 'owned' });
  }
  const full = store.register('Монах', 'монах', 'unused', 'unused', {
    ...World.fresh(),
    stars: Array(World.heroes.at(-1)[2] - 1).fill(1),
  });
  assert.throws(() => shop.checkout(store.profile(full), 'guild'), { code: 'owned' });
});
test('three cards per UTC day, time separation remains in force across midnight', (t) => {
  const store = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => store.close());
  const id = store.register('Сэй', 'сэй', 'unused', 'unused');
  const { shop } = store;
  const win = () => {
    for (let i = 0; i < 4; i++) shop.victory(id, World.fresh());
  };
  const day = 86400000;
  let now = Date.UTC(2026, 1, 1, 12);
  t.mock.method(Date, 'now', () => now);
  for (let i = 0; i < 3; i++) {
    win();
    assert.ok(shop.claim(id));
    now += 180000;
  }
  win();
  assert.equal(shop.claim(id), null);
  assert.equal(store.profile(id).adDue, false);
  now += day;
  assert.ok(shop.claim(id));
  assert.equal(World.dueAd({ last: day - 1000, shown: 3, wins: 4 }, day + 1000), false);
  assert.deepEqual(World.adShown({ last: day - 1000, shown: 3 }, day + 200000), {
    last: day + 200000,
    wins: 0,
    shown: 1,
  });
});
test('upgrade from schema 3 preserves purchases, cleared campaign and ad pacing across restarts', (t) => {
  const { DatabaseSync } = require('node:sqlite');
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dawn-upgrade-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'game.sqlite');
  const open = () => openProfiles(file, { env: { DAWN_PAY_MODE: 'demo' } });
  let now = Date.UTC(2026, 8, 1, 12);
  t.mock.method(Date, 'now', () => now);
  const old = open();
  let player, veteran;
  try {
    player = old.register('Рэн', 'рэн', 'unused', 'unused');
    veteran = old.register('Сэй', 'сэй', 'unused', 'unused', {
      ...World.fresh(),
      stars: Array(2200).fill(3),
    });
    const order = old.shop.checkout(old.profile(player), 'heroes');
    old.shop.demoConfirm(player, order.ref);
    // Let the seven-day purchase pause expire before preparing the legacy pacing counter.
    now += 7 * 86400000 + 1;
    for (let i = 0; i < 4; i++) old.shop.victory(player, World.fresh());
  } finally {
    old.close();
  }
  const db = new DatabaseSync(file);
  db.exec('DROP TABLE ad_daily; PRAGMA user_version=3;');
  db.close();
  const updated = open();
  try {
    assert.equal(updated.profile(veteran).state.next, 2201);
    assert.deepEqual(updated.profile(player).rights, ['heroes']);
    assert.equal(updated.profile(player).adDue, true);
    assert.ok(updated.shop.claim(player));
  } finally {
    updated.close();
  }
  const restarted = open();
  try {
    assert.equal(restarted.shop.claim(player), null);
    assert.deepEqual(restarted.profile(player).rights, ['heroes']);
  } finally {
    restarted.close();
  }
});
