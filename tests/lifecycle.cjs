'use strict';
// Run with --webkit for a second engine. Use real animation frames and taps,
// instrument only the game's callback, and verify a normal guest checkpoint.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium, webkit } = require('playwright');
const { createServer } = require('../server');
const Replay = require('../src/replay');
const World = require('../src/world');

async function main() {
  const apple = process.argv.includes('--webkit');
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = apple
      ? await webkit.launch({ executablePath: webkit.executablePath() })
      : await chromium.launch({
          executablePath:
            process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        });
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
      hasTouch: true,
      isMobile: true,
    });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.setDefaultTimeout(7500);
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.framesDrawn = window.queued = window.peak = 0;
      // A WebKit media change can arrive while a lobby timer sleeps, when
      // there is no queued animation frame yet. Observe the actual event.
      const preference = matchMedia('(prefers-reduced-motion: reduce)');
      window.isReduced = preference.matches;
      preference.addEventListener('change', (event) => (window.isReduced = event.matches));
      window.requestAnimationFrame = (fn) => {
        if (fn.name !== 'loop') return raf(fn);
        window.peak = Math.max(window.peak, ++window.queued);
        return raf((time) => {
          window.queued--;
          window.framesDrawn++;
          fn(time);
        });
      };
    });
    const tap = (act) => page.tap('[data-act="' + act + '"]:visible');
    const expectStatic = async () => {
      await page.waitForFunction(() => window.queued === 0);
      const n = await page.evaluate(() => window.framesDrawn);
      await page.waitForTimeout(170);
      assert.equal(await page.evaluate(() => window.framesDrawn), n);
    };
    const expectAnimating = async () => {
      const n = await page.evaluate(() => window.framesDrawn);
      await page.waitForFunction((n) => window.framesDrawn > n + 4, n);
    };
    const measureMenu = async (limit) => {
      const rate = await page.evaluate(async () => {
        const at = performance.now(),
          before = window.framesDrawn;
        await new Promise((resolve) => setTimeout(resolve, 600));
        return ((window.framesDrawn - before) * 1000) / (performance.now() - at);
      });
      console.log('Lobby frame callbacks per second', rate.toFixed(1));
      assert.ok(rate < limit, 'No full-rate clock on the home screen');
    };
    const checkpoint = async () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('dawn.guards.save.v1.run')));
    await page.goto('http://127.0.0.1:' + server.address().port);
    await expectAnimating();
    await measureMenu(38);
    await tap('settings');
    await expectStatic();
    await tap('close');
    await expectAnimating();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => window.isReduced);
    await expectStatic();
    await tap('start');
    await page.waitForSelector('#arena:visible');
    await page.tap('#begin');
    await expectAnimating();
    await page.touchscreen.tap(275, 458);
    await expectAnimating();
    assert.ok(await page.isHidden('#modal'));
    await tap('pause');
    await expectStatic();
    const before = await checkpoint();
    assert.ok(before.moves.at(-1)?.[1] > 0);
    await page.setViewportSize({ width: 812, height: 375 });
    await page.waitForFunction(() => {
      const canvas = document.getElementById('field');
      if (canvas.width <= canvas.height) return false;
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      return new Uint32Array(data.buffer).some((c) => c !== 0);
    });
    await page.tap('#paper [data-act=settings]');
    await page.selectOption('#quality', 'low');
    await page.selectOption('#handControls', 'left');
    await tap('sizeControls');
    const skill = await page.locator('#cast').boundingBox();
    assert.ok(skill.x < 406 && skill.width >= 60);
    await tap('close');
    await expectStatic();
    assert.deepEqual(await checkpoint(), before);
    await tap('resume');
    await page.touchscreen.tap(255, 195);
    await expectAnimating();
    await tap('pause');
    const after = await checkpoint();
    assert.ok(after.steps > before.steps);
    assert.ok(after.moves.at(-1)[1] < 0);
    assert.equal(Replay.restore(after, World.fresh()).status, 'battle');
    await page.tap('#paper [data-act=home]');
    await expectStatic();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expectAnimating();
    await measureMenu(22);
    await tap('start');
    await page.waitForSelector('#arena:visible');
    await page.tap('#begin');
    await expectAnimating();
    await tap('pause');
    assert.ok((await checkpoint()).steps > after.steps);
    assert.equal(await page.evaluate(() => window.peak), 1);
    // On an existing profile, changing text first must preserve the initial
    // audio preference. Verify it from the real settings UI after a reload.
    const hints = page.locator('#paper [data-act="soundHints"]');
    const text = page.locator('#paper [data-key="tips"]');
    const lastPause = await checkpoint();
    await page.tap('#paper [data-act=settings]');
    await text.tap();
    assert.equal(await text.getAttribute('aria-checked'), 'false');
    assert.equal(await hints.getAttribute('aria-checked'), 'true');
    await tap('close');
    await page.reload();
    await tap('settings');
    assert.equal(await text.getAttribute('aria-checked'), 'false');
    assert.equal(await hints.getAttribute('aria-checked'), 'true');
    await hints.tap();
    await text.tap();
    await tap('close');
    await page.reload();
    await tap('settings');
    assert.equal(await text.getAttribute('aria-checked'), 'true');
    assert.equal(await hints.getAttribute('aria-checked'), 'false');
    assert.deepEqual(await checkpoint(), lastPause);
    assert.deepEqual(errors, []);
    console.log(
      apple ? 'WebKit' : 'Chromium',
      'idle, rotation, quality, touch, reduced motion, resume and independent hint settings passed',
    );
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
