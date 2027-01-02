'use strict';
// Local mobile, tablet and desktop layout audit. The server, profiles and demo shop live in memory.
// Set SCREENSHOTS to save screenshots for each viewport.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright');
const { createServer } = require('../server');
const World = require('../src/world');

function layout(insets) {
  const issues = new Set();
  const paper = document.querySelector('#paper');
  const root = paper.parentElement.hidden
    ? document.querySelector('#home:not([hidden]), #arena:not([hidden])')
    : paper;
  const measure = (el) => {
    // A scrollable collection clips rows outside its own window, including rows
    // whose unscrolled coordinates would put them behind the action buttons.
    if (el.parentElement.matches('.collection, .mapgrid')) {
      const row = el.getBoundingClientRect();
      const clip = el.parentElement.getBoundingClientRect();
      return {
        top: Math.max(row.top, clip.top),
        bottom: Math.min(row.bottom, clip.bottom),
        left: row.left,
        right: row.right,
        height: row.height,
      };
    }
    if (el.id !== 'modalTitle') return el.getBoundingClientRect();
    const title = document.createRange();
    title.selectNodeContents(el);
    return title.getBoundingClientRect();
  };
  const measured = new Map();
  const bounds = (el) => {
    if (!measured.has(el)) measured.set(el, measure(el));
    return measured.get(el);
  };
  const visible = (el) => el.getClientRects().length && el.offsetWidth && el.offsetHeight;
  const name = (el) => el.id || el.dataset.act || el.className || el.tagName;
  const label = (el) => name(el) + ' ' + el.textContent.trim().slice(0, 20);
  const items = (selector) => [...root.querySelectorAll(selector)].filter(visible);
  const overlap = (a, b) =>
    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const box = bounds(root);
  const outside = (rect) =>
    rect.left < insets.left - 1 ||
    rect.top < insets.top - 1 ||
    rect.right > innerWidth - insets.right + 1 ||
    rect.bottom > innerHeight - insets.bottom + 1;
  if (root === paper && outside(box)) issues.add(name(root) + ' leaves safe area');
  for (const list of items('.collection, .mapgrid')) {
    if (list.scrollWidth > list.clientWidth + 1) issues.add(name(list) + ' horizontal scroll');
  }
  if (box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > innerHeight + 1)
    issues.add(name(root) + ' leaves viewport');
  if (root.scrollWidth > root.clientWidth + 1)
    issues.add(name(root) + ' horizontal scroll by ' + (root.scrollWidth - root.clientWidth));
  const controls = items('button, input, select, summary, a[href]');
  const minTarget = matchMedia('(pointer: coarse)').matches ? 44 : 32;
  const allInView =
    root !== paper || paper.matches('[data-screen=pause], [data-screen=results], [data-screen=training]');
  const check = (el) => {
    const rect = bounds(el);
    if (rect.left < box.left - 1 || rect.right > box.right + 1) issues.add(label(el) + ' leaves panel');
    // Circular spells place the caption outside their rim. Audit captions separately.
    if (!el.matches('#cast, #wall, #dawn') && el.scrollWidth > el.clientWidth + 2 && el.tagName === 'BUTTON')
      issues.add(label(el) + ' content too wide');
    // A wrapping checkbox label is also tappable. Measure the resting target,
    // as :active can temporarily shrink a button during touch feedback.
    const hit = el.matches('input[type="checkbox"]') ? el.closest('label') || el : el;
    if (!el.disabled && (hit.offsetHeight < minTarget || hit.offsetWidth < minTarget))
      issues.add(name(el) + ' target ' + hit.offsetWidth + '×' + hit.offsetHeight + ' below ' + minTarget);
    if (allInView) {
      if (root === paper && outside(rect)) issues.add(label(el) + ' leaves safe area');
      const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      if (!el.contains(target)) issues.add(label(el) + ' unreachable');
    }
  };
  controls.forEach(check);
  for (const row of items('.volume')) {
    // The label is a bare text node. A split word still fits its container
    // and would pass a simple horizontal overflow check.
    const range = document.createRange();
    range.selectNodeContents(row.firstChild);
    const text = range.getBoundingClientRect();
    const slider = bounds(row.querySelector('input'));
    const output = bounds(row.querySelector('output'));
    if (
      text.height > parseFloat(getComputedStyle(row).fontSize) * 1.6 ||
      overlap(text, slider) ||
      overlap(text, output) ||
      overlap(slider, output) ||
      slider.width < 80
    )
      issues.add('mixer label or slider clipped: ' + row.firstChild.textContent);
  }
  const display =
    root === paper
      ? '#modalTitle'
      : '#coins,#stars,#battleInfo,#vitals,#bossHp,#streak,#maneuver,#hint,#loot,#squad,#cast small,#wall small,#dawn small';
  const siblings = controls.concat(items(display));
  if (root !== paper) {
    for (const el of siblings) if (outside(bounds(el))) issues.add(name(el) + ' leaves safe area');
  }
  // Clip scrolled rows below the pinned header, just as for collections.
  // Keep the title text and the close button in the overlap and hit tests.
  const heading = root.querySelector('#modalTitle');
  if (heading && paper.scrollTop && getComputedStyle(heading).position === 'sticky') {
    const bottom = heading.getBoundingClientRect().bottom;
    for (const el of controls) {
      if (el.matches('.close')) continue;
      const rect = bounds(el);
      if (rect.top < bottom)
        measured.set(el, { left: rect.left, right: rect.right, top: bottom, bottom: rect.bottom });
    }
  }
  const close = root.querySelector('.close');
  if (close && matchMedia('(pointer: coarse)').matches) {
    const r = bounds(close);
    if (outside(r) || !close.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)))
      issues.add('close unreachable');
  }
  for (const [i, a] of siblings.entries()) {
    for (const b of siblings.slice(i + 1)) {
      if (!a.contains(b) && !b.contains(a) && overlap(bounds(a), bounds(b)))
        issues.add(name(a) + ' overlaps ' + name(b));
    }
  }
  for (const el of items('.collection button, .offer, .bundle, .lineitem, .leader, .heart-list button')) {
    const children = [...el.children].filter(visible);
    for (const [i, a] of children.entries()) {
      if (children.slice(i + 1).some((b) => overlap(bounds(a), bounds(b))))
        issues.add(name(el) + ' overlapping children');
    }
  }
  return [...issues];
}

// Emulated browser insets in CSS pixels. Include both asymmetric system
// navigation and displays with a centered cutout in portrait.
const safeAreas = {
  '360x500': { top: 26, bottom: 20 },
  '360x640': { top: 24, bottom: 24 },
  '375x812': { top: 44, bottom: 34 },
  '412x915': { top: 36, bottom: 24 },
  '640x360': { left: 24, right: 48, bottom: 16 },
  '740x360': { left: 24, right: 24, bottom: 16 },
  '720x720': { top: 24, bottom: 16 },
  '844x264': { left: 47, right: 47, bottom: 21 },
  '844x320': { left: 47, right: 47, bottom: 21 },
  '812x375': { left: 44, right: 44, bottom: 21 },
  '896x414': { left: 44, right: 44, bottom: 21 },
  '800x600': { left: 16, right: 16, bottom: 20 },
  '820x1180': { top: 24, bottom: 20 },
  '960x600': { left: 32, right: 16, bottom: 24 },
  '1180x820': { top: 24, bottom: 20 },
};

async function audit(browser, origin, width, height, errors) {
  const label = width + 'x' + height;
  const touch = width <= 1024 || Boolean(safeAreas[label]);
  const press = (locator) => (touch ? locator.tap() : locator.click());
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(15000);
  const insets = { left: 0, right: 0, top: 0, bottom: 0 };
  const checkText = ['320x568', '360x640', '812x375', '768x1024'].includes(label);
  const checkSwipe = label === '640x240';
  const session =
    checkText || checkSwipe || safeAreas[label] ? await page.context().newCDPSession(page) : null;
  if (safeAreas[label]) {
    Object.assign(insets, safeAreas[label]);
    await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
  }
  page.on('pageerror', (err) => errors.push(label + ' ' + err.message));
  // Step the deterministic game clock without advancing while inspecting each screen.
  await page.addInitScript(() => {
    let now = 0;
    let pending;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) => {
      if (fn.name !== 'loop') return raf(fn);
      pending = fn;
    };
    window.step = (n) => {
      now = Math.max(now, performance.now());
      while (n-- && pending) {
        const tick = pending;
        pending = null;
        tick((now += 83.334));
      }
    };
  });
  const click = async (act, id) => {
    const target = (await page.isVisible('#paper')) ? '#paper' : '#game';
    const selector =
      target + ' [data-act="' + act + '"]' + (id === undefined ? '' : '[data-id="' + id + '"]') + ':visible';
    await press(page.locator(selector).first());
  };
  const wait = (selector) => page.waitForSelector(selector, { state: 'attached' });
  const inView = async (selector) => {
    const reachable = await page.locator(selector).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    assert.ok(reachable, label + ' ' + selector + ' out of view');
  };
  const settle = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const turn = async (w, h) => {
    await page.setViewportSize({ width: w, height: h });
    await settle();
  };
  const tick = (n) => page.evaluate((n) => window.step(n), n);
  // Browser chrome can change height and safe insets while a screen is open.
  // Exercise that case without resetting the current battle or save.
  async function checkInsets(name, sizes) {
    if (label !== '360x640') return;
    for (const [w, h, side, top, bottom] of sizes) {
      const safe = { left: side, right: side, top, bottom };
      await page.setViewportSize({ width: w, height: h });
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets: safe });
      const issues = await page.evaluate(layout, safe);
      if (issues.length) errors.push(w + 'x' + h + ' ' + name + ' ' + issues.join(', '));
      if (name === 'late-menu') {
        await press(page.locator('#stageName'));
        await wait('#regionJump');
        await click('close');
      }
    }
    await page.setViewportSize({ width, height });
    await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
  }
  let count = 0,
    combatLayouts = 0;
  const capture = async (name) => {
    count++;
    await page.evaluate(() => document.fonts.ready);
    const issues = await page.evaluate(layout, insets);
    if (issues.length) errors.push(label + ' ' + name + ' ' + issues.slice(0, 9).join(', '));
    if ((await page.isVisible('#arena')) && !(await page.isVisible('#modal'))) {
      const field = page.locator('#arena');
      const original = await field.getAttribute('class');
      for (const [left, large] of [
        [true, false],
        [true, true],
        [false, true],
      ]) {
        await field.evaluate(
          (el, [left, large]) => {
            el.classList.toggle('left-hand', left);
            el.classList.toggle('large-buttons', large);
          },
          [left, large],
        );
        const gaps = await page.evaluate(layout, insets);
        const cast = await page.locator('#cast').boundingBox();
        if (!cast || cast.x < width / 2 !== left) gaps.push('wrong thumb side');
        if (gaps.length)
          errors.push([label, name, left ? 'left' : 'right', large ? 'large' : 'normal', ...gaps].join(' '));
        if (process.env.SCREENSHOTS && left && large && ['boss', 'airship', 'late-battle'].includes(name)) {
          await page.screenshot({
            path: path.join(process.env.SCREENSHOTS, label, name + '-left-large.jpg'),
            quality: 90,
          });
        }
        combatLayouts++;
      }
      await field.evaluate((el, cls) => {
        el.className = cls || '';
      }, original);
    }
    if (process.env.SCREENSHOTS && name !== 'recovery') {
      await page.screenshot({ path: path.join(process.env.SCREENSHOTS, label, name + '.jpg'), quality: 90 });
    }
  };
  // Test in-place rotation, keeping the open screen and any scroll position.
  async function rotate(name) {
    if (width !== 320 || height !== 480) return;
    await page.setViewportSize({ width: height, height: width });
    const rotated = await page.evaluate(layout, insets);
    if (rotated.length) errors.push(label + ' ' + name + ' rotated ' + rotated.join(', '));
    await page.setViewportSize({ width, height });
    const restored = await page.evaluate(layout, insets);
    if (restored.length) errors.push(label + ' ' + name + ' restored ' + restored.join(', '));
  }
  async function view(act, name = act, ready, id) {
    await click(act, id);
    if (ready) await wait(ready);
    await capture(name);
  }
  const shop = async () => {
    await click('shop');
    await wait('.offers');
  };
  try {
    await page.goto(origin);
    await wait('#profile:not([hidden])');
    await capture('home');
    assert.equal(await page.locator('.fight').evaluate((el) => getComputedStyle(el).animationName), 'none');
    // Disabling transitions alone still permits a jump on hover or press.
    if (!touch) {
      const link = page.locator('#links button').first();
      await link.hover();
      await page.mouse.down();
      const transforms = await link.evaluate((button) => [
        button.matches(':active'),
        getComputedStyle(button).transform,
        getComputedStyle(button.querySelector('.sprite')).transform,
      ]);
      await page.mouse.move(1, 1);
      await page.mouse.up();
      assert.deepEqual(transforms, [true, 'none', 'none'], label + ' motion on reduced-motion press');
    }
    for (const act of ['settings', 'guide', 'bestiary', 'ranks', 'map', 'heroes', 'weapons', 'forge', 'account']) {
      await view(act);
      if (act === 'bestiary') {
        await page.fill('#huntQuery', '12600');
        await capture('last-boss');
        await page.fill('#huntQuery', '');
        await page.selectOption('#huntFilter', 'champion');
        await capture('champions');
      }
      if (act === 'guide') {
        const parts = page.locator('.lessons summary');
        assert.equal(await parts.count(), 7);
        for (let i = 0; i < 7; i++) {
          await press(parts.nth(i));
          assert.equal(await page.locator('.lessons details[open]').count(), 1);
          await capture('guide-' + i);
        }
      }
      if (touch && ['guide', 'heroes', 'settings', 'bestiary'].includes(act)) {
        await page.locator('#paper').evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        await inView('#paper .close');
        await rotate(act);
        await page.locator('#paper').evaluate((el) => {
          el.scrollTop = 0;
        });
      }
      if (act === 'settings') {
        assert.equal(
          await page.textContent('#paper .version'),
          'Версия ' + require('../package.json').version,
        );
        await press(page.locator('[data-key="shake"]'));
        await capture('settings-no-shake');
        if (checkText) {
          await session.send('Page.setFontSizes', { fontSizes: { standard: 22 } });
          const ambient = page.locator('[data-volume=ambient]');
          await ambient.evaluate((el) => el.scrollIntoView({ block: 'center' }));
          await inView('[data-volume=ambient]');
          const size = await ambient.evaluate((el) => parseFloat(getComputedStyle(el.parentElement).fontSize));
          assert.ok(size >= 20, label + ' ignored the browser font setting');
          const volume = await ambient.inputValue();
          await ambient.tap();
          assert.notEqual(await ambient.inputValue(), volume, label + ' slider did not respond');
          await capture('settings-large');
          await session.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
        }
      }
      if (act === 'map') {
        await page
          .locator('#regionJump')
          .selectOption({ index: (await page.locator('#regionJump option').count()) - 1 });
        await capture('last-map');
        await view('front', 'current-map');
        await inView('#paper [data-act="start"]');
        await view('pickLevel', 'selected-level', null, 1);
        await inView('#paper [data-act="start"]');
        if (checkText || checkSwipe) await inView('.mapgrid [aria-current="true"]');
        if (checkSwipe) {
          // A short landscape phone has two scroll axes running side by side.
          // Swipe up in the grid, then down on the right to reveal chapter navigation.
          const grid = await page.locator('.mapgrid').boundingBox();
          const swipe = async (x, y, distance) => {
            const touch = (type, dy) =>
              session.send('Input.dispatchTouchEvent', {
                type,
                touchPoints: type === 'touchEnd' ? [] : [{ x, y: y + dy }],
              });
            await touch('touchStart', 0);
            for (let i = 1; i <= 5; i++) await touch('touchMove', (distance * i) / 5);
            await touch('touchEnd', 0);
          };
          await swipe(grid.x + grid.width / 2, grid.y + grid.height - 15, -90);
          await page.waitForFunction(() => document.querySelector('.mapgrid').scrollTop > 30);
          await swipe(width * 0.75, grid.y + 10, 112);
          await page.waitForFunction(() => document.querySelector('#paper').scrollTop < 50);
          await inView('[data-act=nextChapter]');
          await click('nextChapter');
          assert.equal(await page.inputValue('#regionJump'), '1');
          await click('prev');
          assert.equal(await page.inputValue('#regionJump'), '0');
        }
      }
      if (act === 'ranks') {
        await press(page.locator('#paper summary'));
        await capture('scoring');
        await view('board', 'leaderboard', '.sort .selected');
      }
      if (act === 'forge') await view('treasury');
      if (checkText && act === 'weapons') {
        const list = page.locator('#paper .collection.weapons');
        const columns = () =>
          list.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
        const original = await columns();
        await session.send('Page.setFontSizes', { fontSizes: { standard: 22 } });
        const enlarged = await columns();
        assert.ok(enlarged >= 2 && enlarged <= original, label + ' unexpected column count ' + enlarged);
        const last = list.locator('button').last();
        await last.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await inView('#paper .collection.weapons button:last-child');
        const size = await last.locator('b').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
        assert.ok(size >= 17, label + ' equipment name ignored the browser font setting');
        await capture('weapons-large');
        await session.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
      }
      if (act === 'heroes' || act === 'weapons') {
        await press(page.locator('.collection button').last());
        await capture(act + '-last');
        await click('kitBack');
        await inView('.collection .chosen');
        await view('kitFilter', act + '-available', null, 1);
        await view('kitFilter', act + '-new', null, 2);
        await press(page.locator('.collection button').last());
        await capture(act + '-info');
        await inView('#effectTier');
        await page.locator('#effectTier').selectOption({ index: 3 });
        await inView('.kit-back');
        await view('kitBack', act + '-back');
        await inView('.collection .chosen');
      }
      await click('close');
    }
    for (const act of ['runes', 'hearts', 'seals']) {
      await click('weapons');
      await view(act);
      if (act === 'runes') await view('inspectRune', 'rune-info', null, 2);
      if (act === 'hearts') await view('inspectHeart', 'heart-info', null, 4);
      if (act === 'seals') {
        await view('inspectSeal', 'seal-info', null, 55);
        await click('train');
        await wait('#arena:not([hidden])');
        await tick(26);
        await wait('#air:not([hidden])');
        await capture('airship');
        await press(page.locator('#air'));
        await tick(2);
        await wait('#air[hidden]');
        await capture('airshot');
        await view('pause', 'training-pause');
        await view('settings', 'training-settings', '#quality');
        await click('close');
        await wait('#paper[data-screen="pause"]');
        await click('resume');
        await tick(415);
        await wait('[data-act=returnKit]');
        await capture('training-end');
        await click('returnKit');
      }
      await click('close');
    }
    for (const [id, name] of [
      [15, 'boss'],
      [31, 'tide'],
      [37, 'drum'],
    ]) {
      await click('weapons');
      await click('seals');
      await click('inspectSeal', id);
      await click('train');
      await wait('#arena:not([hidden])');
      await tick(12);
      if (id === 15) await wait('#bossHp:not([hidden])');
      else {
        const shown = await page.evaluate(() => {
          for (let i = 0; i < 80 && document.getElementById('tide').hidden; i++) window.step(1);
          return !document.getElementById('tide').hidden;
        });
        assert.ok(shown, name + ' drill did not start');
      }
      await capture(name);
      if (id === 15) await checkInsets(name, [[640, 270, 24, 16, 21], [768, 460, 24, 16, 24]]);
      if (id !== 15) {
        await press(page.locator('#tide'));
        await tick(2);
        await wait('#tide[hidden]');
      }
      await click('pause');
      await click('home');
    }
    await shop();
    await capture('shop');
    if (checkText) {
      const rules = page.locator('.ad-rules summary');
      await inView('[data-act=quietToday]');
      await inView('.ad-control > small:first-of-type');
      await session.send('Page.setFontSizes', { fontSizes: { standard: 22 } });
      await press(rules);
      const terms = page.locator('.ad-rules[open] small');
      assert.ok(await terms.isVisible(), label + ' missing ad rules');
      assert.ok(await terms.evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 19));
      await capture('ad-rules-large');
      await press(rules);
      assert.ok(await terms.isHidden(), label + ' ad rules stayed open');
      const offer = page.locator('.offers .offer').first();
      await offer.evaluate((el) => el.scrollIntoView({ block: 'start' }));
      const progress = offer.locator('.earning small').first();
      assert.ok(await progress.evaluate((el) => parseFloat(getComputedStyle(el).fontSize) >= 17));
      await capture('shop-large');
      await session.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
    }
    await view('banners');
    await view('inspectBanner', 'banner-choice', null, 1);
    await shop();
    await view('perks');
    await view('previewAd');
    await click('skipAd');
    await click('close');
    await click('start');
    await wait('#arena:not([hidden])');
    await click('begin');
    await tick(22);
    await capture('battle');
    await rotate('battle');
    if (height <= 270) {
      // A call or an app switch can interrupt the first few seconds of battle.
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await wait('#paper[data-screen="pause"]');
      const checkpoint = await page.evaluate(() => localStorage.getItem('dawn.guards.save.v1.run'));
      assert.ok(checkpoint && JSON.parse(checkpoint).steps > 0, label + ' missing checkpoint after blur');
      await inView('#paper [data-act="home"]');
      await capture('interrupted');
      await click('resume');
      await wait('#modal[hidden]');
      await tick(3);
    }
    await view('pause');
    await rotate('pause');
    await view('guide', 'battle-guide');
    await click('close');
    await inView('[data-act=resume]');
    await view('settings', 'battle-settings');
    await click('close');
    await click('resume');
    await tick(480);
    await wait('[data-act=advance]');
    await capture('results');
    await rotate('results');
    await click('home');
    await click('account');
    // Simulate large text in form controls without scaling the viewport.
    const zoom = touch && (width <= 360 || height <= 360)
      ? await page.addStyleTag({
          content: `#paper[data-screen="auth"] :is(button, input, p, label) { font-size: 20px !important; }
                    #paper[data-screen="auth"] h2 { font-size: 28px !important; }`,
        })
      : null;
    for (const mode of ['login', 'recover', 'login', 'register']) {
      await click(mode);
      await inView('#auth[data-mode="' + mode + '"] input[name="name"]:focus');
      await capture(mode);
      if (zoom) {
        const fields = page.locator('#auth input:not([type=checkbox])');
        for (let i = 1; i < (await fields.count()); i++) {
          await page.keyboard.press('Tab');
          await inView('#auth input:focus');
        }
      }
    }
    await zoom?.evaluate((el) => el.remove());
    // A long handle should truncate without pushing counters or settings offscreen.
    const nickname = ('СтражСеверныхВрат' + label).slice(-20);
    await page.fill('#auth [name="name"]', nickname);
    await page.fill('#auth [name="password"]', randomUUID());
    await page.locator('#auth').evaluate((form) => form.requestSubmit());
    await wait('#recoveryCode');
    await capture('recovery');
    await click('close');
    await capture('signed-in');
    await view('account', 'profile');
    await view('security');
    await view('delete', 'delete-confirm');
    await click('close');
    await shop();
    await view('limits', 'limits', '#limitsForm');
    await shop();
    await view('order', 'purchase', '#purchase', 1);
    await page.locator('#purchase').evaluate((form) => form.requestSubmit());
    await wait('.offers');
    await wait('#paper:not([aria-busy])');
    const demo = page.locator('#toast').filter({ hasText: 'Демонстрация завершена' });
    assert.ok(await demo.isVisible(), label + ' missing demo confirmation');
    await capture('shop-after-demo');
    await view('orders', 'orders', '#invoiceSearch');
    await wait('#paper:not([aria-busy])');
    await view('orderFilter', 'filtered-orders', '.order-filters [aria-pressed=true][data-id="1"]', 1);
    await wait('#paper:not([aria-busy])');
    await click('close');
    await click('start');
    await wait('#arena:not([hidden])');
    await click('begin');
    assert.ok(await demo.isHidden(), label + ' shop confirmation covered the battlefield');
    await tick(24);
    await view('pause', 'profile-pause', '#syncStatus');
    await click('home');
    await click('account');
    await click('logout');
    await wait('#profile[data-state=guest]');
    // Seed only this isolated guest. Wide counters and the last roster row
    // are otherwise absent from all first-battle and registration screens.
    const late = World.fresh();
    late.stars = Array(World.limit - 1).fill(3);
    late.hero = World.heroes.length - 1;
    late.weapon = World.weapons.length - 1;
    late.levels = World.upgrades.map((u) => u[3]);
    late.gold = 12345678;
    late.heart = 4;
    late.rune = World.runes.length - 1;
    late.relic = 82;
    late.engraving = World.engravings.length - 1;
    await page.evaluate((save) => localStorage.setItem('dawn.guards.save.v1', JSON.stringify(save)), late);
    await page.reload();
    await wait('#profile:not([hidden])');
    await capture('late-menu');
    await checkInsets('late-menu', [
      [375, 500, 0, 44, 34],
      [340, 510, 0, 32, 28],
      [568, 272, 18, 0, 18],
      [640, 260, 32, 0, 21],
    ]);
    for (const act of ['heroes', 'weapons']) {
      await view(act, 'late-' + act);
      assert.ok(
        await page.locator('.collection .chosen').evaluate((el) => {
          const card = el.getBoundingClientRect();
          const list = el.parentElement.getBoundingClientRect();
          return card.top >= list.top && card.bottom <= list.bottom;
        }),
        label + ' ' + act + ' selected card not in list viewport',
      );
      if (label === '360x640') {
        // A rotated grid can clamp its old scrollTop to the last row.
        // Keep the actual browsed row, including before a card is tapped.
        const id = '.collection [data-id="83"]';
        await page.locator(id).evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await settle();
        await turn(height, width);
        await inView(id);
        await turn(width, height);
        await inView(id);
        await press(page.locator(id));
        await turn(height, width);
        await inView('.kit-back');
        await inView('#effectTier');
        await click('kitBack');
        await turn(width, height);
        await inView(id + '.chosen');
        for (const standard of [22, 16]) {
          await session.send('Page.setFontSizes', { fontSizes: { standard } });
          await settle();
          await inView(id + '.chosen');
        }
      }
      await click('close');
    }
    if (label === '360x640') {
      await click('forge');
      await click('treasury');
      await inView('.treasures .chosen[data-id="82"]');
      await inView('#paper [data-act="forge"]');
      const list = await page.locator('.treasures').elementHandle();
      for (const equipped of [true, false]) {
        await click('relic', 83);
        assert.ok(await list.evaluate((grid) => grid.isConnected), 'replaced the relic grid');
        assert.equal(await page.locator('.treasures .chosen').count(), Number(equipped));
        const relic = '.treasures [data-id="83"]';
        assert.equal(await page.getAttribute(relic, 'aria-pressed'), String(equipped));
        await turn(height, width);
        await inView(relic);
        await turn(width, height);
        await inView(relic);
      }
      await click('forge');
      await click('close');
      for (const [book, act, active, preview] of [
        ['seals', 'inspectSeal', 56, 47],
        ['runes', 'inspectRune', 6, 5],
      ]) {
        await click('weapons');
        await click(book);
        const card = '.runes .chosen[aria-pressed="true"]';
        await inView(card);
        assert.equal(await page.getAttribute(card, 'data-id'), String(active));
        const grid = await page.locator('.runes').elementHandle();
        await click(act, preview);
        assert.ok(await grid.evaluate((el) => el.isConnected), 'replaced the ' + book + ' grid');
        await turn(height, width);
        await inView('.kit-back');
        await inView('.details [data-act="train"]');
        await click('kitBack');
        await inView(card);
        await turn(width, height);
        await inView(card);
        assert.equal(await page.getAttribute(card, 'data-id'), String(preview));
        await click('close');
      }
    }
    await view('map', 'late-map');
    const shortWindow = !touch && width >= 460 && height <= 550 && width > height;
    if (checkText || checkSwipe || shortWindow) {
      const current = '.mapgrid [aria-current="true"]';
      await inView(current);
      assert.equal(await page.getAttribute(current, 'data-id'), String(World.limit));
      const grid = page.locator('.mapgrid');
      assert.equal(await grid.evaluate((el) => getComputedStyle(el).overflowY), 'auto', label);
      const top = await grid.evaluate((el) => el.scrollTop);
      await click('pickLevel', World.limit - 1);
      assert.equal(await page.getAttribute(current, 'data-id'), String(World.limit - 1));
      assert.equal(await grid.evaluate((el) => el.scrollTop), top, label + ' lost map position');
      await inView(current);
      if (label === '768x1024') {
        // A 10-column grid can fit the whole chapter in portrait only.
        const turn = async (width, height) => {
          await page.setViewportSize({ width, height });
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          await inView(current);
        };
        await turn(height, width);
        await turn(width, height);
      }
      if (checkText) {
        await session.send('Page.setFontSizes', { fontSizes: { standard: 22 } });
        await click('front');
        await inView(current);
        await inView('#paper [data-act=start]');
        await capture('late-map-large');
        await session.send('Page.setFontSizes', { fontSizes: { standard: 16 } });
      } else await click('front');
    }
    await click('close');
    await click('start');
    await wait('#arena:not([hidden])');
    await click('begin');
    await tick(32);
    assert.equal(await page.textContent('#titleLevel'), 'Уровень ' + World.limit);
    if (label === '360x640') {
      const field = page.locator('#arena');
      await field.evaluate((el) => el.classList.add('left-hand', 'large-buttons'));
      await checkInsets('large-tide', [
        [375, 500, 0, 44, 34],
        [400, 400, 0, 0, 0],
        [360, 427, 0, 24, 16],
        [640, 240, 47, 0, 21],
      ]);
      const short = [[340, 400, 0, 44, 34], [375, 375, 0, 0, 0], [280, 370, 0, 0, 0]];
      await checkInsets('large-tide-left', short);
      await field.evaluate((el) => el.classList.remove('left-hand'));
      await checkInsets('large-tide-right', short);
      await field.evaluate((el) => el.classList.remove('left-hand', 'large-buttons'));
    }
    await capture('late-battle');
    // A floating window or a foldable can be landscape without reaching a
    // 6:5 aspect ratio. Keep Wall reachable while Tide is in front of it.
    if (label === '320x480') {
      const field = page.locator('#arena');
      const original = await field.getAttribute('class');
      for (const [width, height] of [[320, 416], [414, 375], [640, 580], [678, 560]]) {
        await page.setViewportSize({ width, height });
        for (const left of [false, true]) {
          await field.evaluate((el, left) => {
            el.classList.toggle('left-hand', left);
            el.classList.toggle('large-buttons', left);
          }, left);
          assert.deepEqual(await page.evaluate(layout, insets), [], 'Foldable ' + width + '×' + height);
          await inView('#wall');
          await inView('#tide');
        }
      }
      await field.evaluate((el, cls) => { el.className = cls || ''; }, original);
      await page.setViewportSize({ width, height });
    }
    await tick(55);
    await capture('late-squad');
    await view('pause', 'late-pause');
    console.log(label, count, 'screens +', combatLayouts, 'alternate layouts');
  } finally {
    await page.close();
  }
}

async function main() {
  const errors = [];
  const server = createServer({ file: ':memory:', origin: '', env: { DAWN_PAY_MODE: 'demo' } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    });
    const displays = [
      // CSS viewport with both browser toolbars visible.
      [640, 240],
      [844, 264],
      [360, 500],
      [480, 320],
      [653, 280],
      [844, 320],
      [720, 720],
      [280, 653],
      [320, 480],
      [667, 320],
      [740, 360],
      [320, 568],
      [375, 812],
      [812, 375],
      [568, 320],
      [360, 640],
      [640, 360],
      [412, 915],
      [896, 414],
      [800, 600],
      [960, 600],
      [820, 1180],
      [1180, 820],
      [768, 1024],
      [1024, 768],
      [1366, 768],
      [1280, 720],
      [1120, 480],
    ];
    // Limit memory use to four games at a time, even when capturing all views.
    for (let i = 0; i < displays.length; i += 4) {
      const batch = displays.slice(i, i + 4);
      await Promise.all(batch.map(([w, h]) => audit(browser, origin, w, h, errors)));
    }
    assert.equal(errors.length, 0, errors.join('\n'));
  } finally {
    await browser?.close();
    server.close();
    server.closeAllConnections();
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
