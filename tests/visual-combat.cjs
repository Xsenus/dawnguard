'use strict';
// Exercise the real atlas decoders and Canvas2D renderer on a phone viewport.
// Compare pixels within one browser run instead of checking platform-dependent
// snapshots into Git. No saved game or hosted service is required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const W = require('../src/world');

async function main() {
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    });
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.requestAnimationFrame = () => 1;
    });
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.waitForLoadState('networkidle');
    await page.evaluate(async () => {
      document.querySelector('#home').hidden = true;
      document.querySelector('#arena').hidden = false;
      await document.fonts.ready;
      Paint.quality('high');
      const ctx = document.querySelector('#field').getContext('2d');
      // Read only the action layer. The scenery changes with each chapter.
      function pixels(x = 0, y = 0, width = 390, height = 844) {
        const { data } = ctx.getImageData(x, y, width, height);
        let id = 0;
        for (const word of new Uint32Array(data.buffer)) id = Math.imul(id ^ word, 16777619);
        return id;
      }
      async function battle(n, hero, weapon, strength = 0) {
        const save = { ...World.fresh(), next: n, hero, weapon };
        save.levels[0] = strength;
        Paint.clear();
        await Paint.prepare(n, save, undefined, true);
        const b = new Battle(n, save);
        b.time = 1;
        b.followers = 0;
        b.units.length = 0;
        b.gate = null;
        const w = World.weapons[weapon];
        b.fire({ x: 0, y: 0.25, hp: 10 }, 1, w[6], w[5], 'hero');
        b.shots[0].life *= 0.5;
        Paint.fx('shot', w[6], b, false);
        return b;
      }
      window.visual = { ctx, pixels, battle, tracer: () => pixels(142, 374, 106, 110) };
    });
    const arsenal = await page.evaluate(async () => {
      const { pixels, battle, tracer } = visual;
      const heroes = new Set(),
        shots = new Set();
      for (let weapon = 0; weapon < World.weapons.length; weapon++) {
        // Expansion atlases contain hero k and its corresponding weapon k+8.
        const b = await battle(1, Math.max(0, weapon - 8), weapon);
        Paint.paint(b, 0);
        shots.add(tracer());
        if (weapon >= 8) {
          // Crop to the hero sprite, inside the crest and below the counter.
          heroes.add(pixels(175, 649, 40, 55));
          Paint.fx('skill', World.heroes[b.hero], b, true);
          Paint.paint(b, 0.19);
          const frame = pixels();
          Paint.paint(b, 0);
          if (pixels() !== frame) throw Error('Paused cast changed for hero ' + b.hero);
        }
      }
      return [heroes.size, shots.size];
    });
    assert.deepEqual(arsenal, [W.heroes.length, W.weapons.length]);

    // Exclude drifting, chapter-specific particles from tracer comparisons.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const tiers = await page.evaluate(async () => {
      const { battle, tracer } = visual;
      const result = [];
      for (const [level, strength] of [
        [1, 0],
        [1, 20],
        [1, 45],
        [1, 70],
        [2101, 0],
        [6301, 0],
        [10501, 0],
        [World.limit, 80],
      ]) {
        const b = await battle(level, 0, 0, strength);
        Paint.paint(b, 0);
        result.push(tracer());
        if (level === World.limit) {
          b.previewTier = 0;
          Paint.paint(b, 0);
          result.push(tracer());
        }
      }
      return result;
    });
    assert.equal(new Set(tiers.slice(0, 4)).size, 4);
    assert.deepEqual(tiers.slice(4), [tiers[1], tiers[2], tiers[3], tiers[3], tiers[0]]);

    // Warm up the angle cache, then count actual canvas draws, independent
    // of host load. Each halo and its blade should cost one draw together.
    const draws = await page.evaluate(async () => {
      const { ctx, battle } = visual;
      const b = await battle(1, 4, 14);
      const [shot] = b.shots;
      b.shots = [];
      const count = () => {
        let draws = 0;
        const blit = ctx.drawImage;
        ctx.drawImage = function (...args) {
          draws++;
          return blit.apply(this, args);
        };
        try {
          Paint.paint(b, 0);
          return draws;
        } finally {
          delete ctx.drawImage;
        }
      };
      const idle = count();
      for (let i = 0; i < 12; i++) b.shots.push({ ...shot, startX: (i - 5.5) * 0.17 });
      Paint.paint(b, 0);
      return count() - idle;
    });
    assert.equal(draws, 12);

    for (const quality of ['high', 'low']) {
      for (const reducedMotion of ['no-preference', 'reduce']) {
        await page.emulateMedia({ reducedMotion });
        const animated = await page.evaluate(async (quality) => {
          Paint.quality(quality);
          const { pixels, battle } = visual;
          const b = await battle(1, 0, 14);
          b.guard = b.dwarf = b.eagle = b.mage = 1;
          b.followers = 3;
          b.drops = ['coin', 'heal', 'mage', 'eagle', 'guard', 'dwarf'].map((kind, i) => ({
            x: (i - 2.5) * 0.34,
            y: 0.65,
            kind,
          }));
          b.units = World.troops.map((_, type) => ({
            type,
            id: type,
            x: (type - 4) * 0.22,
            y: 0.33,
            flash: 0,
            max: 10,
            hp: 10,
          }));
          Paint.paint(b, 0);
          const first = pixels();
          b.time += 0.29;
          Paint.paint(b, 0);
          const changed = pixels() !== first;
          Paint.fx('hurt', 5, b, true);
          for (const u of b.units) Paint.fx('death', u, b, true);
          Paint.paint(b, 0.08);
          const frame = pixels();
          Paint.paint(b, 0);
          if (pixels() !== frame) throw Error('Paused hit changed at ' + quality);
          Paint.clear();
          return changed;
        }, quality);
        assert.equal(animated, reducedMotion !== 'reduce', quality + ' ' + reducedMotion);
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      'Combat visuals:',
      ...arsenal,
      'unique hero and projectile frames, 4 ranks, dense volleys, pause and reduced motion',
    );
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
