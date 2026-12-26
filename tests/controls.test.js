'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openProfiles } = require('../server/profile');
function ledger(t) {
  const db = openProfiles(':memory:', { env: { DAWN_PAY_MODE: 'demo' } });
  t.after(() => db.close());
  const id = db.register('Test', 'test', 'x', 'y');
  return { id, shop: db.shop, profile: db.profile(id) };
}
const settings = { revision: 0, perOrder: 150, oneAd: false, budget: 300, weekly: true };
test('per-order cap checks new and pending invoices without invalidating existing payment pages', (t) => {
  const { id, shop, profile } = ledger(t);
  for (const value of [-1, 0.5, 10000, '10'])
    assert.throws(() => shop.configure(id, { ...settings, perOrder: value }), { code: 'command' });
  assert.throws(() => shop.configure(id, { ...settings, weekly: 1 }), { code: 'command' });
  shop.configure(id, settings);
  assert.throws(() => shop.checkout(profile, 'map'), { code: 'perOrder' });
  const pending = shop.checkout(profile, 'heroes', null, 129, null);
  assert.throws(() => shop.configure(id, settings), { code: 'preferences' });
  const limits = shop.configure(id, { ...settings, revision: 1, perOrder: 128 }).limits;
  assert.equal(limits.reserved, 129);
  assert.throws(() => shop.checkout(profile, 'heroes', null, 129, pending.invoice), { code: 'perOrder' });
  const viaOldClient = shop.configure(id, { revision: 2, oneAd: true, budget: null }).limits;
  assert.equal(viaOldClient.perOrder, 128);
  assert.equal(viaOldClient.weekly, true);
  shop.demoConfirm(id, pending.ref);
  assert.deepEqual(shop.rights(id), ['heroes']);
  shop.configure(id, { ...settings, perOrder: null, budget: null, revision: 3 });
  assert.ok(shop.checkout({ ...profile, revision: 1 }, 'map'));
});
test('a sponsor card starts a full week of quiet across devices with no stored wins', (t) => {
  let now = Date.UTC(2026, 1, 6, 23, 59);
  t.mock.method(Date, 'now', () => now);
  const { id, shop, profile } = ledger(t);
  shop.configure(id, settings);
  const earn = () => {
    for (let i = 0; i < 4; i++) shop.victory(id, profile.state);
  };
  earn();
  assert.ok(shop.claim(id));
  const deadline = now + 7 * 86400000;
  assert.equal(shop.options(id).quietUntil, deadline);
  assert.equal(shop.claim(id), null);
  shop.configure(id, { ...settings, weekly: false, revision: 1 });
  now = deadline - 1;
  earn();
  assert.equal(shop.quietUntil(id), deadline);
  now = deadline;
  assert.equal(shop.claim(id), null);
  earn();
  assert.ok(shop.claim(id));
  assert.equal(shop.quietUntil(id), deadline);
});
