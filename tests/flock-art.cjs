'use strict';
// Exercise the real Canvas renderer and combat mark, independently of other
// moving objects, GPU, fonts and the resolution of the display.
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
        const result = await page.evaluate(async (quality) => {
          document.querySelector('#home').hidden = true;
          document.querySelector('#arena').hidden = false;
          Paint.quality(quality);
          Paint.clear();
          const save = World.fresh();
          await Paint.prepare(1, save);
          const b = new Battle(1, save);
          b.gate = null;
          b.time = 1;
          b.units = [];
          const ctx = document.querySelector('#field').getContext('2d');
          const scale = ctx.canvas.width / innerWidth;
          const frame = () => {
            Paint.paint(b, 0);
            const bytes = ctx.getImageData(0, 250 * scale, ctx.canvas.width, 330 * scale);
            let digest = 0;
            for (const word of new Uint32Array(bytes.data.buffer)) digest = Math.imul(digest ^ word, 16777619);
            return digest;
          };
          const sprites = new Set();
          const u = { type: 0, id: 1, x: 0, y: 0.25, hp: 1000, max: 1000, crystal: false };
          b.fire(u, 1, 'prism', '#db9bff', 'hero');
          const shot = b.shots[0];
          shot.life = shot.max * 0.5;
          const single = frame();
          b.strike(shot);
          if (!u.crystal || frame() === single) throw Error('No visual response to the first mark');
          b.strike(shot);
          if (u.crystal || frame() !== single) throw Error('Stale crystal after the second strike');
          shot.kind = 'glacier';
          shot.color = '#86f9ff';
          const cold = frame();
          b.strike(shot);
          if (!(u.frost > 0) || frame() === cold) throw Error('Missing triple shard on chilled target');
          u.frost = 0;
          if (frame() !== cold) throw Error('Stale frost after expiry');
          // Shafts use a shared path in large volleys. Inspect the individual
          // sprite alone to ensure neighbouring arrows cannot shrink it.
          for (const kind of ['prism', 'thorn', 'flame', 'foxfire', 'glacier', 'bounce']) {
            shot.origin = kind === 'bounce' || kind === 'foxfire' ? 'sky' : 'hero';
            shot.kind = kind;
            const crop = () => {
              const draw = ctx.drawImage;
              let sprite;
              ctx.drawImage = function (src, ...args) {
                const y = this.getTransform().f / scale;
                if (src.width === 96 && src.height === 96 && y > 320 && y < 510)
                  sprite = src.toDataURL() + args.join();
                return draw.call(this, src, ...args);
              };
              try {
                Paint.paint(b, 0);
              } finally {
                delete ctx.drawImage;
              }
              return sprite;
            };
            const before = crop();
            if (!before) throw Error('Missing isolated ' + kind);
            for (let i = 1; i <= 10; i++) {
              const x = (i % 2 ? 1 : -1) * (0.52 + i * 0.04);
              b.shots.push({ ...shot, kind: 'bow', origin: 'ally', startX: x, u: { ...u, x } });
            }
            if (crop() !== before) throw Error('Allied arrows displaced a lone ' + kind);
            b.shots.length = 1;
          }
          // Four rows of six tips, large enough to keep all 24 after the
          // economy grid. The same shaft colour isolates the tip artwork.
          b.shots = Array.from({ length: 24 }, (_, i) => {
            const x = ((i % 6) - 2.5) * 0.31;
            return { ...shot, startX: x, life: shot.max * (0.3 + Math.floor(i / 6) * 0.13), u: { ...u, x } };
          });
          let maxSide = 0;
          for (const kind of ['thorn', 'prism', 'flame', 'foxfire', 'glacier']) {
            for (const p of b.shots) p.kind = kind;
            for (let rank = 0; rank < 4; rank++) {
              b.previewTier = rank;
              const plain = frame();
              sprites.add(plain);
              if (kind === 'prism' || kind === 'glacier') {
                const state = kind === 'prism' ? 'crystal' : 'frost';
                for (const p of b.shots) p.u[state] = 1;
                const marked = frame();
                sprites.add(marked);
                for (const [i, p] of b.shots.entries()) p.u[state] = i % 2;
                const mixed = frame();
                if (mixed === marked || mixed === plain || mixed !== frame()) throw Error('Unstable mixed marks');
                for (const p of b.shots) p.u[state] = 0;
                if (frame() !== plain) throw Error(kind + ' leaked into an unmarked volley');
              }
              const draw = ctx.drawImage;
              let count = 0;
              ctx.drawImage = function (src, ...args) {
                if (args.length === 2 && args[1] > 220 * scale && args[1] < 570 * scale) {
                  count++;
                  maxSide = Math.max(maxSide, src.width);
                }
                return draw.call(this, src, ...args);
              };
              try {
                Paint.paint(b, 0);
              } finally {
                delete ctx.drawImage;
              }
              if (count !== 24) throw Error('Expected 24 compact stamps, got ' + count);
            }
          }
          // Same-colour spell volleys should resample their emblem once.
          // Mixed allies retain independent ink, even for the same spell.
          const spells = new Set();
          for (const kind of ['chain', 'sun', 'blast', 'ice', 'rift']) {
            for (const p of b.shots) p.kind = kind;
            const plain = frame();
            spells.add(plain);
            const draw = ctx.drawImage;
            let native = 0;
            ctx.drawImage = function (src, ...args) {
              if (args.length === 2 && args[1] > 220 * scale && args[1] < 570 * scale) native++;
              return draw.call(this, src, ...args);
            };
            try {
              if (frame() !== plain) throw Error('Unstable spell ' + kind);
            } finally {
              delete ctx.drawImage;
            }
            if (scale === 2 && native !== 24) throw Error('Expected 24 native ' + kind + ' stamps');
            const tail = b.shots.at(-1), original = tail.color;
            tail.color = '#ff0044';
            const mixed = frame();
            tail.color = '#00ff88';
            if (frame() === mixed) throw Error('Lost companion tint ' + kind);
            tail.color = original;
            if (frame() !== plain) throw Error('Stale mixed colour ' + kind);
          }
          return { variants: sprites.size, maxSide, spells: spells.size };
        }, quality);
        console.log(quality, reducedMotion, result);
        assert.equal(result.variants, 28);
        assert.equal(result.spells, 5);
        assert.ok(result.maxSide <= (quality === 'high' ? 62 : 32));
      }
    }
    assert.deepEqual(errors, []);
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
