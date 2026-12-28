'use strict';
// Exercise the real atlas decoders and Canvas2D renderer on a phone viewport.
// Compare pixels within one browser run instead of checking platform-dependent
// snapshots into Git. No saved game or hosted service is required.
const assert = require('node:assert/strict');
const artBrowser = require('./art-browser.cjs');
const { createServer } = require('../server');
const W = require('../src/world');

async function main() {
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await artBrowser.launch();
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await artBrowser.stopFrames(page);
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
    // Keep the battle clock fixed to exclude idle poses and drifting motes.
    // The test fires actual projectiles and blocks rather than faking timers.
    for (const reducedMotion of ['no-preference', 'reduce']) {
      await artBrowser.motion(page, reducedMotion);
      const feedback = await page.evaluate(async () => {
        const { battle, ctx, pixels } = visual;
        const b = await battle(1, 0, 0);
        const [shot] = b.shots;
        Paint.clear();
        // Inspect the painted head alone, excluding the moving shaft and scenery.
        const draw = ctx.drawImage;
        let head;
        ctx.drawImage = function (src, ...args) {
          const y = this.getTransform().f;
          if (src.width === 96 && src.height === 96 && y > 300 && y < 490)
            head = [src.toDataURL(), args[3]];
          draw.call(this, src, ...args);
        };
        function frame(time) {
          head = null;
          b.time = time;
          Paint.paint(b, 0);
          if (!head) throw new Error('Missing ' + shot.kind + ' rank ' + b.previewTier);
          return head;
        }
        const heads = new Set();
        let moving = 0;
        try {
          shot.kind = 'wing';
          const solo = frame(0.06);
          for (let i = 0; i < 10; i++) {
            const x = (i - 5) * 0.15;
            b.shots.push({ ...shot, kind: 'bow', origin: 'ally', startX: x, u: { ...shot.u, x } });
          }
          const mixed = frame(0.06);
          if (mixed[0] !== solo[0] || mixed[1] !== solo[1]) throw Error('Allied arrows folded a lone wing');
          b.shots.length = 1;
          for (const kind of ['wing', 'flame', 'foxfire', 'prism', 'glacier', 'thorn', 'bounce']) {
            shot.kind = kind;
            shot.origin = kind === 'bounce' || kind === 'foxfire' ? 'sky' : 'hero';
            for (let tier = 0; tier < 4; tier++) {
              b.previewTier = tier;
              const [art, height] = frame(0);
              heads.add(art);
              const [next, glint] = frame(0.06);
              if (next !== art || glint !== height) moving++;
            }
          }
        } finally {
          ctx.drawImage = draw;
        }
        b.shots.length = 0;
        b.time = 1;
        const u = { type: 0, hp: 100, max: 100, attack: 4, id: 0, freeze: 0, dot: 0, flash: 0, x: 0, y: 0.45 };
        b.units.push(u);
        const marks = new Set();
        const target = () => pixels(120, 265, 150, 165);
        for (u.crystal of [0, 1]) {
          for (u.marks of [0, 1, 2]) {
            Paint.paint(b, 0);
            marks.add(target());
          }
        }
        b.units.length = 0;
        const p = { kind: 'prism', color: '#db9bff', boost: 1 };
        function hit(...bonuses) {
          Paint.clear();
          for (const bonus of bonuses) {
            const projectile = bonus === 'fire' ? { kind: 'flame', color: '#ff8811', boost: 1 } : p;
            Paint.fx('impact', { u, p: projectile, bonus: bonus === 'fire' ? 1 : bonus }, b, false);
          }
          Paint.paint(b, 0.03);
          return target();
        }
        const ordinary = hit(1), weakness = hit(3);
        return {
          heads: heads.size, moving, marks: marks.size,
          distinct: ordinary !== weakness,
          promoted: hit(1, 3) === weakness && hit(3, 1) === weakness,
          separate: hit('fire', 3) === hit('fire', 3, 3),
        };
      });
      assert.deepEqual(feedback, {
        heads: 28, moving: reducedMotion === 'reduce' ? 0 : 28, marks: 6, distinct: true, promoted: true, separate: true,
      });
      console.log('Ranked flights, target markers and merged hits', reducedMotion, feedback);
      const squad = await page.evaluate(async () => {
        const { battle, pixels, ctx } = visual;
        const b = await battle(1, 10, 0);
        b.emit = (name, value) => Paint.fx(name, value, b, false);
        b.turret = 8;
        b.reflection = 8;
        b.anchorX = -0.75;
        b.shield = 1;
        b.mage = b.guard = b.dwarf = b.eagle = 1;
        b.shots.length = 0;
        const target = { x: 0, y: 0.33, hp: 100 };
        const frame = () => pixels(0, 478, 390, 288);
        const cues = new Set();
        for (const role of ['mage', 'dwarf', 'guard', 'eagle', 'turret', 'echo']) {
          Paint.clear();
          Paint.paint(b, 0);
          const idle = frame();
          if (role === 'guard') b.hurt(1);
          else b.fire(target, 1, 'blast', '#ffaa22', role);
          b.shots.length = 0;
          Paint.paint(b, 0);
          const fired = frame();
          if (matchMedia('(prefers-reduced-motion: reduce)').matches && (idle !== fired) !== (role === 'guard'))
            throw Error('Only the guard keeps a still contact seal: ' + role);
          if (idle !== fired) cues.add(fired);
          Paint.paint(b, 0);
          if (fired !== frame()) throw Error('Paused ally moved: ' + role);
          Paint.clear();
          Paint.paint(b, 0);
          if (idle !== frame()) throw Error('Leaked ally effect: ' + role);
        }
        // Verify all specialist sprites stay separate and on-screen between
        // both edges of the bridge, with two turret slots occupied.
        b.mage = b.guard = b.dwarf = 3;
        b.reflection = b.eagle = 0;
        for (let n = -10; n <= 10; n++) {
          b.x = b.target = n * 0.086;
          const blit = ctx.drawImage;
          const positions = new Set();
          ctx.drawImage = function (src, ...args) {
            const size = args[2] / (390 * 0.134);
            if (src.width === 108 && (Math.abs(size - 0.78) < 0.01 || Math.abs(size - 0.74) < 0.01)) {
              const centre = new DOMPoint(args[0] + args[2] / 2, args[1] + args[3] / 2).matrixTransform(
                ctx.getTransform(),
              );
              if (centre.x < args[2] / 2 || centre.x + args[2] / 2 > 390)
                throw Error('Clipped escort at ' + b.x);
              positions.add(Math.round(centre.x) + '/' + Math.round(centre.y / 18));
            }
            return blit.call(this, src, ...args);
          };
          try {
            Paint.paint(b, 0);
          } finally {
            delete ctx.drawImage;
          }
          if (positions.size !== 11) throw Error('Overlapping escorts at ' + b.x);
        }
        return cues.size;
      });
      assert.equal(squad, reducedMotion === 'reduce' ? 1 : 6);
      const attacks = await page.evaluate(async () => {
        const { battle, pixels, ctx } = visual;
        const b = await battle(1, 0, 0);
        b.shots.length = 0;
        b.emit = (name, value) => Paint.fx(name, value, b, false);
        const frames = new Set();
        let moving = 0;
        b.x = b.target = -0.2;
        for (let type = 0; type < World.troops.length; type++) {
          const crop = () => pixels(50, 643, 90, 110);
          for (let rank = 0; rank < 4; rank++) {
            b.previewTier = rank;
            Paint.clear();
            Paint.paint(b, 0);
            const blank = crop();
            Paint.fx('breach', { x: -0.53, y: 0.801, type }, b, false);
            Paint.paint(b, 0.025);
            const key = crop();
            frames.add(key);
            if (key === blank) throw Error('Missing breach ' + type);
            Paint.paint(b, 0);
            if (key !== crop()) throw Error('Paused breach changed ' + type);
            Paint.paint(b, 0.045);
            if (key !== crop()) moving++;
            Paint.paint(b, 0.55);
            if (crop() !== blank) throw Error('Expired breach remained on screen');
          }
        }
        // An explosive on the edge of its range must be shown as a miss.
        // Compare the source images, independent of the hero's position.
        const fuses = [];
        const draw = ctx.drawImage;
        try {
          ctx.drawImage = function (src, ...args) {
            if (src.width === 144 && src.height === 144) fuses.push(src.toDataURL());
            return draw.apply(this, [src, ...args]);
          };
          for (const x of [0.399, 0.4, -0.4]) {
            Paint.clear();
            b.x = b.target = 0;
            Paint.fx('breach', { type: 7, x, y: 0.801 }, b, false);
            b.x = b.target = x;
            Paint.paint(b, 0.04);
          }
        } finally {
          delete ctx.drawImage;
        }
        if (fuses.length !== 3 || fuses[0] === fuses[1] || fuses[1] !== fuses[2])
          throw Error('Sapper miss must follow the lane at crossing');
        b.x = b.target = 0;
        delete b.previewTier;
        const releases = new Set();
        for (const type of [2, 3]) {
          Paint.clear();
          b.warn(0, 0.14, 1.38, 7, { type, x: 0, y: 0.43 });
          b.threats.length = 0; // Isolate the source from its moving warning.
          Paint.paint(b, 0.06);
          releases.add(pixels(160, 278, 70, 88));
        }
        const counts = [];
        for (const quality of ['high', 'low']) {
          Paint.clear();
          Paint.quality(quality);
          const blit = ctx.drawImage;
          let draws = 0;
          ctx.drawImage = function (...args) {
            draws++;
            return blit.apply(this, args);
          };
          try {
            Paint.paint(b, 0);
            const baseline = draws;
            for (let i = 0; i < 135; i++)
              Paint.fx('breach', { x: ((i % 7) - 3) * 0.24, y: 0.81, type: i % 9 }, b, false);
            Paint.paint(b, 0);
            counts.push(draws - baseline * 2);
          } finally {
            delete ctx.drawImage;
          }
        }
        Paint.quality('high');
        return [frames.size, moving, releases.size, ...counts];
      });
      assert.deepEqual(attacks, [36, reducedMotion === 'reduce' ? 0 : 36, 2, 7, 3]);
    }
    await artBrowser.motion(page, 'no-preference');
    console.log('Six squad reactions, 36 ranked breaches, two ranged senders and 21 flank positions');

    // Fix the hero pose and the scene, then test the event supplied by
    // Combat.shoot. Compare the flash independently of projectile travel.
    for (const reducedMotion of ['no-preference', 'reduce']) {
      await artBrowser.motion(page, reducedMotion);
      const packet = await page.evaluate(async () => {
        const { battle, pixels } = visual;
        const b = await battle(10, 0, 0);
        b.shots.length = 0;
        b.spawnBoss();
        b.boss.y = 0.41;
        b.boss.attack = 1;
        b.emit = (name, value) => Paint.fx(name, value, b, false);
        const area = () => pixels(96, 555, 200, 187);
        const images = new Set();
        for (let rank = 0; rank < 4; rank++) {
          b.previewTier = rank;
          for (const volley of [0, 3]) {
            b.volley = volley;
            Paint.clear();
            b.shoot();
            b.shots.length = 0;
            if (b.shotBoost !== (volley ? 2 : 1)) throw Error('Wrong bow multiplier');
            Paint.paint(b, 0);
            const frame = area();
            Paint.paint(b, 0);
            if (frame !== area()) throw Error('Paused bow flash changed');
            images.add(frame);
          }
        }
        const protections = new Set();
        Paint.clear();
        // These impacts occur on the very same frame. Even when the sparks
        // coalesce, breaking through the second armour pool must be visible.
        for (const [open, reserve] of [
          [1, 1],
          [0, 1],
          [0, 0],
        ]) {
          Object.assign(b.boss, { open, reserve });
          Paint.fx('impact', { u: b.boss, p: { kind: 'bow', color: '#ffdf84' } }, b, false);
          Paint.paint(b, 0);
          const frame = pixels(88, 286, 220, 122);
          protections.add(frame);
          Paint.paint(b, 0);
          if (pixels(88, 286, 220, 122) !== frame) throw Error('Paused barrier changed');
        }
        const markers = new Set();
        b.target = -0.65;
        for (const mode of [0, 1, 2]) {
          b.threats = [{ x: b.target, radius: 0.21, max: 2, life: mode === 2 ? 1 : 1.8 }];
          Paint.paint(b, 0, !!mode);
          // Count non-transparent pixels introduced over the warning itself.
          const withMark = pixels(49, 652, 44, 75);
          Paint.paint(b, 0, false);
          if (!!mode !== (withMark !== pixels(49, 652, 44, 75))) throw Error('Missing drag marker');
          markers.add(withMark);
        }
        // The inverse perspective for touch must land on the rendered squad line.
        const { ctx } = visual;
        const draw = ctx.drawImage;
        b.x = 0;
        b.threats = [];
        for (const finger of [88, 302]) {
          b.target = Paint.aim(finger);
          let marker;
          ctx.drawImage = function (src, ...args) {
            if (src.width === 96 && src.height === 144) marker = args[0] + args[2] / 2;
            return draw.call(this, src, ...args);
          };
          try {
            Paint.paint(b, 0, true);
          } finally {
            delete ctx.drawImage;
          }
          if (!(Math.abs(marker - finger) < 0.01)) throw Error('Drag offset ' + (marker - finger));
        }
        return [images.size, protections.size, markers.size];
      });
      assert.deepEqual(packet, [reducedMotion === 'reduce' ? 4 : 8, 3, 3]);
    }
    await artBrowser.motion(page, 'no-preference');
    await page.evaluate(async () => {
      const { pixels, battle } = visual;
      for (const count of [1, 12]) {
        const b = await battle(1, 0, 0);
        const [p] = b.shots;
        b.shots = Array.from({ length: count }, (_, i) => ({ ...p, startX: i * 0.12 - 0.57 }));
        b.status = 'won';
        const crop = () => pixels(64, 86, 260, 440);
        Paint.paint(b, 0);
        const first = crop();
        b.status = 'settled';
        Paint.paint(b, 0.035);
        const second = crop();
        Paint.paint(b, 0);
        if (second === first || second !== crop()) throw Error('Incorrect final shot movement');
        Paint.paint(b, 0.45);
        const end = crop();
        if (end === second || b.shots.some((shot) => shot.life !== p.life)) throw Error('Frozen projectile');
        b.shots = [];
        Paint.paint(b, 0);
        if (end !== crop()) throw Error('Stale projectile after combat');
      }
    });
    console.log('Boosted volleys, simultaneous armour transitions, drag markers and finishing shots passed');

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

    // Fix the flight path and the colour so only the warning source or the
    // projectile emblem can change. Inspect just the field above the squad.
    const cues = await page.evaluate(async () => {
      const { pixels, battle } = visual;
      const b = await battle(1, 0, 5);
      const [shot] = b.shots;
      b.shots = Array.from({ length: 12 }, (_, i) => ({ ...shot, startX: (i - 5.5) * 0.13 }));
      const ranks = new Set(),
        emblems = new Set(),
        warnings = new Set();
      for (let tier = 0; tier < 4; tier++) {
        b.previewTier = tier;
        Paint.paint(b, 0);
        ranks.add(pixels(50, 350, 290, 135));
      }
      for (const kind of ['chain', 'ice', 'sun', 'rift', 'blast']) {
        for (const p of b.shots) p.kind = kind;
        Paint.paint(b, 0);
        emblems.add(pixels(50, 350, 290, 135));
      }
      const shells = new Set();
      const rotate = visual.ctx.rotate;
      let rotations = 0;
      visual.ctx.rotate = function (angle) {
        rotations++;
        rotate.call(this, angle);
      };
      try {
        Paint.paint(b, 0);
        const idleRotations = rotations;
        for (const kind of ['mortar', 'cannon']) {
          for (const p of b.shots) p.kind = kind;
          for (let tier = 0; tier < 4; tier++) {
            b.previewTier = tier;
            rotations = 0;
            Paint.paint(b, 0);
            const image = pixels(50, 350, 290, 135);
            shells.add(image);
            if (rotations > idleRotations) throw Error('Rotated each shell on the field');
            Paint.paint(b, 0);
            if (image !== pixels(50, 350, 290, 135)) throw Error('Unstable artillery frame');
          }
        }
      } finally {
        delete visual.ctx.rotate;
      }
      b.shots = [];
      for (const source of [null, { boss: true }, { type: 2 }, { type: 3 }]) {
        if (source) Object.assign(source, { x: 0, y: 0 });
        b.threats = [{ x: 0, radius: 0.21, life: 0.7, max: 1.4, source }];
        Paint.paint(b, 0);
        warnings.add(pixels(150, 145, 90, 120));
        const frame = pixels();
        Paint.paint(b, 0);
        if (pixels() !== frame) throw Error('Paused warning changed');
      }
      return [ranks.size, emblems.size, warnings.size, shells.size];
    });
    assert.deepEqual(cues, [4, 5, 4, 8]);
    console.log('Dense volley ranks, spell heads, warning sources and artillery', cues);

    // Exclude the launch flare and the impact mark. The in-flight sprite
    // must remember the original boost when the next volley has already fired.
    for (const reducedMotion of ['no-preference', 'reduce']) {
      await artBrowser.motion(page, reducedMotion);
      const report = await page.evaluate(async () => {
        const { battle, pixels, ctx } = visual;
        const b = await battle(1, 0, 0);
        const [p] = b.shots;
        const arcSet = new Set(), ranks = new Set();
        const sample = () => {
          Paint.paint(b, 0);
          return pixels(0, 300, 390, 220);
        };
        b.weapon = 5;
        for (const count of [1, 12]) {
          b.shots = Array.from({ length: count }, (_, i) => ({
            ...p, origin: 'hero', boost: 1, startX: count === 1 ? 0 : (i - 5.5) * 0.13,
          }));
          for (let tier = 0; tier < 4; tier++) {
            b.previewTier = tier;
            for (const shot of b.shots) shot.boost = 1;
            const plain = sample();
            for (const shot of b.shots) shot.boost = 2;
            b.shotBoost = 1;
            const powered = sample();
            if (plain === powered || sample() !== powered) throw Error('Lost charged flight or unstable pause');
            ranks.add(plain);
            ranks.add(powered);
          }
        }
        // A truly horizontal chain must bend. An X-only offset cannot
        // distinguish a ricochet from a straight line between two rows.
        b.shots = [];
        const from = { x: -0.75, y: 0.5, id: 1 }, to = { x: 0.75, y: 0.5, id: 3 };
        for (const kind of ['chain', 'bounce', 'halo']) {
          for (let tier = 0; tier < 4; tier++) {
            Paint.clear();
            b.previewTier = tier;
            Paint.fx('chain', { from, to, kind, color: '#b3c9ff' }, b, false);
            const first = sample();
            if (first !== sample()) throw Error('Unstable arc on pause');
            arcSet.add(first);
          }
        }
        // Compare warmed projected tip and impact anchor for a boss and
        // ordinary units with the end of one shot and of a dense formation.
        Paint.clear();
        const blit = ctx.drawImage, line = ctx.moveTo;
        let checked = 0;
        for (const boss of [true, false]) {
          for (const count of [1, 12]) {
            const u = { x: 0, y: 0.48, boss };
            const shot = { ...p, u, life: p.max * 0.00001 };
            b.shots = Array(count).fill(shot);
            let point, impact;
            ctx.drawImage = function (src, x, y, w, h, ...rest) {
              if (src.width === 128 && src.height === 64 && this.getTransform().f > 240)
                point = this.getTransform().f;
              return blit.apply(this, arguments);
            };
            ctx.moveTo = function (x, y) {
              if (count > 1 && x > 194.9 && x < 195.1 && y > 235 && y < 440 && point == null) point = y;
              return line.call(this, x, y);
            };
            try {
              Paint.clear();
              Paint.paint(b, 0);
              b.shots = [];
              ctx.drawImage = function (src, x, y, w, h) {
                if (this.globalCompositeOperation === 'lighter' && y > 210 && y < 430 && w === h)
                  impact = y + h / 2;
                return blit.apply(this, arguments);
              };
              Paint.fx('impact', { p: shot, u }, b, false);
              Paint.paint(b, 0);
              if (!(Math.abs(impact - point) < 0.1))
                throw Error('Misaligned flight ' + [boss, count, point, impact]);
              checked++;
            } finally {
              delete ctx.drawImage;
              delete ctx.moveTo;
            }
          }
        }
        return [ranks.size, arcSet.size, checked];
      });
      assert.deepEqual(report, [16, reducedMotion === 'reduce' ? 4 : 12, 4]);
      console.log('Isolated flights, horizontal arcs and final impact positions', reducedMotion, report);
    }
    await artBrowser.motion(page, 'no-preference');

    // A cached strip must follow its caster, and survive reordered, shrinking
    // and staggered groups. Compare the entire frame with fresh threat objects.
    await page.evaluate(async () => {
      const { pixels, battle } = visual;
      const b = await battle(1, 0, 5);
      b.shots = [];
      const source = { x: 0.1, y: 0.18, type: 3 };
      b.threats = [-0.38, 0, 0.38].map((x) => ({ x, radius: 0.15, max: 1.4, life: 0.73, source }));
      Paint.paint(b, 0);
      let previous = pixels();
      dispatchEvent(new Event('resize'));
      if (previous !== pixels()) throw Error('Unchanged viewport cleared a paused frame');
      for (const change of [
        () => (b.threats[1].radius = 0.24),
        () => (source.y = 0.36),
        () => (b.threats[1].life = 0.2),
        () => (b.threats[1].life = b.threats[0].life),
        () => b.threats.splice(1, 1),
        () => (b.threats[1].x = 0.1),
      ]) {
        change();
        Paint.paint(b, 0);
        const frame = pixels();
        if (previous === frame) throw Error('Warning did not respond to ' + change);
        b.threats = b.threats.map((lane) => ({ ...lane }));
        Paint.paint(b, 0);
        if (pixels() !== frame) throw Error('Stale warning path after ' + change);
        previous = frame;
      }
    });

    // Test the reward above the squad independently of moving drops, HUD
    // values and sound. Reduced motion must leave a static, readable badge.
    for (const mode of ['reduce', 'no-preference']) {
      await artBrowser.motion(page, mode);
      const report = await page.evaluate(async () => {
        const { battle, pixels } = visual;
        const b = await battle(1, 0, 0);
        b.shots.length = 0;
        const crop = () => pixels(99, 460, 192, 143);
        Paint.clear();
        Paint.paint(b, 0);
        const blank = crop();
        const art = new Set();
        let moving = 0;
        for (const kind of [
          'coin',
          'heal',
          'mage',
          'eagle',
          'guard',
          'dwarf',
          'ward',
          'rain',
          'drain',
          'speed',
          'power',
          'add',
          'mul',
          'weapon',
        ]) {
          Paint.clear();
          Paint.fx(kind === 'coin' ? 'coin' : 'gate', { kind, v: 1 }, b, false);
          Paint.paint(b, 0.13);
          const frame = crop();
          if (frame === blank) throw Error('Missing reward ' + kind);
          art.add(frame);
          Paint.paint(b, 0);
          if (crop() !== frame) throw Error('Paused reward moved ' + kind);
          Paint.paint(b, 0.15);
          if (frame !== crop()) moving++;
          Paint.paint(b, 0.5);
          if (crop() !== blank) throw Error('Expired reward visible ' + kind);
        }
        const options = [
          { kind: 'mage', v: 1 },
          { kind: 'guard', v: 3 },
        ];
        b.gate = { paired: true, options };
        for (const v of options) Paint.fx('gate', v, b, false);
        b.gate = null;
        Paint.paint(b, 0.17);
        const pair = [pixels(114, 465, 60, 130), pixels(216, 465, 60, 130)];
        Paint.clear();
        Paint.paint(b, 0);
        return [
          art.size,
          moving,
          pair[0] !== pixels(114, 465, 60, 130),
          pair[1] !== pixels(216, 465, 60, 130),
        ];
      });
      assert.deepEqual(report, [14, mode === 'reduce' ? 0 : 14, true, true]);
    }

    // Keep the hero, projectile position, time and backdrop fixed. Only
    // material, actual projectile colour and presentation rank may vary.
    const impact = await page.evaluate(async () => {
      const { battle, pixels, ctx } = visual;
      const b = await battle(1, 0, 0);
      b.shots.length = 0;
      const target = { x: 0, y: 0.4, type: 0 };
      const crop = () => pixels(134, 250, 122, 103);
      Paint.clear();
      Paint.paint(b, 0);
      const blank = crop();
      const art = new Set(),
        groups = new Map();
      for (const w of World.weapons) {
        const kind = w[6];
        groups.set(World.material(kind), kind);
        const ranks = new Set();
        for (let rank = 0; rank < 4; rank++) {
          b.previewTier = rank;
          Paint.clear();
          const p = { kind, color: w[5] };
          Paint.fx('impact', { u: target, p }, b, false);
          // Battle immediately reuses projectile records after a strike.
          p.kind = 'bow';
          p.color = '#000000';
          Paint.paint(b, 0.071);
          const frame = crop();
          if (frame === blank) throw Error('Missing contact ' + kind);
          ranks.add(frame);
          art.add(frame);
        }
        if (ranks.size !== 4) throw Error('Missing contact ranks ' + kind);
      }
      const shapes = new Set();
      for (const kind of groups.values()) {
        Paint.clear();
        Paint.fx('impact', { u: target, p: { kind, color: '#ffc350' } }, b, false);
        Paint.paint(b, 0.071);
        const frame = crop();
        shapes.add(frame);
        Paint.paint(b, 0);
        if (frame !== crop()) throw Error('Paused contact changed ' + kind);
        Paint.paint(b, 0.11);
        if (frame === crop()) throw Error('Frozen contact ' + kind);
        Paint.paint(b, 0.1);
        if (crop() !== blank) throw Error('Stale contact ' + kind);
      }
      const budgets = [];
      for (const quality of ['high', 'low']) {
        Paint.quality(quality);
        const count = () => {
          const blit = ctx.drawImage;
          let draws = 0;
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
        Paint.clear();
        const idle = count();
        const fire = (u) => Paint.fx('impact', { u, p: { kind: 'bow', color: '#ffeeaa' } }, b, false);
        for (let i = 0; i < 80; i++) fire(target);
        const overlap = count() - idle;
        for (let i = 0; i < 100; i++) fire({ x: (i % 10) * 0.1, y: 0.12 + Math.floor(i / 10) * 0.06 });
        const army = count() - idle;
        for (let i = 0; i < 8; i++) fire({ ...target, boss: true });
        const boss = count() - idle;
        Paint.clear();
        budgets.push([overlap, army, boss, count() - idle]);
      }
      return { combinations: art.size, shapes: shapes.size, budgets };
    });
    assert.equal(impact.combinations, W.weapons.length * 4);
    assert.equal(impact.shapes, 14);
    assert.deepEqual(impact.budgets, [
      [1, 20, 21, 0],
      [1, 6, 7, 0],
    ]);

    for (const reducedMotion of ['no-preference', 'reduce']) {
      await artBrowser.motion(page, reducedMotion);
      const { crowns, hit } = await page.evaluate(async () => {
        Paint.quality('high');
        const { battle, pixels, ctx } = visual;
        const b = await battle(World.limit, 0, 3);
        b.shots.length = 0;
        Paint.clear();
        const hit = [];
        const blit = ctx.drawImage;
        // The glint can fade in reduced motion, but must not expand or spin.
        ctx.drawImage = function (source, ...args) {
          if (source.width === 96 && source.height === 96)
            hit.push([args[2], ctx.getTransform().a, ctx.getTransform().b]);
          return blit.call(this, source, ...args);
        };
        try {
          const p = { kind: 'moon', color: '#ffc350' };
          Paint.fx('impact', { u: { x: 0.1, y: 0.4 }, p }, b, true);
          Paint.paint(b, 0.04);
          Paint.paint(b, 0.06);
        } finally {
          delete ctx.drawImage;
        }
        b.spawnBoss();
        b.boss.hp = 0;
        b.boss.y = 0.48;
        Paint.clear();
        Paint.paint(b, 0);
        const area = () => pixels(0, 170, 390, 390);
        const empty = area();
        const frames = new Set();
        for (let rank = 0; rank < 4; rank++) {
          b.previewTier = rank;
          Paint.fx('death', b.boss, b, true);
          Paint.paint(b, 0.32);
          const key = area();
          frames.add(key);
          Paint.paint(b, 0);
          if (area() !== key) throw Error('Paused boss changed');
          Paint.paint(b, 0.52);
          if (area() !== empty) throw Error('Boss still visible behind results');
          Paint.clear();
        }
        return { crowns: [frames.size, frames.has(empty)], hit };
      });
      assert.deepEqual(crowns, reducedMotion === 'reduce' ? [1, true] : [4, false]);
      assert.equal(hit.length, 2);
      if (reducedMotion === 'reduce') assert.deepEqual(hit[0], hit[1]);
      else assert.notDeepEqual(hit[0], hit[1]);
    }

    // Exclude drifting, chapter-specific particles from tracer comparisons.
    await artBrowser.motion(page, 'reduce');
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
        await artBrowser.motion(page, reducedMotion);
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
      'unique hero and projectile frames,',
      impact.combinations,
      'ranked impacts, 14 materials, boss defeats, dense volleys, pause and reduced motion',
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
