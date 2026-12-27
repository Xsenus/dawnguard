'use strict';
// A mobile viewport, independent of host timing. Count drawImage calls in
// addition to the CPU time spent submitting and flushing 32 Canvas frames.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { createServer } = require('../server');
const previous = execFileSync('git', ['show', '70d5ead:src/paint.js']);
const server = createServer({ file: ':memory:', origin: '' });
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    headless: true,
  });
  const reports = {};
  const menu = [];
  const errors = [];
  console.log('Mobile Canvas 390 × 844, DPR 2, 1.32.4 (70d5ead) and current');
  for (const i of [0, 1, 1, 0, 0, 1]) {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
    });
    if (!i)
      await p.route('**/src/paint.js', (r) =>
        r.fulfill({ body: previous, contentType: 'application/javascript' }),
      );
    p.on('pageerror', (err) => errors.push(err.message));
    await p.addInitScript(() => (window.requestAnimationFrame = () => 1));
    await p.goto('http://127.0.0.1:' + server.address().port + '/');
    await p.waitForLoadState('networkidle');
    menu[i] = await p.evaluate(() => {
      const dust = document.querySelector('#dust').getContext('2d');
      const counts = [];
      for (const quality of ['high', 'low']) {
        Paint.quality(quality);
        let draws = 0;
        dust.drawImage = () => draws++;
        Paint.idle(100000 + counts.length);
        delete dust.drawImage;
        counts.push(draws);
      }
      return counts;
    });
    const report = await p.evaluate(async () => {
      let seed = 4421;
      Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      document.querySelector('#home').hidden = true;
      document.querySelector('#arena').hidden = false;
      const ctx = document.querySelector('#field').getContext('2d');
      Paint.clear();
      Paint.quality('high');
      const s = { ...World.fresh(), next: 1200, levels: [80, 30, 25, 45, 10], weapon: 14, hero: 7 };
      await Paint.prepare(1200, s);
      const b = new Battle(1200, s);
      for (let i = 0; i < 60; i++) b.tick(1 / 60);
      b.units = Array.from({ length: 45 }, (_, i) => ({
        ...b.units[0],
        x: ((i * 97) % 109) / 63 - 0.87,
        y: 0.11 + ((i * 103) % 137) / 263,
        id: i,
        type: i % 9,
        hp: 50,
        max: 50,
        dot: 0,
        freeze: 0,
        flash: 0,
      }));
      b.gate = null;
      const out = {};
      for (const kind of [
        'idle',
        'loot',
        'chain',
        'bow',
        'bow-boost',
        'bow-dense',
        'halo',
        'dense',
        'warnings',
        'hits-4',
        'hits-128',
        'mortar',
        'cannon',
        'wounded',
        'interrupt',
      ]) {
        Paint.clear();
        b.threats = [];
        if (kind === 'warnings') {
          for (let k = 0; k < 6; k++) b.warn((k - 2.5) * 0.29, 0.17, 1.3, 1, null);
        }
        if (kind === 'wounded') {
          for (const [i, u] of b.units.entries()) u.hp = i + 1;
        }
        if (kind === 'interrupt') {
          for (const u of b.units) u.hp = u.max;
          b.spawnBoss();
          b.boss.x = 0.13;
          b.boss.y = 0.42;
          b.boss.attack = 1;
          b.light = 100;
          b.warn(0.5, 0.17, 1.3, 1, b.boss);
          if (!b.interruptWindow() || !b.canDawn()) throw Error('Missing interrupt sight');
        }
        const count = kind.startsWith('hits-') ? Number(kind.slice(5)) : 0;
        const hits = Array.from({ length: count }, (_, i) => {
          const w = World.weapons[(i % 4) + 3];
          return { u: b.units[i % 45], p: { kind: w[6], color: w[5] } };
        });
        b.drops =
          kind === 'loot'
            ? ['coin', 'heal', 'mage', 'eagle', 'guard', 'dwarf'].map((kind, i) => ({
                x: (i - 2.5) * 0.338,
                y: 0.681,
                kind,
              }))
            : [];
        const artillery = kind === 'mortar' || kind === 'cannon';
        b.weapon = artillery ? (kind === 'mortar' ? 18 : 28) :
          kind === 'chain' ? 5 : kind.startsWith('bow') ? 0 : 14;
        b.shots = Array.from(
          {
            length:
              (artillery || kind === 'dense' || kind === 'bow-dense')
                ? 84
                : kind === 'idle' ||
                    kind === 'loot' ||
                    count ||
                    kind === 'warnings' ||
                    kind === 'wounded' ||
                    kind === 'interrupt'
                  ? 0
                  : 12,
          },
          (_, i) => ({
            life: (artillery || kind === 'dense' || kind === 'bow-dense') ? ((i % 7) + 1) * 0.074 : 0.49,
            max: 1,
            startX: ((i % 12) - 5.5) * 0.05,
            startY: 0.8,
            origin: 'hero',
            boost: kind === 'bow-boost' ? 2 : 1,
            u: { x: ((i % 12) - 5.5) * 0.15, y: 0.26 },
            kind: World.weapons[b.weapon][6],
            color: World.weapons[b.weapon][5],
          }),
        );
        let draws = 0,
          ops = 0,
          samples = [];
        const step = (k) => {
          b.time += 1 / 60;
          if (k % 10 === 0 && b.shots.length) Paint.fx('shot', World.weapons[b.weapon][6], b, false);
          for (const packet of hits) Paint.fx('impact', packet, b, false);
          for (const a of b.threats) a.life = 1.3 - (k % 32) / 32;
          Paint.paint(b, 1 / 60);
        };
        // Include lingering impacts and warm up reusable textures.
        for (let i = 0; i < 32; i++) step(i);
        const methods = ['drawImage', 'stroke', 'fill', 'fillRect'];
        for (const key of methods) {
          const original = ctx[key];
          ctx[key] = function (...args) {
            ops++;
            if (key === 'drawImage') draws++;
            return original.apply(this, args);
          };
        }
        step(1);
        for (const key of methods) delete ctx[key];
        for (let j = 0; j < 9; j++) {
          const t = performance.now();
          for (let k = 0; k < 32; k++) step(k);
          ctx.getImageData(0, 0, 1, 1);
          if (j > 2) samples.push((performance.now() - t) / 32);
        }
        out[kind] = { draws, ops, samples };
      }
      return out;
    });
    for (const [k, v] of Object.entries(report)) {
      const r = (reports[k] ??= { samples: [[], []], draws: [0, 0], ops: [0, 0] });
      r.draws[i] = v.draws;
      r.ops[i] = v.ops;
      r.samples[i].push(...v.samples);
    }
    await p.close();
  }
  for (const [k, v] of Object.entries(reports))
    console.log(
      k,
      'draws',
      v.draws,
      'ops',
      v.ops,
      'ms per frame',
      v.samples.map((s) => {
        s.sort((a, b) => a - b);
        return (s[8] + s[9]) / 2;
      }),
    );
  console.log('Home embers, high and economy', menu);
  assert.deepEqual(menu, [
    [43, 22],
    [43, 22],
  ]);
  assert.deepEqual(errors, []);
  assert.ok(reports.dense.draws[1] <= reports.idle.draws[1] + 85);
  assert.ok(reports.chain.ops[1] <= reports.chain.ops[0], 'Retain batched charged spell tips');
  assert.ok(reports.warnings.ops[1] <= reports.warnings.ops[0], 'Batch synchronized lanes and captions');
  assert.ok(reports.loot.draws[1] === reports.idle.draws[1] + 6, 'One sprite per pickup');
  assert.equal(reports.wounded.ops[1] - reports.idle.ops[1], 88, 'Two pixel-aligned fills per injured foe');
  assert.equal(reports.wounded.ops[0] - reports.idle.ops[0], 88, 'Two fills per foe in 1.32.4');
  for (const name of ['mortar', 'cannon']) {
    const [before, now] = reports[name].ops;
    assert.equal(before - now, 168, 'Combine casing, glow and fuse for all 84 ' + name + ' shots');
  }
  assert.ok(reports.interrupt.ops[1] <= reports.interrupt.ops[0], 'Reuse both reticle states');
  for (const name of ['bow', 'bow-boost', 'bow-dense']) {
    const [before, now] = reports[name].ops;
    assert.ok(now <= before, 'Batch ' + name + ' arrowheads');
    const flash = reports[name].draws[1] - reports.idle.draws[1];
    assert.equal(flash, 1, 'One muzzle flash for ' + name);
    assert.equal(now, reports.idle.ops[1] + flash + 2, 'One shaft stroke and one head fill for ' + name);
  }
  assert.ok(reports['hits-128'].ops[1] <= reports['hits-128'].ops[0], 'Bound repeated impacts');
  await browser.close();
  server.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
