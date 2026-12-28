'use strict';

const fs = require('node:fs');
const { chromium, webkit } = require('playwright');

function launch() {
  if (process.argv.includes('--webkit')) return webkit.launch();
  return chromium.launch({
    executablePath: process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  });
}

async function stopFrames(page) {
  await page.addInitScript(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    window.isReduced = preference.matches;
    preference.addEventListener('change', (event) => (window.isReduced = event.matches));
    window.requestAnimationFrame = () => 1;
  });
}

// In WebKit the change event may follow emulateMedia. Wait for the same
// event used by the game rather than advancing the frozen animation clock.
async function motion(page, reducedMotion) {
  await page.emulateMedia({ reducedMotion });
  await page.waitForFunction((wanted) => window.isReduced === wanted, reducedMotion === 'reduce', {
    polling: 20, timeout: 5000,
  });
}

module.exports = { launch, stopFrames, motion };
