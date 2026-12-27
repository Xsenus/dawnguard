'use strict';
// Run npm run build:xsenplay, then node tests/xsenplay-live.cjs.
// Use a fresh guest on each viewport. Never load a personal browser profile.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { version } = require('../package.json');
const { limit } = require('../src/world');
const site = 'https://dawn.xsenplay.ru';
const portal = 'https://xsenplay.ru';
const build = path.join(__dirname, '../dist/channels/xsenplay');
const key = 'dawn.guards.save.v1.run';
const expected = new Map();
const failures = [];

function check(ok, description) {
  if (ok) return;
  failures.push(description);
  console.error('FAIL', description);
}

// Let Chromium issue the actual CORS requests and load the deployed scripts.
// Keep this test read-only even if the portal changes its guest behaviour.
async function allowGuest(route) {
  const request = route.request();
  const url = new URL(request.url());
  if (request.method() === 'GET' && url.origin === site) return route.continue();
  if (
    url.origin === portal &&
    ['POST', 'OPTIONS'].includes(request.method()) &&
    ['/xp-api/load', '/xp-api/check'].includes(url.pathname)
  ) return route.continue();
  return route.abort();
}

async function inspect(page, label) {
  const replies = new Map();
  const collect = (res) => {
    if (res.request().method() !== 'OPTIONS') replies.set(res.url(), res);
  };
  page.on('response', collect);
  try {
    const response = await page.goto(site + '/');
    assert.equal(response.status(), 200);
    await page.waitForSelector('xsen-play[data-started=true]', { state: 'attached' });
    const load = replies.get(portal + '/xp-api/load');
    assert.ok(load?.ok() && !(await load.json()).account, 'Expected anonymous XsenPlay load');
    assert.ok(await page.evaluate(() => !window.xsenPlayer), 'Expected guest');
    assert.ok(replies.get(site + '/xplay/sync.js')?.ok(), 'Missing XsenPlay loader');
    const entry = await page.locator('script[data-entry]').getAttribute('data-entry');
    const style = await page.locator('link[rel=stylesheet]').first().getAttribute('href');
    const description = await page.locator('meta[name=description]').getAttribute('content');
    console.log(label, entry, style, description.match(/[\d ]+ битв/)?.[0]?.trim());
    for (const asset of [entry, style]) {
      const file = new URL(asset, site);
      const ref = expected.get(file.pathname);
      check(file.origin === site && ref, label + ' unexpected asset ' + file.pathname);
      const reply = replies.get(file.href);
      if (ref) check(reply?.ok() && ref.equals(await reply.body()), label + ' bytes differ ' + asset);
    }
    check(await page.locator('#air[data-act=air]').count() === 1, label + ' missing airship button');
    check(description.includes(limit.toLocaleString('en-US').replaceAll(',', ' ') + ' битв'),
      label + ' expected ' + limit + ' battles');
  } finally {
    page.off('response', collect);
  }
}

async function exercise(browser, width, height) {
  const label = width + 'x' + height;
  const context = await browser.newContext({
    viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    serviceWorkers: 'block', extraHTTPHeaders: { 'Cache-Control': 'no-cache' },
  });
  try {
    await context.route('**/*', allowGuest);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', (err) => check(false, label + ' ' + err.message));
    const cd = await context.newCDPSession(page);
    const touch = (type, ...points) => cd.send('Input.dispatchTouchEvent', {
      type: 'touch' + type, touchPoints: points.map(([x, y, id = 1]) => ({ x, y, id })),
    });
    const center = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box, label + ' missing ' + selector);
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    const start = async () => {
      await page.tap('#home [data-act=start]');
      await page.waitForSelector('#arena:not([hidden])');
    };
    const run = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
    const pause = async () => {
      await page.tap('[data-act=pause]');
      await page.waitForSelector('#paper [data-act=resume]');
      return run();
    };
    const resume = () => page.tap('#paper [data-act=resume]');
    const test = (ok, detail) => check(ok, label + ' ' + detail);
    await inspect(page, label);
    assert.equal(await run(), null, 'Expected fresh guest');
    await start();
    await page.waitForTimeout(2200);
    const before = await pause();
    assert.ok(before?.steps > 0);
    // On short screens the exit button is below the fold. Use a visible
    // pause control, otherwise the touch could miss the browser entirely.
    const exit = await center('#paper [data-act=home]');
    const target = exit[1] < height ? exit : await center('#paper [data-act=resume]');
    assert.ok(target[1] > 0 && target[1] < height, 'No visible pause control');
    await resume();
    await touch('Start', [target[0] - 4, target[1]]);
    await touch('Move', target);
    await page.waitForTimeout(90);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await touch('End');
    await page.waitForTimeout(320);
    const home = await page.isVisible('#home');
    const paused = await page.isVisible('#paper [data-act=resume]');
    test(!home && paused, home ? 'release after blur opened the lobby' : 'release dismissed pause');
    // Keep measuring the other controls even on a stale deployment.
    if (home) await start();
    else if (paused) await resume();

    const left = [width * 0.2, height * 0.58], right = [width * 0.8, height * 0.58];
    const drag = async (from, to) => {
      await touch('Start', from);
      await touch('Move', to);
      await page.waitForTimeout(150);
      await touch('End');
      await page.waitForTimeout(120);
    };
    await drag(left, right);
    assert.ok(await page.isVisible('#arena') && !await page.isVisible('#modal'), 'Drag left combat');
    test((await pause()).moves.at(-1)?.[1] > 300000, 'drag failed to steer right');
    await resume();
    await drag(await center('#battleInfo'), left);
    test((await pause()).moves.at(-1)?.[1] < -300000, 'HUD drag failed to steer left');
    await resume();
    await touch('Start', left);
    await touch('Start', left, [...right, 2]);
    await page.waitForTimeout(150);
    await touch('Cancel');
    test((await pause()).moves.at(-1)?.[1] < -300000, 'second finger took steering');
    await resume();
    const cast = await center('#cast');
    await touch('Start', right);
    await touch('Start', right, [...cast, 2]);
    await page.waitForTimeout(180);
    await touch('End');
    const skill = await pause();
    test(skill.moves.at(-1)?.[1] > 300000, 'new gesture after cancellation failed');
    test(skill.moves.filter((m) => m[2] & 1).length === 1, 'expected one cast while steering');
    await resume();
    await drag(left, await center('[data-act=pause]'));
    assert.equal(await page.isVisible('#modal'), false, 'drag activated pause');
    await pause();
    await page.tap('#paper [data-act=home]');
    await page.waitForSelector('#home:not([hidden])');
    const saved = await run();
    assert.equal(saved.id, before.id);
    assert.ok(saved.steps > before.steps);
    await inspect(page, label + ' reload');
    assert.deepEqual(await run(), saved, 'checkpoint changed on reload');
    assert.equal(await page.textContent('#home .fight span'), 'Продолжить');
    await start();
    await page.waitForTimeout(450);
    const after = await pause();
    assert.equal(after.id, saved.id);
    assert.equal(after.n, saved.n);
    assert.ok(after.steps > saved.steps);
    console.log(label, 'guest checkpoint resumed on level', after.n, saved.steps, '->', after.steps);
  } finally {
    await context.close();
  }
}

async function main() {
  const index = path.join(build, 'index.html');
  assert.ok(fs.existsSync(index), 'Run npm run build:xsenplay first');
  const html = fs.readFileSync(index, 'utf8');
  for (const asset of html.match(/\/assets\/(?:dawn-[a-f0-9]+\.js|style-[a-f0-9]+\.css)/g) || []) {
    expected.set(asset, fs.readFileSync(path.join(build, asset)));
  }
  assert.equal(expected.size, 2, 'Missing game script or stylesheet in local build');
  console.log(site, 'expected', version, ...expected.keys());
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  });
  try {
    for (const [width, height] of [[375, 812], [812, 375], [390, 844]]) {
      try {
        await exercise(browser, width, height);
      } catch (e) {
        check(false, width + 'x' + height + ' ' + e.message);
      }
    }
  } finally {
    await browser.close();
  }
  if (failures.length) throw Error(failures.length + ' failed checks. Live site does not match the verified build.');
  console.log('XsenPlay build, touch and guest saves passed.');
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
