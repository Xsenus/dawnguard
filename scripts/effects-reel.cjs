'use strict';
// Local staged effects reel. Driven by the same Paint, Battle and Web Audio
// modules as the game. Keep the two campaign songs out of the recording.
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const output = resolve(__dirname, '../docs/publishing/qa/1321-effects.mp4');
async function render(out) {
  const server = createServer({ file: ':memory:', env: {}, origin: '' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    });
    const errors = [];
    const p = await browser.newPage({
      viewport: { width: 432, height: 768 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1.6667,
    });
    p.on('pageerror', (err) => errors.push(err.message));
    await p.addInitScript(() => (window.requestAnimationFrame = () => 1));
    await p.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'networkidle' });
    await p.evaluate(
      async ({ code }) => {
        let seed = 47;
        Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        document.querySelector('#home').hidden = true;
        document.querySelector('#arena').hidden = false;
        await Promise.all([document.fonts.load('600 48px Royal'), document.fonts.load('600 17px Golos')]);
        Paint.quality('high');
        const W = 720,
          H = 1280,
          canvas = document.createElement('canvas'),
          q = canvas.getContext('2d', { alpha: false });
        canvas.width = W;
        canvas.height = H;
        const field = document.querySelector('#field'),
          realm = document.querySelector('#realm');
        const ctx = new OfflineAudioContext(2, 48000 * 13, 48000);
        const resume = ctx.resume.bind(ctx);
        window.AudioContext = class {
          constructor() {
            return ctx;
          }
        };
        ctx.createMediaElementSource = () => ctx.createGain();
        ctx.resume = async () => {};
        const audio = new Function(code + '\nreturn Sound;')();
        await audio.init();
        const setup = World.fresh();
        setup.music = false;
        setup.volumes.ambient = 0;
        audio.update(setup, 'army');
        const stops = Array.from({ length: 390 }, (_, i) => ctx.suspend(i / 30));
        const rendered = ctx.startRendering();
        let b, head, detail;
        const emit = (k, v) => {
          Paint.fx(k, v, b, true);
          audio.battle(k, v, b);
        };
        const wash = q.createLinearGradient(0, 0, 0, H);
        wash.addColorStop(0, '#000b14f9');
        wash.addColorStop(0.21, '#00121d00');
        wash.addColorStop(0.76, '#00121d00');
        wash.addColorStop(1, '#000910ee');
        window.showFrame = async (i) => {
          await stops[i];
          const t = i < 90 ? i : i < 180 ? i - 90 : i < 285 ? i - 180 : i - 285;
          if (t === 0) {
            // Two identical formations at forge powers 0 and 70, then loot and the final boss.
            const n = i < 180 ? 1 : i < 285 ? 100 : 12600;
            const hero = i < 180 ? 2 : i < 285 ? 0 : 119;
            const weapon = i < 180 ? 5 : i < 285 ? 3 : 127;
            const save = { ...World.fresh(), hero, weapon, next: n };
            save.levels[0] = !i ? 0 : 70;
            Paint.clear();
            await Paint.prepare(n, save, undefined, true);
            b = new Battle(n, save);
            b.emit = emit;
            b.followers = 9;
            b.gate = null;
            b.drops = [];
            b.choices = [];
            b.schedule = null;
            b.time = 1;
            b.shield = 0;
            if (i < 180) {
              head = World.weapons[weapon][0];
              detail = i === 0 ? 'РАНГ  I     ·     СИЛА  0' : 'РАНГ  IV     ·     СИЛА  70';
              const first = b.units[0];
              b.units = Array.from({ length: 18 }, (_, j) => ({
                ...first,
                id: j,
                x: ((j % 6) - 2.5) * 0.3,
                y: 0.235 + Math.floor(j / 6) * 0.104,
                t: 0,
                type: j % 9,
                hp: 10000,
                max: 10000,
                speed: 0.027,
                attack: 6,
              }));
              b.skill = 1.0;
            } else if (i < 285) {
              head = 'Дары моста';
              detail = 'ДОБЫЧА  И  ПАРНЫЕ  ВРАТА';
              b.units.length = 0;
              b.shot = 10;
              b.skill = 12;
              b.drops = [
                { kind: 'coin', x: -0.42, y: 0.61, v: 8 },
                { kind: 'heal', x: 0.36, y: 0.38, v: 18 },
              ];
              b.hp = b.maxHP - 19;
              b.choices = [
                {
                  t: b.time + 2.75 - 0.75 / b.gateSpeed,
                  paired: true,
                  options: [
                    { kind: 'mage', v: 3 },
                    { kind: 'eagle', v: 2 },
                  ],
                },
              ];
            } else {
              head = 'Океан, звёздный кит';
              detail = 'ЗЕМЛЯ  126     ·     БИТВА  12 600';
              // This is a staged shot of the defeat animation, not an actual boss clear.
              b.startDrill();
              b.boss.y = 0.43;
              b.boss.speed = 0;
              b.boss.attack = 4;
              b.shot = 0.32;
              b.skill = 0;
            }
          }
          if (i < 180) {
            b.move(0.45 * Math.sin(t / 12));
            if (t === 41) b.skillCast();
            if (t === 54) b.warn(0.35, 0.25, 1.08, 1, b.units[2]);
          } else if (i < 285) {
            b.move(t < 24 ? -0.42 : t < 57 ? 0.36 : 0);
          } else {
            b.move(0.34 * Math.sin(t / 15));
            if (t === 7) b.warn(0.42, 0.28, 1.04, 1, b.boss);
            if (t === 24) b.skillCast();
            if (t === 58) {
              b.boss.hp = 1;
              b.boss.open = 5;
              b.damage(b.boss, 10, 'skill');
            }
          }
          b.tick(1 / 60);
          b.tick(1 / 60);
          Paint.paint(b, 1 / 30);
          q.drawImage(realm, 0, 0, W, H);
          q.drawImage(field, 0, 0, W, H);
          q.fillStyle = wash;
          q.fillRect(0, 0, W, H);
          q.textAlign = 'center';
          q.shadowColor = '#000';
          q.shadowBlur = 6;
          q.font = '600 55px Royal';
          q.fillStyle = '#ffedbb';
          q.fillText(head, W / 2, 93);
          q.font = '600 21px Golos';
          q.fillStyle = '#ffdf98';
          q.fillText(detail, W / 2, 141);
          q.font = '600 23px Golos';
          q.fillStyle = '#fff7e2';
          q.fillText('СТРАЖИ  РАССВЕТА     ·     1.32.1', W / 2, H - 54);
          q.shadowBlur = 0;
          if (i === 284 && (b.mage !== 3 || b.eagle !== 2 || b.coins !== 8))
            throw Error('Paired rewards not collected');
          if (i === 389 && b.status !== 'won') throw Error('Final boss still active');
          await resume();
          return canvas.toDataURL('image/jpeg', 0.965).split(',')[1];
        };
        window.pcm = async () => {
          const buf = await rendered;
          const samples = new Int16Array(buf.length * 2);
          for (let c = 0; c < 2; c++) {
            const data = buf.getChannelData(c);
            for (let i = 0; i < buf.length; i++)
              samples[2 * i + c] = Math.max(-32767, Math.min(32767, Math.round(data[i] * 32767)));
          }
          const bytes = new Uint8Array(samples.buffer);
          let s = '';
          for (let i = 0; i < bytes.length; i += 16000)
            s += String.fromCharCode(...bytes.subarray(i, i + 16000));
          return btoa(s);
        };
      },
      { code: fs.readFileSync(require.resolve('../src/sound'), 'utf8') },
    );

    for (let i = 0; i < 390; i++) {
      const img = await p.evaluate((n) => window.showFrame(n), i);
      fs.writeFileSync(out + '/f' + i + '.jpg', Buffer.from(img, 'base64'));
    }
    const pcm = await p.evaluate(() => window.pcm());
    fs.writeFileSync(out + '/battle.pcm', Buffer.from(pcm, 'base64'));
    if (errors.length) throw Error(errors.join('\n'));
  } finally {
    await browser?.close();
    server.close();
  }
  const run = spawnSync(
    process.env.FFMPEG || 'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-framerate',
      '30',
      '-i',
      out + '/f%d.jpg',
      '-f',
      's16le',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-i',
      out + '/battle.pcm',
      '-c:v',
      'libx264',
      '-threads',
      '3',
      '-preset',
      'fast',
      '-crf',
      '19',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-movflags',
      '+faststart',
      out + '/effects.mp4',
    ],
    { stdio: 'inherit' },
  );
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error('Failed to encode effects reel');
  fs.copyFileSync(join(out, 'effects.mp4'), output);
  console.log(output);
}
const temp = fs.mkdtempSync(join(require('node:os').tmpdir(), 'dawn-reel-'));
render(temp)
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(temp, { recursive: true, force: true }));
