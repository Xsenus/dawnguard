'use strict';
// Optional, uses Playwright and local Chromium. Test profiles live only in RAM.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const { createServer } = require('../server.js');
async function main() {
  const server = createServer({ file: ':memory:', origin: '', env: { DAWN_PAY_MODE: 'demo' } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    const root = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
      headless: true,
    });
    const errors = [];
    const name = 'Северный',
      password = randomUUID();
    async function device(width, height) {
      const p = await browser.newPage({
        viewport: { width, height },
        hasTouch: width < 500,
        isMobile: width < 500,
      });
      p.setDefaultTimeout(7500);
      p.on('pageerror', (e) => {
        errors.push(e.message);
        console.error(e.message);
      });
      await p.addInitScript(() => {
        let cb,
          now = 0;
        window.requestAnimationFrame = (f) => (cb = f);
        window.framesGame = (n, ms = 83.334) => {
          now = Math.max(now, performance.now());
          for (let i = 0; i < n; i++) {
            now += ms;
            cb(now);
          }
        };
      });
      const wait = (s) => p.waitForSelector(s, { state: 'attached' });
      const click = (act) =>
        p
          .locator('[data-act="' + act + '"]:visible')
          .first()
          .evaluate((n) => n.click());
      const state = (s) => wait('#profile[data-state="' + s + '"]');
      const tick = (n) => p.evaluate((n) => window.framesGame(n), n);
      const snap = async (label) => {
        if (!process.env.SCREENSHOTS) return;
        await p.waitForTimeout(330);
        await p.screenshot({ path: path.join(process.env.SCREENSHOTS, label + '.jpg'), quality: 92 });
      };
      const auth = async (mode) => {
        await click('account');
        await click(mode);
        await p.fill('#auth [name="name"]', name);
        await p.fill('#auth [name="password"]', password);
        await p.locator('#auth').evaluate((f) => f.requestSubmit());
        await state('online');
        await wait('#paper:not([aria-busy])');
      };
      const me = async () => (await (await p.request.get(root + '/api/me')).json()).profile;
      const start = async () => {
        await click('start');
        await wait('#arena:not([hidden])');
        await wait('#modal[hidden]');
      };
      await p.goto(root);
      await p.waitForLoadState('networkidle');
      await tick(1);
      return { p, wait, click, state, tick, auth, me, start, snap };
    }
    const a = await device(1280, 720);
    await a.snap('menu');
    const guest = () =>
      a.p.evaluate(() => [
        localStorage.getItem('dawn.guards.save.v1'),
        localStorage.getItem('dawn.guards.save.v1.run'),
      ]);
    const baseline = await guest();
    await a.click('weapons');
    await a.p.click('[data-act=kitFilter][data-id="1"]');
    assert.equal(await a.p.locator('.weapons button').count(), 1);
    await a.p.click('[data-act=kitFilter][data-id="2"]');
    assert.equal(await a.p.locator('.weapons button').count(), 4);
    await a.p.click('[data-act=inspect][data-id="123"]');
    await a.snap('latest');
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.p.keyboard.press('e');
    await a.p.keyboard.press('q');
    await a.tick(2);
    assert.equal(await a.p.locator('#wall').getAttribute('data-cells'), '0');
    assert.equal(await a.p.locator('#dawn').isDisabled(), true);
    await a.snap('dawn');
    await a.tick(76);
    await a.snap('signal-training');
    await a.p.keyboard.down('ArrowLeft');
    await a.tick(7);
    await a.p.keyboard.up('ArrowLeft');
    assert.match(await a.p.textContent('#loot'), /Сигнал/);
    await a.tick(247);
    await a.wait('[data-act=returnKit]');
    assert.equal(await a.p.textContent('#modalTitle'), 'Тренировка завершена');
    await a.click('returnKit');
    assert.match(await a.p.textContent('#paper .details'), /Лук тысячи огней/);
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Locked weapon trial left guest progress and checkpoint intact');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="15"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(12);
    await a.p.keyboard.down('ArrowRight');
    await a.tick(2);
    await a.p.keyboard.up('ArrowRight');
    await a.wait('#dawn.interrupt');
    await a.snap('boss-lesson');
    await a.p.keyboard.press('e');
    await a.tick(3);
    assert.match(await a.p.textContent('#loot'), /Атака сорвана/);
    await a.snap('boss-break');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Boss drill, reticle, keyboard interrupt, guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="17"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    for (let i = 0; i < 32 && !(await a.p.locator('#wall.parry').count()); i++) await a.tick(1);
    await a.wait('#wall.parry');
    await a.snap('parry-ready');
    await a.p.keyboard.press('q');
    await a.tick(2);
    assert.match(await a.p.textContent('#loot'), /Парирование/);
    await a.snap('parry');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Timed parry drill, Q and saved progress passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="19"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.p.keyboard.press('q');
    await a.tick(2);
    await a.p.keyboard.down('ArrowRight');
    await a.tick(5);
    await a.p.keyboard.up('ArrowRight');
    await a.wait('#dawn.twin');
    await a.snap('twin-ready');
    await a.p.keyboard.press('e');
    await a.tick(3);
    assert.match(await a.p.textContent('#loot'), /Двойной залп/);
    await a.snap('twin');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Twin volley and training isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="21"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(12);
    await a.p.keyboard.down('ArrowRight');
    await a.tick(2);
    await a.p.keyboard.up('ArrowRight');
    await a.tick(10);
    await a.snap('paired');
    assert.match(await a.p.textContent('#hint'), /обе награды/i);
    await a.tick(10);
    assert.match(await a.p.textContent('#loot'), /Двойные врата/);
    await a.snap('pair-win');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Double gate and guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="23"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(11);
    await a.snap('shooting-star');
    assert.match(await a.p.textContent('#hint'), /Ведите звезду/);
    await a.tick(7);
    assert.match(await a.p.textContent('#loot'), /Звезда · щит 2 с · .40%/);
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Star tracking and guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="25"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(10);
    assert.match(await a.p.textContent('#hint'), /Первая жемчужина/);
    await a.p.keyboard.down('ArrowLeft');
    await a.tick(5);
    await a.p.keyboard.up('ArrowLeft');
    assert.match(await a.p.textContent('#hint'), /Вторая жемчужина/);
    await a.snap('pearl');
    await a.p.keyboard.down('ArrowRight');
    await a.tick(8);
    await a.p.keyboard.up('ArrowRight');
    assert.match(await a.p.textContent('#loot'), /Пара жемчужин · щит 5 с/);
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Pearl pairing and guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="27"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(10);
    assert.match(await a.p.textContent('#hint'), /Щит · Стрелы/);
    await a.snap('lantern');
    await a.p.keyboard.down('ArrowLeft');
    await a.tick(3);
    await a.p.keyboard.up('ArrowLeft');
    await a.tick(15);
    assert.match(await a.p.textContent('#loot'), /Фонарь · щит 3 с/);
    await a.p.keyboard.down('ArrowRight');
    await a.tick(5);
    await a.p.keyboard.up('ArrowRight');
    await a.tick(16);
    assert.match(await a.p.textContent('#loot'), /Фонарь · 10 стрел/);
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Both lantern flashes and guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="29"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(15);
    await a.snap('falcon-gate');
    await a.tick(19);
    await a.snap('falcon');
    assert.match(await a.p.textContent('#hint'), /Дозор/);
    await a.p.keyboard.down('ArrowRight');
    await a.tick(3);
    await a.p.keyboard.up('ArrowRight');
    await a.tick(6);
    assert.match(await a.p.textContent('#loot'), /Дозор/);
    await a.snap('soar');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Falcon gate, hold and return passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="31"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(18);
    await a.snap('tide-gate');
    await a.tick(16);
    assert.equal(await a.p.textContent('#tideName'), 'Отброс');
    await a.p.keyboard.press('r');
    await a.tick(2);
    assert.match(await a.p.textContent('#loot'), /отброс/i);
    await a.p.setViewportSize({ width: 375, height: 812 });
    await a.tick(53);
    await a.wait('#tide.crest:not([hidden])');
    const box = await a.p.locator('#tide').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 375 && box.y > 0 && box.y + box.height < 812);
    await a.snap('tide-mobile');
    await a.p.click('#tide');
    await a.tick(3);
    assert.match(await a.p.textContent('#loot'), /замедление/);
    await a.snap('tide-hit');
    await a.p.setViewportSize({ width: 1280, height: 720 });
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Tide hotkey, mobile control, both releases and guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="33"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    const counts = await a.p.evaluate(() => {
      const ctx = document.querySelector('#field').getContext('2d');
      const original = ctx.clearRect;
      let calls = 0;
      ctx.clearRect = function (...args) {
        calls++;
        return original.apply(this, args);
      };
      try {
        const result = [];
        for (const hz of [60, 120, 144]) {
          calls = 0;
          window.framesGame(hz / 2, 1000 / hz);
          result.push(calls);
        }
        return result;
      } finally {
        ctx.clearRect = original;
      }
    });
    console.log('Half-second paint counts at 60/120/144 Hz', counts);
    for (const n of counts) assert.ok(n >= 28 && n <= 32);
    await a.snap('thread-gate');
    await a.p.setViewportSize({ width: 375, height: 812 });
    await a.tick(16);
    assert.match(await a.p.textContent('#hint'), /Натяните/);
    await a.p.keyboard.down('ArrowRight');
    await a.tick(4);
    await a.p.keyboard.up('ArrowRight');
    assert.match(await a.p.textContent('#hint'), /метке/);
    await a.snap('thread-mobile');
    await a.p.keyboard.down('ArrowLeft');
    await a.tick(4);
    await a.p.keyboard.up('ArrowLeft');
    assert.match(await a.p.textContent('#loot'), /Петля сна/);
    await a.snap('thread-hit');
    await a.p.setViewportSize({ width: 1280, height: 720 });
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Dream thread outbound leg, return and guest isolation passed');

    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="35"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(17);
    await a.snap('pact-gate');
    // A real resize clears the canvases. Run the synthetic frames only after
    // the browser has delivered this event, as the animation loop is paused.
    await a.p.evaluate(() => {
      window.resized = new Promise((resolve) =>
        addEventListener('resize', () => resolve(true), { once: true }),
      );
    });
    await a.p.setViewportSize({ width: 375, height: 812 });
    await a.p.evaluate(() => window.resized);
    await a.tick(15);
    assert.match(await a.p.textContent('#hint'), /Орлы/);
    await a.snap('pact-mobile');
    await a.p.keyboard.down('ArrowLeft');
    await a.tick(6);
    await a.p.keyboard.up('ArrowLeft');
    assert.match(await a.p.textContent('#loot'), /Натиск/);
    await a.snap('pact-assault');
    await a.tick(34);
    await a.p.keyboard.down('ArrowRight');
    await a.tick(12);
    await a.p.keyboard.up('ArrowRight');
    await a.tick(6);
    assert.match(await a.p.textContent('#loot'), /Защита/);
    await a.snap('pact-refuge');
    await a.p.setViewportSize({ width: 1280, height: 720 });
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Both sides of the pact and guest isolation passed');

    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="37"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(18);
    await a.snap('drum-gate');
    await a.tick(15);
    assert.equal(await a.p.textContent('#tideName'), 'Барабан');
    await a.p.keyboard.press('r');
    await a.tick(2);
    assert.match(await a.p.textContent('#loot'), /12 стрел/);
    await a.p.evaluate(() => {
      window.resized = new Promise((resolve) =>
        addEventListener('resize', () => resolve(true), { once: true }),
      );
    });
    await a.p.setViewportSize({ width: 375, height: 812 });
    await a.p.evaluate(() => window.resized);
    await a.tick(54);
    await a.wait('#tide.drum.crest:not([hidden])');
    assert.equal(await a.p.textContent('#tideName'), 'Бейте!');
    assert.match(await a.p.textContent('#hint'), /Нажмите на барабан/);
    await a.snap('drum-mobile');
    await a.p.click('#tide');
    await a.tick(2);
    assert.match(await a.p.textContent('#loot'), /В такт/);
    assert.equal(await a.p.locator('#tide').isVisible(), false);
    await a.snap('drum-hit');
    await a.p.setViewportSize({ width: 1280, height: 720 });
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Off-beat, perfect drum timing, keyboard and phone button passed');

    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="39"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(6);
    await a.snap('trace-warn');
    assert.match(await a.p.textContent('#hint'), /Уйдите/);
    await a.p.keyboard.down('ArrowLeft');
    await a.tick(5);
    await a.p.keyboard.up('ArrowLeft');
    await a.tick(15);
    assert.match(await a.p.textContent('#hint'), /золотой знак/);
    await a.snap('trace');
    await a.p.keyboard.down('ArrowRight');
    await a.tick(5);
    await a.p.keyboard.up('ArrowRight');
    assert.match(await a.p.textContent('#loot'), /Знак возврата/);
    await a.snap('reclaim');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Sidestep, boss trace, reward and training isolation passed');

    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="41"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(3);
    await a.p.keyboard.press('q');
    await a.tick(3);
    assert.match(await a.p.textContent('#hint'), /любому колоколу/);
    await a.snap('bells');
    await a.p.keyboard.down('ArrowLeft');
    await a.tick(4);
    await a.p.keyboard.up('ArrowLeft');
    assert.match(await a.p.textContent('#hint'), /Второй колокол/);
    await a.snap('chime');
    await a.p.keyboard.down('ArrowRight');
    await a.tick(8);
    await a.p.keyboard.up('ArrowRight');
    assert.match(await a.p.textContent('#loot'), /Двойной звон/);
    await a.snap('peal');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Both wall bells collected, guest and save isolated');

    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="43"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(3);
    await a.p.keyboard.press('e');
    await a.tick(3);
    assert.match(await a.p.textContent('#hint'), /К снежинке/);
    await a.snap('sundial');
    await a.tick(6);
    assert.match(await a.p.textContent('#loot'), /Солнечный луч/);
    await a.snap('sunbeam');
    await a.tick(41);
    await a.p.locator('#dawn').click();
    await a.p.keyboard.down('ArrowRight');
    await a.tick(4);
    await a.p.keyboard.up('ArrowRight');
    assert.match(await a.p.textContent('#loot'), /Морозная волна/);
    await a.snap('sunfrost');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Both sundial paths, keyboard, touch and guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="45"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(3);
    await a.p.keyboard.press('Space');
    await a.tick(3);
    assert.match(await a.p.textContent('#hint'), /Грани · 1\/3/);
    await a.snap('facets');
    await a.p.keyboard.down('ArrowLeft');
    await a.tick(4);
    await a.p.keyboard.up('ArrowLeft');
    await a.p.keyboard.down('ArrowRight');
    await a.tick(8);
    await a.p.keyboard.up('ArrowRight');
    assert.match(await a.p.textContent('#loot'), /Три грани/);
    await a.snap('spectrum');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Glass training and guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="47"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(15);
    assert.match(await a.p.textContent('#hint'), /За ветром/);
    await a.snap('current');
    await a.tick(18);
    assert.match(await a.p.textContent('#hint'), /Попутный ветер/);
    await a.snap('wind');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Wind training and guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="49"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(10);
    assert.match(await a.p.textContent('#hint'), /Перо справа/);
    await a.snap('feather');
    const steer = async (key, frames) => {
      await a.p.keyboard.down(key);
      await a.tick(frames);
      await a.p.keyboard.up(key);
    };
    await steer('ArrowRight', 4);
    assert.match(await a.p.textContent('#hint'), /Центр · щит/);
    await a.snap('carry');
    await steer('ArrowLeft', 4);
    assert.match(await a.p.textContent('#loot'), /щит 3 с · маги/);
    await a.snap('ward');
    await a.tick(70);
    assert.match(await a.p.textContent('#hint'), /Перо слева/);
    await steer('ArrowLeft', 4);
    await a.tick(17);
    assert.match(await a.p.textContent('#loot'), /огонь по всему мосту/);
    await a.snap('flare');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Both plume choices and guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="51"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(15);
    assert.match(await a.p.textContent('#hint'), /Отойдите от ростка/);
    await a.snap('seed');
    await steer('ArrowRight', 5);
    assert.match(await a.p.textContent('#hint'), /Корни · 1/);
    await a.snap('roots');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Seed training and guest isolation passed');
    await a.click('weapons');
    await a.click('seals');
    await a.p.locator('[data-act=inspectSeal][data-id="53"]').click();
    await a.click('train');
    await a.wait('#arena:not([hidden])');
    await a.tick(10);
    assert.match(await a.p.textContent('#hint'), /Журавль 0.3 · влево/);
    await a.snap('crane');
    await steer('ArrowLeft', 5);
    assert.match(await a.p.textContent('#hint'), /Журавль 1.3 · в центр/);
    await a.snap('flight');
    await steer('ArrowRight', 11);
    assert.match(await a.p.textContent('#hint'), /Тройки · 1/);
    await a.snap('flock');
    await a.click('pause');
    await a.click('returnKit');
    await a.click('close');
    assert.deepEqual(await guest(), baseline);
    console.log('Paper crane flight and guest isolation passed');
    await a.auth('register');
    assert.equal((await a.p.textContent('#recoveryCode')).length, 43);
    await a.click('close');
    assert.equal(await a.p.locator('#recoveryCode').count(), 0);
    await a.start();
    await a.tick(90);
    await a.p.keyboard.press('Space');
    await a.tick(66);
    await a.state('online');
    assert.equal((await a.me()).checkpoint.steps, 600);
    await a.snap('battle');
    await a.click('pause');
    await a.state('online');
    const before = await a.me();
    assert.ok(before.checkpoint.steps > 600);
    await a.click('home');
    assert.equal(await a.p.textContent('.fight span'), 'Продолжить');
    console.log('Registration, autosave and manual pause passed');
    const b = await device(375, 812);
    for (const [width, height] of [
      [320, 568],
      [740, 375],
      [768, 1024],
      [390, 844],
      [375, 812],
    ]) {
      await b.p.setViewportSize({ width, height });
      assert.ok(
        await b.p.evaluate(() =>
          ['#profile', '#persona', '#rank', '.help', '#home [data-act="settings"]'].every((s) => {
            const node = document.querySelector(s),
              r = node.getBoundingClientRect();
            return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          }),
        ),
        'Menu buttons reachable at ' + width,
      );
    }
    await b.snap('mobile');
    await b.click('weapons');
    await b.click('seals');
    await b.p.locator('[data-act=inspectSeal][data-id="18"]').tap();
    await b.click('train');
    await b.wait('#arena:not([hidden])');
    for (let i = 0; i < 32 && !(await b.p.locator('#wall.parry').count()); i++) await b.tick(1);
    await b.wait('#wall.parry');
    await b.snap('mobile-parry');
    await b.p.tap('#wall');
    await b.tick(2);
    assert.match(await b.p.textContent('#loot'), /Парирование/);
    await b.click('pause');
    await b.click('returnKit');
    await b.click('close');
    await b.click('account');
    await b.click('register');
    assert.ok(
      await b.p.evaluate(
        () => document.querySelector('#paper').scrollWidth <= document.querySelector('#paper').clientWidth,
      ),
    );
    await b.snap('signup');
    await b.click('close');
    await b.auth('login');
    const monthly = process.argv.includes('--monthly'),
      weekly = monthly || process.argv.includes('--weekly');
    if (weekly) {
      await b.click('shop');
      await b.wait('.offers');
      await b.click('limits');
      await b.p.selectOption('#limitsForm [name=autoDays]', monthly ? '30' : '7');
      await b.p.click('#limitsForm button[type=submit]');
      await b.wait('.offers');
      assert.match(await b.p.textContent('.ad-control'), monthly ? /30 дней/ : /7 дней/);
      await b.click('close');
    }
    assert.equal(await b.p.textContent('.fight span'), 'Продолжить');
    await b.p.waitForTimeout(3100);
    await b.snap('resume');
    // Training a locked hero must not replace the real cloud checkpoint.
    await b.click('heroes');
    await b.p.tap('[data-act=kitFilter][data-id="2"]');
    await b.p.tap('[data-act=inspect][data-id="115"]');
    await b.snap('heroes');
    await b.click('train');
    await b.wait('#arena:not([hidden])');
    await b.tick(8);
    await b.p.keyboard.press('Space');
    await b.tick(6);
    assert.ok(await b.p.locator('#hint').evaluate((n) => n.getBoundingClientRect().height < 60));
    await b.snap('training');
    await b.p.locator('#dawn').tap();
    await b.p.locator('#wall').tap();
    await b.tick(3);
    assert.equal(await b.p.locator('#wall').getAttribute('data-cells'), '0');
    assert.equal(await b.p.locator('#dawn').isDisabled(), true);
    await b.snap('mobile-wall');
    await b.click('pause');
    await b.click('returnKit');
    await b.click('close');
    assert.equal((await b.me()).checkpoint.steps, before.checkpoint.steps);
    assert.equal(await b.p.textContent('.fight span'), 'Продолжить');
    await b.start();
    assert.equal(await b.p.textContent('#hp'), await a.p.textContent('#hp'));
    assert.equal(await b.p.textContent('#subLevel'), await a.p.textContent('#subLevel'));
    await b.tick(310);
    await b.state('online');
    const win = await b.me();
    assert.equal(win.state.stars.length, 1);
    const stars = win.state.stars[0];
    assert.equal(await b.p.textContent('.rating'), '★'.repeat(stars) + '☆'.repeat(3 - stars));
    assert.equal(await b.p.getAttribute('.rating', 'aria-label'), 'Звёзды за бой · ' + stars + ' из 3');
    assert.equal(win.checkpoint, null);
    assert.ok(win.score > 0);
    assert.equal(win.victories, 1);
    assert.equal(win.adDue, false);
    await b.click('retry');
    await b.wait('#modal[hidden]');
    await b.tick(470);
    await b.wait('[data-act=advance]');
    await b.state('online');
    assert.equal(await b.p.locator('#nextAd').count(), 0);
    assert.equal((await (await b.p.request.get(root + '/api/shop')).json()).adStats.wins, 1);
    for (let i = 2; i <= 4; i++) {
      await b.click('advance');
      await b.wait('#modal[hidden]');
      // Alternate lanes and activate both skills using normal keyboard input.
      for (let j = 0; j < 16; j++) {
        const key = j % 2 ? 'ArrowRight' : 'ArrowLeft';
        await b.p.keyboard.down(key);
        await b.tick(18);
        await b.p.keyboard.press('e');
        await b.p.keyboard.press('Space');
        await b.tick(6);
        await b.p.keyboard.up(key);
      }
      await b.tick(100);
      await b.wait('[data-act=advance]');
      await b.state('online');
      assert.equal((await b.me()).adDue, i === 4);
    }
    await b.wait('#nextAd:not([hidden])');
    await b.snap('before-ad');
    const best = (await b.me()).score;
    await b.click('advance');
    await b.wait('[data-act=skipAd]');
    assert.equal((await a.me()).adDue, false);
    await b.snap('ad');
    if (weekly) {
      const otherTab = await (await a.p.request.get(root + '/api/shop')).json();
      assert.ok(otherTab.quietUntil > Date.now() + (monthly ? 30 : 7) * 86400000 - 30000);
      assert.match(await b.p.textContent('#paper'), /Реклама отключена до/);
      assert.equal(await b.p.locator('[data-act=bestBreak]').count(), 0);
      await b.snap(monthly ? 'auto-month' : 'auto-week');
      await b.click('skipAd');
    } else {
      const quiet = b.p.waitForResponse((response) => response.url().endsWith('/api/ad/quiet'));
      await b.click('bestBreak');
      const quietResult = await quiet;
      assert.equal(quietResult.status(), 200);
      assert.ok((await quietResult.json()).until > Date.now());
    }
    await b.wait('#arena:not([hidden])');
    await b.wait('#modal[hidden]');
    assert.match(await b.p.textContent('#titleLevel'), /Уровень 5/);
    await b.click('pause');
    await b.click('home');
    console.log('Dismissible sponsor card after fourth campaign win passed');
    await b.click('ranks');
    await b.click('board');
    await b.wait('.leader.mine');
    assert.equal(await b.p.textContent('.mine b'), '1');
    assert.match(await b.p.textContent('.mine'), /Северный/);
    await b.snap('board');
    await b.click('close');
    console.log('Cross-device continuation, server reward and rank passed');
    await a.click('account');
    await a.click('sync');
    await a.wait('#paper:not([aria-busy])');
    await a.snap('account');
    await a.click('close');
    assert.match(await a.p.textContent('#stageName'), /Уровень 5 /);
    await a.click('forge');
    await a.click('buy');
    await a.state('online');
    await a.click('close');
    assert.equal((await b.me()).state.levels[0], 1);
    // Stale client's setting requires an explicit merge. The purchase must survive.
    await b.click('sound');
    await b.state('error');
    await b.click('account');
    await b.click('retryMerge');
    await b.state('online');
    await b.wait('#modal[hidden]');
    assert.equal((await b.me()).state.levels[0], 1);
    assert.equal((await b.me()).state.muted, true);
    await b.p.context().setOffline(true);
    await b.click('sound');
    await b.state('error');
    await b.p.context().setOffline(false);
    await b.state('online');
    assert.equal((await b.me()).state.muted, false);
    console.log('Concurrent edit and offline retry passed');
    await b.p.reload();
    await b.p.waitForLoadState('networkidle');
    await b.state('online');
    assert.match(await b.p.textContent('#stageName'), /Уровень 5 /);
    await b.click('shop');
    await b.wait('.offers');
    assert.match(await b.p.textContent('.ad-control'), /отключена/);
    await b.snap('shop');
    await b.p.locator('.journey [data-act=order]').evaluate((n) => n.click());
    await b.wait('#purchase');
    assert.match(await b.p.textContent('#modalTitle'), /Дальний поход/);
    await b.snap('journey');
    await b.click('shop');
    await b.wait('.offers');
    await b.p.locator('.guild [data-act=order]').evaluate((n) => n.click());
    await b.wait('#purchase');
    assert.match(await b.p.textContent('#modalTitle'), /Союз стражей/);
    await b.snap('guild');
    await b.click('shop');
    await b.wait('.offers');
    await b.click('banners');
    await b.p.locator('[data-act=inspectBanner][data-id="2"]').tap();
    assert.equal(await b.p.locator('[data-act=setBanner]').count(), 0);
    await b.snap('flags');
    await b.click('train');
    await b.wait('#arena:not([hidden])');
    await b.tick(20);
    await b.snap('style-trial');
    await b.click('pause');
    await b.click('returnKit');
    assert.equal((await a.me()).state.banner, 0);
    await b.click('shop');
    await b.wait('.offers');
    await b.click('hearts');
    await b.p.locator('[data-act=inspectHeart][data-id="3"]').tap();
    assert.equal(await b.p.locator('[data-act=heart]').count(), 0);
    await b.snap('heart-trial');
    await b.click('train');
    await b.wait('#arena:not([hidden])');
    await b.tick(5);
    await b.snap('crystal');
    await b.p.keyboard.down('ArrowRight');
    await b.tick(3);
    await b.p.keyboard.up('ArrowRight');
    assert.match(await b.p.textContent('#loot'), /Тень/);
    await b.click('pause');
    await b.click('returnKit');
    assert.equal((await a.me()).state.heart, 0);
    await b.click('shop');
    await b.wait('.offers');
    for (const id of [1, 2, 0, 3, 6, 7]) {
      if (id === 0 || id === 3) {
        const discount = await b.p.locator('.offers [data-act="order"][data-id="' + id + '"]').textContent();
        assert.match(discount, id === 0 ? /40 ₽/ : /70 ₽/);
        if (id === 0) {
          await b.p.waitForTimeout(3100);
          await b.snap('discount');
        }
      }
      await b.p.locator('.offers [data-act="order"][data-id="' + id + '"]').evaluate((n) => n.click());
      if (id === 3) {
        assert.match(await b.p.textContent('.discount'), /70 ₽/);
        await b.p.waitForTimeout(3100);
        await b.snap('upgrade');
      }
      await b.p.locator('#purchase').evaluate((n) => n.requestSubmit());
      await b.wait('.offers');
      await b.wait('#paper:not([aria-busy])');
    }
    assert.deepEqual((await a.me()).rights, ['ads', 'arms', 'banners', 'hearts', 'heroes', 'map']);
    await b.click('banners');
    await b.p.locator('[data-act=inspectBanner][data-id="3"]').tap();
    await b.click('setBanner');
    await b.state('online');
    assert.equal((await a.me()).state.banner, 3);
    await b.click('heroes');
    await b.p.tap('[data-act=kitFilter][data-id="2"]');
    await b.p.tap('[data-act=inspect][data-id="115"]');
    b.p.once('dialog', (d) => d.accept());
    await b.click('equip');
    await b.state('online');
    await b.click('weapons');
    await b.click('seals');
    await b.p.locator('[data-act=inspectSeal][data-id="54"]').evaluate((n) => n.click());
    await b.click('engraving');
    await b.state('online');
    await b.click('hearts');
    await b.p.locator('[data-act=inspectHeart][data-id="4"]').tap();
    await b.snap('hearts');
    await b.click('heart');
    await b.state('online');
    const equipped = (await a.me()).state;
    assert.equal(equipped.heart, 4);
    assert.equal(equipped.hero, 115);
    assert.equal(equipped.engraving, 54);
    await b.click('rankedKit');
    await b.state('online');
    assert.equal((await a.me()).state.banner, 3);
    assert.equal((await a.me()).state.hero, 0);
    assert.equal((await a.me()).state.heart, 0);
    assert.equal((await a.me()).state.engraving, 0);
    console.log('Early hero and engraving sync, return to ranked equipment passed');
    await b.click('map');
    await b.p.selectOption('#regionJump', '121');
    await b.p.locator('[data-act=pickLevel][data-id="12200"]').evaluate((n) => n.click());
    await b.p.waitForTimeout(2800);
    await b.snap('expedition');
    await b.start();
    await b.tick(8);
    await b.click('pause');
    await b.state('online');
    const trial = await b.me();
    assert.equal(trial.checkpoint.n, 12200);
    assert.equal(trial.state.next, 5);
    assert.equal(trial.score, best);
    await b.click('home');
    console.log('All demo purchases, cross-device ownership and level 12200 expedition passed');
    await b.click('account');
    await b.click('logout');
    await b.state('guest');
    await b.wait('#modal[hidden]');
    assert.match(await b.p.textContent('#stageName'), /Уровень 1 /);
    assert.equal(await b.me(), null);
    assert.equal((await a.me()).id, before.id);
    console.log('Reload, logout and guest isolation passed');
    await a.click('account');
    await a.click('security');
    await a.click('delete');
    await a.p.fill('#manage [name=confirm]', name);
    await a.p.fill('#manage [name=password]', password);
    await a.p.locator('#manage').evaluate((f) => f.requestSubmit());
    await a.state('guest');
    assert.equal(await a.me(), null);
    assert.deepEqual(errors, []);
    console.log('Account removal passed');
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
