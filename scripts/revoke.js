'use strict';
// Local operator command only. This records a completed external refund.
const { openProfiles } = require('../server/profile');
const fs = require('node:fs');
const invoice = Number(process.argv[2]);
if (
  !process.env.DAWN_DB ||
  !fs.existsSync(process.env.DAWN_DB) ||
  !Number.isSafeInteger(invoice) ||
  invoice < 1 ||
  process.argv[3] !== '--refund-confirmed'
)
  throw Error('Set DAWN_DB and provide INVOICE --refund-confirmed after the provider refund.');
const store = openProfiles(process.env.DAWN_DB, { env: process.env, origin: process.env.PUBLIC_ORIGIN });
try {
  store.shop.revoke(invoice);
  console.log('Entitlement revoked for invoice', invoice);
} finally {
  store.close();
}
