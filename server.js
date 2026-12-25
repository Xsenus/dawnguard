const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const gzip = require('node:util').promisify(require('node:zlib').gzip);
function acceptsGzip(header = '') {
  return header
    .toLowerCase()
    .split(',')
    .some((entry) => {
      const [encoding, ...params] = entry.split(';');
      return (
        encoding.trim() === 'gzip' && params.every((p) => !/^\s*q\s*=/.test(p) || Number(p.split('=')[1]) > 0)
      );
    });
}
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.mp3': 'audio/mpeg',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};
const { openProfiles } = require('./server/profile');
const api = require('./server/api');
const dbPath = process.env.DAWN_DB || path.join(__dirname, 'data', 'players.sqlite');
function createServer({ file = dbPath, origin = process.env.PUBLIC_ORIGIN, env = {} } = {}) {
  if (['demo', 'test'].includes(env.DAWN_PAY_MODE) && file !== ':memory:' && !env.DAWN_DB)
    throw Error('A separate DAWN_DB is required for test orders');
  const store = openProfiles(file, { origin, env });
  const handle = api(store, origin);
  const compressed = new Map();
  const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://auth.robokassa.ru; object-src 'none'",
    );
    if (req.url.startsWith('/api/')) return handle(req, res, req.url.split('?')[0]);
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
    const raw = req.url.split('?')[0];
    const file = raw === '/' ? '/index.html' : raw;
    const type = types[path.extname(file)];
    if (
      !type ||
      !/^\/(index\.html|style\.css|src\/[a-z]+\.js|assets\/[a-z0-9/.-]+)$/.test(file) ||
      file.includes('..')
    )
      return res.writeHead(404).end();
    const src = path.join(__dirname, file);
    fs.stat(src, (err, stat) => {
      if (err || !stat.isFile()) return res.writeHead(404).end();
      const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
      const start = range ? +range[1] : 0,
        end = Math.min(range?.[2] ? +range[2] : stat.size - 1, stat.size - 1);
      if (start > end) return res.writeHead(416).end();
      const text = /\.(html|css|js|svg)$/.test(file) && stat.size <= 512000;
      if (text) res.setHeader('Vary', 'Accept-Encoding');
      const encode = text && !req.headers.range && acceptsGzip(req.headers['accept-encoding']);
      const tag = '"' + stat.size + '-' + stat.mtimeMs + (encode ? '-gzip' : '') + '"';
      res.setHeader('Cache-Control', file === '/index.html' ? 'no-store' : 'no-cache');
      res.setHeader('ETag', tag);
      if (!range && req.headers['if-none-match'] === tag) return res.writeHead(304).end();
      const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 };
      if (encode) {
        // Keep only the latest representation and share work between concurrent requests.
        let entry = compressed.get(src);
        if (entry?.tag !== tag) {
          entry = { tag, body: fs.promises.readFile(src).then((data) => gzip(data)) };
          compressed.set(src, entry);
        }
        entry.body
          .then((data) => {
            res.writeHead(200, {
              'Content-Type': type,
              'Content-Encoding': 'gzip',
              'Content-Length': data.length,
            });
            res.end(req.method === 'HEAD' ? undefined : data);
          })
          .catch(() => {
            if (compressed.get(src) === entry) compressed.delete(src);
            if (!res.headersSent) res.writeHead(500).end();
            else res.destroy();
          });
        return;
      }
      if (range) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + stat.size;
      res.writeHead(range ? 206 : 200, headers);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(src, { start, end })
        .on('error', () => res.destroy())
        .pipe(res);
    });
  });
  server.on('close', () => store.close());
  return server;
}
module.exports = { createServer };
if (require.main === module) {
  process.umask(0o077);
  const port = Number(process.env.PORT || 3000);
  const server = createServer({ env: process.env });
  server.listen(port, process.env.HOST || '0.0.0.0', () => console.log('Dawn — port ' + port));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}
