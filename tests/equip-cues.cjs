'use strict';
// Exercise the menu through its buttons, including the native prompt before
// replacing a saved fight. The guest and the local server are disposable.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const World = require('../src/world');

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
      viewport: { width: 375, height: 812 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const prompts = [];
    let accept = false;
    page.on('dialog', (dialog) => {
      prompts.push(dialog.type());
      return accept ? dialog.accept() : dialog.dismiss();
    });
    const upgrade = 1;
    const guest = { ...World.fresh(), stars: Array(200).fill(3), gold: World.cost(upgrade, 0) };
    await page.addInitScript((save) => {
      localStorage.setItem('dawn.guards.save.v1', JSON.stringify(save));
    }, guest);
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.waitForSelector('#profile[data-state=guest]');
    await page.evaluate(() => {
      const key = 'dawn.guards.save.v1';
      window.snapshot = () => {
        const { gold, levels, relic, heart, engraving, rune, banner } = JSON.parse(localStorage.getItem(key));
        return { gold, levels, relic, heart, engraving, rune, banner, run: localStorage.getItem(key + '.run') };
      };
      // Snapshot at dispatch, not just after the click. A premature cue can
      // otherwise use the old upgrade rank or play before a cancelled prompt.
      const ui = Sound.ui;
      window.cues = [];
      Sound.ui = (act, id) => {
        window.cues.push({ act, id, state: window.snapshot() });
        return ui(act, id);
      };
    });
    const button = (act, id) => {
      const match = id === undefined ? '' : '[data-id="' + id + '"]';
      return page.locator('button[data-act="' + act + '"]' + match + ':visible');
    };
    const tap = (act, id) => button(act, id).tap();
    const snapshot = () => page.evaluate(() => window.snapshot());
    const resetCues = () => page.evaluate(() => {
      window.cues.length = 0;
    });
    const readCues = () => page.evaluate(() => window.cues);
    async function checkpoint() {
      await tap('start');
      await page.waitForSelector('#arena:visible');
      await page.tap('#begin');
      await page.waitForFunction(() => parseFloat(document.querySelector('#progress').style.width) > 0);
      await tap('pause');
      await tap('home');
      const { run } = await snapshot();
      assert.ok(run && JSON.parse(run).steps > 0, 'guest checkpoint missing');
    }
    async function change(act, id, expected, cueId = id) {
      const before = await snapshot();
      assert.ok(before.run, act + ' needs a saved fight');
      await resetCues();
      if (act !== 'setBanner') {
        accept = false;
        await tap(act, id);
        assert.deepEqual(prompts.splice(0), ['confirm'], act + ' should ask before clearing the fight');
        assert.deepEqual(await snapshot(), before, act + ' changed a cancelled selection');
        assert.deepEqual(await readCues(), [], act + ' played on cancellation');
      }
      accept = true;
      await tap(act, id);
      accept = false;
      assert.deepEqual(prompts.splice(0), act === 'setBanner' ? [] : ['confirm'], act);
      const state = { ...before, ...expected, run: act === 'setBanner' ? before.run : null };
      assert.deepEqual(await snapshot(), state, act + ' did not persist the change');
      assert.deepEqual(await readCues(), [{ act, id: cueId, state }], act);
    }

    // Cosmetics must preserve the fight and must not ask about discarding it.
    await checkpoint();
    await tap('shop');
    await tap('banners');
    await tap('inspectBanner', 2);
    await change('setBanner', 2, { banner: 2 });

    await tap('forge');
    const levels = guest.levels.slice();
    levels[upgrade]++;
    await change('buy', upgrade, { levels, gold: 0 });
    assert.ok(await button('buy', upgrade).isDisabled(), 'unaffordable upgrade is still enabled');
    await tap('close');

    for (const relic of [1, -1]) {
      await checkpoint();
      await tap('forge');
      await tap('treasury');
      await change('relic', 1, { relic }, relic);
      await tap('close');
    }
    for (const [tab, inspect, slot, id] of [
      ['hearts', 'inspectHeart', 'heart', 3],
      ['seals', 'inspectSeal', 'engraving', 2],
      ['runes', 'inspectRune', 'rune', 1],
    ]) {
      await checkpoint();
      await tap('weapons');
      await tap(tab);
      await tap(inspect, id);
      await change(slot, id, { [slot]: id });
      // Opening the current item changes the primary button into "К оружию".
      const state = await snapshot();
      await tap(tab);
      await resetCues();
      await tap(slot, id);
      assert.deepEqual(await snapshot(), state);
      assert.deepEqual(await readCues(), [{ act: 'close', id: undefined, state }], slot + ' re-selected');
      await tap('close');
    }
    assert.deepEqual(errors, []);
    console.log('Equipment cues passed: 7 changes, 6 cancellations, 3 unchanged selections, preserved banner checkpoint');
  } finally {
    await browser?.close();
    server.close();
    server.closeAllConnections();
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
