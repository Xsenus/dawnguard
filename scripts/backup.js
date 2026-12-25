'use strict';
const { DatabaseSync, backup } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
process.umask(0o077);
const file = process.env.DAWN_DB || path.resolve('data/players.sqlite');
const folder = process.env.DAWN_BACKUPS || path.resolve('backups');
fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
const out = path.join(folder, 'dawn-' + new Date().toISOString().replaceAll(':', '-') + '.sqlite');
const db = new DatabaseSync(file, { readOnly: true });
backup(db, out)
  .then(() => {
    const check = new DatabaseSync(out, { readOnly: true });
    try {
      if (check.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
        throw Error('Integrity check failed');
    } finally {
      check.close();
    }
    console.log('Verified:', out);
  })
  .finally(() => db.close());
