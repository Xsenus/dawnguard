'use strict';
// Exercise every full-body frame using the real image decoders, including
// the transition from a loaded journal portrait to a compact mobile battle.
const assert = require('node:assert/strict');
const { createServer } = require('../server');
const { launch, stopFrames } = require('./art-browser.cjs');

async function main() {
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => { if (!r.ok()) errors.push(r.url() + ' ' + r.status()); });
    await stopFrames(page);
    await page.goto('http://127.0.0.1:' + server.address().port);
    const result = await page.evaluate(async () => {
      document.querySelector('#home').hidden = true;
      document.querySelector('#arena').hidden = false;
      const field = document.querySelector('#field');
      const ctx = field.getContext('2d');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 384;
      canvas.hidden = true;
      document.body.appendChild(canvas);
      const q = canvas.getContext('2d', { willReadFrequently: true });
      const prints = new Set();
      function hash(pixels) {
        let value = 0;
        for (const word of new Uint32Array(pixels.data.buffer)) value = Math.imul(value ^ word, 16777619);
        return value;
      }
      Paint.quality('low');
      for (const { first: n, name } of World.bestiary) {
        const kit = { ...World.fresh(), next: n };
        Paint.clear();
        q.clearRect(0, 0, 384, 384);
        await Paint.portrait(canvas, n);
        const body = q.getImageData(118, 124, 148, 157);
        let solid = 0;
        for (let i = 3; i < body.data.length; i += 4) if (body.data[i] > 230) solid++;
        if (solid < 1500) throw Error('Empty portrait ' + n + ' ' + name + ' ' + solid);
        prints.add(hash(body));
        await Paint.prepare(n, kit, World.combatVersion, true);
        const b = new Battle(n, kit);
        b.startDrill();
        Object.assign(b.boss, { attack: 1.1, y: 0.483 });
        function frame() {
          Paint.paint(b, 1 / 60);
          return hash(ctx.getImageData(field.width / 2 - 60, field.height * 0.39 - 52, 120, 104));
        }
        const poses = [frame()];
        b.boss.attack = 0.08;
        poses.push(frame());
        b.bossAttack(b.boss);
        for (const a of b.threats) a.life -= 0.11;
        poses.push(frame());
        b.boss.hp *= 0.24;
        poses.push(frame());
        b.boss.freeze = 1;
        poses.push(frame());
        Paint.fx('death', b.boss, b, true);
        b.boss.hp = 0;
        b.units.length = 0;
        poses.push(frame());
        if (new Set(poses).size !== poses.length) throw Error('Indistinguishable poses ' + name + ' ' + poses);
      }
      return { bosses: World.bestiary.length, portraits: prints.size };
    });
    assert.equal(result.portraits, result.bosses);
    assert.deepEqual(errors, []);
    console.log(result, 'unique portraits, idle, wind-up, release, rage, stun and fall');
  } finally {
    await browser?.close();
    server.close();
    server.closeAllConnections();
  }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
