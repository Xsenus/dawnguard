'use strict';
// Scripted QA captures share a fixed 30 fps clock, the game's real stereo
// effects bus and final encoding. The scene director runs inside the page.
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const { dirname, join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');
const { version } = require('../package.json');

async function render(out, output, scenes, heading, director) {
  const frames = scenes.reduce((n, scene) => n + scene[5], 0);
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
    const game = await p.evaluateHandle(
      async ({ code, version, scenes, frames, heading }) => {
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
        let start = 0, chapter = 0;
        window.showFrame = async (i, draw) => {
          await stops[i];
          if (Math.abs(ctx.currentTime - i / 30) > 128 / 48000 + 1e-6) throw Error('Audio drift at ' + i);
          const [, title, , , , length, tint] = scenes[chapter];
          const t = i - start;
          const { zoom, rank, hint, top = 1 - zoom } = await draw(chapter, t);
          for (const layer of [realm, field])
            q.drawImage(layer, (W * (1 - zoom)) / 2, H * top, W * zoom, H * zoom);
          q.fillStyle = wash;
          q.fillRect(0, 0, W, H);
          q.shadowBlur = 7;
          q.font = '600 19px Golos';
          q.fillStyle = tint;
          q.fillText(
            heading + '     /     ' + String(chapter + 1).padStart(2, '0') + '     /     РАНГ  ' + rank,
            W / 2,
            53,
          );
          q.font = '600 66px Royal';
          q.fillStyle = '#fff0c7';
          q.fillText(title, W / 2, 137, W - 54);
          q.font = '600 32px Golos';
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
        return { scenes, audio, voices: () => voices };
      },
      {
        code: fs.readFileSync(require.resolve('../src/sound'), 'utf8'),
        version,
        scenes,
        frames,
        heading,
      },
    );

    const draw = await game.evaluateHandle(director);
    for (let i = 0; i < frames; i++) {
      const img = await draw.evaluate((fn, n) => window.showFrame(n, fn), i);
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
      out + '/reel.mp4',
    ],
    { stdio: 'inherit' },
  );
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error('Failed to encode combat reel');
  const file = join(out, 'reel.mp4');
  if (fs.statSync(file).size > 8_000_000) throw Error('Combat reel exceeds 8 MB');
  fs.mkdirSync(dirname(output), { recursive: true });
  fs.copyFileSync(file, output);
  console.log(output);
}

module.exports = function record(name, heading, scenes, director) {
  const temp = fs.mkdtempSync(join(require('node:os').tmpdir(), 'dawn-' + name + '-'));
  const output = resolve(
    process.env.REEL_DIR || join(__dirname, '../docs/publishing/qa'),
    version.replaceAll('.', '') + '-' + name + '.mp4',
  );
  render(temp, output, scenes, heading, director)
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => fs.rmSync(temp, { recursive: true, force: true }));
};
