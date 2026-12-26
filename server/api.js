'use strict';
const { randomBytes, timingSafeEqual, scrypt, createHash } = require('node:crypto');
const { promisify } = require('node:util');
const World = require('../src/world');
const { fail } = require('./profile');
const derive = promisify(scrypt);
const digest = (value) => createHash('sha256').update(value).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
function playerName(value) {
  if (typeof value !== 'string') fail(400, 'name');
  const s = value.normalize('NFKC').trim();
  if (!/^[a-zа-яё0-9][a-zа-яё0-9_-]{2,19}$/iu.test(s)) fail(400, 'name');
  return s;
}
async function hashPassword(value, salt = randomBytes(16).toString('hex')) {
  if (typeof value !== 'string' || value.trim().length < 10 || value.length > 128) fail(400, 'password');
  const bytes = await derive(value, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  return salt + '.' + bytes.toString('hex');
}
async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json' || req.headers['x-dawn'] !== '1')
    fail(415, 'json');
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > Math.max(360000, World.saveBytes + 4096)) fail(413, 'size');
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    fail(400, 'json');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'json');
  return value;
}
function api(store, origin) {
  const attempts = new Map();
  let pending = 0;
  function limit(key, max) {
    const now = Date.now();
    if (attempts.size >= 5000) for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k);
    let v = attempts.get(key);
    if (!v || v.until <= now) {
      if (attempts.size >= 5000) fail(429, 'limit');
      v = { until: now + 60000, count: 0 };
      attempts.set(key, v);
    }
    if (++v.count > max) fail(429, 'limit');
  }
  return async function handle(req, res, url) {
    const send = (status, out) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        Vary: 'Cookie',
      });
      res.end(JSON.stringify(out));
    };
    try {
      if (url.startsWith('/api/payment/')) {
        if (req.method !== 'POST') fail(405, 'method');
        if (['/api/payment/success', '/api/payment/fail'].includes(url)) {
          req.resume();
          return res
            .writeHead(303, {
              Location: url.endsWith('success') ? '/?payment=return' : '/?payment=cancel',
              'Cache-Control': 'no-store',
            })
            .end();
        }
        if (url !== '/api/payment/result') fail(404, 'route');
        if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded')
          fail(415, 'payment');
        let total = 0;
        const chunks = [];
        for await (const part of req) {
          total += part.length;
          if (total > 16384) fail(413, 'size');
          chunks.push(part);
        }
        const receipt = store.shop.confirm(new URLSearchParams(Buffer.concat(chunks).toString('utf8')));
        return res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end(receipt);
      }
      if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))
        fail(403, 'origin');
      if (origin && req.headers.origin && req.headers.origin !== origin) fail(403, 'origin');
      const secure =
        !!req.socket.encrypted ||
        !!origin?.startsWith('https://') ||
        req.headers.origin?.startsWith('https://');
      function cookie(value) {
        res.setHeader(
          'Set-Cookie',
          'dawn_session=' +
            value +
            '; Path=/api; HttpOnly; SameSite=Lax; Max-Age=' +
            (value ? 2592000 : 0) +
            (secure ? '; Secure' : ''),
        );
      }
      const token = req.headers.cookie?.match(/(?:^|;\s*)dawn_session=([\w-]{43})(?:;|$)/)?.[1];
      const hash = token && digest(token),
        id = hash && store.resolve(hash);
      if (req.method === 'GET') {
        if (url === '/api/shop') return send(200, store.shop.options(id));
        if (url === '/api/revision') return send(200, { profile: id ? store.revision(id) : null });
        if (url === '/api/me') return send(200, { profile: id ? store.profile(id) : null });
        if (url === '/api/leaderboard') return send(200, store.leaderboard(id));
        return send(404, { error: 'route' });
      }
      if (req.method !== 'POST') fail(405, 'method');
      const data = await body(req);
      if (url === '/api/logout') {
        if (hash) store.logout(hash);
        cookie('');
        return send(200, { ok: true });
      }
      if (url === '/api/shop/orders') {
        if (!id || data.player !== id) fail(401, 'login');
        limit('history:' + id, 45);
        return send(
          200,
          store.shop.orderHistory(id, data.before ?? null, data.status, data.invoice, data.sku, data.days),
        );
      }
      if (url === '/api/shop/limits') {
        if (!id || data.player !== id) fail(401, 'login');
        limit('settings:' + id, 20);
        return send(200, store.shop.configure(id, data));
      }
      if (url === '/api/ad/quiet') {
        if (!id || data.player !== id) fail(401, 'login');
        limit('ad:' + id, 15);
        if (
          data.hours !== undefined &&
          data.hours !== 24 &&
          data.hours !== 168 &&
          data.hours !== 336 &&
          data.hours !== 720
        )
          fail(400, 'command');
        return send(200, { until: store.shop.quiet(id, data.hours) });
      }
      if (url === '/api/ad') {
        if (!id || data.player !== id) fail(401, 'login');
        limit('ad:' + id, 15);
        const ad =
          Number.isInteger(data.level) && World.adBreak(data.level) ? store.shop.claim(id, data.level) : null;
        const quietUntil = ad && store.shop.quietUntil(id);
        return send(200, quietUntil > Date.now() ? { ad, quietUntil } : { ad });
      }
      if (url === '/api/checkout' || url === '/api/demo') {
        if (!id || data.player !== id) fail(401, 'login');
        limit('order:' + id, 15);
        if (url === '/api/checkout') {
          if (!Number.isSafeInteger(data.price) || data.price <= 0) fail(409, 'price');
          if (data.invoice != null && (!Number.isSafeInteger(data.invoice) || data.invoice < 1))
            fail(400, 'command');
          return send(
            200,
            store.shop.checkout(
              store.profile(id),
              data.sku,
              data.email,
              data.price,
              data.invoice ?? null,
              data.reviewedPrice,
            ),
          );
        }
        store.shop.demoConfirm(id, data.ref);
        return send(200, { profile: store.profile(id) });
      }
      if (url === '/api/sync') {
        if (!id) fail(401, 'login');
        limit('user:' + id, 150);
        const profile = await store.apply(id, data);
        // Current clients already have the exact input log and the unchanged save.
        // On retries always send the full authoritative revision for reconciliation.
        if (data.type === 'checkpoint' && data.ack === true && !profile.duplicate)
          return send(200, {
            ack: { id, revision: profile.revision, modified: profile.modified, adDue: profile.adDue },
          });
        return send(200, { profile });
      }
      const management = ['/api/close-others', '/api/delete'].includes(url);
      if (management && (!id || data.player !== id)) fail(401, 'login');
      if (!management && !['/api/register', '/api/login', '/api/recover'].includes(url)) fail(404, 'route');
      const name = management ? store.profile(id).name : playerName(data.name),
        key = name.toLowerCase();
      limit('client:' + req.socket.remoteAddress, 36);
      limit('name:' + key, 10);
      if (pending >= 4) fail(429, 'limit');
      pending++;
      try {
        let user, code;
        const row = store.find(key);
        if (url === '/api/register') {
          const password = await hashPassword(data.password);
          code = secret();
          user = store.register(name, key, password, digest(code), data.guest);
        } else if (url === '/api/login' || management) {
          const password = await hashPassword(data.password, row?.password.split('.')[0]);
          if (
            !row ||
            !timingSafeEqual(Buffer.from(row.password), Buffer.from(password)) ||
            store.find(key)?.password !== row.password
          )
            fail(401, 'credentials');
          user = row.id;
          if (management) {
            const remove = url === '/api/delete';
            if (user !== id || (remove && data.confirm !== name)) fail(400, 'confirm');
            store.manage(id, row.password, hash, remove);
            if (remove) cookie('');
            return send(200, { ok: true });
          }
        } else {
          if (
            typeof data.code !== 'string' ||
            !row ||
            !timingSafeEqual(Buffer.from(digest(data.code.trim())), Buffer.from(row.recovery))
          )
            fail(401, 'credentials');
          code = secret();
          user = row.id;
          store.recover(user, row.recovery, await hashPassword(data.password), digest(code));
        }
        if (hash) store.logout(hash);
        const value = secret();
        store.session(user, digest(value));
        cookie(value);
        send(200, { profile: store.profile(user), code });
      } finally {
        pending--;
      }
    } catch (e) {
      if (!e.status) console.error('API operation failed', e.name);
      send(e.status || 500, { error: e.status ? e.code : 'server' });
    }
  };
}
module.exports = api;
