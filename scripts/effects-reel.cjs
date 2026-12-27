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
// Compare the same formation and movement for each pair of bow ranks.
// All combat events (including the five airship volleys) come from Battle.
const scenes = [
  ...[0, 70].map((strength) => ({ kind: 'bow', frames: 84, level: 1, hero: 0, weapon: 0, strength })),
  { kind: 'fan', frames: 54, level: 1, hero: 0, weapon: 0, strength: 70 },
  { kind: 'ready', frames: 120, level: 101, hero: 1, weapon: 1, strength: 0 },
  { kind: 'chain', frames: 90, level: 201, hero: 2, weapon: 5, strength: 70 },
  { kind: 'bounce', frames: 84, level: 401, hero: 3, weapon: 2, strength: 70 },
  { kind: 'gate', frames: 120, level: 801, hero: 0, weapon: 0, strength: 70 },
  { kind: 'orbit', frames: 84, level: 1301, hero: 119, weapon: 127, strength: 70 },
  { kind: 'boss', frames: 144, level: 12600, hero: 119, weapon: 127, strength: 70 },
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
        let seed = 50;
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
        // Confirm that both jumps actually reach the game mixer. A chain
        // event inside the voice cooldown may legitimately have no sound.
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
          orbitShots,
          gate;
        const seen = new Set();
        const emit = (k, v) => {
          seen.add(k);
          if (k === 'shot') {
            const power = Math.round(b.shotBoost);
            seen.add('boost' + power);
            if (power === 5) orbitShots++;
            if (v === 'bow') seen.add('arrows' + b.shots.length);
            if (b.gate) {
              const o = b.gate.options[0];
              seen.add(o.kind + o.v);
            }
          }
          if (k === 'impact' && v.u.boss && v.u.hp > 0) {
            seen.add(v.u.open > 0 ? 'open' : v.u.reserve > 0 ? 'guard' : 'blocked');
          }
          if (k === 'warn') seen.add('warn' + b.threats.at(-1)?.source?.type);
          if (k === 'breach') seen.add('breach' + v.type);
          Paint.fx(k, v, b, true);
          const before = voices;
          audio.battle(k, v, b);
          if (k === 'chain' && voices > before) seen.add('heard-' + v.kind);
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
          const arcs = kind === 'chain' || kind === 'bounce';
          const ranks = kind === 'bow' || kind === 'fan' || kind === 'orbit' || arcs;
          if (t === 0) {
            seen.clear();
            const save = { ...World.fresh(), hero, weapon, next: n };
            save.levels[0] = strength;
            Paint.clear();
            await Paint.prepare(n, save, undefined, true);
            b = new Battle(n, save);
            b.emit = emit;
            orbitShots = 0;
            b.followers = kind === 'fan' ? 72 : kind === 'bow' ? 18 : arcs ? 4 : 9;
            b.gate = null;
            b.drops = [];
            b.choices = [];
            b.schedule = null;
            b.time = 1;
            b.shield = 0;
            b.skill = 12;
            b.nextPearl = b.nextBeacon = Infinity;
            if (ranks || kind === 'gate') {
              const first = b.units[0];
              const charging = kind === 'gate';
              b.units = Array.from({ length: charging ? 12 : 18 }, (_, j) => ({
                ...first,
                id: j,
                x: ((j % 6) - 2.5) * 0.3,
                y: (charging ? 0.26 : 0.245) + Math.floor(j / 6) * 0.105,
                t: 0,
                type: j % 9,
                hp: 10000,
                max: 10000,
                speed: 0.023,
                attack: 6,
              }));
              if (arcs) {
                // Three matching rows distinguish freeze, burn and ordinary
                // targets. Projectiles and chain paths still use live hits.
                for (const [j, u] of b.units.entries()) {
                  if (j % 6 < 2) u.freeze = 4;
                  if (j % 6 >= 4) {
                    u.burn = 4;
                    u.dot = 1;
                  }
                }
              }
              if (charging) {
                head = 'Заряд врат';
                detail = 'КАЖДЫЕ ТРИ ЗАЛПА УЛУЧШАЮТ ВРАТА';
                b.shot = 0.68;
                gate = {
                  t: b.time + 3.5 - 0.75 / b.gateSpeed,
                  options: [
                    { kind: 'drain', v: 2, charge: 0 },
                    { kind: 'mage', v: 2 },
                  ],
                };
                b.choices = [gate];
              } else {
                const rank = ['I', 'II', 'III', 'IV'][World.effectTier(n, b.base)];
                head = World.weapons[weapon][0];
                detail =
                  'РАНГ  ' +
                  rank +
                  '     ·     СИЛА  ' +
                  strength +
                  (kind === 'orbit' ? '     ·     ЗАМЕДЛЕНО' : '');
              }
            } else if (kind === 'ready') {
              head = 'Девять врагов';
              detail = 'ПОДГОТОВКА К АТАКЕ';
              // Two casters, followed by two waves reaching the shield.
              // Position the sapper in the player's lane for its fuse cue.
              b.shield = 5;
              b.shot = 5;
              const line = [2, 3, 0, 1, 5, 6, 4, 7, 8];
              const first = b.units[0];
              b.units = line.map((type, id) => ({
                ...first,
                id,
                type,
                x: id < 2 ? id - 0.5 : id < 6 ? (id - 3.5) * 0.47 : (id - 7) * 0.64,
                y: id < 2 ? 0.29 : id < 6 ? 0.48 : 0.645,
                t: 0,
                hp: 100,
                max: 100,
                speed: id < 2 ? 0.041 : id < 6 ? 0.092 : 0.083,
                attack: id ? 1.47 : 0.54,
              }));
            } else {
              head = World.weapons[weapon][0];
              detail = 'РАНГ  IV     ·     УСИЛЕНИЕ ДИРИЖАБЛЯ  ×5';
              // A staged end of a duel, not a campaign clear. Pick starting
              // stats to reach both defence states under sustained fire.
              // From here the budget refills and the boss falls in Combat.
              b.startDrill();
              Object.assign(b.boss, {
                max: 11500,
                hp: 4200,
                open: 1000,
                reserve: 230,
                y: 0.43,
                speed: 0,
                attack: 6,
              });
              b.dmg = 4;
              b.shot = 0.24;
              b.nextFlight = 1.1;
            }
          }
          if (ranks) {
            b.move(0.61 * Math.sin(t / 14));
          } else if (kind === 'ready') {
            b.move(0.28 * Math.sin(t / 18));
          } else if (kind === 'gate') {
            b.move(-0.55);
          } else {
            b.move(0.45 * Math.sin(t / 15));
            if (t === 34 && !b.bombard()) throw Error('Missed airship');
          }
          // Half speed on the rapid starwheel to make the third shot legible.
          b.tick(1 / 60);
          if (kind !== 'orbit') b.tick(1 / 60);
          audio.cues(b);
          Paint.paint(b, kind === 'orbit' ? 1 / 60 : 1 / 30);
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
          if (kind === 'fan') caption = 'Двенадцать стрел за залп';
          if (kind === 'ready') caption = t < 50 ? 'Лучник и шаман' : 'Прорыв к щиту';
          if (kind === 'chain') caption = 'Цепная молния';
          if (kind === 'bounce') caption = 'Рикошет парных секир';
          if (kind === 'orbit') caption = 'Каждый третий залп  ×3';
          if (kind === 'gate') {
            const o = gate.options[0];
            caption =
              (gate.passed ? 'В отряд  +' : o.kind === 'drain' ? 'Потери  −' : 'Подкрепление  +') + o.v;
          }
          if (kind === 'boss')
            caption = b.status === 'won' ? 'Босс повержен' : b.airFired ? 'Пять залпов  ×5' : b.level.boss;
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
              bow: ['impact', 'boost1', 'boost2', 'arrows3'],
              orbit: ['impact', 'boost1', 'boost3'],
              fan: ['impact', 'boost1', 'boost2', 'arrows12'],
              ready: [
                'warn2',
                'warn3',
                'block',
                'breach0',
                'breach1',
                'breach4',
                'breach5',
                'breach6',
                'breach7',
                'breach8',
              ],
              chain: ['impact', 'chain', 'heard-chain'],
              bounce: ['impact', 'chain', 'heard-bounce'],
              gate: ['drain2', 'drain1', 'add1', 'add2', 'add3', 'gate'],
              boss: ['open', 'guard', 'blocked', 'arrival', 'airStrike', 'boost5', 'fall'],
            };
            for (const event of required[kind]) if (!seen.has(event)) throw Error(kind + ' missing ' + event);
            if (kind === 'gate' && (!gate.passed || b.followers !== 12))
              throw Error('Gate did not recruit three archers');
            if (kind === 'boss' && (b.status !== 'won' || orbitShots !== 5 || !b.airHits))
              throw Error('Incomplete duel: ' + [b.status, orbitShots, b.airHits]);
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
