'use strict';
// Exercise the renderer and the real boss sheets, without fixing any engine's
// antialiasing. A pause must reproduce the very same pixels in this session.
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
    page.on('pageerror', (e) => errors.push(e.message));
    await artBrowser.stopFrames(page);
    await page.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'networkidle' });
    for (const quality of ['high', 'low']) {
      for (const mode of ['no-preference', 'reduce']) {
        await artBrowser.motion(page, mode);
        const result = await page.evaluate(async (quality) => {
          document.querySelector('#home').hidden = true;
          document.querySelector('#arena').hidden = false;
          Paint.quality(quality);
          const ctx = document.querySelector('#field').getContext('2d');
          const ratio = ctx.canvas.width / innerWidth;
          const original = ctx.drawImage;
          const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
          const gear = new Set(), shields = new Set(), crowns = new Set();
          let calls = 0, group, b, countTag, tagged;
          const tagW = Math.ceil((25 + 14 * 0.7) * ratio);
          const tagH = Math.ceil((6 + 14 * 1.4) * ratio);
          ctx.drawImage = function (art, ...rest) {
            calls++;
            if (art.width === tagW && art.height === tagH) countTag = art;
            if (art === countTag) tagged = true;
            if (group && art.width === group.px && art.height === group.px) {
              group.keys.add(art.toDataURL());
            }
            return original.apply(this, [art, ...rest]);
          };
          const frame = (dt = 0) => {
            calls = 0;
            Paint.paint(b, dt);
            return calls;
          };
          function crop(y, w = 190) {
            const image = ctx.getImageData((195 - w / 2) * ratio, y * ratio, w * ratio, 210 * ratio);
            let digest = 0;
            for (const word of new Uint32Array(image.data.buffer)) digest = Math.imul(digest ^ word, 16777619);
            return digest;
          }
          function fall(type, id = type) {
            Paint.fx('death', { id, type, x: 0, y: 0.48, hp: 0, freeze: 0, dot: 0 }, b, false);
          }
          async function prepare(level) {
            Paint.clear();
            const save = { ...World.fresh(), next: level };
            await Paint.prepare(level, save);
            b = new Battle(level, save);
            Object.assign(b, { time: 1, gate: null, units: [], shots: [] });
          }
          try {
            await prepare(1);
            const idle = frame();
            if (!countTag) throw Error('Missing living squad counter');
            const empty = crop(280);
            for (let type = 0; type < World.troops.length; type++) {
              for (let rank = 0; rank < 4; rank++) {
                Paint.clear();
                b.previewTier = rank;
                fall(type);
                group = { px: 96, keys: gear };
                frame(0.026);
                group = null;
                const start = crop(280);
                if ((start === empty) !== still) throw Error('Wrong motion preference for gear');
                frame();
                if (start !== crop(280)) throw Error('Gear changed on pause');
                frame(0.066);
                if ((start === crop(280)) !== still) throw Error('Missing fall motion');
                frame(0.51);
                if (empty !== crop(280)) throw Error('Unreleased gear');
              }
            }
            for (let i = 0; i < 135; i++) fall(i % 9, i);
            const crowd = frame(0.035) - idle;
            frame(0.31); // Vacancies in the middle of the pool.
            for (let i = 0; i < 135; i++) fall(1);
            if (frame(0.01) - idle !== crowd) throw Error('Lost or aliased slots in compacted pool');
            frame(0.51);
            if (frame() !== idle || crop(280) !== empty) throw Error('Ghost fall after crowd');
            for (let rank = 0; rank < 4; rank++) {
              Paint.clear();
              Object.assign(b, { hp: 0, status: 'lost', previewTier: rank });
              Paint.fx('lost', undefined, b, true);
              group = { px: 144, keys: shields };
              tagged = false;
              frame(0.231);
              if (tagged) throw Error('Squad counter survived the hero');
              const impact = crop(610);
              frame();
              if (impact !== crop(610)) throw Error('Shield moved on pause');
              frame(0.13);
              if ((impact === crop(610)) !== still) throw Error('Shield motion');
              group = null;
            }
            for (const n of [1, 10, 100]) {
              await prepare(n);
              b.spawnBoss();
              Object.assign(b.boss, { hp: 0, y: 0.48, x: 0 });
              b.units = [];
              b.status = 'won';
              for (let rank = 0; rank < 4; rank++) {
                Paint.clear();
                b.previewTier = rank;
                const blank = frame();
                Paint.fx('death', b.boss, b, true);
                Paint.fx('fall', b.boss, b, true);
                for (let i = 0; i < 135; i++) fall(i % 9, i);
                group = { px: 144, keys: crowns };
                frame(0.55); // All other falls have finished.
                if (frame() - blank !== (still ? 0 : 4)) throw Error('Leader lost in crowd or unexpected draw count');
                if (frame(0.31) !== blank) throw Error('Crown reached results');
                group = null;
              }
            }
            if (quality === 'high' && !still) {
              Paint.clear();
              Paint.quality('low');
              const floor = frame();
              Paint.quality('high');
              for (let i = 0; i < 19; i++) {
                fall(i % 9, i);
                Paint.fx('breach', { x: 0.6, y: 0.8, type: i % 9 }, b, false);
              }
              Paint.fx('death', b.boss, b, true); // Last slot, outside the lower budget.
              frame(0.01);
              Paint.quality('low');
              // Seven infantry with gear, the leader with light and two
              // crown halves, and three strike marks on the same frame.
              if (frame() - floor !== 14 + 4 + 3) throw Error('Quality switch retained high budget');
              if (frame(0.56) - floor !== 4) throw Error('Quality switch dropped the leader');
              if (frame(0.3) !== floor) throw Error('Quality switch left stale effects');
              Paint.quality('high');
            }
            return [gear.size, shields.size, crowns.size, crowd];
          } finally {
            delete ctx.drawImage;
          }
        }, quality);
        console.log(quality, mode, 'gear, shield halves, crown halves, crowd draws', result);
        assert.deepEqual(result, mode === 'reduce' ? [0, 0, 0, 0] : [36, 8, 24, quality === 'high' ? 40 : 16]);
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
