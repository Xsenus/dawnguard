'use strict';
// Local staged effects reel. Driven by the same Paint, Battle and Web Audio
// modules as the game. Keep the two campaign songs out of the recording.
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const { version } = require('../package.json');
const output = resolve(__dirname, '../docs/publishing/qa/' + version.replaceAll('.', '') + '-effects.mp4');
// Keep launch and contact in view by sampling the weapon scenes at half speed.
// The defence scenes return to real time and frame the squad more closely.
const scenes = [
  ...[0, 70].map((strength) => ({ kind: 'phoenix', frames: 90, level: 25, hero: 3, weapon: 11, strength })),
  { kind: 'prism', frames: 105, level: 1301, hero: 26, weapon: 34, strength: 70 },
  { kind: 'glacier', frames: 105, level: 401, hero: 21, weapon: 29, strength: 70 },
  { kind: 'wing', frames: 105, level: 501, hero: 25, weapon: 33, strength: 70 },
  { kind: 'fox', frames: 120, level: 24, hero: 16, weapon: 49, strength: 70 },
  { kind: 'shield', frames: 120, level: 5, hero: 1, weapon: 7, strength: 45 },
  ...[9, 30].map((plates) => ({
    kind: 'armour', frames: 75, level: 801, hero: 33, weapon: 1, strength: 70, plates,
  })),
  { kind: 'dome', frames: 105, level: 20, hero: 15, weapon: 1, strength: 70 },
];
const frames = scenes.reduce((total, scene) => total + scene.frames, 0);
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
      async ({ code, version, scenes, frames }) => {
        let seed = 52;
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
        const ctx = new OfflineAudioContext(2, (48000 * frames) / 30, 48000);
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
        const stops = Array.from({ length: frames }, (_, i) => ctx.suspend(i / 30));
        // An event inside a voice cooldown may stay silent. Check the
        // mixer as well as the simulation for the featured sounds.
        const source = ctx.createBufferSource.bind(ctx);
        let voices = 0;
        ctx.createBufferSource = () => {
          voices++;
          return source();
        };
        const rendered = ctx.startRendering();
        let b,
          head,
          detail,
          start = 0,
          chapter = 0,
          returned = 0;
        const seen = new Set();
        const emit = (k, v) => {
          seen.add(k);
          Paint.fx(k, v, b, true);
          const before = voices;
          audio.battle(k, v, b);
          const heard = voices > before;
          if (heard) seen.add('heard-' + k);
          if (k === 'impact') {
            // Record the resolved weakness, not just a projectile passing
            // over a vulnerable unit. The mixer can throttle a busy volley.
            const hit = v.p.kind + (v.bonus === 3 ? '-triple' : '');
            if (v.p.kind === 'bow' && v.p.origin === 'sky') returned++;
            seen.add(hit);
            if (heard) seen.add('heard-' + hit);
          }
        };
        const wash = q.createLinearGradient(0, 0, 0, H);
        wash.addColorStop(0, '#000b14f9');
        wash.addColorStop(0.21, '#00121d00');
        wash.addColorStop(0.76, '#00121d00');
        wash.addColorStop(1, '#000910ee');
        window.showFrame = async (i) => {
          await stops[i];
          if (Math.abs(ctx.currentTime - i / 30) > 128 / 48000 + 1e-6)
            throw Error('Audio frame drift at ' + i);
          const { kind, level: n, hero, weapon, strength, frames: length, plates } = scenes[chapter];
          const t = i - start;
          const defence = kind === 'shield' || kind === 'armour' || kind === 'dome';
          if (t === 0) {
            seen.clear();
            returned = 0;
            const save = { ...World.fresh(), hero, weapon, next: n };
            save.levels[0] = strength;
            Paint.clear();
            await Paint.prepare(n, save, undefined, true);
            b = new Battle(n, save);
            b.emit = emit;
            b.followers = 6;
            b.gate = null;
            b.drops = [];
            b.choices = [];
            b.schedule = null;
            b.time = 1;
            b.shield = 0;
            b.skill = 0;
            b.notified = true;
            b.plates = plates || 0;
            b.shot = defence ? 0.3 : kind === 'phoenix' ? 0.66 : 0.14;
            // Open with a third volley. Foxes fly in from the far end of
            // the lane, ahead of the additional fire from Ren's skill.
            if (kind === 'fox') b.volley = 2;
            b.nextSeed = b.nextPearl = b.nextBeacon = b.waveTimer = Infinity;
            const rank = ['I', 'II', 'III', 'IV'][World.effectTier(n, b.base)];
            const h = World.heroes[hero];
            head = defence ? (plates ? 'Запас брони' : h[3]) : World.weapons[weapon][0];
            detail = h[0].toUpperCase() + '     ·     РАНГ  ' + rank + (defence ? '' : '     ·     ЗАМЕДЛЕНО');
            const first = b.units[0];
            const cols = defence ? 3 : 5;
            // Each formation has enough health for a second hit. In the
            // close-ups the central archer aims at the player with a warning.
            // Start the two armour shots with different stockpiles.
            b.units = Array.from({ length: (defence ? 2 : 3) * cols }, (_, j) => ({
              ...first,
              id: j,
              x: (j % cols - (cols - 1) / 2) * 0.35,
              y: kind === 'fox'
                ? 0.22 + Math.floor(j / cols) * 0.079
                : (defence ? 0.523 : 0.245) + Math.floor(j / cols) * (defence ? 0.11 : 0.12),
              t: 0,
              type: kind === 'wing' || (defence && j === 1) ? 2 : (j + 4) % 9,
              hp: 3000,
              max: 3000,
              speed: 0.021,
              attack: 6,
            }));
          }
          if (defence) {
            if (kind === 'shield' && t === 51) b.skillCast();
            if (kind === 'dome' && t === 11) b.skillCast();
            if (
              (kind === 'shield' && (t === 1 || t === 66)) ||
              (kind === 'armour' && t === 3) ||
              (kind === 'dome' && t === 26)
            ) b.warn(0, 0.22, 1.14, 29, b.units[1]);
          } else {
            if ((kind === 'phoenix' && t === 8) || (kind === 'fox' && t === 28)) b.skillCast();
            b.move(0.39 * Math.sin(Math.max(0, t - 28) / 18));
          }
          b.tick(1 / 60);
          if (defence) b.tick(1 / 60);
          audio.cues(b, true);
          Paint.paint(b, defence ? 1 / 30 : 1 / 60);
          const zoom = defence ? 1.58 : 1;
          const left = W * (1 - zoom) / 2;
          const top = H * (1 - zoom);
          q.drawImage(realm, left, top, W * zoom, H * zoom);
          q.drawImage(field, left, top, W * zoom, H * zoom);
          q.fillStyle = wash;
          q.fillRect(0, 0, W, H);
          q.textAlign = 'center';
          q.shadowColor = '#000';
          q.shadowBlur = 6;
          q.font = '600 55px Royal';
          q.fillStyle = '#ffedbb';
          q.fillText(head, W / 2, 93, W - 46);
          q.font = '600 21px Golos';
          q.fillStyle = '#ffdf98';
          q.fillText(detail, W / 2, 141, W - 44);
          let caption = '';
          if (kind === 'phoenix') caption = 'Пламя феникса   ·   Сила ' + strength;
          if (kind === 'prism') caption = 'Метка   ·   Повторный удар ×3';
          if (kind === 'glacier') caption = 'По замедленным целям ×3';
          if (kind === 'wing') caption = 'По лучникам ×3';
          if (kind === 'fox') caption = 'Лисий огонь   ·   Атака с флангов';
          if (kind === 'shield') caption = seen.has('skill') ? 'Щит отражает удар' : 'Удар без защиты';
          if (kind === 'armour')
            caption = plates === b.plates ? 'Броня примет удар' : 'Потрачена одна пластина';
          if (kind === 'dome') caption = seen.has('block') ? 'Ответный залп из 12 стрел' : 'Под защитой купола';
          q.font = '600 30px Golos';
          q.fillStyle = '#ffedbb';
          q.fillText(caption, W / 2, H - 115, W - 44);
          q.font = '600 23px Golos';
          q.fillStyle = '#fff7e2';
          q.fillText('СТРАЖИ  РАССВЕТА     ·     ' + version, W / 2, H - 54);
          q.shadowBlur = 0;
          if (frames - i <= 12) {
            q.fillStyle = 'rgba(0,0,0,' + (i + 13 - frames) / 12 + ')';
            q.fillRect(0, 0, W, H);
          }
          if (t === length - 1) {
            const required = {
              phoenix: ['heard-skill', 'heard-flame'],
              prism: ['heard-prism', 'heard-prism-triple'],
              glacier: ['heard-glacier', 'heard-glacier-triple'],
              wing: ['heard-wing-triple', 'bounce'],
              fox: ['heard-skill', 'heard-flame', 'heard-foxfire'],
              shield: ['heard-hurt', 'heard-skill', 'heard-block'],
              armour: ['heard-plate', 'bow'],
              dome: ['heard-skill', 'heard-block', 'bow'],
            };
            for (const event of required[kind]) if (!seen.has(event)) throw Error(kind + ' missing ' + event);
            if ((plates || kind === 'dome') && returned !== 12) throw Error('Incomplete counterattack');
            if (plates && b.plates !== plates - 1) throw Error('Incorrect armour count');
            start += length;
            chapter++;
          }
          await resume();
          return canvas.toDataURL('image/jpeg', 0.965).split(',')[1];
        };
        window.pcm = async () => {
          const buf = await rendered;
          const samples = new Int16Array(buf.length * 2);
          for (let c = 0; c < 2; c++) {
            const data = buf.getChannelData(c);
            let at = 0;
            for (const scene of scenes) {
              const end = at + scene.frames * 1600;
              let peak = 0;
              for (let i = at; i < end; i++) {
                const fade = Math.min(1, (buf.length - i - 1) / 19200);
                peak = Math.max(peak, Math.abs(data[i]));
                samples[2 * i + c] = Math.round(data[i] * fade * 32767);
              }
              if (!(peak > 0.01 && peak < 1)) throw Error(scene.kind + ' invalid audio peak ' + peak);
              at = end;
            }
          }
          const bytes = new Uint8Array(samples.buffer);
          let s = '';
          for (let i = 0; i < bytes.length; i += 16000)
            s += String.fromCharCode(...bytes.subarray(i, i + 16000));
          return btoa(s);
        };
      },
      { code: fs.readFileSync(require.resolve('../src/sound'), 'utf8'), version, scenes, frames },
    );

    for (let i = 0; i < frames; i++) {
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
