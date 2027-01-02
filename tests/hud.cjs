'use strict';
// Count document queries and redundant DOM writes, not FPS. Execute a fixed
// sequence of frames in one task so Playwright itself cannot affect the counts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const World = require('../src/world');
const Replay = require('../src/replay');

async function measure(browser, origin, n) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const save = World.fresh();
  save.muted = true;
  save.stars = Array(n - 1).fill(3);
  if (n > 1) {
    save.hero = World.heroes.length - 1;
    save.weapon = World.weapons.length - 1;
    save.levels = World.upgrades.map((u) => u[3]);
  }
  await page.addInitScript((data) => {
    localStorage.setItem('dawn.guards.save.v1', JSON.stringify(data));
    window.requestAnimationFrame = (fn) => {
      window.nextFrame = fn;
    };
  }, save);
  await page.goto(origin);
  await page.tap('[data-act=start]');
  await page.waitForSelector('#arena:not([hidden])', { timeout: 5000 });
  await page.tap('#begin');
  assert.equal(await page.textContent('#titleLevel'), 'Уровень ' + n);
  const stats = await page.evaluate(() => {
    let now = performance.now();
    const arena = document.getElementById('arena');
    const hint = document.getElementById('hint');
    const progress = document.getElementById('progress');
    const stats = { queries: 0, hiddenRewrites: 0, hints: [] };
    const observer = new MutationObserver(() => {});
    observer.observe(arena, {
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['hidden'],
    });
    const originals = new Map();
    for (const key of ['getElementById', 'querySelector']) {
      const original = Document.prototype[key];
      originals.set(key, original);
      Document.prototype[key] = function (...args) {
        stats.queries++;
        return original.apply(this, args);
      };
    }
    try {
      for (let frame = 0; frame < 240; frame++) {
        window.nextFrame((now += 50));
        for (const change of observer.takeRecords()) {
          if (change.oldValue === change.target.getAttribute('hidden')) stats.hiddenRewrites++;
        }
        if (hint.textContent && stats.hints.at(-1) !== hint.textContent) stats.hints.push(hint.textContent);
      }
    } finally {
      observer.disconnect();
      for (const [key, fn] of originals) Document.prototype[key] = fn;
    }
    stats.progress = parseFloat(progress.style.width);
    return stats;
  });
  await page.tap('[data-act=pause]');
  const run = await page.evaluate(() => JSON.parse(localStorage.getItem('dawn.guards.save.v1.run')));
  assert.equal(run.n, n);
  assert.ok(run.steps >= 715 && run.steps <= 728);
  const replay = Replay.restore(run, World.read(save));
  assert.equal(stats.progress, Math.round((100 * replay.next) / replay.level.count));
  console.log('Level', n, { ...stats, hints: stats.hints.length });
  assert.deepEqual(errors, []);
  await page.close();
  return stats;
}

async function main() {
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    });
    const url = 'http://127.0.0.1:' + server.address().port;
    const start = await measure(browser, url, 1);
    const end = await measure(browser, url, World.limit);
    for (const { queries, hiddenRewrites } of [start, end]) {
      assert.equal(hiddenRewrites, 0);
      assert.ok(queries < 100, 'Document queries should follow events, not frames');
    }
    assert.ok(start.hints.some((s) => s.includes('пальц')));
    for (const { hints } of [start, end]) assert.ok(hints.every((s) => !/мышью|пробел|\b[QERF]\b/i.test(s)));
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
