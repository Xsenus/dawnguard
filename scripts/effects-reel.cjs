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
// Repeat the bow formation and movement for a direct comparison. The
// practice scenes shorten the wait for reinforcements, never their timers.
const scenes = [
  ...[0, 70].map((strength) => ({ kind: 'bow', frames: 75, level: 1, hero: 0, weapon: 0, strength })),
  { kind: 'wounds', frames: 90, level: 401, hero: 2, weapon: 5, strength: 70 },
  { kind: 'signal', frames: 165, level: 40, hero: 1, weapon: 1, strength: 35 },
  { kind: 'strike', frames: 105, level: 801, hero: 0, weapon: 0, strength: 70 },
  { kind: 'cargo', frames: 150, level: 12201, hero: 119, weapon: 127, strength: 70 },
  { kind: 'boss', frames: 180, level: 100, hero: 3, weapon: 9, strength: 70 },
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
        let seed = 51;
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
          cargo = 0;
        const seen = new Set();
        const emit = (k, v) => {
          seen.add(k);
          if (k === 'shot') seen.add('boost' + Math.round(b.shotBoost));
          if (k === 'cargo') cargo = v;
          if (k === 'death') {
            if (v.freeze > 0) seen.add('ice');
            if (v.dot > 0) seen.add('fire');
          }
          Paint.fx(k, v, b, true);
          const before = voices;
          audio.battle(k, v, b);
          if (voices > before) seen.add('heard-' + k);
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
          const { kind, level: n, hero, weapon, strength, frames: length } = scenes[chapter];
          const t = i - start;
          if (t === 0) {
            seen.clear();
            const save = { ...World.fresh(), hero, weapon, next: n };
            save.levels[0] = strength;
            if (kind === 'strike') save.engraving = 55;
            if (kind === 'cargo') {
              save.engraving = 56;
              save.relic = 123;
            }
            Paint.clear();
            await Paint.prepare(n, save, undefined, true);
            b = new Battle(n, save);
            b.emit = emit;
            b.followers = kind === 'bow' ? 18 : kind === 'wounds' ? 4 : 9;
            b.gate = null;
            b.drops = [];
            b.choices = [];
            b.schedule = null;
            b.time = 1;
            b.shield = 0;
            b.skill = 12;
            b.nextSeed = b.nextPearl = b.nextBeacon = b.waveTimer = Infinity;
            if (kind === 'boss') {
              head = b.level.boss;
              detail = 'ЗАЛП РАССВЕТА     ·     СРЫВ АТАКИ';
              audio.update(setup, 'boss');
              b.startDrill();
              b.light = 100;
              // Start near the end of a practice duel. The volley,
              // interrupt and final hit all run through normal combat.
              Object.assign(b.boss, {
                max: 12000,
                hp: 3900,
                open: 1000,
                reserve: 350,
                y: 0.43,
                speed: 0,
                attack: 1.15,
              });
            } else {
              const first = b.units[0];
              // Wounded flanks let the same lightning chain demonstrate
              // both the falling ice and the rising embers on defeat.
              const health =
                kind === 'wounds' ? [0.69, 0.17, 0.48, 0.39, 0.19] : [0.85, 0.49, 0.15, 0.68, 0.26];
              const max = kind === 'wounds' ? 620 : kind === 'strike' ? 2400 : 10000;
              b.units = Array.from({ length: 15 }, (_, j) => ({
                ...first,
                id: j,
                x: ((j % 5) - 2) * 0.36,
                y: 0.26 + Math.floor(j / 5) * 0.136,
                t: 0,
                type: j % 9,
                hp: max * health[j % 5],
                max,
                speed: 0.023,
                attack: 6,
              }));
              if (kind === 'bow') {
                const rank = ['I', 'II', 'III', 'IV'][World.effectTier(n, b.base)];
                head = World.weapons[weapon][0];
                detail = 'РАНГ  ' + rank + '     ·     СИЛА  ' + strength;
              } else if (kind === 'wounds') {
                head = 'Огонь и лёд';
                detail = 'ГЛАС ГРОМА     ·     ЦЕПНАЯ МОЛНИЯ';
                for (const [j, u] of b.units.entries()) {
                  if (j % 5 < 2) u.freeze = 4;
                  if (j % 5 >= 3) {
                    u.burn = 4;
                    u.dot = 1;
                  }
                }
              } else if (kind === 'signal') {
                head = 'Сигнальные огни';
                detail = 'ПОДКРЕПЛЕНИЕ     ·     ОРЛЫ И МАГИ';
                b.nextBeacon = b.time;
              } else {
                head = 'Дирижабль';
                detail =
                  kind === 'strike' ? 'ВОЗДУШНЫЙ УДАР     ·     СИЛА  ×8' : 'ФЛОТИЛИЯ     ·     СЕРДЦЕ МАШИНЫ';
                b.nextFlight = b.time;
              }
            }
          }
          if (kind === 'signal') {
            if (t === 78) b.nextBeacon = b.time;
            b.move(t < 38 ? 0 : t < 117 ? -0.73 : 0.73);
          } else if (kind === 'boss') {
            b.move(t < 44 ? -0.52 : b.boss.x);
            if (t === 73 && !b.dawnShot()) throw Error('Missed interrupt');
          } else {
            b.move(0.61 * Math.sin(Math.min(t, 96) / 14));
            if (kind === 'strike' && t === 60 && !b.bombard()) throw Error('Missed airship');
          }
          b.tick(1 / 60);
          b.tick(1 / 60);
          const before = voices;
          audio.cues(b, true);
          if (kind === 'signal' && b.beacon && voices > before) seen.add('bell' + b.beacons);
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
          q.fillText(head, W / 2, 93, W - 46);
          q.font = '600 21px Golos';
          q.fillStyle = '#ffdf98';
          q.fillText(detail, W / 2, 141, W - 44);
          let caption = '';
          if (kind === 'bow') caption = 'Каждый четвёртый залп  ×2';
          if (kind === 'wounds') caption = 'Красная полоса у тяжелораненых';
          if (kind === 'signal') {
            if (t < 78) caption = b.beacons ? 'Прибыли два орла' : 'К огню слева';
            else caption = b.beacons === 2 ? 'Два мага и защитный щит' : 'К огню справа';
          }
          if (kind === 'strike')
            caption = b.airFired ? 'Удар по ' + b.airHits + ' целям' : 'Дождитесь центра моста';
          if (kind === 'cargo')
            caption = cargo ? 'Груз доставлен   +' + cargo + ' пластин' : 'Пропустите залп дирижабля';
          if (kind === 'boss') {
            if (b.status === 'won') caption = 'Босс повержен';
            else if (b.interrupts) caption = 'Атака сорвана';
            else if (b.interruptWindow() && Math.abs(b.x - b.boss.x) <= b.dawnWidth) {
              seen.add('aim');
              caption = 'Цель в прицеле';
            } else caption = 'Босс готовит удар';
          }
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
              bow: ['impact', 'boost1', 'boost2'],
              wounds: ['impact', 'heard-chain', 'fire', 'ice'],
              signal: ['heard-signal', 'bell0', 'bell1', 'heard-beacon', 'ally'],
              strike: ['arrival', 'heard-airStrike', 'death'],
              cargo: ['arrival', 'heard-cargo'],
              boss: ['warn', 'aim', 'heard-dawn', 'heard-interrupt', 'heard-fall'],
            };
            for (const event of required[kind]) if (!seen.has(event)) throw Error(kind + ' missing ' + event);
            if (kind === 'signal' && (b.beacons !== 2 || b.eagle < 2 || b.mage < 2))
              throw Error('Missing reinforcements');
            if (kind === 'strike' && b.airHits !== 9) throw Error('Airship missed the centre columns');
            if (kind === 'cargo' && cargo !== 9) throw Error('Missing cargo');
            if (kind === 'boss' && (b.status !== 'won' || b.interrupts !== 1))
              throw Error('Incomplete duel');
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
