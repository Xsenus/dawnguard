'use strict';
// Exercise Chrome's native touch-to-click synthesis. dispatchEvent on the DOM
// would miss a click retargeted to a control that opened underneath a finger.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const http = require('node:http');
const channel = process.argv[2];
const portable = channel === 'portable';
if (channel && !portable && !['xsenplay', 'rustore'].includes(channel))
  throw Error('Use xsenplay, rustore or portable');
async function run(browser, url, width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  page.setDefaultTimeout(portable ? 15000 : 5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Drive the game clock and inspect the same replay that the normal pause saves.
  await page.addInitScript(() => {
    // Count only the steering pointer sprite on the real battlefield.
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    window.markers = 0;
    CanvasRenderingContext2D.prototype.drawImage = function (src, ...args) {
      if (this.canvas.id === 'field' && src.width === 96 && src.height === 144) window.markers++;
      return draw.call(this, src, ...args);
    };
    let now = 0,
      callback;
    window.requestAnimationFrame = (fn) => {
      callback = fn;
    };
    window.advance = (count) => {
      now = Math.max(performance.now(), now);
      while (count--) callback((now += 50));
    };
  });
  const cd = await page.context().newCDPSession(page);
  const send = (type, ...points) =>
    cd.send('Input.dispatchTouchEvent', {
      type: 'touch' + type,
      touchPoints: points.map(([x, y, id = 1]) => ({ x, y, id })),
    });
  const center = async (selector) => {
    const rect = await page.locator(selector).boundingBox();
    assert.ok(rect, selector);
    return [rect.x + rect.width / 2, rect.y + rect.height / 2];
  };
  const advance = (n) => page.evaluate((count) => window.advance(count), n);
  const blur = () => page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const checkpoint = async () => {
    const key = (channel === 'rustore' ? 'dawn:rustore:local:' : '') + 'dawn.guards.save.v1.run';
    const data = await page.evaluate((name) => localStorage.getItem(name), key);
    return JSON.parse(data);
  };
  if (portable) {
    // Grant the document a storage origin, while denying every external resource.
    await page.route('**/*', (route) => {
      if (route.request().url() === url + '/' && route.request().isNavigationRequest())
        return route.continue();
      errors.push('Portable game requested ' + route.request().url().slice(0, 100));
      return route.abort();
    });
  } else if (channel) {
    // Serve the unmodified public channel package in isolation, no external SDK.
    await page.route('**/*', (route) => {
      const { pathname, origin } = new URL(route.request().url());
      if (origin !== url || !/^\/(?:assets\/[a-z0-9./-]+)?$/.test(pathname)) return route.abort();
      return route.fulfill({
        path: path.join(__dirname, '../dist/channels', channel, pathname === '/' ? 'index.html' : pathname),
      });
    });
  }
  await page.goto(url);
  assert.equal(
    await page.locator('meta[name=application-version]').getAttribute('content'),
    require('../package.json').version,
    'build version',
  );
  if (width === 375) {
    await page.tap('[data-act=bestiary]');
    await page.fill('#huntQuery', '650');
    await page.tap('[data-act=sparBoss]');
    await page.waitForSelector('#arena:not([hidden])');
    await page.tap('#begin');
    await advance(44);
    assert.match(await page.textContent('#bossMove'), /Серп восхода/);
    await page.tap('[data-act=pause]');
    await page.tap('[data-act=returnKit]');
    assert.equal(await page.inputValue('#huntQuery'), '650');
    await page.tap('#paper [data-act=close]');
  }
  await page.tap('[data-act=start]');
  await page.waitForSelector('#arena:not([hidden])');
  await page.tap('#begin');
  await advance(50);
  await page.tap('[data-act=pause]');
  // A device-only preference must neither replace the paused run nor
  // follow the player across devices. Do this before the two-finger test.
  const before = await checkpoint();
  const castWidth = await page.locator('#cast').evaluate((el) => el.offsetWidth);
  await page.tap('#paper [data-act=settings]');
  assert.equal(await page.inputValue('#handControls'), 'right');
  await page.locator('#handControls').selectOption('left');
  await page.tap('[data-act=sizeControls]');
  const hint = page.locator('#paper [data-act=soundHints]');
  assert.equal(await hint.getAttribute('aria-checked'), 'true');
  await hint.tap();
  assert.equal(await hint.getAttribute('aria-checked'), 'false');
  assert.equal(await page.evaluate(() => localStorage.getItem('dawn.soundHints.v1')), '0');
  assert.equal(await page.locator('[data-key=tips]').getAttribute('aria-checked'), 'true');
  await page.tap('#paper [data-act=close]');
  assert.deepEqual(await checkpoint(), before);
  assert.equal(await page.evaluate(() => localStorage.getItem('dawn.controls.v1')), 'left-large');
  assert.ok((await center('#cast'))[0] < width / 2);
  assert.ok(await page.locator('#cast').evaluate((el, w) => el.offsetWidth > w, castWidth));
  // In landscape the exit button can be below the fold. A false pass is
  // possible if the touch misses the screen and blur alone pauses the game.
  const exit = await center('#paper [data-act=home]');
  const target = exit[1] < height ? exit : await center('#paper [data-act=resume]');
  assert.ok(target[1] > 0 && target[1] < height, 'Expected a visible pause button');
  await page.tap('[data-act=resume]');
  await send('Start', [target[0] - 4, target[1]]);
  await send('Move', target);
  await advance(2);
  await blur();
  await send('End');
  await advance(2);
  assert.equal(
    await page.isVisible('#home'),
    false,
    'releasing the movement finger must not exit to the lobby',
  );
  assert.ok(await page.isVisible('#paper [data-act=resume]'), 'real blur pauses the game');
  await page.tap('[data-act=resume]');
  const bar = await center('#battleInfo');
  const left = [width * 0.2, height * 0.58],
    right = [width * 0.8, height * 0.58];
  await send('Start', bar);
  await send('Move', right);
  await advance(3);
  await send('End');
  await page.tap('[data-act=pause]');
  assert.ok((await checkpoint()).moves.at(-1)?.[1] > 300000, 'dragging from HUD steers');
  await page.tap('[data-act=resume]');
  await send('Start', left);
  await send('Start', left, [...right, 2]);
  await advance(2);
  await send('Cancel');
  await page.tap('[data-act=pause]');
  assert.ok((await checkpoint()).moves.at(-1)[1] < -300000, 'second finger must not steal steering');
  await page.tap('[data-act=resume]');
  const cast = await center('#cast');
  await send('Start', right);
  await send('Start', right, [...cast, 2]);
  await advance(4);
  await send('End');
  await advance(4);
  await page.tap('[data-act=pause]');
  const run = await checkpoint();
  assert.ok(run.moves.at(-1)[1] > 300000, 'new gesture after cancel');
  assert.equal(run.moves.filter((m) => m[2] & 1).length, 1, 'one cast while steering');
  await page.tap('[data-act=resume]');
  // A cooldown covers a large patch of the field under the player's thumb.
  // Resting on it should do nothing, but a drag out of it should steer.
  assert.ok(await page.isDisabled('#cast'), 'skill on cooldown');
  await send('Start', cast);
  await send('Move', [cast[0] + 2, cast[1] + 2]);
  await advance(2);
  await send('End');
  await page.tap('[data-act=pause]');
  assert.deepEqual((await checkpoint()).moves, run.moves, 'cooldown tap must not jump the squad');
  await page.tap('[data-act=resume]');
  await send('Start', cast);
  await send('Move', left);
  await advance(3);
  await send('End');
  await page.tap('[data-act=pause]');
  const slipped = await checkpoint();
  assert.ok(slipped.moves.at(-1)[1] < -300000, 'drag from a cooldown steers');
  assert.equal(slipped.moves.filter((m) => m[2] & 1).length, 1, 'no second cast from the cooldown');
  await page.tap('[data-act=resume]');
  await send('Start', left);
  await send('Move', await center('[data-act=pause]'));
  await send('End');
  await advance(2);
  assert.equal(await page.isVisible('#modal'), false, 'moving across pause should not activate it');
  // A real multi-touch sequence produces pointer events but generally no click.
  // Keep the first contact on the field. Check that release on the button is
  // required, and that a browser-generated follow-up click cannot fire twice.
  const secondFinger = async (control) => {
    const point = await center(control);
    const begin = async () => {
      await send('Start', left);
      await send('Start', left, [...point, 2]);
    };
    const muted = () => page.getAttribute('.battleSound', 'aria-label');
    const before = await muted();
    const unchanged = async () => {
      assert.equal(await page.isVisible('#modal'), false, control + ' unexpected pause');
      assert.equal(await muted(), before, control + ' unexpected sound toggle');
    };
    await begin();
    await unchanged();
    await send('Cancel');
    await unchanged();
    await begin();
    await send('Move', left, [...right, 2]);
    await send('Move', left, [...point, 2]);
    await send('End');
    await unchanged();
    await send('Start', left);
    await send('Start', left, [...right, 2]);
    await send('Move', left, [...point, 2]);
    await send('End');
    await unchanged();
    await begin();
    await send('End');
    const pause = control === '[data-act=pause]';
    const followUp = page.locator(pause ? '#paper [data-act=home]' : control);
    assert.equal(
      await followUp.evaluate((el) =>
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })),
      ),
      false,
      control + ' compatibility click was not suppressed',
    );
    if (pause) {
      assert.ok(await page.isVisible('#paper [data-act=resume]'), 'second finger pauses while steering');
      await page.tap('#paper [data-act=resume]');
    } else {
      assert.notEqual(await muted(), before, 'second finger toggles sound while steering');
      await page.tap(control);
      await unchanged();
    }
  };
  if (await page.isVisible('.battleSound')) {
    await secondFinger('.battleSound');
    const sound = page.locator('.battleSound');
    const original = await sound.getAttribute('aria-label');
    await sound.press('Enter');
    assert.notEqual(await sound.getAttribute('aria-label'), original, 'keyboard sound toggle');
    await sound.click();
    assert.equal(await sound.getAttribute('aria-label'), original, 'mouse sound toggle');
  }
  await secondFinger('[data-act=pause]');
  await page.tap('[data-act=pause]');
  await page.tap('#paper [data-act=home]');
  assert.ok(await page.isVisible('#home'));
  assert.ok((await checkpoint()).steps >= run.steps);
  if (portable) {
    const saved = await checkpoint();
    await page.reload();
    await page.waitForSelector('#arena.left-hand.large-buttons', { state: 'attached' });
    await page.getByRole('button', { name: 'Продолжить', exact: true }).waitFor();
    assert.deepEqual(await checkpoint(), saved);
  }
  await page.tap('[data-act=start]');
  await page.waitForSelector('#arena:not([hidden])');
  await page.tap('#begin');
  await advance(2);
  await page.tap('[data-act=pause]');
  assert.ok((await checkpoint()).steps > run.steps, 'intentional exit resumes same battle');
  // Changing grip on a small phone must not turn an isolated tap into a
  // command. Compare actual recorded targets, including a saturated reversal.
  const baseline = await checkpoint();
  let last = baseline.moves.at(-1)?.[1] ?? 0;
  let previous;
  for (const mode of [1, 2]) {
    const saved = await checkpoint();
    await page.tap('#paper [data-act=settings]');
    assert.equal(await page.inputValue('#moveControls'), String(mode - 1));
    await page.selectOption('#moveControls', String(mode));
    await page.tap('#paper [data-act=close]');
    assert.deepEqual(await checkpoint(), saved);
    await page.tap('[data-act=resume]');
    const y = height * 0.53;
    const sign = last >= 0 ? -1 : 1;
    const pos = width * (sign === -1 ? 0.73 : 0.27);
    await send('Start', [width - pos, y]);
    await advance(2);
    await send('End');
    await send('Start', [pos, y]);
    await send('Start', [pos, y], [width * 0.52, y, 2]);
    await advance(2);
    await send('Move', [pos + sign * width * 0.07, y], [width * 0.46, y, 2]);
    await advance(2);
    await send('Cancel');
    await page.tap('[data-act=pause]');
    const current = await checkpoint();
    assert.equal(
      current.moves.length,
      saved.moves.length + 1,
      'taps and second contacts never redirect a drag',
    );
    const next = current.moves.at(-1)[1];
    const delta = sign * (next - last);
    assert.ok(delta > 120000 && delta < 460000, 'drag moved along the correct axis');
    if (previous) assert.ok(Math.abs(delta - previous * 2) < 1000, 'fast mode doubles the drag distance');
    previous = delta;
    last = next;
  }
  assert.equal(await page.evaluate(() => localStorage.getItem('dawn.movement.v1')), '2');
  await page.tap('[data-act=resume]');
  const y = height * 0.51;
  const markers = () => page.evaluate(() => window.markers);
  const old = await markers();
  await send('Start', [width * 0.15, y]);
  await send('Move', [width * 0.88, y]);
  await advance(2);
  assert.ok((await markers()) > old, 'large mobile drag indicates the destination');
  await send('Move', [width * 0.83, y]);
  await advance(2);
  await send('End');
  await page.tap('[data-act=pause]');
  const end = await checkpoint();
  await page.tap('#paper [data-act=settings]');
  assert.equal(await hint.getAttribute('aria-checked'), 'false');
  await page.tap('#paper [data-key=tips]');
  await hint.tap();
  assert.equal(await hint.getAttribute('aria-checked'), 'true');
  assert.equal(await page.locator('[data-key=tips]').getAttribute('aria-checked'), 'false');
  await page.tap('#paper [data-act=close]');
  await page.tap('#paper [data-act=resume]');
  const off = await markers();
  await send('Start', [width * 0.85, y]);
  await send('Move', [width * 0.11, y]);
  await advance(2);
  await send('End');
  assert.equal(await markers(), off, 'disabled tips keep the field clear');
  await page.tap('[data-act=pause]');
  assert.equal((await checkpoint()).moves.at(-1)[1], -860000);
  assert.equal(end.moves.at(-2)[1], 860000);
  assert.ok(end.moves.at(-1)[1] < 700000, 'reverse immediately from clamped edge');
  assert.equal(require('../src/replay').restore(end, require('../src/world').fresh()).status, 'battle');
  assert.deepEqual(errors, []);
  console.log(
    channel || 'web',
    width,
    height,
    'touch, two-finger pause and audio, cancel, resume, relative drag and regrip passed',
  );
  await page.close();
}
async function main() {
  const server = portable
    ? http.createServer((req, res) => {
        if (req.url !== '/') return res.writeHead(404).end();
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        fs.createReadStream(path.resolve(__dirname, '../dist/Dawn.html')).pipe(res);
      })
    : createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    });
    for (const [w, h] of [
      [375, 812],
      [812, 375],
      [390, 844],
    ])
      await run(browser, 'http://127.0.0.1:' + server.address().port, w, h);
  } finally {
    await browser?.close();
    server.close();
    server.closeAllConnections();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
