const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createServer } = require('../server');
const previous = execFileSync('git', ['show', 'v1.31.0:src/paint.js']);
const server = createServer({ file: ':memory:', origin: '' });
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  let browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM ||
      (require('node:fs').existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    headless: true,
  });
  const output = Array.from({ length: 8 }, () => [[], []]);
  const impact = [];
  for (const i of [0, 1, 1, 0, 0, 1]) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    if (!i)
      await p.route('**/src/paint.js', (r) =>
        r.fulfill({ body: previous, contentType: 'application/javascript' }),
      );
    await p.addInitScript(() => (window.requestAnimationFrame = () => 1));
    await p.goto('http://127.0.0.1:' + server.address().port + '/');
    await p.waitForLoadState('networkidle');
    const result = await p.evaluate(async () => {
      const canvas = document.querySelector('#field');
      document.querySelector('#home').hidden = true;
      document.querySelector('#arena').hidden = false;
      let seed = 4421;
      Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      await Paint.ready;
      await Paint.prepare(900, { next: 900, hero: 4, weapon: 62 });
      Paint.quality('high');
      const s = { ...World.fresh(), next: 900, levels: [80, 30, 25, 45, 10], weapon: 9 };
      const b = new Battle(900, s, undefined, 11);
      for (let n = 0; n < 300; n++) b.tick(1 / 60);
      if (!b.gate) throw Error('Missing gate');
      if (!b.units.length) throw Error('Missing enemies');
      b.units = Array.from({ length: 135 }, (_, n) => ({
        ...b.units[n % b.units.length],
        id: n,
        type: n % 9,
        y: 0.06 + ((n * 101) % 241) / 360,
        x: ((n * 47) % 263) / 141 - 0.93,
      }));
      b.shots.length = 0;
      const samples = Array.from({ length: 8 }, () => []);
      for (const sparks of [0, 1, 2, 3, 4, 5, 6, 7]) {
        Paint.clear();
        // A broad impact can light up several ranks in one frame.
        if (sparks >= 5) {
          b.threats.length = 0;
          for (const [index, u] of b.units.entries()) {
            u.freeze = u.dot = 0;
            u.flash = sparks === 5 && index % 2 === 0 ? 0.054 : 0;
          }
          if (sparks === 6) for (let k = 0; k < 6; k++) b.warn((k - 2.5) * 0.29, 0.17, 1.3, 1, null);
        }
        // Freeze one flank and set the other alight. The same 135 units remain visible.
        if (sparks === 4) {
          b.shots.length = 0;
          for (const u of b.units)
            if (u.x < 0) u.freeze = 2;
            else u.dot = 5;
        }
        // Seven tightly spaced ranks of twelve shots each, flying towards the central ogre.
        if (sparks === 3 || sparks === 7) {
          b.shots = Array.from({ length: 84 }, (_, j) => ({
            kind: sparks === 7 ? 'sundial' : 'halo',
            origin: 'hero',
            color: '#ffe195',
            u: b.units[22],
            startY: 0.788,
            startX: ((j % 12) - 5.5) * 0.043,
            max: 1,
            life: (1 + Math.floor(j / 12)) * 0.074,
          }));
        }
        for (let j = 0; j < 7; j++) {
          const t = performance.now();
          for (let n = 0; n < 24; n++) {
            b.time += 1 / 60;
            if (sparks === 2 && n % 6 === 0) {
              // Twelve bolts crossing the same group of thirteen targets.
              for (let j = 0; j < 12; j++)
                for (let k = 0; k < 13; k++)
                  Paint.fx('chain', { from: b.units[k], to: b.units[k + 1], color: '#a5cbff' }, b, false);
            }
            if (sparks === 1) {
              // Fixed positions and deterministic particle trajectories for both builds.
              for (let j = 0; j < 4; j++)
                Paint.fx(
                  'impact',
                  { u: { x: (j - 1.5) * 0.45, y: 0.6 }, p: { kind: 'bow', color: '#94ffeb' } },
                  b,
                  false,
                );
            }
            Paint.paint(b, 1 / 60);
          }
          canvas.getContext('2d').getImageData(0, 0, 1, 1);
          if (j) samples[sparks].push((performance.now() - t) / 24);
        }
      }
      // Measure one draw per flashing enemy outside the timing loop. Disable
      // all other units and record only the blits performed by that layer.
      b.shots.length = 0;
      b.followers = 0;
      b.gate = null;
      Paint.clear();
      const ctx = canvas.getContext('2d');
      const blit = ctx.drawImage;
      const seen = new Set();
      let pixels = 0;
      let draws = 0;
      ctx.drawImage = function (source, ...args) {
        if (source instanceof ImageBitmap) {
          draws++;
          seen.add(source);
          pixels += source.width * source.height;
        }
        return blit.call(this, source, ...args);
      };
      for (const u of b.units) u.flash = 0.054;
      Paint.paint(b, 1 / 60);
      delete ctx.drawImage;
      const cached = [...seen].reduce((area, s) => area + s.width * s.height, 0);
      return { samples, pixels, cached, draws };
    });
    for (const mode of [0, 1, 2, 3, 4, 5, 6, 7]) output[mode][i].push(...result.samples[mode]);
    assert.equal(result.draws, 135);
    impact[i] = { sampled: result.pixels, cached: result.cached };
    await p.close();
  }
  // Use absolute budgets so this regression check survives a baseline update.
  assert.ok(impact[1].sampled < 510000);
  assert.ok(impact[1].cached < 292000);
  console.log('Mass impact source pixels, v1.31.0 and current build', impact);
  for (const [mode, samples] of output.entries())
    console.log(
      [
        'Basic scene',
        'Heavy particles',
        'Chain volley',
        'Converging volley',
        'Frozen and burning army',
        'Mass impact',
        'Six concurrent telegraphs',
        'Aimed volley',
      ][mode],
      'median paint time in ms, v1.31.0 and current build',
      samples.map((arr) => {
        arr.sort((a, b) => a - b);
        return (arr[8] + arr[9]) / 2;
      }),
    );
  await browser.close();
  server.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
