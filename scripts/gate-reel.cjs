'use strict';
// Run with node scripts/gate-reel.cjs. Staged mobile combat with campaign gates,
// ranged enemies and a regional wave. No campaign music or recorded input.
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const { version } = require('../package.json');
const output = resolve(__dirname, '../docs/publishing/qa/' + version.replaceAll('.', '') + '-gates.mp4');
// Key, title, caption, level, attack upgrade, number of frames and accent.
const scenes = [
  ['add', 'Заряд ворот', 'Три залпа превращают +7 в +8', 1, 0, 84, '#89f5dc'],
  ['mul', 'Тройной набор', 'Утройте число лучников справа', 1, 0, 72, '#9de3ff'],
  ['hundred', 'Золотая корона', 'В сто раз больше лучников', 10, 20, 75, '#ffdc85'],
  ['rain', 'Дождь стрел', 'Залп из ста стрел по врагам', 601, 45, 179, '#91dcff'],
  ['archer', 'Стрела лучника', 'Уйдите вправо от метки', 301, 0, 75, '#ffd191'],
  ['mage', 'Печать шамана', 'Уйдите влево от печати', 501, 20, 75, '#ffb8ff'],
  ['boss', 'Удар Гордана', 'Покиньте круг до удара', 100, 45, 76, '#ffb2a1'],
  ['field', 'Витражи', 'Проскочите между метками', 1501, 70, 81, '#ffbb7a'],
];
const frames = scenes.reduce((n, scene) => n + scene[5], 0);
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
    await p.addInitScript(() => {
      let seed = 53;
      Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      window.requestAnimationFrame = () => 1;
    });
    await p.goto('http://127.0.0.1:' + server.address().port, {
      waitUntil: 'networkidle',
    });
    await p.evaluate(
      async ({ code, version, scenes, frames }) => {
        let seed = 53;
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
        wash.addColorStop(0, '#020c17fb');
        wash.addColorStop(0.13, '#030f1cbb');
        wash.addColorStop(0.26, '#010e1b00');
        wash.addColorStop(0.77, '#010e1b00');
        wash.addColorStop(0.91, '#020d19ef');
        wash.addColorStop(1, '#000812ff');
        q.textAlign = 'center';
        q.shadowColor = '#000912';
        let b,
          rank,
          gate,
          chapter = 0,
          start = 0,
          arrows = 0;
        const heard = new Set();
        const emit = (event, v) => {
          Paint.fx(event, v, b, true);
          const before = voices;
          audio.battle(event, v, b);
          if (voices > before) heard.add(event);
          if (event === 'impact' && v.p.origin === 'sky' && v.p.kind === 'bow') arrows++;
          if (event === 'gate' && v !== gate) throw Error('Crossed the wrong gate');
          if (event === 'shot' && b.gate && gate.kind === 'add' && gate.v === 8 && gate.charge === 0) {
            if (voices - before !== 2) throw Error('Expected both launch and charge completion');
            heard.add('charged');
          }
          if (event === 'land') {
            const source = v.source?.boss
              ? 'boss'
              : v.source?.type === 2
                ? 'archer'
                : v.source
                  ? 'mage'
                  : 'field';
            if (source !== scenes[chapter][0]) throw Error('Unexpected strike from ' + source);
          }
        };
        window.showFrame = async (i) => {
          await stops[i];
          if (Math.abs(ctx.currentTime - i / 30) > 128 / 48000 + 1e-6) throw Error('Audio drift at ' + i);
          const [kind, title, caption, level, strength, length, tint] = scenes[chapter];
          const t = i - start;
          const crossing = chapter < 4;
          const squadStart = kind === 'field' ? -0.7 : kind === 'mage' ? 0.26 : -0.26;
          if (!t) {
            const save = {
              ...World.fresh(),
              next: level,
              hero: [0, 0, 2, 4, 0, 2, 4, 5][chapter],
              weapon: 1,
            };
            save.levels[0] = strength;
            Paint.clear();
            await Paint.prepare(level, save, undefined, true);
            b = new Battle(level, save);
            rank = ['I', 'II', 'III', 'IV'][World.effectTier(level, b.base)];
            gate = null;
            arrows = 0;
            heard.clear();
            b.gate = b.schedule = null;
            b.waveTimer = b.hazardTimer = b.allyTimer = b.shot = Infinity;
            b.nextSeed = b.nextPearl = b.nextBeacon = Infinity;
            b.notified = true;
            b.shield = 0;
            b.followers = 5;
            b.time = 1;
            // Keep the campaign options and gate speed. Start near the crossing
            // and stage the same five archers and an unbroken line of targets.
            const options = b.choices[kind === 'hundred' ? b.choices.length - 1 : 0].options;
            b.choices = [];
            const first = b.units[0];
            b.units = Array.from({ length: crossing ? 10 : 4 }, (_, j) => ({
              ...first,
              id: j,
              t: 0,
              type: [0, 1, 4, 5, 6][j % 5],
              x: crossing ? ((j % 5) - 2) * 0.36 : (j - 1.5) * 0.49,
              y: crossing ? (kind === 'rain' ? 0.369 : 0.282) + Math.floor(j / 5) * 0.09 : 0.28,
              speed: crossing ? 0.016 : 0.035,
              attack: 8,
              hp: 3000,
              max: 3000,
            }));
            if (crossing) {
              gate = options.find((o) => o.kind === (kind === 'hundred' ? 'mul' : kind));
              const delay = [1.71, 1.39, 1.37, 1.28][chapter];
              b.choices = [{ t: b.time + delay - 0.75 / b.gateSpeed, options }];
              b.shot = chapter < 2 ? 0.45 : Infinity;
            } else {
              b.x = b.target = squadStart;
              if (kind === 'boss') {
                b.startDrill();
                b.boss.y = 0.45;
                b.boss.attack = 0.42;
              } else if (kind === 'field') b.hazardTimer = 0.39;
              else {
                const unit = b.units[kind === 'archer' ? 3 : 0];
                Object.assign(unit, {
                  type: kind === 'archer' ? 2 : 3,
                  y: 0.4,
                  x: -squadStart * 2,
                  attack: 0.43,
                });
              }
            }
            b.emit = emit;
          }
          if (crossing) {
            const side = kind === 'add' || kind === 'rain' ? -1 : 1;
            const progress = World.clamp((t - 5) / 17, 0, 1);
            const follow = kind === 'rain' ? World.clamp((t - 44) / 113, 0, 1) : 0;
            b.move(side * 0.21 * (1 - Math.cos(progress * Math.PI)) * Math.cos(follow * Math.PI));
          } else {
            const progress = World.clamp((t - 26) / 23, 0, 1);
            const safe = kind === 'field' ? -0.35 : kind === 'mage' ? -0.47 : 0.47;
            b.move(squadStart + ((safe - squadStart) * (1 - Math.cos(progress * Math.PI))) / 2);
          }
          b.tick(1 / 60);
          b.tick(1 / 60);
          audio.cues(b, true);
          Paint.paint(b, 1 / 30);
          const zoom =
            (crossing ? 1.12 : kind === 'field' || kind === 'boss' ? 1 : 1.23) + (0.04 * t) / length;
          for (const layer of [realm, field])
            q.drawImage(layer, (W * (1 - zoom)) / 2, H * (1 - zoom), W * zoom, H * zoom);
          q.fillStyle = wash;
          q.fillRect(0, 0, W, H);
          q.shadowBlur = 7;
          q.font = '600 19px Golos';
          q.fillStyle = tint;
          q.fillText(
            'ВОРОТА И ОПАСНОСТИ     /     0' + (chapter + 1) + '     /     РАНГ  ' + rank,
            W / 2,
            53,
          );
          q.font = '600 66px Royal';
          q.fillStyle = '#fff0c7';
          q.fillText(title, W / 2, 137, W - 54);
          q.font = '600 32px Golos';
          // The squad counter includes its hero. Multipliers affect archers only.
          let hint = caption;
          if (crossing && heard.has('gate')) {
            if (kind === 'rain') hint = 'Попадания    ' + arrows + ' / 100      ·      Отряд    6';
            else hint = Battle.label(gate)[0] + '     ·     Отряд    6   →   ' + (1 + b.followers);
          }
          q.fillText(hint, W / 2, H - 115, W - 50);
          q.font = '600 20px Golos';
          q.fillStyle = tint;
          q.fillText('СТРАЖИ РАССВЕТА     ·     ' + version, W / 2, H - 66);
          q.shadowBlur = 0;
          const span = (W - 84) / scenes.length;
          for (let j = 0; j < scenes.length; j++) {
            q.fillStyle = '#48617480';
            q.fillRect(46 + span * j, H - 31, span - 8, 4);
            q.fillStyle = tint;
            q.fillRect(
              46 + span * j,
              H - 31,
              (span - 8) * (j < chapter ? 1 : j === chapter ? (t + 1) / length : 0),
              4,
            );
          }
          const darkness = Math.max(0, chapter ? 1 - t / 4 : 0, 1 - (length - t) / 4);
          if (darkness) {
            q.fillStyle = 'rgba(0,9,16,' + darkness + ')';
            q.fillRect(0, 0, W, H);
          }
          if (t + 1 === length) {
            const expected = crossing ? ['gate', chapter < 2 ? 'shot' : 'impact'] : ['warn', 'land'];
            if (kind === 'add') expected.push('charged');
            if (expected.some((k) => !heard.has(k))) throw Error(kind + ' missing cues, heard ' + [...heard]);
            if (crossing && b.followers !== [13, 15, 500, 5][chapter])
              throw Error(kind + ' squad ' + b.followers);
            if (kind === 'rain' && arrows !== 100) throw Error('Expected 100 falling arrows, got ' + arrows);
            if (kind === 'hundred' && !arrows) throw Error('Missing arrow shower');
            if (!crossing && (b.threats.length || b.hp !== b.maxHP)) throw Error('Missed dodge in ' + kind);
            chapter++;
            start = i + 1;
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
              const end = at + scene[5] * 1600;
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
      {
        code: fs.readFileSync(require.resolve('../src/sound'), 'utf8'),
        version,
        scenes,
        frames,
      },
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
      '23',
      '-maxrate',
      '2250k',
      '-bufsize',
      '4500k',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-movflags',
      '+faststart',
      out + '/gates.mp4',
    ],
    { stdio: 'inherit' },
  );
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error('Failed to encode gate reel');
  const file = join(out, 'gates.mp4');
  if (fs.statSync(file).size > 8_000_000) throw Error('Gate reel exceeds 8 MB');
  fs.copyFileSync(file, output);
  console.log(output);
}
const temp = fs.mkdtempSync(join(require('node:os').tmpdir(), 'dawn-gate-'));
render(temp)
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(temp, { recursive: true, force: true }));
