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
          // Compare each actual pickup texture independently. A change to
          // the scene, another drop or the skill badge must not satisfy this.
          const stamp = document.createElement('canvas');
          stamp.width = stamp.height = 112;
          const q = stamp.getContext('2d');
          const rewards = kinds.map(() => new Set());
          const first = [];
          ctx.drawImage = function (src, ...args) {
            if (args[1] > 530 && args[1] < 550) {
              q.clearRect(0, 0, 112, 112);
              q.drawImage(src, 0, 0);
              const art = stamp.toDataURL();
              if (first.length < kinds.length) first.push(art);
              if (b.previewTier === 0 && art !== first[index]) throw Error('Rank leaked into retry');
              rewards[index++].add(art);
            }
            return blit.call(this, src, ...args);
          };
          try {
            for (b.previewTier of [0, 1, 2, 3, 0]) {
              index = 0;
              Paint.paint(b, 0);
              if (index !== kinds.length) throw Error('Rank changed pickup draw budget');
            }
          } finally {
            delete ctx.drawImage;
            delete b.previewTier;
          }
          if (rewards.some((v) => v.size !== 4)) throw Error('Missing rank on a drop');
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
          // Read the crest itself. The text below must not mask repeated
          // symbols or a missing rank. Revisit all 56 after cache eviction.
          const names = ['add', 'mul', 'drain', 'mage', 'guard', 'eagle', 'dwarf', 'ward',
            'power', 'speed', 'heal', 'weapon', 'rain', 'host'];
          const ids = [];
          const original = ctx.drawImage;
          ctx.drawImage = function (art, ...args) {
            if (art.width === 224 && art.height === 112 && ids.length % 2 === 0) {
              const snap = art.getContext('2d').getImageData(0, 0, 224, 112);
              let hash = 0;
              for (const word of new Uint32Array(snap.data.buffer)) hash = Math.imul(hash ^ word, 16777619);
              ids.push(hash);
            } else if (art.width === 224 && art.height === 112) ids.push(null);
            return original.apply(this, [art, ...args]);
          };
          try {
            for (let pass = 0; pass < 2; pass++) {
              for (const name of names) {
                b.gate.options[0] = {
                  kind: name === 'host' ? 'mul' : name,
                  v: name === 'host' || name === 'rain' ? 100 : 3,
                };
                for (let i = 0; i < 4; i++) {
                  b.previewTier = i;
                  Paint.paint(b, 0);
                }
              }
            }
          } finally {
            delete ctx.drawImage;
          }
          if (ids.length !== 224 || new Set(ids.filter((v) => v !== null)).size !== 56 ||
            !ids.slice(0, 112).every((v, i) => v === ids[i + 112]))
            throw Error('Expected 14 distinct crests in four ranks, stable through cache eviction');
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
    // Check the actual canvas positions at the last instant before collection.
    // Include the seal underneath the panel, not just the two text lines.
    for (const [width, height] of [[390, 844], [653, 280], [280, 653], [720, 720], [1366, 768]]) {
      await page.setViewportSize({ width, height });
      // setViewportSize can resolve before the resize listener runs. RAF
      // is frozen here, so explicitly wait for the real backing store.
      await page.evaluate(() => Paint.quality('high'));
      await page.waitForFunction(([w, h]) => {
        const c = document.querySelector('#field');
        const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(3600000 / (w * h)));
        return innerWidth === w && innerHeight === h &&
          c.width === Math.round(w * ratio) && c.height === Math.round(h * ratio);
      }, [width, height], { polling: 20 });
      const gap = await page.evaluate(async () => {
        Paint.clear();
        const save = World.fresh();
        await Paint.prepare(1, save);
        const b = new Battle(1, save);
        b.units.length = 0;
        b.x = b.target = -0.5;
        b.seals = 1;
        b.gate = { y: 0.78499, options: [{ kind: 'add', v: 4, charge: 0 }, { kind: 'eagle', v: 2 }] };
        const ctx = document.querySelector('#field').getContext('2d');
        const blit = ctx.drawImage;
        let edge, top;
        ctx.drawImage = function (src, x, y, ...rest) {
          const tr = this.getTransform();
          // Panels use a local origin at their bottom edge. The squad tag
          // is an offscreen canvas with a single digit and three pixels of padding.
          if (src.width === 568 && src.height === 192) edge = tr.f / tr.d;
          const w = rest[0] ?? src.width, h = rest[1] ?? src.height;
          const font = Math.max(14, Math.min(24, Math.min(innerWidth * 0.134, innerHeight * 0.094) * 0.26));
          if (rest.length <= 2 && Math.abs(w - 25 - font * 0.7) <= 1 && Math.abs(h - 6 - font * 1.4) <= 1)
            top = y;
          return blit.call(this, src, x, y, ...rest);
        };
        try {
          Paint.paint(b, 0);
          return top - edge;
        } finally {
          delete ctx.drawImage;
        }
      });
      assert.ok(gap >= 12, 'Gate and squad count at ' + width + '×' + height + ': gap ' + gap);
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
