'use strict';
// Touch the real collection, including locked cards. No progress or selected
// loadout should leak out of a trial, even after changing rank or retrying.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const W = require('../src/world');

async function main() {
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    });
    const page = await browser.newPage({
      viewport: { width: 320, height: 568 },
      hasTouch: true,
      isMobile: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(7500);
    const save = { ...W.fresh(), levels: [45, 0, 0, 0, 0] };
    await page.addInitScript((save) => {
      window.requestAnimationFrame = (fn) => {
        window.frame = fn;
      };
      localStorage.setItem('dawn.guards.save.v1', JSON.stringify(save));
    }, save);
    const tap = (act) =>
      page
        .locator('[data-act="' + act + '"]:visible')
        .first()
        .tap();
    const snapshot = () =>
      page.evaluate(() => [
        localStorage.getItem('dawn.guards.save.v1'),
        localStorage.getItem('dawn.guards.save.v1.run'),
      ]);
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => {
      const paint = Paint.paint;
      Paint.paint = (battle, elapsed) => {
        window.drawn = [battle.hero, battle.weapon, battle.previewTier ?? null, battle.base, battle.level.n];
        paint(battle, elapsed);
      };
      const preview = Sound.preview;
      window.samples = [];
      Sound.preview = (...args) => {
        window.samples.push([args[0], args[1], args[4]]);
        return preview(...args);
      };
    });
    await tap('map');
    await page.tap('[data-act=pickLevel][data-id="1"]');
    assert.ok(
      await page
        .locator('#paper [data-act=start]')
        .evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight),
    );
    await page.tap('#paper [data-act=start]');
    await page.waitForSelector('#arena:visible');
    await page.tap('#begin');
    await page.evaluate(() => window.frame(performance.now() + 80));
    await tap('pause');
    await tap('home');
    const before = await snapshot();
    assert.ok(before[1]);
    for (const [slot, items, tier] of [
      ['weapon', W.weapons, 0],
      ['hero', W.heroes, 3],
    ]) {
      const id = items.length - 1;
      await tap(slot === 'hero' ? 'heroes' : 'weapons');
      const list = await page.locator('.collection').elementHandle();
      const rank = page.locator('#effectTier');
      assert.equal(await rank.inputValue(), '');
      assert.equal(await rank.locator('option:checked').innerText(), 'Как в бою · III');
      const choice = page.locator('[data-act=inspect][data-id="' + id + '"]');
      await choice.tap();
      assert.ok(await list.evaluate((node) => node.isConnected));
      assert.ok((await page.textContent('.details')).includes(items[id][0]));
      const emblem = page.locator('.kit-emblem');
      const art = await emblem.evaluate((node) => {
        const canvas = node.querySelector('canvas');
        const select = document.querySelector('#effectTier');
        const frames = new Set();
        const timing = [];
        for (let i = 0; i < 4; i++) {
          select.value = String(i);
          select.dispatchEvent(new Event('change', { bubbles: true }));
          frames.add(canvas.toDataURL());
          timing.push(node.getAnimations({ subtree: true }).map((a) => a.effect.getTiming().duration));
        }
        return [frames.size, timing];
      });
      assert.deepEqual(art, [4, [410, 485, 560, 635].map((ms) => [ms, ms])]);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await rank.selectOption(String(tier));
      assert.equal(await emblem.evaluate((node) => node.getAnimations({ subtree: true }).length), 0);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await tap('kitBack');
      assert.ok(
        await choice.evaluate((b) => document.activeElement === b && b.getBoundingClientRect().top > 0),
      );
      await choice.tap();
      assert.equal(await rank.inputValue(), String(tier));
      await tap('audition');
      assert.deepEqual(await page.evaluate(() => window.samples.at(-1)), [slot, id, tier]);
      await tap('train');
      for (let attempt = 0; attempt < 2; attempt++) {
        await page.waitForSelector('#modal[hidden]', { state: 'attached' });
        await page.evaluate(() => window.frame(performance.now() + 80));
        assert.deepEqual(await page.evaluate(() => window.drawn), [
          slot === 'hero' ? id : 0,
          slot === 'weapon' ? id : 0,
          tier,
          1 + 12 * 0.07,
          50,
        ]);
        await tap('pause');
        if (attempt === 0) await tap('retry');
      }
      await tap('returnKit');
      assert.equal(await rank.inputValue(), String(tier));
      await tap('close');
      assert.deepEqual(await snapshot(), before);
    }
    await tap('start');
    await page.waitForSelector('#arena:visible');
    assert.deepEqual(await page.evaluate(() => window.drawn), [0, 0, null, 1 + 45 * 0.07, 1]);
    await tap('pause');
    await tap('home');
    await tap('sound');
    await tap('heroes');
    await tap('audition');
    assert.match(await page.textContent('#toast'), /отключены/);
    assert.equal(await page.evaluate(() => window.samples.length), 2);
    assert.deepEqual(errors, []);
    console.log(
      'Mobile map, collection reuse, audition, tier overrides, retry, mute and checkpoint isolation passed',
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
