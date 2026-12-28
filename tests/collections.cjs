'use strict';
// Measure both collections, then launch a first battle in a separate clean context.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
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
    const p = await browser.newPage();
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('response', (r) => {
      if (!r.ok()) errors.push(r.url());
    });
    const click = (act) =>
      p
        .locator('[data-act="' + act + '"]:visible')
        .first()
        .click();
    await p.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'networkidle' });
    const home = await p.evaluate(() =>
      [
        ...new Set(
          performance
            .getEntriesByType('resource')
            .map((e) => new URL(e.name).pathname.slice(1))
            .filter((s) => s.endsWith('.webp')),
        ),
      ].sort(),
    );
    assert.deepEqual(home, ['assets/cover.webp', 'assets/lobby.webp']);
    const initial = home.reduce((sum, key) => sum + fs.statSync(key).size, 0);
    console.log('Initial screen WebP:', initial);
    assert.ok(initial < 650000, 'Home requested a collection');
    for (const [menu, selector, count] of [
      ['heroes', '.face', W.heroes.length],
      ['weapons', '.sprite', W.weapons.length],
    ]) {
      await click(menu);
      await p.waitForLoadState('networkidle');
      const cells = await p
        .locator('.' + menu + ' button ' + selector)
        .evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n).backgroundPosition));
      console.log(menu, cells.length, new Set(cells).size);
      assert.equal(new Set(cells).size, count);
      // Select through real card handlers. The portrait or weapon must match
      // its grid cell, and all four ranks must draw distinct art on that card.
      await p.emulateMedia({ reducedMotion: 'reduce' });
      const ranked = await p.evaluate(
        ({ menu, selector }) => {
          let checked = 0;
          for (const button of document.querySelectorAll('.' + menu + ' [data-act="inspect"]')) {
            button.click();
            const emblem = document.querySelector('.kit-emblem');
            const sprite = emblem.querySelector(selector);
            const canvas = emblem.querySelector('canvas');
            const grid = button.querySelector(selector);
            if (getComputedStyle(sprite).backgroundPosition !== getComputedStyle(grid).backgroundPosition)
              throw Error('Wrong emblem on ' + button.textContent);
            const rank = document.querySelector('#effectTier');
            const shapes = new Set();
            for (let i = 0; i < 4; i++) {
              rank.value = String(i);
              rank.dispatchEvent(new Event('change', { bubbles: true }));
              const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
              let hash = 0;
              for (const pixel of new Uint32Array(pixels.data)) hash = Math.imul(hash ^ pixel, 16777619);
              if (!hash) throw Error('Empty emblem on ' + button.textContent);
              shapes.add(hash);
            }
            if (shapes.size !== 4 || emblem.getAnimations({ subtree: true }).length)
              throw Error('Invalid reduced-motion preview on ' + button.textContent);
            checked += shapes.size;
          }
          return checked;
        },
        { menu, selector },
      );
      assert.equal(ranked, count * 4);
      console.log(menu, ranked, 'rank previews verified');
      await p.emulateMedia({ reducedMotion: 'no-preference' });
      await click('close');
    }
    const files = await p.evaluate(() =>
      Array.from(
        new Set(
          performance
            .getEntriesByType('resource')
            .map((e) => new URL(e.name).pathname.slice(1))
            .filter((s) => s.endsWith('.webp')),
        ),
      ).sort(),
    );
    const bytes = files.reduce((sum, key) => sum + fs.statSync(key).size, 0);
    console.log('Cold menu WebP:', files.length, bytes, files.join(' '));
    assert.deepEqual(errors, []);
    for (const key of ['assets/roster.webp', 'assets/armory.webp']) assert.ok(files.includes(key));
    for (const key of ['bridge', 'horde', 'relics']) assert.ok(!files.includes('assets/' + key + '.webp'));
    assert.ok(bytes < 3 * 1024 * 1024, 'Menu downloaded full-size battle sheets');
    const fresh = await browser.newPage({ viewport: { width: 375, height: 812 } });
    fresh.on('pageerror', (e) => errors.push(e.message));
    await fresh.goto(p.url(), { waitUntil: 'networkidle' });
    await fresh.click('[data-act=start]');
    await fresh.waitForSelector('#arena:visible');
    await fresh.waitForLoadState('networkidle');
    const first = await fresh.evaluate(() =>
      [
        ...new Set(
          performance
            .getEntriesByType('resource')
            .map((e) => new URL(e.name).pathname.slice(1))
            .filter((s) => s.endsWith('.webp')),
        ),
      ].sort(),
    );
    console.log(
      'First battle including menu WebP:',
      first.reduce((sum, key) => sum + fs.statSync(key).size, 0),
      first.join(' '),
    );
    assert.deepEqual(
      first,
      ['bridge', 'cover', 'guard-mini', 'horde-mini', 'lobby', 'relics-mini'].map(
        (n) => 'assets/' + n + '.webp',
      ),
    );
    assert.equal(await fresh.locator('#vitals .lobby').count(), 1);
    assert.equal(await fresh.locator('#cast .relics').count(), 1);
    assert.equal(await fresh.locator('#squad .relics').count(), 3);
    assert.deepEqual(errors, []);
    assert.ok(first.reduce((sum, key) => sum + fs.statSync(key).size, 0) < 2000000);
    assert.ok(
      (await fresh.locator('#cast .relics').evaluate((n) => getComputedStyle(n).backgroundImage)).includes(
        'relics-mini.webp',
      ),
    );
    // Switching quality on a phone restores all full sheets on the next entry.
    await fresh.evaluate(async () => {
      Paint.quality('high');
      await Paint.prepare(1, World.fresh());
    });
    assert.equal(await fresh.locator('.compact-art').count(), 0);
    const full = await fresh.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name));
    for (const sheet of ['horde', 'guard', 'relics'])
      assert.ok(full.some((s) => s.endsWith('/' + sheet + '.webp')));
    // The failed variant cannot leave a mixed-size or missing HUD.
    await fresh.route('**/assets/guard-mini.webp', (route) => route.abort());
    await fresh.evaluate(async () => {
      Paint.quality('low');
      await Paint.prepare(1, World.fresh());
    });
    assert.equal(await fresh.locator('.compact-art').count(), 0);
    assert.deepEqual(errors, []);
    await fresh.close();
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
