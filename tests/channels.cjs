'use strict';
// All browser requests are intercepted. There is no network, real SDK or payment.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const World = require('../src/world');
const Replay = require('../src/replay');
const root = path.resolve(__dirname, '../dist/channels');
const fake = () => {
  const signals = {};
  let listener;
  window.eventLog = [];
  window.hideGame = () => {
    signals.game_api_pause?.();
    listener?.({detail:{type:'VKWebAppViewHide'}});
  };
  window.showGame = () => {
    signals.game_api_resume?.();
    listener?.({detail:{type:'VKWebAppViewRestore'}});
  };
  window.YaGames = {init:async () => ({
    on:(name, fn) => { signals[name] = fn; },
    features:{
      LoadingAPI:{ready:() => eventLog.push('ready')},
      GameplayAPI:{start:() => eventLog.push('start'), stop:() => eventLog.push('stop')},
    },
    getPlayer:async () => ({
      getUniqueID:() => 'demo',
      getData:() => readData(),
      setData:(data) => writeData(data),
    }),
    getPayments:async () => ({
      getPurchases:() => readOrders(),
      getCatalog:() => [{id:'map', price:'12 YAN'}, {id:'heroes', price:'23 YAN'}, {id:'invalid', price:'1 YAN'}],
      purchase:({id}) => makeOrder(id),
    }),
    adv:{showFullscreenAdv:({callbacks}) => callbacks.onError()},
  })};
  window.vkBridge = {
    isEmbedded:() => true,
    supportsAsync:async () => true,
    subscribe:(fn) => { listener=fn; },
    send:async (method, args) => {
      if (method === 'VKWebAppInit') return {result:true};
      if (method === 'VKWebAppStorageGet') {
        const data = await readData();
        return {keys:args.keys.map((key) => ({key,value:data[key] || ''}))};
      }
      if (method === 'VKWebAppStorageSet') {
        if (args.value.length > 3000) throw Error('Chunk overflow');
        await writeData({[args.key]:args.value});
        return {result:true};
      }
      throw Error(method);
    },
  };
};

async function test(browser, channel, payments = false, offline = false, recovery = false) {
  const folder = path.join(root, channel);
  const errors = [], bought = [], remote = {};
  let attempts = 0;
  let lookupFailed = recovery;
  if (recovery) {
    const save = {...World.fresh(), hero:20, stars:[3,3], next:3};
    const run = Replay.create(100, save, 'test-expedition-100');
    run.steps = 15;
    Replay.restore(run, save, undefined, ['map','heroes']);
    remote.dawn_v1 = 'J' + JSON.stringify({v:1, ts:1, save:JSON.stringify(save), run:JSON.stringify(run)});
    bought.push('heroes', 'map');
  }
  async function open(mobile) {
    const page = await browser.newPage({viewport:mobile ? {width:390,height:844} : {width:1366,height:820}});
    page.setDefaultTimeout(9000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.exposeFunction('readData', () => remote);
    await page.exposeFunction('writeData', (data) => {
      if (offline) throw Error('Quota');
      Object.assign(remote, data);
    });
    await page.exposeFunction('readOrders', () => {
      if (lookupFailed) throw Error('No entitlement service');
      return bought.map((productID) => ({productID}));
    });
    await page.exposeFunction('makeOrder', (id) => {
      attempts++;
      if (id === 'map') bought.push(id);
      return {productID:id};
    });
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/sdk.js' || url.pathname === '/assets/bridge.js')
        return route.fulfill({body:'(' + fake.toString() + ')()',contentType:'text/javascript'});
      if (url.origin !== 'http://127.0.0.1:18088' || !/^\/(?:assets\/[a-z0-9./-]+)?$/.test(url.pathname)) {
        errors.push(url.href);
        return route.abort();
      }
      const file = path.join(folder, url.pathname === '/' ? 'index.html' : url.pathname);
      if (!fs.existsSync(file)) {
        errors.push('Missing ' + file);
        return route.abort();
      }
      if (payments && file.endsWith('.js')) {
        const source = fs.readFileSync(file, 'utf8');
        return route.fulfill({contentType:'text/javascript',body:source.replace('const dawnPurchases = false;', 'const dawnPurchases = true;')});
      }
      return route.fulfill({path:file});
    });
    await page.goto('http://127.0.0.1:18088/?vk_user_id=54&vk_app_id=82&vk_client=' + channel);
    await page.getByRole('heading',{name:'Стражи Рассвета'}).waitFor();
    return page;
  }
  const page = await open(channel === 'rustore');
  if (recovery) {
    const initial = remote.dawn_v1;
    await page.getByRole('button',{name:'Выключить звук'}).click();
    await page.waitForTimeout(420);
    assert.equal(remote.dawn_v1, initial, 'failed purchase lookup must not replace the campaign');
    lookupFailed = false;
    await page.reload();
    await page.getByRole('button',{name:'Продолжить',exact:true}).click();
    await page.getByRole('region',{name:'Бой'}).waitFor();
    await page.waitForTimeout(520);
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.waitForTimeout(500);
    assert.notEqual(remote.dawn_v1, initial, 'exit must capture and flush before the regular throttle');
    const snapshot = JSON.parse(require('node:zlib').gunzipSync(Buffer.from(remote.dawn_v1.slice(1),'base64')));
    assert.equal(JSON.parse(snapshot.run).n, 100);
    assert.ok(JSON.parse(snapshot.run).steps > 15);
    assert.equal(JSON.parse(snapshot.save).hero, 20);
    await page.close();
    assert.deepEqual(errors,[]);
    console.log(channel,'inventory failure, expedition resume and exit checkpoint passed');
    return;
  }
  if (!payments) {
    const ads = ['yandex','vk','ok'].includes(channel);
    const paper = page.locator('#paper');
    await page.locator('#links [data-act="shop"]').click();
    const shop = await paper.innerText();
    assert.equal(shop.includes('Тихий поход'), ads);
    assert.equal(shop.includes('Реклама и награды'), ads);
    assert.doesNotMatch(shop, /₽|купить|покупк|оплат|скидк/i);
    if (!ads) assert.doesNotMatch(shop, /реклам|150 звёзд/i);
    assert.equal(await paper.locator('.offer [data-act="map"]').count(), ads ? 2 : 1);
    assert.equal(await paper.locator('.offer [data-act="heroes"]').count(), 1);
    await paper.locator('[data-act="perks"].link').click();
    const help = await paper.innerText();
    assert.match(help, /Вольный путь/);
    assert.equal(help.includes('Тихий поход'), ads);
    if (!ads) assert.doesNotMatch(help, /реклам|150 звёзд/i);
    assert.doesNotMatch(help, /₽|купить|покупк|оплат|скидк|цена набора/i);
    await paper.locator('[data-act="shop"]').click();
    await page.keyboard.press('Escape');
  }
  if (channel === 'yandex') {
    await page.locator('#links [data-act="shop"]').click();
    const buttons = page.locator('[data-act="platformBuy"]');
    assert.equal(await buttons.count(), payments ? 2 : 0);
    if (payments) {
      await page.getByText('Купить · 23 YAN').click();
      await page.locator('#paper:not([aria-busy])').waitFor();
      assert.equal(await buttons.count(), 2, 'unconfirmed order must not grant access');
      await page.getByText('Купить · 12 YAN').click();
      await page.locator('#paper:not([aria-busy])').waitFor();
      assert.equal(await buttons.count(), 1);
      assert.deepEqual(bought,['map']);
      assert.equal(attempts, 2);
      await page.reload();
      await page.locator('#links [data-act="shop"]').click();
      assert.equal(await buttons.count(), 1, 'restore ownership after reload');
    }
    await page.keyboard.press('Escape');
  }
  await page.getByRole('button',{name:'Выключить звук'}).click();
  await page.getByRole('button',{name:'В бой',exact:true}).click();
  await page.getByRole('region',{name:'Бой'}).waitFor();
  await page.locator('#begin').click();
  await page.waitForTimeout(650);
  if (['vk','ok','yandex'].includes(channel)) {
    await page.evaluate(() => window.hideGame());
    await page.evaluate(() => window.showGame());
    if (channel === 'yandex')
      assert.deepEqual(await page.evaluate(() => window.eventLog), ['ready','start','stop']);
  } else await page.keyboard.press('p');
  await page.locator('#modal').getByText('Пауза',{exact:true}).waitFor();
  if (['vk','ok','yandex'].includes(channel) && !offline) {
    await page.waitForTimeout(5400);
    assert.ok(remote.dawn_v1);
    await page.close();
    const second = await open(true);
    await second.getByRole('button',{name:'Включить звук'}).waitFor();
    await second.getByRole('button',{name:'Продолжить',exact:true}).click();
    await second.getByRole('region',{name:'Бой'}).waitFor();
    await second.close();
  } else {
    await page.reload();
    await page.getByRole('button',{name:'Продолжить',exact:true}).waitFor();
    await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log(channel, payments ? 'purchase + restore' : '', offline ? 'quota' : '', 'passed');
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  });
  try {
    await test(browser,'yandex',true,false,true);
    await test(browser,'yandex',true);
    await test(browser,'yandex',false,true);
    for (const channel of ['vk','ok','rustore','xsenplay']) await test(browser,channel);
  } finally { await browser.close(); }
})().catch((error) => {console.error(error); process.exitCode = 1;});
