'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createServer } = require('../server');
const { openProfiles } = require('../server/profile');
const World = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');

test('static compression preserves source, variants, HEAD, conditional and range requests', async (t) => {
  const server = createServer({ file: ':memory:' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port;
  const get = (file, headers = {}, method = 'GET') =>
    fetch(root + file, { method, headers: { 'accept-encoding': 'gzip', ...headers } });
  let raw = 0,
    encoded = 0;
  for (const file of [
    '/',
    '/style.css',
    ...['world', 'battle', 'lesson', 'paint', 'replay', 'cloud', 'app', 'sound'].map((n) => '/src/' + n + '.js'),
  ]) {
    const plain = await get(file, { 'accept-encoding': 'gzip;q=0, identity' });
    const packed = await get(file);
    assert.equal(packed.status, 200, file);
    assert.equal(plain.headers.get('content-encoding'), null);
    assert.equal(packed.headers.get('content-encoding'), 'gzip');
    assert.equal(plain.headers.get('vary'), 'Accept-Encoding');
    const etag = packed.headers.get('etag');
    assert.notEqual(plain.headers.get('etag'), etag);
    const original = await plain.text();
    assert.equal(await packed.text(), original);
    raw += Number(plain.headers.get('content-length'));
    encoded += Number(packed.headers.get('content-length'));
    const head = await get(file, {}, 'HEAD');
    assert.equal(head.headers.get('content-length'), packed.headers.get('content-length'));
    assert.equal(await head.text(), '');
    assert.equal((await get(file, { 'if-none-match': etag })).status, 304);
    const slice = await get(file, { range: 'bytes=0-7' });
    assert.equal(slice.status, 206);
    assert.equal(slice.headers.get('content-encoding'), null);
    assert.deepEqual(Buffer.from(await slice.arrayBuffer()), Buffer.from(original).subarray(0, 8));
  }
  assert.equal((await get('/api/me')).headers.get('content-encoding'), null);
  assert.ok(encoded < raw * 0.5);
  t.diagnostic('HTML + CSS + JavaScript, bytes: ' + raw + ' -> ' + encoded);
});

const arena = (kit = {}, v = 3) => new Battle(72, { ...World.fresh(), next: 72, ...kit }, undefined, v);
const foe = () => ({ x: 0, y: 0.6, hp: 500, max: 1000, dot: 0, type: 0, incoming: 0 });
test('new hero casting, Resonance, shield retaliation and reinforcements', () => {
  for (const hero of [12, 13, 14, 15]) {
    const b = arena({ hero, engraving: 4 });
    b.skill = 0;
    b.hp = b.maxHP / 2;
    b.skillCast();
    assert.equal(b.resonance, 5);
    if (hero === 12) assert.equal(b.slowUntil, b.time + 7);
    if (hero === 13) assert.equal(b.storm, 5);
    if (hero === 14) {
      const initial = b.followers;
      for (let i = 0; i < 8; i++) b.damage(foe(), 600, 'bow');
      assert.equal(b.followers, initial + 1);
    }
    if (hero === 15) {
      const hp = b.hp;
      assert.ok(hp > b.maxHP / 2);
      b.hurt(5);
      assert.equal(b.hp, hp);
      assert.equal(b.rainCount, 12);
    }
  }
});
test('all four new weapon impacts and the fifth solar volley', () => {
  for (let weapon = 20; weapon <= 23; weapon++) {
    const b = arena({ weapon });
    const u = { ...foe(), x: 0.5, type: weapon === 20 ? 1 : 0 };
    b.strike({ u, d: 10, kind: World.weapons[weapon][6] });
    assert.equal(u.hp, weapon === 22 ? 470 : 490);
    if (weapon === 20) assert.equal(u.x, 0.3);
    if (weapon === 21) assert.equal(u.freeze, 0.4);
    if (weapon === 23) assert.equal(u.burn, 2);
  }
  const b = arena({ weapon: 23 });
  b.units.push(foe());
  b.shoot();
  b.volley = 4;
  b.shoot();
  assert.equal(b.shots.at(-1).d, 2 * b.shots[0].d);
});
test('engraving and rune proc on one volley, alternating gates trigger only on current rules', () => {
  const b = arena({ engraving: 2, rune: 4 });
  b.volley = 5;
  b.skill = 3;
  b.shoot();
  assert.equal(b.rainCount, 8);
  assert.equal(b.skill, 2.5);
  const aligned = (engraving) => {
    const f = arena({ engraving });
    f.units.push(foe());
    f.shoot();
    return f.shots[0].d;
  };
  assert.ok(Math.abs(aligned(1) / aligned(0) - 1.2) < 1e-8);
  for (const version of [2, 3]) {
    const f = arena({ engraving: version === 3 ? 3 : 0 }, version);
    const shield = f.shield;
    for (const side of [-1, 1, -1, 1]) {
      const g = f.choices[f.gateIndex];
      g.options = [
        { kind: 'add', v: 1 },
        { kind: 'add', v: 1 },
      ];
      f.time = g.t + 4;
      f.x = side;
      f.activateGate();
    }
    assert.equal(f.shield, shield + (version === 3 ? 2 : 0));
    assert.equal(f.rally, version === 3 ? 5 : 0);
  }
});
test('1.4 profile, expedition and new ad window', () => {
  const save = World.fresh();
  delete save.engraving;
  const migrated = World.read({ ...save, stars: Array(1800).fill(3), next: 1800 });
  assert.equal(migrated.engraving, 0);
  assert.equal(migrated.next, 1801);
  const run = { ...Replay.create(1800, save, randomUUID()), v: 2 };
  assert.equal(Replay.restore(run, save, undefined, ['map']).startWeapon, 19);
  for (const n of [9, 10, 99, 100, 2199, 2200]) assert.equal(World.adBreak(n), false);
  for (const n of [8, 11, 101]) assert.ok(World.adBreak(n));
});
test('grant and revoke heroes and arsenal independently in either order', async (t) => {
  const store = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => store.close());
  for (const sku of ['heroes', 'arms']) {
    const id = store.register(sku, sku, 'unused', 'unused');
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
    await assert.rejects(equip('hero', 15));
    await assert.rejects(equip('engraving', 4));
    const invoices = {};
    for (const key of ['heroes', 'arms']) {
      const order = store.shop.checkout(profile(), key);
      store.shop.demoConfirm(id, order.ref);
      invoices[key] = order.invoice;
    }
    await equip('hero', 15);
    await equip('engraving', 4);
    await equip('weapon', 23);
    assert.equal(World.ranked(profile().state), false);
    store.shop.revoke(invoices[sku]);
    assert.equal(profile().state.hero, sku === 'heroes' ? 0 : 15);
    assert.equal(profile().state.engraving, sku === 'arms' ? 0 : 4);
    assert.equal(profile().state.weapon, sku === 'arms' ? 0 : 23);
    assert.equal(profile().state.next, 1);
    assert.equal(World.ranked(World.rankedKit(profile().state)), true);
  }
});
