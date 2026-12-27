'use strict';
// Pixel comparisons in one browser session keep checks independent of font and GPU.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');

async function main() {
  const server = createServer({ file: ':memory:', env: {}, origin: '' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    });
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => (window.requestAnimationFrame = () => 1));
    await page.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'networkidle' });
    for (const quality of ['high', 'low']) {
      for (const reducedMotion of ['no-preference', 'reduce']) {
        await page.emulateMedia({ reducedMotion });
        const report = await page.evaluate(async (quality) => {
          document.querySelector('#home').hidden = true;
          document.querySelector('#arena').hidden = false;
          await document.fonts.ready;
          Paint.quality(quality);
          Paint.clear();
          const save = World.fresh();
          await Paint.prepare(1, save);
          const b = new Battle(1, save);
          b.units.length = 0;
          b.time = 1;
          b.gate = null;
          const ctx = document.querySelector('#field').getContext('2d');
          const scale = ctx.canvas.width / innerWidth;
          function pixels(x, y, w, h) {
            const snap = ctx.getImageData(x * scale, y * scale, w * scale, h * scale);
            let id = 0;
            for (const word of new Uint32Array(snap.data.buffer)) id = Math.imul(id ^ word, 16777619);
            return id;
          }
          function draws() {
            const blit = ctx.drawImage;
            let count = 0;
            ctx.drawImage = function (...args) {
              count++;
              return blit.apply(this, args);
            };
            try {
              Paint.paint(b, 0);
            } finally {
              delete ctx.drawImage;
            }
            return count;
          }
          const idle = draws();
          const kinds = ['coin', 'heal', 'mage', 'eagle', 'guard', 'dwarf'];
          b.drops = kinds.map((kind, i) => ({ kind, x: (i - 2.5) * 0.338, y: 0.681 }));
          const cost = draws() - idle;
          const poses = kinds.map(() => new Set());
          const crop = () => pixels(0, 535, 390, 80);
          const initial = crop();
          Paint.paint(b, 0);
          if (initial !== crop()) throw Error('Paused drops changed');
          // Isolate each drop's actual animated texture. Scenery motes can
          // drift through a whole-field pixel comparison as time advances.
          const blit = ctx.drawImage;
          let index;
          ctx.drawImage = function (src, ...args) {
            if (args[1] > 530 && args[1] < 550) poses[index++].add(src);
            return blit.call(this, src, ...args);
          };
          try {
            for (let t = 0; t < 24; t++) {
              b.time = 1 + t / 12;
              index = 0;
              Paint.paint(b, 0);
              if (index !== kinds.length) throw Error('Missing loot texture');
            }
          } finally {
            delete ctx.drawImage;
          }
          b.drops.length = 0;
          b.x = b.target = -0.5;
          const loss = { kind: 'drain', v: 1, charge: 0 };
          b.gate = { y: 0.48, options: [loss, { kind: 'eagle', v: 2 }] };
          const gate = () => {
            Paint.paint(b, 0);
            return pixels(0, 320, 195, 164);
          };
          const start = gate();
          b.time += 0.36;
          const changed = gate() !== start;
          const ranks = new Set();
          for (const tier of [0, 1, 2, 3]) {
            b.previewTier = tier;
            ranks.add(gate());
          }
          const stages = new Set();
          for (let i = 0; i <= 6; i++) {
            if (i) b.charge();
            const cached = gate();
            stages.add(cached);
            // Compare a repeatedly mutated option against a fresh one.
            b.gate.options[0] = { ...loss };
            if (gate() !== cached) throw Error('Stale gate after volley ' + i);
            b.gate.options[0] = loss;
          }
          if (loss.kind !== 'add' || loss.v !== 2) throw Error('Expected loss to become +2');
          return { cost, poses: poses.map((p) => p.size), ranks: ranks.size, stages: stages.size, changed };
        }, quality);
        console.log(quality, reducedMotion, report);
        assert.equal(report.cost, 6);
        assert.equal(report.ranks, 4);
        assert.equal(report.stages, 7);
        assert.equal(report.changed, reducedMotion !== 'reduce');
        for (const n of report.poses) assert.ok(reducedMotion === 'reduce' ? n === 1 : n >= 4);
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
