'use strict';
// Compare real sprites, warning cues and draw counts in one browser session.
// No captured pictures or machine-dependent timing thresholds are needed.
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
          const unit = { ...b.units[0], x: 0, y: 0.42, attack: 4, hp: 100, max: 100 };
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
          function frame() {
            Paint.paint(b, 0);
            return pixels(135, 267, 120, 110);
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
          const forms = new Set();
          const warnings = new Set();
          let moving = 0;
          for (let type = 0; type < World.troops.length; type++) {
            const u = { ...unit, type };
            b.units[0] = u;
            for (const [freeze, dot] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
              u.freeze = freeze;
              u.dot = dot;
              const a = frame();
              if (frame() !== a) throw Error('Unstable paused pose ' + type);
              forms.add(a);
              if (draws() - idle !== 1) throw Error('Extra atlas draw for ' + type);
            }
            u.dot = u.freeze = 0;
            if (type === 2 || type === 3) {
              const idlePose = frame();
              u.attack = 0.37;
              const early = frame();
              u.attack = 0.04;
              const late = frame();
              if (idlePose === early || late === idlePose) throw Error('No wind-up ' + type);
              if (late !== early) moving++;
              u.freeze = 1;
              const ice = frame();
              u.attack = 2;
              if (ice !== frame()) throw Error('Frozen creature still charging');
              u.freeze = 0;
              u.attack = 0.04;
            } else u.y = 0.75;
            const blit = ctx.drawImage;
            ctx.drawImage = function (src, ...args) {
              if (src.width === 80 && src.height === 80) warnings.add(src.toDataURL());
              return blit.call(this, src, ...args);
            };
            try {
              Paint.paint(b, 0);
            } finally {
              delete ctx.drawImage;
            }
          }
          // Only a sapper within striking range can hurt the player.
          b.units[0] = { ...unit, type: 7, y: 0.73, x: -0.5 };
          if (draws() - idle !== 1) throw Error('Sapper warned outside its reach');
          b.units[0].x = -0.3;
          if (draws() - idle !== 2) throw Error('Missing fuse warning');
          // With two live warnings there is no available third firing lane.
          b.units[0] = { ...unit, type: 2, attack: 4 };
          b.warn(-0.74, 0.1, 1.2, 1, null);
          b.warn(0.74, 0.1, 1.2, 1, null);
          const waiting = frame();
          b.units[0].attack = 0.02;
          if (frame() !== waiting) throw Error('Falsely indicated a third shot');
          b.threats = [];
          // The entire crowd, including burning, frozen and flashing units,
          // must fit into one canvas draw per enemy at phone scale.
          b.units = Array.from({ length: 135 }, (_, id) => ({
            ...unit,
            id,
            type: id % 9,
            attack: 0.1,
            x: ((id * 37) % 121) / 70 - 0.85,
            y: 0.16 + ((id * 71) % 103) / 180,
            flash: id % 3 ? 0 : 0.05,
            freeze: id % 2,
            dot: id % 4 === 2 ? 1 : 0,
          }));
          return { forms: forms.size, cues: warnings.size, moving, crowd: draws() - idle };
        }, quality);
        console.log(quality, reducedMotion, report);
        assert.deepEqual(report, {
          forms: 36,
          cues: 9,
          moving: reducedMotion === 'reduce' ? 0 : 2,
          crowd: 135,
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
