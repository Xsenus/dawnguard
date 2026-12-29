'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {randomBytes} = require('node:crypto');
const World = require('../src/world');
const AsyncFunction = (async () => {}).constructor;
const create = new AsyncFunction('dawnChannel', 'dawnPurchases', 'window', 'location', 'localStorage',
  readFileSync(require.resolve('../src/channels'), 'utf8') + '\nreturn DawnPortal;');
const KEY = 'dawn.guards.save.v1', RUN = KEY + '.run';
function store() {
  const rows = new Map();
  return {
    getItem: (k) => rows.get(k) ?? null,
    setItem: (k, v) => rows.set(k, String(v)),
    removeItem: (k) => rows.delete(k),
  };
}
function ya(cloud, local = store(), beforeWrite) {
  const player = {
    getUniqueID: () => 'tester',
    getData: async () => ({...cloud}),
    setData: async (data) => {
      await beforeWrite?.();
      Object.assign(cloud, data);
    },
  };
  const sdk = {getPlayer:async () => player};
  return create('yandex', false, {YaGames:{init:async () => sdk}}, {}, local);
}
test('A stale device changing settings cannot overwrite cloud victories on reopen', async () => {
  const cloud = {}, local = store();
  const one = await ya(cloud, local);
  one.storage.setItem(KEY, JSON.stringify(World.fresh()));
  await one.flush();
  const two = await ya(cloud);
  const state = JSON.stringify({...World.fresh(), stars:[3, 2], next:3});
  two.storage.setItem(KEY, state);
  await two.flush();
  const before = cloud.dawn_v1;
  one.storage.setItem(KEY, JSON.stringify({...World.fresh(), muted:true}));
  await one.flush();
  const reopened = await ya(cloud, local);
  await reopened.flush();
  assert.equal(cloud.dawn_v1, before);
  assert.equal(reopened.storage.getItem(KEY), state);
});
test('An interrupted checkpoint retries against unchanged cloud data', async () => {
  const cloud = {}, local = store();
  const one = await ya(cloud, local, async () => { throw Error('offline'); });
  const state = JSON.stringify({...World.fresh(), muted:true});
  one.storage.setItem(KEY, state);
  one.storage.setItem(RUN, JSON.stringify({v:28,steps:30}));
  await one.flush();
  assert.equal(cloud.dawn_v1, undefined);
  const reconnected = await ya(cloud, local);
  await reconnected.flush();
  const fresh = await ya(cloud);
  assert.equal(fresh.storage.getItem(KEY), state);
  assert.equal(JSON.parse(fresh.storage.getItem(RUN)).steps, 30);
});
test('An urgent checkpoint during an in-flight save bypasses the normal delay', async () => {
  const cloud = {};
  const first = Promise.withResolvers(), release = Promise.withResolvers(), second = Promise.withResolvers();
  let writes = 0;
  const portal = await ya(cloud, store(), async () => {
    if (++writes === 1) { first.resolve(); await release.promise; }
    else second.resolve();
  });
  portal.storage.setItem(KEY, JSON.stringify(World.fresh()));
  const writing = portal.flush();
  await first.promise;
  portal.storage.setItem(RUN, JSON.stringify({v:28, steps:42}));
  await portal.flush();
  release.resolve();
  await writing;
  await second.promise;
  await new Promise((resolve) => setImmediate(resolve));
  const other = await ya(cloud);
  assert.equal(JSON.parse(other.storage.getItem(RUN)).steps, 42);
  assert.equal(writes, 2);
});
for (const channel of ['ok','vk']) {
  test(channel + ' concurrent writes cannot mix cloud checkpoint chunks', async () => {
    const data = new Map(), held = Promise.withResolvers(), resume = Promise.withResolvers();
    const client = (slow = false) => create(channel, false, {vkBridge:{
      isEmbedded: () => true, subscribe: () => {}, supportsAsync: async () => false,
      send:async (method, args) => {
        if (method === 'VKWebAppInit') return {result:true};
        if (method === 'VKWebAppStorageGet')
          return {keys:args.keys.map((key) => ({key, value:data.get(key) || ''}))};
        assert.equal(method, 'VKWebAppStorageSet');
        assert.ok(args.value.length <= 3000);
        if (slow && args.key.endsWith('_1') && args.value) {
          held.resolve();
          await resume.promise;
        }
        data.set(args.key, args.value);
        return {result:true};
      },
    }}, {search:'?vk_user_id=5&vk_app_id=2&vk_client=' + channel}, store());
    const a = await client(true), b = await client();
    const state = () => JSON.stringify({...World.fresh(), sample:randomBytes(10500).toString('hex')});
    const winner = state();
    a.storage.setItem(KEY, state());
    b.storage.setItem(KEY, winner);
    const writing = a.flush();
    await held.promise;
    await b.flush();
    const published = data.get('dawn_v1');
    assert.equal((await client()).storage.getItem(KEY), winner);
    resume.resolve();
    await writing;
    assert.equal(data.get('dawn_v1'), published);
    assert.equal((await client()).storage.getItem(KEY), winner);
  });
}

for (const channel of ['ok', 'vk']) {
  for (const offline of [false, true]) {
    test(channel + ' remembers a hide before Init, offline=' + offline, async () => {
      let listener;
      const portal = await create(channel, false, {vkBridge:{
        isEmbedded: () => true,
        subscribe: fn => { listener = fn; },
        async send(method) {
          assert.equal(method, 'VKWebAppInit');
          listener?.({detail:{type:'VKWebAppViewHide'}});
          if (offline) throw Error('offline');
          return {result:true};
        },
      }}, {search:''}, store());
      const states = [];
      portal.ready(hidden => states.push(hidden));
      assert.equal(portal.hidden, true);
      listener({detail:{type:'VKWebAppViewRestore'}});
      assert.deepEqual(states, [true, false]);
    });
  }
}
