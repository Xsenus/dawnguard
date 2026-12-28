'use strict';
// Run separately from the fast node:test suite. Chromium decodes the game's
// actual MP3 and renders all one-shots through its Web Audio compressor.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  });
  try {
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 360, height: 740 },
    });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const bank = fs.readFileSync(path.join(__dirname, '../assets/audio/realm.mp3')).toString('base64');
    await page.evaluate((bank) => {
      window.Paint = { media: (key) => (key === 'audio/realm.mp3' ? 'data:audio/mpeg;base64,' + bank : '') };
    }, bank);
    await page.addScriptTag({ path: require.resolve('../src/world') });
    await page.addScriptTag({ path: require.resolve('../src/battle') });
    const {
      auditions,
      samples: results,
      nodes,
    } = await page.evaluate(
      async (code) => {
        const rate = 24000;
        const save = World.fresh();
        save.music = false;
        save.volumes.ambient = 0;
        const samples = [];
        for (const [kind, items] of [
          ['weapon', World.weapons],
          ['hero', World.heroes],
        ])
          for (const [id, item] of items.entries())
            samples.push({ name: item[0], fire: () => sound.preview(kind, id, save) });
        for (let t = 0; t <= 3; t++)
          samples.push({ name: 'bow-' + t, fire: () => sound.preview('weapon', 0, save, 1, t) });
        // Preserve the audition measurements while exercising real combat
        // contours, impact materials and the directional control selector.
        const auditions = samples.length;
        const b = { x: 0, level: World.stage(World.limit), base: 6.6, status: 'battle', threats: [] };
        for (const [action, items] of [
          ['equipHero', World.heroes],
          ['equipWeapon', World.weapons],
          ['movement', [0, 1, 2]],
          ['soundHints', [0, 1]],
        ])
          for (const id of items.keys())
            samples.push({ name: action + '-' + id, fire: () => sound.ui(action, id) });
        for (const [action, items] of [
          ['relic', World.relics],
          ['inspectSeal', World.engravings],
          ['engraving', World.engravings],
          ['inspectBanner', World.bannerGoals],
          ['setBanner', World.bannerGoals],
        ]) {
          for (const id of items.keys())
            samples.push({ name: action + '-' + id, fire: () => sound.ui(action, id) });
        }
        for (const [id, row] of World.upgrades.entries()) {
          for (const rank of [1, row[3]])
            samples.push({
              name: 'buy-' + id + '-' + rank,
              fire: () => {
                save.levels[id] = rank;
                sound.ui('buy', id);
                save.levels[id] = 0;
              },
            });
        }
        for (const shotBoost of [1, 1.4, 2, 3, 4, 5, 16]) {
          samples.push({
            name: 'power-' + shotBoost,
            fire: () => sound.battle('shot', 'starwheel', { ...b, shotBoost }),
          });
        }
        for (const [name, prepare] of [
          [
            'beacon',
            (m) => {
              m.beacon = { x: 0.73, life: 2 };
            },
          ],
          [
            'broadside',
            (m) => {
              m.startDrill();
              m.flight(0);
              m.flight(1.48);
            },
          ],
          [
            'drum',
            (m) => {
              m.drumLife = 1;
            },
          ],
          [
            'tide',
            (m) => {
              m.tideLife = 0.9;
            },
          ],
          [
            'parry',
            (m) => {
              m.cells = 3;
              m.warn(0, 0.2, 0.33, 1, null);
            },
          ],
          ['late', (m) => m.warn(0.15, 0.3, 0.55, 1, null)],
          [
            'interrupt',
            (m) => {
              m.startDrill();
              m.light = 100;
              m.warn(0, 0.2, 1.12, 1, m.boss);
            },
          ],
        ]) {
          const m = new Battle(100, save);
          prepare(m);
          samples.push({ name: 'hint-' + name, fire: () => sound.cues(m) });
        }
        for (let rank = 0; rank < 4; rank++) {
          const field = { ...b, base: 1, previewTier: rank };
          for (const type of World.troops.keys()) {
            for (const [freeze, dot] of [[0, 0], [1, 0], [0, 1]])
              samples.push({
                name: 'death-' + [type, freeze, dot, rank].join('-'),
                fire: () => sound.battle('death', { type, x: 0, freeze, dot }, field),
              });
            samples.push({
              name: 'breach-' + type + '-' + rank,
              length: World.fallDurations[type],
              fire: () => sound.battle('breach', { type, x: -0.18 }, { ...field, x: 0.18 }),
            });
          }
          for (const n of [1, 10, 100])
            samples.push({
              name: 'fall-' + n + '-' + rank,
              fire: () => sound.battle('fall', { x: 0 }, { ...field, level: World.stage(n) }),
            });
          samples.push({ name: 'lost-' + rank, fire: () => sound.battle('lost', 0, field) });
        }
        for (let i = 96; i < 120; i++) {
          const name = ['prismCast', 'galeCast', 'plumeCast', 'bloomCast', 'paperCast', 'skyCast'][
            Math.floor((i - 96) / 4)
          ];
          samples.push({
            name: 'spell-' + i,
            fire: () =>
              sound.battle(name, i, {
                ...b,
                spellLife: 1,
                spellHits: 4,
                sigilBonus: 3,
                sigilWidth: 0.6,
                sigilX: -0.45,
              }),
          });
        }
        for (const [k, count, attr] of [
          ['slash', 4, 'slashes'],
          ['starlight', 7, 'stars'],
          ['toll', 3, 'tolls'],
        ]) {
          for (let i = 0; i < count; i++)
            samples.push({
              name: 'skillPhase-' + k + i,
              fire: () => sound.battle(k, k === 'toll' ? i : { x: -0.6 }, { ...b, [attr]: i, x: 0.6 }),
            });
        }
        for (const rays of [7, 0])
          for (const x of [-0.5, 0.5])
            samples.push({
              name: 'skillPhase-sunbeam' + rays + '-' + x,
              fire: () => sound.battle('sunbeam', -0.5, { ...b, x, rays }),
            });
        samples.push({
          name: 'mark',
          fire: () =>
            sound.cues({ ...b, x: 0.7, time: 1, curse: 5, marked: { type: 0, hp: 10, x: -0.7 } }, true),
        });
        for (const kind of ['chain', 'bounce', 'squall', 'katana', 'skyfoil']) {
          const segment = { kind, from: { x: -0.65 }, to: { x: 0.65 } };
          samples.push({ name: 'chain-' + kind, fire: () => sound.battle('chain', segment, b) });
        }
        for (const [kind, v, charge] of [
          ['drain', 2, 1],
          ['drain', 2, 2],
          ['drain', 1, 0],
          ['add', 1, 0],
          ['add', 2, 0],
        ]) {
          const gate = { options: [{ kind, v, charge }] };
          samples.push({
            name: 'charged-' + kind + v + charge,
            fire: () => sound.battle('shot', 'bow', { ...b, x: -0.51, gate }),
          });
        }
        for (const rank of [0, 3]) {
          const field = { ...b, base: 1, previewTier: rank };
          for (const kind of [
            'flame',
            'foxfire',
            'glacier',
            'prism',
            'wing',
            'thorn',
            'moon',
            'bounce',
            'stun',
            'mortar',
            'cannon',
          ]) {
            const n = ['glacier', 'prism', 'wing', 'cannon'].includes(kind) ? 2 : 1;
            for (let i = 0; i < n; i++) {
              const u = { x: 0, hp: 100, type: 0 };
              const p = { kind, shrapnel: kind === 'cannon' && i === 1 };
              samples.push({
                name: 'strike-' + kind + i + '-tier' + rank,
                fire: () => sound.battle('impact', { u, p, bonus: i && !p.shrapnel ? 3 : 1 }, field),
              });
            }
          }
        }
        for (const boost of [1, 2, 5, 16]) {
          samples.push({
            name: 'hitPower-' + boost,
            fire: () =>
              sound.battle('impact', { u: { type: 0, hp: 100, x: 0 }, p: { kind: 'starwheel', boost } }, b),
          });
        }
        for (const count of [1, 3, 7, 100]) {
          for (const origin of ['mage', 'eagle', 'dwarf']) {
            const m = { ...b, [origin]: count, shots: [{ startX: -0.1, u: { x: 0.11 }, max: 0.08 }] };
            samples.push({ name: 'close-' + origin + count, fire: () => sound.battle('ally', origin, m) });
          }
        }
        for (const [hp, open, reserve] of [
          [100, 1, 1],
          [90, 0, 1],
          [70, 0, 0],
          [47, 0, 0],
        ]) {
          const u = { boss: true, x: 0, max: 100, hp, open, reserve };
          samples.push({
            name: 'armour-' + hp,
            fire: () => {
              sound.battle('impact', { u, p: { kind: 'bow' } }, b);
              sound.cues(b);
            },
          });
        }
        for (const origin of ['mage', 'eagle', 'echo', 'dwarf', 'turret', 'foxfire', 'bounce']) {
          const shots = [{ startX: -0.9, u: { x: 0.9 } }];
          samples.push({ name: 'ally-' + origin, fire: () => sound.battle('ally', origin, { ...b, shots }) });
        }
        for (let n = 1; n <= World.limit; n += 100) {
          const level = World.stage(n);
          samples.push({
            name: 'terrain-' + level.chapter,
            fire: () => sound.battle('land', { x: 0, radius: 0.3, source: null }, { ...b, level }),
          });
        }
        for (const type of [2, 3]) {
          const a = { source: { type, x: -0.8 }, x: 0.85, radius: 0.25 };
          for (const k of ['warn', 'land'])
            samples.push({
              name: k + '-' + type,
              fire: () => sound.battle(k, a, { ...b, x: 0.85, threats: [a] }),
            });
        }
        // Exercise one representative of every material with actual PCM.
        // The faster clock suite exhaustively checks the other weapons.
        const weapons = new Map(World.weapons.map((w, i) => [World.material(w[6]), i]));
        if (weapons.size !== 14) throw Error('Missing defence material');
        for (const [material, weapon] of weapons) {
          for (let rank = 0; rank < 4; rank++) {
            for (const [event, state] of [
              ['block', { dome: 0 }],
              ['block', { dome: 1 }],
              ['plate', { plates: 1 }],
              ['plate', { plates: 0 }],
              ['hurt', { hp: 91, maxHP: 100 }],
              ['hurt', { hp: 11, maxHP: 100 }],
              ['parry', {}],
              ['wall', {}],
              ['wallReady', {}],
            ]) {
              const kind = World.defenceKind(event, state);
              const field = { ...b, ...state, x: -0.75, weapon, base: 1, previewTier: rank };
              samples.push({
                name: 'defence-' + material + '-' + rank + '-' + kind,
                fire: () => sound.battle(event, 1, field),
              });
            }
          }
        }
        for (const [key, stages] of [
          ['signal', [-0.73, 0.73]],
          ['arrival', [0]],
          ['airStrike', [0, 1, 10]],
          ['cargo', [3, 6, 9]],
          ['paper', [1, 2]],
          ['sprout', [1]],
          ['awaken', [1]],
          ['plumeCatch', [1]],
          ['facet', [-1, 0, 1]],
          ['perch', [1]],
          ['soar', [1]],
          ['lantern', [-1, 0, 1]],
          ['pearl', [1, 2]],
          ['bloom', [1]],
          ['beacon', [1, 2]],
        ]) {
          for (const v of stages)
            samples.push({
              name: 'field-' + key + '-' + v,
              fire: () =>
                sound.battle(key, v, {
                  ...b,
                  airHits: v,
                  craneX: 0.6,
                  plumeX: -0.6,
                  seedX: -0.62,
                  pearlX: -0.62,
                  pearl: { x: 0.62 },
                }),
            });
        }
        for (const [type, [name]] of World.troops.entries()) {
          const u = { type, x: 0, hp: 100 };
          samples.push({
            name: 'hit-' + name,
            fire: () => {
              sound.battle('impact', { u, p: { kind: 'bow' } }, b);
              sound.cues(b);
            },
          });
        }
        for (const n of [1, 10, 100, World.limit]) {
          const level = World.stage(n);
          samples.push({ name: 'boss-' + n, fire: () => sound.battle('boss', level.boss, { level, x: 0 }) });
        }
        for (const choice of [0, 1])
          samples.push({ name: 'hand-' + choice, fire: () => sound.ui('hand', choice) });
        for (const kind of ['coin', 'heal', 'mage', 'eagle', 'guard', 'dwarf']) {
          for (let rank = 0; rank < 4; rank++) {
            const field = { ...b, x: 0.83, base: 1, previewTier: rank };
            samples.push({
              name: 'drop-' + kind + '-' + rank,
              fire: () => sound.battle(kind === 'coin' ? 'coin' : 'gate', { kind, v: 1, x: -0.82 }, field),
            });
          }
        }
        for (let rank = 0; rank < 4; rank++) {
          const field = { ...b, base: 1, previewTier: rank };
          for (const [kind, v] of [
            ['add', 7],
            ['mul', 2],
            ['mul', 3],
            ['mul', 5],
            ['mul', 100],
            ['rain', 100],
            ['drain', 6],
            ['ward', 7],
            ['heal', 40],
            ['power', 35],
            ['speed', 30],
            ['weapon', 0],
            ['mage', 2],
            ['eagle', 2],
            ['guard', 2],
            ['dwarf', 2],
          ]) {
            const reward = { kind, v };
            const gate = { options: [{ kind: 'add', v: 5 }, reward] };
            samples.push({
              name: 'gate-' + kind + v + '-' + rank,
              fire: () => sound.battle('gate', reward, { ...field, gate }),
            });
          }
          for (const source of [null, { type: 2 }, { type: 3 }, { boss: true, hp: 100, max: 100 }]) {
            samples.push({
              name: 'landing-' + (source?.type ?? (source ? 'boss' : 'terrain')) + '-' + rank,
              fire: () => sound.battle('land', { x: 0, radius: 0.3, source }, field),
            });
          }
        }
        samples.push({
          name: 'crowd',
          fire: () => {
            const u = { type: 8, x: 0, hp: 0 };
            b.threats = [{ source: { boss: true, hp: 1, max: 100 }, x: 0, radius: 0.4 }];
            for (let i = 0; i < 1000; i++) {
              sound.battle('shot', 'starwheel', b);
              sound.battle('impact', { u, p: { kind: 'starwheel' } }, b);
              sound.battle('death', u, b);
              sound.battle('warn', 0, b);
            }
          },
        });
        samples.push(
          {
            name: 'muted',
            fire: () => {
              sound.update({ ...save, muted: true }, 'menu');
              sound.preview('weapon', 0, save);
            },
          },
          {
            name: 'left',
            fire: () => {
              sound.update(save, 'army');
              sound.battle('death', { type: 0, x: -0.8 }, b);
            },
          },
          { name: 'right', fire: () => sound.battle('death', { type: 0, x: 0.8 }, b) },
        );
        // OfflineAudioContext has no streaming music or interactive resume. Only
        // substitute those endpoints, keeping the real decoded buffer and DSP graph.
        const stride = 2.4,
          offset = 0.2;
        const ctx = new OfflineAudioContext(2, Math.ceil((samples.length * stride + 1) * rate), rate);
        const nodes = { createGain: 0, createStereoPanner: 0, createBufferSource: 0 };
        for (const key of Object.keys(nodes)) {
          const create = ctx[key].bind(ctx);
          ctx[key] = () => {
            nodes[key]++;
            return create();
          };
        }
        const resume = ctx.resume.bind(ctx);
        window.AudioContext = class {
          constructor() {
            return ctx;
          }
        };
        ctx.createMediaElementSource = () => ctx.createGain();
        ctx.resume = async () => {};
        const sound = new Function(code + '\nreturn Sound;')();
        await sound.init();
        sound.update(save, 'menu');
        const pauses = samples.map((_, i) => ctx.suspend(offset + i * stride));
        const rendered = ctx.startRendering();
        for (const [i, sample] of samples.entries()) {
          await pauses[i];
          sample.start = Math.round(ctx.currentTime * rate);
          if (i === auditions) sound.update(save, 'army');
          sample.fire();
          await resume();
        }
        const result = await rendered;
        const left = result.getChannelData(0),
          right = result.getChannelData(1);
        const measure = ({ start, name, length }) => {
          // A breach crosses the midpoint even on the shortest (230 ms) lunge.
          const early = (length ? length * 0.24 : 0.12) * rate;
          const late = (length ? length * 0.58 : 0.24) * rate;
          let l = 0,
            r = 0,
            onset = 0,
            biasStart = 0,
            biasEnd = 0,
            jumpEnd = 0,
            peak = 0;
          for (let i = start; i < start + rate * 2.2; i++) {
            l += left[i] ** 2;
            r += right[i] ** 2;
            if (i - start < 0.18 * rate) onset += left[i] ** 2;
            if (i - start < early) biasStart += left[i] ** 2 - right[i] ** 2;
            if (i - start > 0.158 * rate && i - start < 0.26 * rate) jumpEnd += right[i] ** 2 - left[i] ** 2;
            if (i - start > late) biasEnd += right[i] ** 2 - left[i] ** 2;
            peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
          }
          return { name, l, r, peak, biasStart, biasEnd, jumpEnd, onset: Math.sqrt(onset / (rate * 0.18)) };
        };
        return { auditions, samples: samples.map(measure), nodes };
      },
      fs.readFileSync(require.resolve('../src/sound'), 'utf8'),
    );
    console.log(nodes);
    assert.ok(nodes.createGain < nodes.createBufferSource / 10 && nodes.createStereoPanner < 22);
    for (const cue of results.filter((s) => s.name.startsWith('ally-') || s.name.startsWith('warn-'))) {
      assert.ok(
        cue.biasStart > 0 && cue.biasEnd > 0,
        cue.name + ' stereo motion ' + cue.biasStart + ' ' + cue.biasEnd,
      );
    }
    const [muted, left, right] = results.splice(-3);
    assert.equal(muted.peak, 0);
    assert.ok(left.l > left.r * 2 && right.r > right.l * 2);
    for (const prefix of [
      'relic-',
      'inspectSeal-',
      'engraving-',
      'power-',
      'hitPower-',
      'strike-',
      'skillPhase-',
      'close-',
      'armour-',
      'hint-',
      'spell-',
      'charged-',
      'gate-',
      'landing-',
      'defence-',
      'death-',
      'breach-',
      'fall-',
      'lost-',
    ]) {
      const voices = results.filter(({ name }) => name.startsWith(prefix));
      assert.ok(voices.length > 1);
      assert.equal(new Set(voices.map(({ l }) => l)).size, voices.length, prefix);
    }
    const defences = results.filter((s) => s.name.startsWith('defence-'));
    assert.equal(defences.length, 14 * 4 * 9);
    for (const cue of defences) assert.ok(cue.l > 2 * cue.r, cue.name);
    for (const cue of results.filter((s) => s.name.startsWith('breach-')))
      assert.ok(cue.biasStart > 0 && cue.biasEnd > 0, cue.name + ' missed the squad');
    for (const gate of results.filter((s) => s.name.startsWith('gate-')))
      assert.ok(gate.biasStart < 0 && Math.abs(gate.biasEnd) < -gate.biasStart * 0.05, gate.name);
    for (const jump of results.filter((s) => s.name.startsWith('chain-')))
      assert.ok(jump.biasStart > 0 && jump.jumpEnd > 0, jump.name + ' travelled left to right');
    const handLeft = results.find((s) => s.name === 'hand-1');
    const handRight = results.find((s) => s.name === 'hand-0');
    assert.ok(handLeft.l > handLeft.r * 2 && handRight.r > handRight.l * 2);
    assert.equal(new Set(results.slice(auditions - 4, auditions).map((s) => s.l)).size, 4);
    const drops = results.filter(({ name }) => name.startsWith('drop-'));
    assert.equal(new Set(drops.map((s) => s.l)).size, 24);
    for (const { name, biasStart, jumpEnd } of drops)
      assert.ok(biasStart > 0 && jumpEnd > 0, name + ' travels to the squad');
    for (const { name, peak, onset } of results) {
      assert.ok(peak >= 0.01 && peak < 1, name + ' invalid peak ' + peak);
      assert.ok(onset > 0.001, name + ' missing attack ' + onset);
    }
    assert.deepEqual(errors, []);
    const db = (v) => (20 * Math.log10(v)).toFixed(1);
    console.log(
      auditions +
        ' rendered auditions, ' +
        (results.length - auditions) +
        ' battle and UI samples, min attack RMS ' +
        db(Math.min(...results.map((s) => s.onset))) +
        ' dBFS, max peak ' +
        db(Math.max(...results.map((s) => s.peak))) +
        ' dBFS. Mute and stereo placement OK.',
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
