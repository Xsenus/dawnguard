'use strict';
// Emulate browsers where a virtual keyboard reduces only the visual viewport.
// Real form controls, scroller and layout. Never submit the forms.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium, webkit } = require('playwright');
const { createServer } = require('../server');

async function main() {
  const apple = process.argv.includes('--webkit');
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = apple
      ? await webkit.launch({ executablePath: webkit.executablePath() })
      : await chromium.launch({
          executablePath:
            process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        });
    for (const [width, height, visible] of [
      [375, 812, 388],
      [740, 360, 195],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        hasTouch: true,
        isMobile: true,
        reducedMotion: 'reduce',
      });
      page.setDefaultTimeout(7500);
      const errors = [];
      page.on('pageerror', (err) => errors.push(err.message));
      await page.addInitScript(() => {
        const view = window.visualViewport;
        window.setKeyboard = (height, top, scale = 1) => {
          Object.defineProperties(view, {
            height: { configurable: true, value: height },
            offsetTop: { configurable: true, value: top },
            scale: { configurable: true, value: scale },
          });
          view.dispatchEvent(new Event('resize'));
          view.dispatchEvent(new Event('scroll'));
        };
      });
      await page.goto('http://127.0.0.1:' + server.address().port);
      const tap = (name) => page.tap('[data-act="' + name + '"]:visible');
      const resize = (h, top = 0, scale = 1) =>
        page.evaluate(([h, top, scale]) => window.setKeyboard(h, top, scale), [h, top, scale]);
      const input = async (name) => {
        const field = page.locator('#auth input[name="' + name + '"]');
        await field.focus();
        const ok = await field.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          return (
            el === document.activeElement &&
            rect.top >= visualViewport.offsetTop &&
            rect.bottom <= visualViewport.offsetTop + visualViewport.height &&
            document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === el
          );
        });
        assert.ok(ok, width + ' ' + name + ' not visible with keyboard');
      };
      await tap('account');
      await tap('login');
      await resize(visible);
      await input('name');
      await resize(visible, 22);
      await input('password');
      await resize(height);
      await tap('recover');
      await resize(visible);
      await input('name');
      await input('code');
      await input('password');
      await resize(visible, 0, 1.3);
      assert.equal(await page.locator('#modal').evaluate((el) => el.style.height), '');
      await resize(height);
      await tap('login');
      await tap('register');
      await resize(visible);
      await input('name');
      await input('password');
      await resize(height);
      assert.equal(await page.locator('#modal').evaluate((el) => el.style.height + el.style.top), '');
      await tap('close');
      assert.deepEqual(errors, []);
      console.log(
        apple ? 'WebKit' : 'Chromium',
        width,
        height,
        'login, recovery, signup, keyboard and zoom passed',
      );
      await page.close();
    }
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
