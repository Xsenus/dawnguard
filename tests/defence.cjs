'use strict';
// Inspect the actual stamps sent to the mobile canvas. A different hero
// pose or crest must not make identical defensive artwork pass the test.
const assert = require('node:assert/strict');
const { createServer } = require('../server');
const artBrowser = require('./art-browser.cjs');

async function main() {
  const server = createServer({ file: ':memory:', env: {}, origin: '' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await artBrowser.launch();
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await artBrowser.stopFrames(page);
    await page.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'networkidle' });
    for (const quality of ['high', 'low']) {
      for (const motion of ['no-preference', 'reduce']) {
        await artBrowser.motion(page, motion);
        const result = await page.evaluate(async (quality) => {
          document.querySelector('#home').hidden = true;
          document.querySelector('#arena').hidden = false;
          Paint.quality(quality);
          const save = { ...World.fresh(), next: 40 };
          await Paint.prepare(40, save, undefined, true);
          const b = new Battle(40, save);
          const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
          const c = document.querySelector('#field').getContext('2d');
          const draw = c.drawImage;
          b.units.length = b.followers = 0;
          b.gate = null;
          b.emit = (name, value) => Paint.fx(name, value, b, false);
          let marks = [];
          c.drawImage = function (src, ...args) {
            if ((src.width === 240 && src.height === 192) || (src.width === 960 && src.height === 164))
              marks.push({ src, pose: [...args, this.globalAlpha].join('/') });
            return draw.apply(this, [src, ...args]);
          };
          const frame = () => {
            marks = [];
            Paint.paint(b, 0);
            return marks;
          };
          const fire = (kind) => {
            Paint.clear();
            b.time = 1;
            b.hp = b.maxHP;
            b.shield = b.dome = b.plates = b.cells = b.wallTime = b.parryTime = b.immunity = 0;
            b.threats = [];
            if (kind < 6) {
              if (kind <= 1) b.shield = 3;
              if (kind === 1) b.dome = 3;
              if (kind === 2 || kind === 3) b.plates = 4 - kind;
              b.hurt(b.maxHP * (kind === 5 ? 0.75 : 0.08));
            } else {
              b.chargeWall(3);
              if (kind === 6) b.warn(b.x, 0.3, 0.38, 10, null);
              if (kind !== 8 && !b.raiseWall()) throw Error('Wall failed');
            }
            const list = frame();
            if (list.length !== (kind === 6 ? 2 : 1)) throw Error('Wrong cue count for ' + kind + ': ' + list.length);
            return list.at(-1);
          };
          const digest = (canvas) => {
            const img = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
            let key = 2166136261;
            for (const word of new Uint32Array(img.data.buffer)) key = Math.imul(key ^ word, 16777619);
            return key;
          };
          try {
            const types = new Map();
            for (const [weapon, w] of World.weapons.entries()) types.set(World.material(w[6]), weapon);
            const keys = new Set();
            for (let kind = 0; kind < 9; kind++) {
              for (let tier = 0; tier < 4; tier++) {
                b.previewTier = tier;
                for (const weapon of types.values()) {
                  b.weapon = weapon;
                  const { src } = fire(kind);
                  const key = digest(src);
                  if (keys.has(key)) throw Error('Duplicate art ' + [kind, tier, weapon]);
                  keys.add(key);
                }
              }
              b.weapon = 0;
              const { src, pose } = fire(kind);
              b.weapon = 3;
              b.previewTier = 0;
              const pause = frame().at(-1);
              if (pause.src !== src || pose !== pause.pose) throw Error('Retuned after swap ' + kind);
              const dt = World.defenceDurations[kind] * 0.23;
              b.time += dt;
              b.wallTime -= dt;
              b.parryTime -= dt;
              const moved = frame().at(-1);
              if (moved.src !== src || ((pose === moved.pose) !== still)) throw Error('Motion preference ' + kind);
              b.time += 2;
              b.wallTime = b.parryTime = 0;
              if (frame().length) throw Error('Expired cue ' + kind);
            }
            b.previewTier = null;
            const ranks = new Set();
            for (const [n, power] of [[1, 0], [2101, 20], [6301, 45], [10501, 70]]) {
              b.base = 1;
              // Isolate the tier threshold from changes of terrain or boss.
              b.level.n = n;
              const level = digest(fire(0).src);
              b.level.n = 40;
              b.base = 1 + power * 0.07;
              if (digest(fire(0).src) !== level) throw Error('Power and campaign rank mismatch');
              ranks.add(level);
            }
            if (ranks.size !== 4) throw Error('Missing rank');
            b.shield = b.immunity = 0;
            b.hurt(b.maxHP * 2);
            if (b.hp || frame().length) throw Error('Terminal hit duplicated');
            Paint.clear();
            b.hp = b.maxHP;
            if (frame().length) throw Error('Leaked contact into next battle');
            return keys.size;
          } finally {
            delete c.drawImage;
          }
        }, quality);
        assert.equal(result, 9 * 14 * 4);
        console.log(quality, motion, result, 'protection stamps, pause, weapon swap, expiry, tier thresholds and defeat');
      }
    }
    assert.deepEqual(errors, []);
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
