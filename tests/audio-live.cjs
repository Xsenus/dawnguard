'use strict';
// Touch the actual game UI and inspect real-time Web Audio levels. This runs
// against an isolated in-memory save and uses the unmodified game/audio files.
const { createServer } = require('../server');
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');

function meter() {
  // The mixer's first four gain nodes are music, battle, UI and ambience.
  // Tap each in parallel so the production routing still drives the speakers.
  window.AudioContext = class extends window.AudioContext {
    constructor(...args) {
      super(...args);
      this.bus = 0;
      window.peaks = [0, 0, 0, 0];
    }
    async decodeAudioData(bytes) {
      try {
        return await super.decodeAudioData(bytes);
      } catch (error) {
        window.bankInterrupted = true;
        throw error;
      }
    }
    createGain() {
      const gain = super.createGain(),
        index = this.bus++;
      if (index >= 4) return gain;
      const analyser = this.createAnalyser();
      analyser.fftSize = 1024;
      gain.connect(analyser);
      const data = new Float32Array(analyser.fftSize);
      setInterval(() => {
        analyser.getFloatTimeDomainData(data);
        for (const value of data) window.peaks[index] = Math.max(window.peaks[index], Math.abs(value));
      }, 15);
      return gain;
    }
  };
}
async function main() {
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    });
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 360, height: 740 },
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.addInitScript(meter);
    const tap = (act) =>
      page
        .locator('[data-act="' + act + '"]:visible')
        .first()
        .tap();
    const reset = () => page.evaluate(() => window.peaks.fill(0));
    const silent = async (label) => {
      // Let the pause-button cue release before checking all buses.
      await page.waitForTimeout(875);
      await reset();
      await page.waitForTimeout(200);
      const peaks = await page.evaluate(() => window.peaks);
      assert.ok(
        peaks.every((peak) => peak < 0.00001),
        label + ' ' + peaks,
      );
    };
    const toggle = async () => {
      await tap('settings');
      await page.locator('[data-key="muted"]').tap();
      await tap('close');
      await tap('resume');
    };
    let requests = 0;
    await page.route('**/assets/audio/realm.mp3', (route) =>
      ++requests === 1
        ? route.fulfill({ contentType: 'audio/mpeg', body: 'interrupted' })
        : route.continue(),
    );
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.waitForSelector('#profile:not([hidden])');
    await tap('weapons');
    await page.waitForFunction(() => window.bankInterrupted);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.locator('#effectTier').selectOption({ index: 4 });
    await tap('audition');
    await page.waitForFunction(() => window.peaks[1] > 0.001);
    assert.equal(requests, 2);
    await tap('close');
    await reset();
    await tap('start');
    await page.waitForSelector('#arena:not([hidden])');
    await page.waitForFunction(() => window.peaks.every((peak) => peak > 0.001));
    await tap('pause');
    await page.waitForSelector('[data-act="resume"]:visible');
    await silent('pause');
    await toggle();
    await silent('mute');
    await tap('pause');
    await toggle();
    await page.waitForFunction(() => window.peaks.every((peak) => peak > 0.001));
    assert.deepEqual(errors, []);
    console.log('Bank recovery, mobile audition, music, FX, UI and ambience active. Pause, mute and resume OK.');
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
