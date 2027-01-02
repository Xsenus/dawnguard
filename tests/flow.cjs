'use strict';
// Drive only the game clock. Real taps, keyboard events and guest storage
// exercise the same paths as a player, including the final settlement.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const Replay = require('../src/replay');
const World = require('../src/world');

async function check(browser, url, control) {
  const touch = control === 'Touch', mouse = control === 'Mouse';
  const page = await browser.newPage({
    viewport: touch ? { width: 375, height: 812 } : { width: 1152, height: 720 },
    isMobile: touch,
    hasTouch: touch,
    reducedMotion: touch ? 'reduce' : 'no-preference',
  });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.setDefaultTimeout(6000);
  const save = World.fresh();
  save.muted = true;
  if (!touch) save.stars = [1, 1, 1, 1]; // An unattended level 5 is a defeat.
  await page.addInitScript((save) => {
    localStorage.setItem('dawn.guards.save.v1', JSON.stringify(save));
    const raf = window.requestAnimationFrame.bind(window);
    let loop, now = 0;
    window.requestAnimationFrame = (fn) => {
      if (fn.name !== 'loop') return raf(fn);
      loop = fn;
    };
    window.advance = (frames, until) => {
      now = Math.max(now, performance.now());
      for (let i = 0; i < frames; i++) {
        const callback = loop;
        if (until && document.querySelector(until)) return i;
        if (!callback) break;
        loop = null;
        callback((now += 50));
      }
      if (until && !document.querySelector(until)) throw Error('Did not reach ' + until);
      return frames;
    };
  }, save);
  await page.goto(url);
  const advance = (n, until) => page.evaluate(([n, until]) => window.advance(n, until), [n, until]);
  const act = (key) => {
    const button = page.locator('[data-act="' + key + '"]:visible').first();
    return touch ? button.tap() : button.click();
  };
  const snapshot = () => page.evaluate(() => {
    const key = 'dawn.guards.save.v1';
    return [localStorage.getItem(key), localStorage.getItem(key + '.run')];
  });
  const text = (selector) => page.textContent(selector);
  const move = async (side) => {
    if (touch) await page.touchscreen.tap(side < 0 ? 56 : 318, 470);
    else if (mouse) await page.mouse.move(side < 0 ? 260 : 890, 400);
    else {
      const key = side < 0 ? 'ArrowLeft' : 'KeyD';
      await page.keyboard.down(key);
      await advance(16);
      await page.keyboard.up(key);
    }
  };
  const ability = async (id, key) => {
    if (touch) return act(id);
    if (!mouse) return page.keyboard.press(key);
    const button = page.locator('#' + id);
    const rect = await button.boundingBox();
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2, { steps: 20 });
    await advance(35);
    assert.ok(await button.isEnabled(), 'moving the cursor should keep ' + id + ' ready');
    await button.click();
  };
  await act('start');
  await page.waitForSelector('#begin');
  assert.equal(await text('#countdown'), '3');
  await page.keyboard.press('Space');
  await advance(22);
  assert.equal(await text('#countdown'), '2');
  await act('pause');
  await advance(120);
  assert.equal(await text('#countdown'), '2');
  assert.equal((await snapshot())[1], null);
  await act('resume');
  await advance(19);
  assert.equal(await text('#countdown'), '1');
  await advance(21);
  assert.ok(await page.isHidden('#interlude'));
  await advance(8);
  await act('pause');
  await act('home');
  const before = await snapshot();
  const run = JSON.parse(before[1]);
  assert.ok(run.steps > 0 && run.steps < 48);
  assert.deepEqual(run.moves, []);
  assert.equal(Replay.restore(run, World.read(save)).status, 'battle');

  await act('bestiary');
  await page.selectOption('#huntFilter', 'won');
  assert.match(await text('#huntList'), /пока нет/);
  await act('allBosses');
  await page.fill('#huntQuery', 'Ловец душ');
  assert.equal(await page.locator('.huntRow').count(), 1);
  await page.fill('#huntQuery', '650');
  assert.match(await text('#huntDetail'), /Тень · Эйра/);
  await act('sparBoss');
  await page.waitForSelector('#begin');
  await act('begin');
  await advance(46);
  assert.equal(await text('#bossMove'), World.stage(650).foe.skill);
  await act('pause');
  await act('retry');
  await page.waitForSelector('#begin');
  await act('begin');
  await advance(1700, '#paper[data-screen="training"]');
  await act('returnKit');
  assert.equal(await page.inputValue('#huntQuery'), '650');
  assert.deepEqual(await snapshot(), before);
  await act('close');

  if (!touch) {
    await act('guide');
    await page.getByRole('button', { name: 'Пройти обучение' }).click();
  } else await act('lesson');
  await page.waitForSelector('#lesson');
  await advance(8);
  await act('pause');
  await act('retry');
  await page.waitForSelector('#modal[hidden]', { state: 'attached' });
  assert.equal(await text('#lessonName'), 'Движение');
  const step = (n) => advance(120, '#arena[data-lesson="' + n + '"]');
  await move(-1);
  await step(2);
  await move(1);
  await step(3);
  await ability('cast', 'Space');
  await step(4);
  await move(-1);
  await step(5);
  await advance(80, '#wall.parry:enabled');
  await ability('wall', 'q');
  await step(6);
  await advance(80, '#dawn:not([hidden])');
  if (touch) await page.touchscreen.tap(188, 360);
  else await page.mouse.move(576, 380);
  await advance(120, '#dawn.interrupt:enabled');
  await ability('dawn', 'e');
  await advance(4);
  assert.match(await text('#bossTitle'), /Оглушение/);
  await advance(55, '#paper[data-screen="lessonDone"]');
  assert.deepEqual(await snapshot(), before);
  await act('campaign');
  await page.waitForSelector('#begin');
  assert.equal(await text('#countdown'), '2');
  if (touch) await act('begin');
  else await page.keyboard.press('Enter');
  const outcome = touch ? 'won' : 'lost';
  await advance(850, '#arena[data-phase="ending"]');
  assert.ok(await page.isHidden('#modal'));
  const settled = await snapshot();
  assert.equal(settled[1], null);
  await advance(10);
  assert.ok(await page.isHidden('#interlude'));
  await advance(15, '#arena[data-phase="' + outcome + '"]');
  assert.equal(await text('#phaseTitle'), touch ? 'Победа' : 'Поражение');
  await page.keyboard.press('Escape');
  await advance(24);
  assert.ok(await page.isHidden('#modal'));
  await advance(16, '#paper[data-screen="results"]');
  assert.deepEqual(await snapshot(), settled);
  if (touch) {
    const saved = JSON.parse(settled[0]);
    assert.equal(saved.stars.length, 1);
    assert.deepEqual(saved.trophies[World.bossId(1)], [1, 1, saved.stars[0]]);
    assert.ok(saved.records[1][3] < 33000, 'countdown or lesson affected the completion time');
    await act('advance');
  } else await act('retry');
  await page.waitForSelector('#begin');
  assert.equal(await text('#countdown'), '3');
  assert.equal(await text('#titleLevel'), touch ? 'Уровень 2' : 'Уровень 5');
  assert.deepEqual(errors, []);
  console.log(control, 'countdown, pause, journal, duel, six lessons, resume,', outcome, 'and next start passed');
  await page.close();
}

async function main() {
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({
      chromiumSandbox: true,
      executablePath: process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    });
    for (const control of ['Touch', 'Keyboard', 'Mouse'])
      await check(browser, 'http://127.0.0.1:' + server.address().port, control);
  } finally {
    await browser?.close();
    server.close();
    server.closeAllConnections();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
