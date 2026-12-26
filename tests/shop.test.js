'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { createServer } = require('../server.js');
const { openProfiles } = require('../server/profile');
const World = require('../src/world');
const Battle = require('../src/battle');
const Replay = require('../src/replay');
const config = () => ({
  DAWN_PAY_MODE: 'test',
  DAWN_RK_LOGIN: 'demo-store',
  DAWN_RK_TEST_PASSWORD1: randomUUID(),
  DAWN_RK_TEST_PASSWORD2: randomUUID(),
});
const sign = (s) => createHash('sha256').update(s).digest('hex');
test('purchase, replayed notification, profile restore and verified refund', () => {
  const env = config();
  const store = openProfiles(':memory:', { env });
  try {
    const id = store.register('Альта', 'альта', 'unused', 'unused');
    const profile = () => store.profile(id);
    const { fields: f } = store.shop.checkout(profile(), 'arms', 'test@example.org');
    assert.equal(f.IsTest, '1');
    assert.equal(f.OutSum, '149.00');
    assert.equal(
      f.SignatureValue,
      sign(
        [
          env.DAWN_RK_LOGIN,
          f.OutSum,
          f.InvId,
          f.Receipt,
          env.DAWN_RK_TEST_PASSWORD1,
          'Shp_order=' + f.Shp_order,
        ].join(':'),
      ),
    );
    assert.equal(JSON.parse(decodeURIComponent(f.Receipt)).items[0].sum, 149);
    assert.deepEqual(profile().rights, []);
    assert.equal(store.shop.checkout(profile(), 'arms', 'test@example.org').fields.InvId, f.InvId);
    const receipt = new URLSearchParams({
      OutSum: '149.000000',
      InvId: f.InvId,
      Shp_order: f.Shp_order,
      IsTest: '1',
      SignatureValue: sign(
        '149.000000:' + f.InvId + ':' + env.DAWN_RK_TEST_PASSWORD2 + ':Shp_order=' + f.Shp_order,
      ),
    });
    assert.equal(store.shop.confirm(receipt), 'OK' + f.InvId);
    assert.equal(store.shop.confirm(receipt), 'OK' + f.InvId);
    assert.deepEqual(profile().rights, ['arms']);
    assert.equal(profile().revision, 1);
    assert.throws(() => store.shop.checkout(profile(), 'arms', 'test@example.org'));
    store.shop.revoke(+f.InvId);
    store.shop.confirm(receipt);
    assert.deepEqual(profile().rights, []);
    assert.equal(profile().revision, 2);
  } finally {
    store.close();
  }
});
test('off mode never creates orders, free progress earns every perk', () => {
  const store = openProfiles(':memory:');
  try {
    const id = store.register('Тест', 'тест', 'unused', 'unused');
    assert.throws(() => store.shop.checkout(store.profile(id), 'map', null));
    assert.equal(store.shop.options(id).ad, null);
    const s = World.read({ ...World.fresh(), stars: Array(World.weapons.at(-1)[1] - 1).fill(1) });
    for (const [sku] of World.products) assert.ok(World.access(s, [], sku));
    assert.equal(World.read({ ...World.fresh(), stars: Array(1000).fill(3), next: 1000 }).next, 1001);
    assert.throws(() => World.read({ ...World.fresh(), weapon: 15 }));
  } finally {
    store.close();
  }
});
test('demo checkout persists on the account and grants no free wins or ranking', async (t) => {
  const server = createServer({ file: ':memory:', env: { DAWN_PAY_MODE: 'demo' } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  async function call(path, body) {
    const res = await fetch(root + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json', 'X-Dawn': '1' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    assert.equal(res.status, 200, path);
    return res.json();
  }
  const creds = { name: 'Мастер', password: randomUUID() };
  let { profile: p } = await call('register', creds);
  for (const sku of ['map', 'arms', 'ads']) {
    const { ref } = await call('checkout', {
      player: p.id,
      sku,
      price: { map: 199, arms: 149, ads: 40 }[sku],
    });
    await call('demo', { player: p.id, ref });
  }
  cookie = '';
  p = (await call('login', creds)).profile;
  assert.deepEqual(p.rights, ['ads', 'arms', 'map']);
  assert.equal((await call('shop')).ad, null);
  assert.equal(p.state.stars.length, 0);
  const sync = async (action) => {
    p = (await call('sync', { player: p.id, revision: p.revision, id: randomUUID(), ...action })).profile;
  };
  const fight = async (n) => {
    const run = Replay.create(n, p.state, randomUUID()),
      b = require('./balance').simulate(n, p.state, true, 1 / 60, (battle, cast) =>
        Replay.step(battle, run, cast && battle.skill <= 0),
      );
    assert.equal(b.status, 'won');
    await sync({ id: run.id, type: 'fight', run });
  };
  await fight(7);
  assert.equal(p.state.next, 1);
  assert.ok(p.state.expeditions[7]);
  assert.equal(p.state.gold, 0);
  await sync({ type: 'equip', slot: 'weapon', value: 15 });
  await sync({ type: 'equip', slot: 'rune', value: 4 });
  await fight(1);
  assert.equal(p.state.next, 2);
  assert.equal(p.score, 0);
  await sync({ type: 'equip', slot: 'weapon', value: 0 });
  await sync({ type: 'equip', slot: 'rune', value: 0 });
  await fight(1);
  assert.ok(p.score > 0);
  assert.equal(p.victories, 1);
});
test('four hero spells and four runes apply distinct combat effects', () => {
  const s = World.fresh();
  for (let i = 4; i < 8; i++) {
    const b = new Battle(1, { ...s, hero: i });
    b.skill = 0;
    b.skillCast();
    assert.ok([b.shield, b.rage, b.solar, b.rainCount][i - 4] > 0);
  }
  for (let i = 1; i <= 4; i++) {
    let proc = false;
    const b = new Battle(1, { ...s, rune: i }, (k, v) => {
      if (k === 'rune' && v === i) proc = true;
    });
    for (let j = 0; j < 3200 && b.status === 'battle'; j++) b.tick(1 / 60);
    assert.ok(proc, 'Rune ' + i);
  }
});
test('form callbacks, redirects and repeated notifications over HTTP', async (t) => {
  const env = config();
  const server = createServer({ file: ':memory:', env });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port + '/api/';
  const headers = { 'X-Dawn': '1', 'Content-Type': 'application/json' };
  const create = await fetch(root + 'register', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: 'Лучник', password: randomUUID() }),
  });
  const player = (await create.json()).profile.id;
  headers.cookie = create.headers.get('set-cookie').split(';')[0];
  const rights = async () => (await (await fetch(root + 'me', { headers })).json()).profile.rights;
  const { fields } = await (
    await fetch(root + 'checkout', {
      method: 'POST',
      headers,
      body: JSON.stringify({ player, sku: 'map', price: 199, email: 'qa@example.org' }),
    })
  ).json();
  const notify = (route, body) =>
    fetch(root + 'payment/' + route, { method: 'POST', body: new URLSearchParams(body), redirect: 'manual' });
  const invoice = fields.InvId,
    ref = fields.Shp_order;
  const receipt = {
    InvId: invoice,
    OutSum: fields.OutSum,
    Shp_order: ref,
    SignatureValue: sign(
      [fields.OutSum, invoice, env.DAWN_RK_TEST_PASSWORD2, 'Shp_order=' + ref].join(':'),
    ).toUpperCase(),
  };
  for (const name of ['success', 'fail']) {
    const response = await notify(name, receipt);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), '/?payment=' + (name === 'fail' ? 'cancel' : 'return'));
    assert.deepEqual(await rights(), []);
  }
  for (const _ of [1, 2]) assert.equal(await (await notify('result', receipt)).text(), 'OK' + invoice);
  assert.deepEqual(await rights(), ['map']);
});
test('drain accepts pending payment across restart, off preserves it and refund clears early equipment', async (t) => {
  const fs = require('node:fs'),
    path = require('node:path');
  const folder = fs.mkdtempSync(path.resolve('data-test-shop-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'db.sqlite');
  const origin = 'https://game.example.org';
  const env = {
    DAWN_PAY_MODE: 'live',
    DAWN_RK_LOGIN: 'example',
    DAWN_RK_LIVE_PASSWORD1: randomUUID(),
    DAWN_RK_LIVE_PASSWORD2: randomUUID(),
    DAWN_SELLER: 'QA',
    DAWN_RECEIPTS: 'confirmed',
    DAWN_SUPPORT: 'qa@example.org',
    DAWN_TERMS: origin + '/terms',
    DAWN_PRIVACY: origin + '/privacy',
  };
  assert.throws(() => openProfiles(file, { origin, env: { ...env, DAWN_RECEIPTS: undefined } }));
  let store = openProfiles(file, { origin, env });
  const id = store.register('Маяк', 'маяк', 'unused', 'unused');
  const { fields: f } = store.shop.checkout(store.profile(id), 'arms', 'qa@example.org');
  store.close();
  store = openProfiles(file, { origin, env: { ...env, DAWN_PAY_MODE: 'drain' } });
  assert.equal(store.shop.options(id).enabled, false);
  const receipt = new URLSearchParams({
    InvId: f.InvId,
    OutSum: f.OutSum,
    Shp_order: f.Shp_order,
    SignatureValue: sign(
      [f.OutSum, f.InvId, env.DAWN_RK_LIVE_PASSWORD2, 'Shp_order=' + f.Shp_order].join(':'),
    ),
  });
  store.shop.confirm(receipt);
  store.close();
  store = openProfiles(file);
  try {
    assert.deepEqual(store.profile(id).rights, ['arms']);
    for (const [slot, value] of [
      ['weapon', 15],
      ['rune', 4],
    ])
      await store.apply(id, {
        player: id,
        revision: store.profile(id).revision,
        id: randomUUID(),
        type: 'equip',
        slot,
        value,
      });
    const p = store.profile(id);
    assert.equal(p.state.weapon, 15);
    assert.equal(p.state.rune, 4);
    store.shop.revoke(+f.InvId);
    assert.equal(store.profile(id).state.weapon, 0);
    assert.equal(store.profile(id).state.rune, 0);
    assert.deepEqual(store.profile(id).rights, []);
  } finally {
    store.close();
  }
});
