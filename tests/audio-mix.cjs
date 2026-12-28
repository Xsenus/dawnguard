'use strict';
// Render real ticks in bursts (30 Hz paint / 60 Hz simulation). Music is
// decoded from the installed tracks, since OfflineAudioContext has no media
// elements. All game gains, panning, cooldowns and dynamics stay in circuit.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function main() {
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  });
  try {
    const page = await browser.newPage({ isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addScriptTag({ path: require.resolve('../src/world') });
    await page.addScriptTag({ path: require.resolve('../src/battle') });
    await page.addScriptTag({ path: require.resolve('../src/replay') });
    const assets = {};
    for (const name of ['realm', 'dawn', 'siege']) {
      assets['audio/' + name + '.mp3'] =
        'data:audio/mpeg;base64,' +
        fs.readFileSync(require.resolve('../assets/audio/' + name + '.mp3')).toString('base64');
    }
    const results = await page.evaluate(
      async ({ assets, code }) => {
        const rate = 48000,
          fps = 30,
          seconds = 8;
        window.Paint = { media: (key) => assets[key] };
        window.Audio = class {
          constructor(url) {
            this.url = url;
            this.paused = true;
          }
        };
        const out = [];
        const musicBuffers = {};
        for (const [mode, hero, weapon] of [
          ['army', 119, 127],
          ['boss', 96, 104],
          ['army', 0, 0],
          ['boss', 3, 4],
          ['army', 41, 49],
          ['boss', 34, 34],
          ['army', 37, 33],
          ['boss', 43, 29],
        ]) {
          const ctx = new OfflineAudioContext(2, rate * seconds, rate);
          const resume = ctx.resume.bind(ctx);
          ctx.resume = async () => {};
          window.AudioContext = class {
            constructor() {
              return ctx;
            }
          };
          const song = mode === 'boss' ? 'siege' : 'dawn';
          const url = assets['audio/' + song + '.mp3'];
          const buffer = (musicBuffers[song] ??= await ctx.decodeAudioData(
            await (await fetch(url)).arrayBuffer(),
          ));
          let music = false;
          ctx.createMediaElementSource = (audio) => {
            const track = ctx.createBufferSource();
            track.loop = true;
            audio.play = async () => {
              if (audio.url !== url) throw Error('unexpected song');
              track.buffer = buffer;
              track.start();
              music = true;
              audio.paused = false;
            };
            audio.pause = () => {
              if (!audio.paused) track.stop();
              audio.paused = true;
            };
            return track;
          };
          const sound = new Function(code + '\nreturn Sound;')();
          const save = World.fresh();
          save.next = World.limit;
          save.levels = World.upgrades.map((u) => u[3]);
          save.volumes = { music: 100, fx: 100, menu: 100, ambient: 100 };
          save.fx = save.music = true;
          save.hero = hero;
          save.weapon = weapon;
          await sound.init();
          sound.update(save, mode);
          const create = ctx.createBufferSource.bind(ctx);
          let voices = 0,
            maxVoices = 0,
            total = 0;
          ctx.createBufferSource = () => {
            const s = create();
            maxVoices = Math.max(maxVoices, ++voices);
            total++;
            s.addEventListener('ended', () => voices--);
            return s;
          };
          const b = new Battle(World.limit, save);
          const run = Replay.create(World.limit, save, 'test');
          let ending = 0,
            commandVoices = 0;
          const events = {};
          b.emit = (name, value) => {
            events[name] = (events[name] || 0) + 1;
            if (name === 'impact' && value.bonus > 1) events.weak = (events.weak || 0) + 1;
            if (name === 'ally' && (value === 'foxfire' || value === 'bounce'))
              events.flank = (events.flank || 0) + 1;
            sound.battle(name, value, b);
          };
          const pauses = Array.from({ length: fps * seconds }, (_, i) => ctx.suspend(i / fps));
          const rendered = ctx.startRendering();
          for (const [i, pause] of pauses.entries()) {
            await pause;
            if (i === 0) {
              if (mode === 'boss') b.startDrill();
              b.eagle = b.mage = b.dwarf = 6;
              b.nextFlight = 1;
              b.nextBeacon = 1.5;
            }
            const commands = i === 3 * fps;
            if (b.status === 'battle') {
              b.move(Math.sin(i / 17) * 0.82);
              if (commands) {
                // Deliberately align the loudest legal commands on one frame.
                b.cells = 3;
                b.light = 100;
                b.skill = 0;
                if (!b.boss) b.drumLife = 1;
              }
              const before = total;
              Replay.step(b, run, commands, commands, commands, commands, commands);
              if (commands) commandVoices = total - before;
              if (b.status === 'battle') Replay.step(b, run, false);
              sound.cues(b, true);
              if (b.status !== 'battle') {
                sound.update(save, 'end');
                ending = i + Math.ceil((b.status === 'won' ? 0.87 : 0.65) * fps);
              }
            } else if (ending === i) sound.finish(b.status === 'won');
            await resume();
          }
          const data = await rendered;
          let peak = 0,
            burstPeak = 0,
            clipped = 0,
            energy = 0,
            side = 0;
          const left = data.getChannelData(0),
            right = data.getChannelData(1);
          for (let i = 0; i < data.length; i++) {
            const level = Math.max(Math.abs(left[i]), Math.abs(right[i]));
            peak = Math.max(peak, level);
            if (i >= 3 * rate && i < 3.5 * rate) burstPeak = Math.max(burstPeak, level);
            if (Math.abs(left[i]) >= 1 || Math.abs(right[i]) >= 1) clipped++;
            energy += left[i] ** 2 + right[i] ** 2;
            side += (left[i] - right[i]) ** 2;
          }
          out.push({
            mode,
            hero,
            weapon,
            events,
            music,
            total,
            maxVoices,
            commandVoices,
            burstPeak,
            peak,
            clipped,
            rms: Math.sqrt(energy / (2 * data.length)),
            side: Math.sqrt(side / data.length),
          });
        }
        return out;
      },
      { assets, code: fs.readFileSync(require.resolve('../src/sound'), 'utf8') },
    );
    assert.deepEqual(errors, []);
    for (const r of results) {
      console.log(r.mode, r.hero, r.weapon, {
        impacts: r.events.impact,
        weak: r.events.weak || 0,
        flank: r.events.flank || 0,
        total: r.total,
        maxVoices: r.maxVoices,
        commandVoices: r.commandVoices,
        peak: +r.peak.toFixed(5),
        burstPeak: +r.burstPeak.toFixed(5),
        rms: +r.rms.toFixed(5),
        clipped: r.clipped,
      });
      assert.ok(
        r.music &&
          r.events.shot &&
          r.events.impact &&
          r.events.airStrike &&
          r.events.skill &&
          r.events.wall &&
          r.events.dawn &&
          r.commandVoices >= 4,
        'coverage',
      );
      if (r.weapon === 33 || r.weapon === 49) assert.ok(r.events.flank > 0, 'side attacks');
      if (r.weapon === 29 || r.weapon === 34) assert.ok(r.events.weak > 0, 'vulnerable boss');
      assert.ok(r.maxVoices >= 6 && r.maxVoices <= 22, 'active FX');
      assert.ok(
        r.burstPeak > 0.12 && r.rms > 0.01 && r.side > 0.001 && r.peak < 0.98 && r.clipped === 0,
        'stereo headroom',
      );
    }
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
