'use strict';
// Compare real sprites, warning cues and draw counts in one browser session.
// No captured pictures or machine-dependent timing thresholds are needed.
const assert = require('node:assert/strict');
const artBrowser = require('./art-browser.cjs');
const { createServer } = require('../server');

async function main() {
  const server = createServer({ file: ':memory:', env: {}, origin: '' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await artBrowser.launch();
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await artBrowser.stopFrames(page);
    await page.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'networkidle' });
    for (const quality of ['high', 'low']) {
      for (const reducedMotion of ['no-preference', 'reduce']) {
        await artBrowser.motion(page, reducedMotion);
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
          const crowd = draws() - idle;

          // Read the sprites actually submitted to the field, before scaling.
          // Compare their contents so identical art under different cache keys fails.
          function stamps(battle, size, matches = () => true) {
            const blit = ctx.drawImage, result = [];
            ctx.drawImage = function (src, ...args) {
              if (src.width === size && matches(src, args)) result.push({ src, args, matrix: ctx.getTransform() });
              return blit.call(this, src, ...args);
            };
            try {
              Paint.paint(battle, 0);
              return result;
            } finally {
              delete ctx.drawImage;
            }
          }
          function single(items, label) {
            if (items.length !== 1) throw Error(label + ': expected one sprite, got ' + items.length);
            return items[0];
          }
          // A lane always gets one warning rim and one projectile. Exercise
          // different clocks without changing b.time to catch pause drift.
          Paint.clear();
          b.units = [];
          const flights = new Set(), marks = new Set();
          const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
          const head = () => single(stamps(b, 112, src => src.height === 112), 'Warning');
          const mark = () => single(stamps(b, 152, src => src.height === 112), 'Landing');
          for (const source of [null, { type: 2 }, { type: 3 }, { boss: true }]) {
            if (source) Object.assign(source, { x: -0.75, y: 0.3 });
            for (let rank = 0; rank < 4; rank++) {
              b.previewTier = rank;
              b.warn(0.58, 0.2, 1.4, 1, source);
              const a = b.threats[0];
              a.life = 0.91;
              const early = head();
              flights.add(early.src.toDataURL());
              if (early.src !== head().src || draws() - idle !== 2) throw Error('Uncached threat');
              a.life = 0.61;
              const late = head();
              if ((late.src.toDataURL() === early.src.toDataURL()) !== still)
                throw Error('Wrong motion in flight');
              if (source && !(late.matrix.b < 0 && late.matrix.e > early.matrix.e))
                throw Error('Warning missed its lane');
              b.threats = [];
              Paint.fx('land', a, b, false);
              const strike = mark();
              marks.add(strike.src.toDataURL());
              if (draws() - idle !== 1) throw Error('Extra impact draws');
              Paint.paint(b, 0.1);
              const fading = mark();
              if ((strike.args[2] === fading.args[2]) !== still) throw Error('Wrong impact motion');
              if (mark().args[2] !== fading.args[2]) throw Error('Unstable paused impact');
              Paint.paint(b, 0.2);
              if ((draws() === idle) !== (source?.type === 2 && !source.boss))
                throw Error('Wrong landing duration');
              Paint.paint(b, 0.25);
              if (draws() !== idle) throw Error('Impact survived its decay');
            }
          }
          for (let i = 0; i < 12; i++) Paint.fx('land', { x: 0, source: null }, b, false);
          if (draws() - idle !== 8) throw Error('Landing budget');
          Paint.clear();
          if (draws() !== idle) throw Error('Landings survived reset');
          delete b.previewTier;
          const soldier = { ...unit, id: 0, type: 0, freeze: 0, dot: 0, flash: 0 };
          b.units = [soldier];
          for (const hp of [1, 25, 26, 50, 97, 98, 100]) {
            soldier.hp = hp;
            const bars = [];
            const rect = ctx.fillRect;
            ctx.fillRect = function (x, y, w, h) {
              if (['#ff422c', '#f57f3c'].includes(this.fillStyle)) {
                const px = ctx.getTransform().a;
                bars.push({ color: this.fillStyle, width: w * px, height: h * px });
              }
              return rect.call(this, x, y, w, h);
            };
            try {
              Paint.paint(b, 0);
            } finally {
              delete ctx.fillRect;
            }
            if (hp >= 98) {
              if (bars.length) throw Error('Bar at full health');
              continue;
            }
            const bar = single(bars, 'Wound');
            if (bar.color !== (hp <= 25 ? '#ff422c' : '#f57f3c') ||
                bar.height !== (hp <= 25 ? 5 : 4) * scale - 2 ||
                bar.width < 1 || !Number.isInteger(bar.width))
              throw Error('Wrong bar at ' + hp + ' HP');
          }
          // The fast path must be pixel-identical and leave the field transform
          // intact. Raise the crowd count with invisible enemies off the left.
          for (const hp of [1, 25, 26, 80]) {
            Object.assign(soldier, { hp, freeze: hp === 26 ? 1 : 0, dot: hp === 80 ? 1 : 0 });
            b.units = [soldier];
            const expected = frame();
            const before = ctx.getTransform().toString();
            for (let i = 1; i < 45; i++) b.units.push({ ...soldier, x: -8, id: i });
            if (frame() !== expected || ctx.getTransform().toString() !== before)
              throw Error('Crowd changed troop alignment or scale');
          }
          b.units = [];
          const fragments = new Set();
          for (const freeze of [0, 1]) {
            for (let rank = 0; rank < 4; rank++) {
              Paint.clear();
              b.previewTier = rank;
              Paint.fx('death', { ...soldier, hp: 0, freeze, dot: 1 - freeze }, b, false);
              const pieces = stamps(b, 128, (_, [x, y, w]) => x === -w / 2 && y < x);
              if (pieces.length) fragments.add(single(pieces, 'Breakup').src.toDataURL());
            }
          }

          Paint.clear();
          const progress = { ...World.fresh(), next: 10 };
          await Paint.prepare(10, progress);
          const d = new Battle(10, progress);
          Object.assign(d, { time: 1, gate: null, units: [], shots: [], light: 100 });
          d.spawnBoss();
          const boss = d.boss;
          Object.assign(boss, { y: 0.47, x: 0, attack: 1.6 });
          const crest = () => {
            const blades = stamps(d, 180, (src) => src.height === 240);
            if (blades.length !== 2 || blades[0].src !== blades[1].src)
              throw Error('Expected two sides of the same boss crest');
            return blades[0].matrix.toString();
          };
          const idleCrest = crest();
          if (crest() !== idleCrest) throw Error('Boss moved while paused');
          d.time += 0.25;
          const stride = crest() !== idleCrest;
          d.time = 1;
          d.warn(0.43, 0.22, 1.3, 1, boss);
          d.threats[0].life -= 0.12;
          const release = crest() !== idleCrest;
          d.threats[0].life = 0.9;
          const sights = () => stamps(d, 256, (src, a) =>
            src.height === 256 && a.length === 4 && Math.abs(a[0] + a[2] / 2 - innerWidth / 2) < 1
              && a[1] > 220 && a[1] < 380);
          const reticles = new Set();
          for (let rank = 0; rank < 4; rank++) {
            d.previewTier = rank;
            for (const [x, shatter] of [[-0.6, 0], [0.6, 0], [0, 0], [0, 0.7]]) {
              Object.assign(d, { x, shatter });
              reticles.add(single(sights(), 'Sight ' + x + '/' + shatter).src.toDataURL());
            }
          }
          d.shatter = 0;
          const mantle = () => single(stamps(d, 384, (src) => src.height === 384), 'Crest');
          boss.hp = boss.max * 0.48;
          const calm = mantle();
          for (const attack of [-0.1, 0.1]) {
            boss.attack = attack;
            if (mantle().args[2] !== calm.args[2]) throw Error('Indicated a blocked boss attack');
          }
          d.threats = [];
          if (sights().length) throw Error('Sight persisted after interrupt window');
          const windup = mantle().args[2] > calm.args[2];
          boss.hp = boss.max * 0.47;
          const rage = mantle();
          boss.freeze = 1;
          const ice = mantle();
          if (ice.args[2] !== calm.args[2]) throw Error('Frozen boss still charging');
          const frozen = crest();
          d.time += 0.25;
          if (crest() !== frozen) throw Error('Frozen boss moved');
          const crests = new Set([calm, rage, ice].map(({ src }) => src.toDataURL()));
          return {
            forms: forms.size, cues: warnings.size, moving, crowd, windup, stride, release,
            flights: flights.size, marks: marks.size,
            reticles: reticles.size, fractures: fragments.size, crests: crests.size,
          };
        }, quality);
        console.log(quality, reducedMotion, report);
        assert.deepEqual(report, {
          forms: 36,
          cues: 9,
          moving: reducedMotion === 'reduce' ? 0 : 2,
          crowd: 135,
          windup: reducedMotion !== 'reduce',
          stride: reducedMotion !== 'reduce',
          release: reducedMotion !== 'reduce',
          flights: 16,
          marks: 16,
          reticles: 16,
          fractures: reducedMotion === 'reduce' ? 0 : 8,
          crests: 3,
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
