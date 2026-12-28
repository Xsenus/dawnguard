'use strict';
// Run with node scripts/loot-reel.cjs. Stage only the starting loadout,
// movement and drops. Battle controls collision, rewards and the sound cue.
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const { version } = require('../package.json');
const output = resolve(__dirname, '../docs/publishing/qa/' + version.replaceAll('.', '') + '-loot.mp4');
const scenes = [
  ['coin', 'Золото', 'В казну отряда', 1, 0],
  ['coin', 'Золото', 'В казну отряда', 1, 0],
  ['heal', 'Зелье', 'Восстанавливает здоровье', 301, 6],
  ['mage', 'Маг', 'Бьёт цепной молнией', 601, 12],
  ['guard', 'Рыцарь', 'Снижает входящий урон', 501, 1],
  ['eagle', 'Орёл', 'Поражает несколько целей', 101, 2],
  ['dwarf', 'Гном', 'Стреляет разрывными снарядами', 201, 3],
];
const length = 66;
const frames = scenes.length * length;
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
      deviceScaleFactor: 2,
    });
    p.on('pageerror', (err) => errors.push(err.message));
    await p.addInitScript(() => (window.requestAnimationFrame = () => 1));
    await p.goto('http://127.0.0.1:' + server.address().port, { waitUntil: 'networkidle' });
    await p.evaluate(
      async ({ code, version, scenes, frames, length }) => {
        let seed = 53;
        Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
        document.querySelector('#home').hidden = true;
        document.querySelector('#arena').hidden = false;
        await Promise.all([document.fonts.load('600 48px Royal'), document.fonts.load('600 17px Golos')]);
        Paint.quality('high');
        const W = 576,
          H = 1024,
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
        setup.volumes.fx = 100;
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
        const wash = q.createLinearGradient(0, 0, 0, H);
        wash.addColorStop(0, '#000b14fa');
        wash.addColorStop(0.27, '#00121d00');
        wash.addColorStop(0.77, '#00121d00');
        wash.addColorStop(1, '#000910fa');
        q.textAlign = 'center';
        q.shadowColor = '#000';
        let battle, rank, heard;
        window.showFrame = async (i) => {
          await stops[i];
          if (Math.abs(ctx.currentTime - i / 30) > 128 / 48000 + 1e-6) throw Error('Audio drift at ' + i);
          const t = i % length, scene = Math.floor(i / length);
          const [kind, title, caption, level, hero] = scenes[scene];
          const side = scene > 1 && scene % 2 === 0 ? 1 : -1;
          const strength = scene ? 70 : 0;
          const count = kind === 'coin' ? 8 : kind === 'heal' ? 18 : 1;
          if (!t) {
            const save = { ...World.fresh(), hero, next: level };
            save.levels[0] = strength;
            Paint.clear();
            await Paint.prepare(level, save, undefined, true);
            battle = new Battle(level, save);
            const b = battle;
            rank = World.effectTier(level, b.base);
            if (rank !== (scene ? 3 : 0)) throw Error('Incorrect rank');
            b.units.length = 0;
            b.gate = b.schedule = null;
            b.choices.length = 0;
            b.followers = 5;
            b.time = 1;
            b.x = b.target = -side * 0.18;
            b.shield = 0;
            b.waveTimer = b.allyTimer = b.shot = Infinity;
            b.hp = b.maxHP - 25;
            b.drops = [{ x: side * 0.32, y: 0.425, kind, v: count }];
            heard = false;
            b.emit = (name, value) => {
              if (value?.kind !== kind || (name !== 'gate' && name !== 'coin')) return;
              Paint.fx(name, value, b, true);
              const before = voices;
              audio.battle(name, value, b);
              if (voices <= before || heard) throw Error('Expected one pickup cue for ' + kind);
              heard = true;
            };
          }
          const b = battle;
          const tMove = World.clamp((t - 12) / 26, 0, 1);
          b.move(-side * 0.18 * Math.cos(tMove * Math.PI));
          b.tick(1 / 60);
          b.tick(1 / 60);
          if (t === length - 1) {
            const gain = kind === 'coin' ? b.coins : kind === 'heal' ? b.hp - (b.maxHP - 25) : b[kind];
            if (b.drops.length || !heard || gain !== count) throw Error(kind + ' not collected, got ' + gain);
          }
          Paint.paint(b, 1 / 30);
          const zoom = 1.48;
          for (const layer of [realm, field])
            q.drawImage(layer, W * (1 - zoom) / 2, H * (1 - zoom), W * zoom, H * zoom);
          q.fillStyle = wash;
          q.fillRect(0, 0, W, H);
          q.shadowBlur = 7;
          q.font = '600 50px Royal';
          q.fillStyle = '#ffefc2';
          q.fillText(title, W / 2, 79);
          q.font = '600 20px Golos';
          q.fillStyle = '#ffdf98';
          q.fillText('РАНГ  ' + (rank ? 'IV' : 'I') + '     ·     СИЛА  ' + strength, W / 2, 122);
          q.font = '600 26px Golos';
          q.fillStyle = '#ffedbb';
          q.fillText(caption, W / 2, H - 97, W - 44);
          q.font = '600 18px Golos';
          q.fillStyle = '#ffeac1';
          q.fillText('СТРАЖИ  РАССВЕТА     ·     ' + version, W / 2, H - 49);
          q.shadowBlur = 0;
          const darkness = Math.max(0, 1 - t / 5, 1 - (length - t - 1) / 5);
          if (darkness) {
            q.fillStyle = 'rgba(0,9,16,' + darkness + ')';
            q.fillRect(0, 0, W, H);
          }
          await resume();
          return canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
        };
        window.pcm = async () => {
          const buf = await rendered;
          const samples = new Int16Array(buf.length * 2);
          for (let c = 0; c < 2; c++) {
            const data = buf.getChannelData(c);
            let at = 0;
            for (const scene of scenes) {
              const end = at + length * 1600;
              let peak = 0;
              for (let i = at; i < end; i++) {
                const fade = Math.min(1, (buf.length - i - 1) / 19200);
                peak = Math.max(peak, Math.abs(data[i]));
                samples[2 * i + c] = Math.round(data[i] * fade * 32767);
              }
              if (!(peak > 0.01 && peak < 1)) throw Error(scene[0] + ' invalid audio peak ' + peak);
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
      { code: fs.readFileSync(require.resolve('../src/sound'), 'utf8'), version, scenes, frames, length },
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
      '2',
      '-preset',
      'fast',
      '-crf',
      '21',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-movflags',
      '+faststart',
      out + '/loot.mp4',
    ],
    { stdio: 'inherit' },
  );
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error('Failed to encode loot reel');
  fs.copyFileSync(join(out, 'loot.mp4'), output);
  console.log(output);
}
const temp = fs.mkdtempSync(join(require('node:os').tmpdir(), 'dawn-loot-'));
render(temp)
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(temp, { recursive: true, force: true }));
