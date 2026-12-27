'use strict';
// Isolated checkout browser test. The browser only reaches the in-memory local server.
// Intercept the external form before any network call, then simulate the two separate
// steps of returning to the site and receiving the payment notification.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { createServer } = require('../server');
async function test() {
  const env = {
    DAWN_PAY_MODE: 'test',
    DAWN_RK_LOGIN: 'qa',
    DAWN_AD_TITLE: 'QA',
    DAWN_AD_COPY: 'Test',
    DAWN_AD_LABEL: 'Sample',
    DAWN_AD_URL: 'https://example.org/',
    DAWN_RK_TEST_PASSWORD1: randomUUID(),
    DAWN_RK_TEST_PASSWORD2: randomUUID(),
  };
  const server = createServer({ file: ':memory:', origin: '', env });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const root = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM ||
        (require('node:fs').existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
      headless: true,
    });
    const page = await browser.newPage({ serviceWorkers: 'block', timezoneId: 'Asia/Kathmandu' });
    page.setDefaultTimeout(7500);
    let fields, method;
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.route('**/*', async (r) => {
      const req = r.request();
      if (req.url().startsWith(root + '/')) return r.continue();
      if (req.url() !== 'https://auth.robokassa.ru/Merchant/Index.aspx') return r.abort();
      method = req.method();
      fields = Object.fromEntries(new URLSearchParams(req.postData()));
      return r.fulfill({
        contentType: 'text/html',
        body: '<form method="post" action="' + root + '/api/payment/success"><button>Return</button></form>',
      });
    });
    const hearts = process.argv.includes('--hearts');
    const progress = process.argv.includes('--progress'),
      journey = process.argv.includes('--journey');
    const veteran = process.argv.includes('--veteran');
    const flags = process.argv.includes('--banners');
    const cheaper = process.argv.includes('--cheaper');
    if (cheaper) {
      // An exhausted guest quota resets at UTC midnight, even for
      // devices whose offset is not a whole number of hours.
      await page.goto(root + '/');
      await page.waitForSelector('#profile[data-state=guest]');
      await page.evaluate(() => {
        localStorage.setItem('dawn.ads.v1.guest', JSON.stringify({ last: Date.now(), wins: 0, shown: 3 }));
      });
      await page.click('[data-act=shop]');
      assert.match(await page.textContent('.ad-control'), /3 \/ 3.*Сброс.*05:45 по местному времени/);
    }
    const stars = cheaper ? 24 : flags ? 40 : veteran ? 1500 : hearts ? 24 : journey ? 50 : progress ? 75 : 0;
    const guest = stars ? { ...require('../src/world').fresh(), stars: Array(stars).fill(1) } : undefined;
    const result = await page.request.post(root + '/api/register', {
      headers: { 'X-Dawn': '1' },
      data: { name: 'Касса', password: randomUUID(), guest },
    });
    assert.equal(result.status(), 200);
    if (cheaper) {
      // An existing 199 ₽ map invoice survives a verified star discount to 159 ₽.
      const Replay = require('../src/replay'),
        { simulate } = require('./balance');
      const profile = (await (await page.request.get(root + '/api/me')).json()).profile;
      const headers = { 'X-Dawn': '1' };
      const submit = (data) => page.request.post(root + '/api/checkout', { headers, data });
      const data = { player: profile.id, sku: 'map', price: 199, invoice: null, email: 'qa@example.org' };
      const old = await submit(data);
      assert.equal(old.status(), 200);
      const oldFields = (await old.json()).fields;
      data.invoice = Number(oldFields.InvId);
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(root + '/');
      await page.waitForSelector('#profile[data-state=online]');
      await page.click('[data-act=shop]');
      // Extend the short break from a pending invoice without paying for it.
      const [granted] = await Promise.all([
        page.waitForResponse((r) => r.url().endsWith('/api/ad/quiet')),
        page.getByText('Продлить до 24 часов · бесплатно').click(),
      ]);
      assert.equal(granted.status(), 200);
      assert.ok((await granted.json()).until > Date.now() + 86390000);
      await page.waitForSelector('[data-act=quietToday]', { state: 'detached' });
      const run = Replay.create(1, profile.state, randomUUID());
      const b = simulate(1, profile.state, true, 1 / 60, (b, cast) => Replay.step(b, run, cast && !b.skill));
      assert.equal(b.status, 'won');
      const win = await page.request.post(root + '/api/sync', {
        headers,
        data: { player: profile.id, type: 'fight', id: run.id, revision: profile.revision, run },
      });
      assert.equal(win.status(), 200);
      for (const reviewedPrice of [undefined, 199, 119]) {
        const stale = await submit({ ...data, reviewedPrice });
        assert.equal(stale.status(), 409);
        assert.equal((await stale.json()).error, 'price');
      }
      await page.goto(root + '/');
      await page.waitForSelector('#profile[data-state=online]');
      await page.click('[data-act=shop]');
      await page.waitForSelector('.ad-control span');
      assert.equal(await page.locator('[data-act=quietToday]').count(), 0);
      await page.click('.offers [data-act=order][data-id="1"]');
      await page.waitForSelector('#lowerPrice');
      assert.match(await page.textContent('#lowerPrice'), /159 ₽.*199 ₽.*40 ₽/);
      await page.fill('#purchase input[name=email]', data.email);
      await page.check('[name=unpaid]');
      assert.equal(await page.locator('#purchase').evaluate((n) => n.checkValidity()), false);
      await page.locator('#lowerPrice').evaluate((n) => n.scrollIntoView({ block: 'center' }));
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/lower-price.jpg', quality: 90 });
      await page.check('[name=review]');
      await page.click('#purchase button');
      await page.getByText('Return', { exact: true }).waitFor();
      assert.equal(fields.InvId, oldFields.InvId);
      assert.equal(fields.OutSum, '199.00');
      const snapshot = await (await page.request.get(root + '/api/shop')).json();
      assert.equal(snapshot.history.length, 1);
      assert.equal(snapshot.limits.reserved, 199);
      assert.deepEqual(errors, []);
      console.log('Pending invoice requires review at the lower price and retains its exact total.');
      return;
    }
    await page.goto(root + '/');
    await page.waitForSelector('#profile[data-state=online]');
    await page.click('[data-act=shop]');
    if (!veteran && !process.argv.includes('--bundle') && !process.argv.includes('--journey')) {
      assert.match(await page.textContent('.ad-control'), progress ? /0 \/ 2/ : /0 \/ 3/);
      if (!progress && !hearts && !flags) {
        await page.setViewportSize({ width: 375, height: 812 });
        const setLimit = async (n) => {
          await page.click('[data-act=limits]');
          await page.fill('#limitsForm input[name=budget]', String(n));
          await page.fill('#limitsForm [name=perOrder]', n === 100 ? '125' : '');
          await page.fill('#limitsForm [name=rolling]', n === 100 ? '110' : '260');
          await page.selectOption('#limitsForm [name=autoDays]', '7');
          await page.check('#limitsForm [name=oneAd]');
          await page.check('#limitsForm [name=oneInvoice]');
          if (n === 100 && process.env.SCREENSHOTS)
            await page.screenshot({ path: process.env.SCREENSHOTS + '/limits.jpg', quality: 92 });
          await page.click('#limitsForm button[type=submit]');
          await page.waitForSelector('.offers');
        };
        await setLimit(100);
        const savedLimits = (await (await page.request.get(root + '/api/shop')).json()).limits;
        assert.equal(savedLimits.oneInvoice, true);
        assert.equal(savedLimits.newOrderAfter, 0);
        assert.equal(savedLimits.perOrder, 125);
        assert.equal(savedLimits.weekly, true);
        assert.equal(savedLimits.rolling, 110);
        assert.match(await page.textContent('.ad-control'), /0 \/ 1/);
        await page.click('.offers [data-act=order][data-id="1"]');
        assert.match(await page.textContent('#orderLimit'), /125 ₽.*74 ₽/);
        assert.match(await page.textContent('#budgetLeft'), /99 ₽/);
        assert.match(await page.textContent('#rollingLeft'), /89 ₽/);
        assert.equal(await page.locator('.order-choice').count(), 0);
        assert.match(await page.textContent('#withinLimit'), /79 ₽.*75/);
        assert.equal(await page.locator('#purchase').count(), 0);
        if (process.env.SCREENSHOTS)
          await page.screenshot({ path: process.env.SCREENSHOTS + '/blocked.jpg', quality: 92 });
        await page.click('#paper [data-act=shop]:visible');
        await page.waitForSelector('.offers');
        await setLimit(239);
        await page.setViewportSize({ width: 1280, height: 720 });
      }
      const silence = page.waitForResponse((r) => r.url().endsWith('/api/ad/quiet'));
      await page.click('[data-act=quietToday]');
      const response = await silence;
      assert.equal(response.status(), 200);
      const { until } = await response.json();
      assert.ok(until - Date.now() > 86390000);
      await page.waitForSelector('.ad-control span');
      assert.ok((await (await page.request.get(root + '/api/shop')).json()).quietUntil > Date.now());
      if (progress) {
        const upgrade = page.waitForResponse((r) => r.url().endsWith('/api/ad/quiet'));
        await page.click('[data-act=quietWeek]');
        const active = await upgrade;
        assert.equal(active.status(), 200);
        assert.ok((await active.json()).until > Date.now() + 604790000);
        await page.waitForSelector('[data-act=quietWeek]', { state: 'detached' });
        if (process.env.SCREENSHOTS)
          await page.screenshot({ path: process.env.SCREENSHOTS + '/week.jpg', quality: 90 });
        const month = page.waitForResponse((r) => r.url().endsWith('/api/ad/quiet'));
        await page.click('[data-act=quietMonth]');
        const full = await month;
        assert.equal(full.status(), 200);
        assert.ok((await full.json()).until > Date.now() + 2591990000);
        await page.waitForSelector('[data-act=quietMonth]', { state: 'detached' });
        if (process.env.SCREENSHOTS)
          await page.screenshot({ path: process.env.SCREENSHOTS + '/month.jpg', quality: 90 });
      }
    }
    const bundle = veteran || process.argv.includes('--bundle');
    const travel = process.argv.includes('--journey');
    if (travel) {
      const quiet = page.waitForResponse((r) => r.url().endsWith('/api/ad/quiet'));
      await page.click('[data-act=quietFortnight]');
      const reply = await quiet;
      assert.equal(reply.status(), 200);
      const until = (await reply.json()).until;
      assert.ok(until > Date.now() + 14 * 86400000 - 30000);
      assert.equal((await (await page.request.get(root + '/api/shop')).json()).quietUntil, until);
      await page.waitForSelector('[data-act=quietFortnight]', { state: 'detached' });
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/fortnight.jpg', quality: 92 });
    }

    const sku = hearts ? 'hearts' : flags ? 'banners' : travel ? 'journey' : bundle ? 'guild' : 'map';
    const price = veteran ? 79 : hearts ? 45 : flags ? 27 : travel ? 139 : bundle ? 219 : progress ? 79 : 199;
    if (hearts) {
      assert.match(await page.textContent('.heart-offer .discount'), /44 ₽/);
      if (process.env.SCREENSHOTS) await page.setViewportSize({ width: 375, height: 812 });
      await page.click('.heart-offer [data-act=order]');
      assert.match(await page.textContent('.discount'), /К оплате 45 ₽/);
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/heart-discount.jpg', quality: 90 });
    } else if (flags) await page.click('.flag-offer:not(.heart-offer) [data-act=order]');
    else if (travel) await page.click('.journey [data-act=order]');
    else if (bundle) await page.click('.guild [data-act=order]');
    else await page.click('[data-act=order][data-id="1"]');
    if (sku === 'map' && !progress) {
      assert.match(await page.textContent('.order-choice'), /40 ₽/);
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/compare.jpg', quality: 90 });
    }
    if (sku === 'guild')
      assert.match(
        (await page.textContent('#paper')).replace(/\s/g, ''),
        /героидоступнысуровня4600,арсеналсуровня12150/,
      );
    const milestone = await page.textContent('.next-price');
    if (flags) assert.match(milestone, /20.*откроется бесплатно/);
    if (hearts) assert.match(milestone, /21.*23 ₽/);
    if (travel) assert.match(milestone, /25.*89 ₽/);
    if (veteran) assert.match(milestone, /500.*69 ₽/);
    if (progress) assert.match(milestone, /25.*откроется бесплатно/);
    if (flags || progress || travel || veteran) {
      assert.match(await page.textContent('.discount'), new RegExp('К оплате ' + price + ' ₽'));
      if (process.env.SCREENSHOTS) {
        await page.setViewportSize({ width: 375, height: 812 });
        await page.screenshot({
          path:
            process.env.SCREENSHOTS +
            (flags
              ? '/banner-discount.jpg'
              : veteran
                ? '/gear-discount.jpg'
                : travel
                  ? '/travel-discount.jpg'
                  : '/map-discount.jpg'),
          quality: 90,
        });
      }
    }
    await page.fill('#purchase input', 'qa@example.org');
    await page.click('#purchase button');
    await page.getByText('Return', { exact: true }).click();
    await page.waitForSelector('.offers');
    assert.equal(method, 'POST');
    assert.equal(fields.IsTest, '1');
    assert.equal(fields.OutSum, price.toFixed(2));
    assert.equal(fields.Email, 'qa@example.org');
    assert.equal(JSON.parse(decodeURIComponent(fields.Receipt)).items[0].sum, price);
    const rights = async () => (await (await page.request.get(root + '/api/me')).json()).profile.rights;
    assert.deepEqual(await rights(), []);
    await page.getByText('Ожидает оплаты', { exact: false }).first().waitFor({ state: 'attached' });
    const { OutSum, InvId, Shp_order } = fields;
    if (bundle && !veteran) {
      await page.setViewportSize({ width: 375, height: 812 });
      await page.click('#paper [data-act=orders]');
      await page.selectOption('#orderProduct', 'guild');
      await page.waitForSelector('[data-status=all] option[value=guild][selected]', { state: 'attached' });
      await page.selectOption('#orderPeriod', '7');
      await page.waitForSelector('#periodNote');
      assert.match(await page.textContent('.order-row'), /Сумма учтена.*не платите повторно/);
      assert.ok(await page.locator('#paper').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    }
    if (sku === 'map' && !progress) {
      const activeLimits = (await (await page.request.get(root + '/api/shop')).json()).limits;
      assert.equal(activeLimits.available, 40);
      assert.ok(activeLimits.newOrderAfter > Date.now() + 86300000);
      await page.waitForSelector('#invoiceDay');
      await page.click('.offers [data-act=order][data-id="2"]');
      await page.waitForSelector('#invoiceDay');
      assert.equal(await page.locator('#purchase').count(), 0);
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/daily-invoice.jpg', quality: 92 });
      await page.click('#paper [data-act=shop]:visible');
      await page.waitForSelector('.offers');
      const player = (await (await page.request.get(root + '/api/me')).json()).profile.id;
      for (const data of [
        { player, sku, email: 'qa@example.org' },
        { player, sku, email: 'qa@example.org', price, invoice: null },
      ]) {
        const stale = await page.request.post(root + '/api/checkout', { headers: { 'X-Dawn': '1' }, data });
        assert.equal(stale.status(), 409);
      }
      await page.click('.offers [data-act=order][data-id="1"]');
      await page.waitForSelector('#purchase');
      assert.equal(await page.getAttribute('#purchase', 'data-invoice'), InvId);
      assert.match(await page.textContent('#paper'), /Выставлен .*по местному времени/);
      const unpaid = page.locator('#purchase input[name=unpaid]');
      assert.equal(await unpaid.count(), 1);
      assert.equal(await unpaid.evaluate((el) => el.checkValidity()), false);
      await unpaid.check();
      assert.equal(await unpaid.evaluate((el) => el.checkValidity()), true);
      await unpaid.uncheck();
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/pending.jpg', quality: 90 });
      await page.click('[data-act=restoreBuys]');
      await page.waitForSelector('.offers');
    }
    const SignatureValue = createHash('sha256')
      .update([OutSum, InvId, env.DAWN_RK_TEST_PASSWORD2, 'Shp_order=' + Shp_order].join(':'))
      .digest('hex');
    const notification = await page.request.post(root + '/api/payment/result', {
      form: { OutSum, InvId, Shp_order, SignatureValue },
    });
    assert.equal(await notification.text(), 'OK' + InvId);
    // Test explicit refresh while the provider confirms a pending order
    // in the background. The other scenarios exercise automatic delivery.
    if (bundle && !veteran) {
      await page.click('#refreshOrders');
      await page.waitForSelector('.order-row .order-paid');
      assert.equal(await page.inputValue('#orderPeriod'), '7');
      assert.equal(await page.inputValue('#orderProduct'), 'guild');
      assert.deepEqual(await page.locator('.order-summary b').allTextContents(), ['219 ₽', '0 ₽', '0 ₽']);
      assert.equal(await page.locator('.order-row').count(), 1);
      assert.equal(await page.locator('#purchase').count(), 0);
      await page.click('[data-act=restoreBuys]');
      await page.waitForSelector('.offers');
    }
    if (hearts) {
      await page.waitForSelector('.heart-offer [data-act=hearts].primary');
      assert.equal(await page.locator('.heart-offer [data-act=order]').count(), 0);
    } else if (flags) {
      await page.waitForSelector('.flag-offer [data-act=banners].primary');
      assert.equal(await page.locator('.flag-offer:not(.heart-offer) [data-act=order]').count(), 0);
    } else if (bundle) {
      await page.waitForSelector('.offers [data-act=heroes].primary');
      assert.equal(await page.locator('.guild').count(), 0);
      assert.equal(await page.locator('.offer [data-act=weapons]').count(), 1);
    } else await page.waitForSelector('.offers [data-act=map].primary');
    if (travel) {
      await page.waitForSelector('.offer [data-act=perks].primary');
      assert.equal(await page.locator('.journey').count(), 0);
      assert.equal((await (await page.request.get(root + '/api/shop')).json()).ad, null);
    }
    assert.deepEqual(await rights(), [sku]);
    if (!travel && !veteran) {
      const quiet = (await (await page.request.get(root + '/api/shop')).json()).quietUntil;
      assert.ok(quiet > Date.now() + 604730000);
      if (progress) assert.ok(quiet > Date.now() + 2591930000);
    }
    if (flags) {
      await page.click('[data-act=limits]');
      await page.selectOption('[name=lockDays]', '7');
      await page.click('#limitsForm button[type=submit]');
      await page.waitForSelector('.offers');
      await page.waitForSelector('#lockedPayments');
      const status = await (await page.request.get(root + '/api/shop')).json();
      assert.ok(status.limits.lockedUntil > Date.now() + 604790000);
      assert.equal(status.quietUntil, status.limits.lockedUntil);
      await page.click('.offers [data-act=order][data-id="1"]');
      await page.waitForSelector('#lockedPayments');
      assert.equal(await page.locator('#purchase').count(), 0);
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/locked-orders.jpg', quality: 92 });
      const player = (await (await page.request.get(root + '/api/me')).json()).profile.id;
      const prevented = await page.request.post(root + '/api/checkout', {
        headers: { 'X-Dawn': '1' },
        data: { player, sku: 'map', email: 'qa@example.org', price: status.products[1][3], invoice: null },
      });
      assert.equal(prevented.status(), 409);
      assert.equal((await prevented.json()).error, 'checkoutLocked');
    }
    if (sku === 'map' && !progress) {
      const size = page.viewportSize();
      await page.setViewportSize({ width: 375, height: 812 });
      await page.click('#paper [data-act=orders]');
      await page.waitForSelector('.order-row');
      assert.deepEqual(await page.locator('.order-summary b').allTextContents(), [
        '199 ₽',
        '199 ₽',
        '0 ₽',
        '0 ₽',
      ]);
      await page.selectOption('#orderProduct', 'heroes');
      await page.getByText('По этому товару нет заказов').waitFor();
      assert.deepEqual(await page.locator('.order-summary b').allTextContents(), Array(4).fill('0 ₽'));
      await page.selectOption('#orderProduct', 'map');
      await page.waitForSelector('.order-row .order-paid');
      assert.equal(await page.locator('.order-summary b').first().textContent(), '199 ₽');
      await page.click('[data-act=orderFilter][data-id="2"]');
      await page.waitForSelector('[data-act=orderFilter][data-id="2"][aria-pressed=true]');
      assert.equal(await page.inputValue('#orderProduct'), 'map');
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/byproduct.jpg', quality: 92 });
      await page.selectOption('#orderPeriod', '7');
      await page.waitForSelector('#periodNote');
      assert.equal(await page.inputValue('#orderProduct'), 'map');
      assert.deepEqual(await page.locator('.order-summary b').allTextContents(), ['199 ₽', '0 ₽', '0 ₽']);
      await page.click('[data-act=orderFilter][data-id="1"]');
      await page.waitForSelector('[data-act=orderFilter][data-id="1"][aria-pressed=true]');
      assert.equal(await page.inputValue('#orderPeriod'), '7');
      await page.selectOption('#orderProduct', 'heroes');
      await page.waitForFunction(() => document.querySelector('.order-summary b')?.textContent === '0 ₽');
      assert.equal(await page.inputValue('#orderPeriod'), '7');
      await page.selectOption('#orderProduct', 'map');
      await page.waitForFunction(() => document.querySelector('.order-summary b')?.textContent === '199 ₽');
      await page.click('[data-act=orderFilter][data-id="2"]');
      await page.waitForSelector('.order-row .order-paid');
      assert.ok(await page.locator('#paper').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/period.jpg', quality: 92 });
      await page.fill('#invoiceSearch input', '9999999');
      await page.click('#invoiceSearch button');
      await page.getByText('Счёт в этом профиле не найден').waitFor();
      assert.equal(await page.inputValue('#orderProduct'), '');
      assert.equal(await page.inputValue('#orderPeriod'), '0');
      await page.fill('#invoiceSearch input', InvId);
      await page.click('#invoiceSearch button');
      await page.waitForSelector('.order-row .order-paid');
      assert.equal(await page.locator('.order-row').count(), 1);
      await page.click('#refreshOrders');
      await page.getByText('История обновлена', { exact: false }).waitFor();
      assert.equal(await page.inputValue('#invoiceSearch input'), InvId);
      assert.ok(await page.locator('#paper').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      if (process.env.SCREENSHOTS) {
        await page.waitForSelector('#toast', { state: 'hidden' });
        await page.screenshot({ path: process.env.SCREENSHOTS + '/search.jpg', quality: 92 });
      }
      await page.click('[data-act=orderFilter][data-id="1"]');
      await page.waitForSelector('[data-act=orderFilter][data-id="1"][aria-pressed=true]');
      assert.match(await page.textContent('#paper'), /Нет заказов с таким статусом/);
      await page.click('[data-act=orderFilter][data-id="2"]');
      await page.waitForSelector('.order-row .order-paid');
      assert.ok(await page.locator('#paper').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      assert.match(await page.textContent('.order-row'), /Оплачен/);
      assert.ok((await page.textContent('.order-row')).includes('№ ' + InvId));
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/orders.jpg', quality: 90 });
      await page.click('#paper [data-act=restoreBuys]');
      await page.waitForSelector('.offers');
      await page.click('[data-act=limits]');
      assert.equal(await page.isChecked('[name=oneInvoice]'), true);
      await page.uncheck('[name=oneInvoice]');
      await page.fill('#limitsForm input[name=budget]', '');
      await page.fill('#limitsForm input[name=rolling]', '260');
      await page.click('#limitsForm button[type=submit]');
      await page.waitForSelector('.offers');
      assert.equal(await page.locator('#invoiceDay').count(), 0);
      await page.click('.offers [data-act=order][data-id="2"]');
      await page.waitForSelector('#rollingDate');
      assert.match(await page.textContent('#rollingDate'), /впишется в лимиты с/);
      assert.equal(await page.locator('#purchase').count(), 0);
      assert.ok(await page.locator('#paper').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      if (process.env.SCREENSHOTS)
        await page.screenshot({ path: process.env.SCREENSHOTS + '/rolling-date.jpg', quality: 92 });
      await page.click('#paper [data-act=shop]:visible');
      await page.waitForSelector('.offers');
      await page.setViewportSize(size);
    }
    if (sku === 'map') {
      await page.click('[data-act=order][data-id="0"]');
      assert.match(await page.textContent('.discount'), progress ? /К оплате 10 ₽/ : /40 ₽/);
      await page.fill('#purchase input', 'qa@example.org');
      await page.click('#purchase button');
      await page.getByText('Return', { exact: true }).click();
      await page.waitForSelector('.offers');
      assert.equal(fields.OutSum, progress ? '10.00' : '40.00');
      assert.equal(JSON.parse(decodeURIComponent(fields.Receipt)).items[0].sum, progress ? 10 : 40);
      assert.deepEqual(await rights(), ['map']);
      const { OutSum, InvId, Shp_order } = fields;
      const SignatureValue = createHash('sha256')
        .update([OutSum, InvId, env.DAWN_RK_TEST_PASSWORD2, 'Shp_order=' + Shp_order].join(':'))
        .digest('hex');
      const reply = await page.request.post(root + '/api/payment/result', {
        form: { OutSum, InvId, Shp_order, SignatureValue },
      });
      assert.equal(await reply.text(), 'OK' + InvId);
      await page.waitForSelector('.offer [data-act=perks].primary');
      assert.deepEqual(await rights(), ['ads', 'map']);
    }
    assert.deepEqual(errors, []);
    console.log(sku, 'Mocked payment form, browser return, delayed notification and refresh passed.');
  } finally {
    await browser?.close();
    server.close();
  }
}
test().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
