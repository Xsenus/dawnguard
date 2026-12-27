'use strict';
// Run both reinforcement and airship decisions with the real Battle methods.
// Compare renders within one mobile session, independent of browser fonts.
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
          const save = { ...World.fresh(), next: 40 };
          await Paint.prepare(40, save);
          const ctx = document.querySelector('#field').getContext('2d');
          const scale = ctx.canvas.width / innerWidth;
          const b = new Battle(40, save);
          const enemy = b.units[0];
          b.emit = (k, v) => Paint.fx(k, v, b, true);
          b.time = 1;
          b.gate = null;
          b.units = [];
          function picture(x, y, w, h, dt = 0) {
            Paint.paint(b, dt);
            const snap = ctx.getImageData(x * scale, y * scale, w * scale, h * scale);
            let id = 0;
            for (const word of new Uint32Array(snap.data.buffer)) id = Math.imul(id ^ word, 16777619);
            return id;
          }
          function check(ok, msg) {
            if (!ok) throw Error(msg);
          }
          const beacon = () => picture(0, 575, 120, 142);
          const none = beacon();
          b.signal(0.65);
          const pending = beacon();
          check(pending !== none && pending === beacon(), 'Paused incoming signal');
          b.signal(0.45);
          const open = beacon();
          check(open !== pending && open !== none, 'Unmarked pickup window');
          b.engraving = 9;
          check(beacon() !== open, 'Extended pickup width');
          b.x = b.target = -0.5;
          b.signal(0.1);
          check(!b.beacon && b.eagle === 2, 'Wide signal should grant two eagles');
          const prize = picture(0, 456, 192, 155, 0.18);
          check(prize === picture(0, 456, 192, 155), 'Paused eagle reward');
          Paint.clear();
          check(prize !== picture(0, 456, 192, 155), 'Missing eagle reward');
          b.signal(1.05);
          b.x = b.target = 0.73;
          b.signal(0.1);
          check(!b.beacon && b.mage === 2 && b.shield === 2, 'Second signal should grant mages and a shield');
          const mage = picture(190, 456, 200, 155, 0.18);
          Paint.clear();
          check(mage !== picture(190, 456, 200, 155), 'Missing mage reward');
          b.x = b.target = 0;
          b.eagle = b.mage = b.shield = 0;
          // Cross the centre of the bridge. The live counter includes a
          // target just entering the board, but ignores defeated enemies.
          b.flight(0);
          b.flight(2);
          const aim = () => picture(125, 185, 140, 155);
          const zero = aim();
          b.units = [{ ...enemy, x: 0, y: 0.14, hp: 0 }];
          check(aim() === zero, 'Targeted a dead unit');
          b.units[0].hp = b.units[0].max = 1;
          const one = aim();
          check(one !== zero, 'Missed a distant unit');
          b.units.push({ ...enemy, x: b.airRadius, y: 0.56, hp: 1 });
          const two = aim();
          check(two !== one, 'Excluded the edge of the flight corridor');
          b.units.push({ ...enemy, x: -b.airRadius - 0.01, y: 0.61, hp: 1 });
          check(aim() === two, 'Included an enemy outside the corridor');
          const ranks = new Set();
          const beams = [];
          for (let tier = 0; tier < 4; tier++) {
            b.previewTier = tier;
            ranks.add(aim());
          }
          const ship = aim();
          check(ship === aim(), 'Paused airship changed');
          // Track only engine poses. Background dust moves at low quality.
          const engines = new Set();
          const draw = ctx.drawImage;
          ctx.drawImage = function (src, ...args) {
            if (src.width === 192 && src.height === 100) engines.add(src);
            return draw.call(this, src, ...args);
          };
          try {
            for (let i = 0; i < 4; i++) {
              b.time = 1 + (i + 0.25) / 18;
              Paint.paint(b, 0);
            }
          } finally {
            delete ctx.drawImage;
          }
          b.time = 1;
          check(b.bombard() && b.airHits === 2, 'Strike count');
          const after = aim();
          b.units = [];
          check(aim() === after, 'Hit counter recomputed after targets vanished');
          // Check both the scene and the draw budget of a much larger hit.
          for (let tier = 0; tier < 4; tier++) {
            Paint.clear();
            b.previewTier = tier;
            b.units = Array.from({ length: 135 }, (_, id) => ({
              ...enemy, id, type: id % 9, x: 0, y: 0.53, hp: 10000, max: 10000,
            }));
            b.flight(0);
            b.flight(2);
            check(b.bombard() && b.airHits === 135, 'Mass strike');
            b.units = [];
            const blit = ctx.drawImage;
            let rays = 0;
            ctx.drawImage = function (src, ...args) {
              if (src.width === 64 && src.height === 64 && args[1] > 350 && args[1] < 480) rays++;
              return blit.call(this, src, ...args);
            };
            try {
              Paint.paint(b, 0);
            } finally {
              delete ctx.drawImage;
            }
            beams.push(rays);
          }
          const parcels = new Set();
          for (const [engraving, relic, amount] of [[0, 0, 3], [56, 0, 6], [56, 123, 9]]) {
            Paint.clear();
            b.engraving = engraving;
            b.relic = relic;
            b.plates = 0;
            b.flight(0);
            b.flight(4);
            check(b.plates === amount, 'Unexpected armour amount');
            b.plates = 0;
            b.engraving = b.relic = 0;
            const cargo = () => picture(140, 425, 110, 180);
            const first = cargo();
            check(first === cargo(), 'Delivery moved while paused');
            parcels.add(first);
          }
          return { ranks: ranks.size, beams, parcels: parcels.size, engines: engines.size };
        }, quality);
        console.log(quality, reducedMotion, report);
        const quiet = quality === 'low' || reducedMotion === 'reduce';
        assert.deepEqual(report, {
          ranks: 4,
          beams: quiet ? [3, 3, 3, 3] : [4, 5, 6, 7],
          parcels: 3,
          engines: quiet ? 1 : 4,
        });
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
