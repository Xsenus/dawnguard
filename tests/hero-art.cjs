'use strict';
// Exercise the real Battle events and mobile art at two render budgets.
// Compare only frames from the current browser to avoid rasterizer fixtures.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const { createServer } = require('../server');

async function main() {
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = process.argv.includes('--webkit') ? await webkit.launch() : await chromium.launch({
      executablePath:
        process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    });
    for (const still of [false, true]) {
      const page = await browser.newPage({
        viewport: { width: 320, height: 568 },
        hasTouch: true,
        isMobile: true,
        reducedMotion: still ? 'reduce' : 'no-preference',
      });
      const errors = [];
      page.on('pageerror', (err) => errors.push(err.message));
      await page.addInitScript(() => (window.requestAnimationFrame = () => 1));
      await page.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'networkidle' });
      const results = await page.evaluate(async (still) => {
        document.querySelector('#home').hidden = true;
        document.querySelector('#arena').hidden = false;
        await document.fonts.ready;
        const c = document.querySelector('#field').getContext('2d');
        const assert = (ok, message) => { if (!ok) throw Error(message); };
        const battle = async (hero) => {
          const save = { ...World.fresh(), next: 40, hero };
          Paint.clear();
          await Paint.prepare(40, save, undefined, true);
          const b = new Battle(40, save);
          b.units.length = 0;
          b.followers = b.shield = b.skill = 0;
          b.gate = null;
          b.time = 1;
          b.emit = (k, v) => Paint.fx(k, v, b, false);
          return b;
        };
        function frame(b, dt = 0) {
          const draw = c.drawImage;
          const marks = [];
          let copies = 0;
          let total = 0;
          let stack;
          c.drawImage = function (src, ...args) {
            total++;
            if (src.width === 144 && src.height === 144 && args[0] < 0 && args[0] > -args[2] * 0.1) marks.push(src);
            if (src.width === 96 && src.height === 112) {
              stack = [args[0], args[0] + args[2]];
              assert(stack[0] >= 0 && stack[1] <= innerWidth, 'Armour clipped at ' + b.x);
            }
            if (src.width === 108 && Math.abs(args[2] - innerWidth * 0.134 * 0.92) < 0.01) copies++;
            return draw.call(this, src, ...args);
          };
          try {
            Paint.paint(b, dt);
          } finally {
            delete c.drawImage;
          }
          const { width, height } = c.canvas;
          const crop = c.getImageData(0, height * 0.6, width, height * 0.36);
          let key = 0;
          for (const px of new Uint32Array(crop.data.buffer)) key = Math.imul(key ^ px, 16777619);
          return { key, total, marks, stack, copies, pixels: crop.data };
        }
        // On WebKit a gradient edge can settle by one or two pixels when
        // the first frame is read back. The next paused frame must be exact.
        function paused(cast, pause, hero) {
          if (cast.marks[0] !== pause.marks[0]) return false;
          if (cast.key === pause.key) return true;
          let changed = 0;
          for (let i = 0; i < cast.pixels.length; i += 4) {
            let delta = 0;
            for (let k = i; k < i + 4; k++)
              delta = Math.max(delta, Math.abs(cast.pixels[k] - pause.pixels[k]));
            if (delta > 16 || (delta && ++changed > 2)) return false;
          }
          return frame(hero).key === pause.key;
        }
        let count = 0;
        for (const quality of ['high', 'low']) {
          Paint.quality(quality);
          const b = await battle(1);
          const idle = frame(b);
          const counts = new Set();
          for (const n of [1, 2, 3, 9, 36, 100]) {
            b.plates = n;
            const f = frame(b);
            counts.add(f.key);
            assert(f.stack && f.total === idle.total + 2, 'Unbounded armour cost for ' + n);
          }
          assert(counts.size === 6, 'Ambiguous armour supply');
          for (const side of [-0.86, 0.86]) {
            b.x = b.target = side;
            frame(b);
          }
          b.x = b.target = 0;
          b.hurt(10);
          assert(b.plates === 99 && b.hp === b.maxHP, 'Plate did not absorb damage');
          b.plates = 0;
          b.shield = 2;
          for (const dome of [0, 2]) {
            b.dome = dome;
            const skins = new Set();
            for (let tier = 0; tier < 4; tier++) {
              Paint.clear();
              b.previewTier = tier;
              const calm = frame(b);
              skins.add(calm.key);
              assert(calm.total === idle.total + 1, 'Expected one protection stamp');
              b.hurt(10);
              const braced = frame(b);
              // The contact is readable even when the player disables motion.
              assert(braced.key !== calm.key, 'Missing block seal');
              b.time += 0.1;
              const hold = frame(b);
              assert((braced.key === hold.key) === still, 'Unexpected block motion');
              b.time -= 0.1;
              assert(frame(b).key === braced.key, 'Paused block changed');
              Paint.clear();
              assert(frame(b).key === calm.key, 'Block leaked into retry');
            }
            assert(skins.size === 4, 'Protection ranks');
          }
          const mirror = await battle(11);
          mirror.skillCast();
          Paint.clear();
          const waiting = frame(mirror);
          mirror.units = [{ x: 0, y: 0.42, hp: 100, incoming: 0 }];
          mirror.shoot();
          assert(mirror.shots.some((p) => p.kind === 'ice'), 'Missing mirrored volley');
          mirror.units = [];
          mirror.shots = [];
          const release = frame(mirror);
          assert(waiting.copies === 2 && release.copies === 2, 'Lost a mirrored hero');
          assert((waiting.key === release.key) === still, 'Unexpected mirror motion');
          if (quality === 'low' && !still) continue;
          for (let id = 0; id < World.heroes.length; id++) {
            if (still && id >= 4) break;
            const hero = await battle(id);
            const ranks = new Set();
            hero.skillCast();
            for (let tier = 0; tier < 4; tier++) {
              hero.previewTier = tier;
              const cast = frame(hero, tier ? 0 : 0.17);
              assert(cast.marks.length === (still ? 0 : 2), 'Skill wings for hero ' + id);
              if (!still) {
                const [left, right] = cast.marks;
                assert(left === right, 'Duplicate wing texture');
                ranks.add(left.toDataURL());
              }
              const pause = frame(hero);
              assert(paused(cast, pause, hero), 'Paused skill ' + id);
            }
            assert(ranks.size === (still ? 0 : 4), 'Skill ranks for hero ' + id);
            assert(!frame(hero, 0.7).marks.length, 'Stale skill wings');
            count++;
          }
        }
        return count;
      }, still);
      assert.deepEqual(errors, []);
      console.log(still ? 'Reduced motion' : 'Animated', results, 'hero casts, shields, mirrors and armour passed');
      await page.close();
    }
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
