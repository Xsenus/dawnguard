const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.mp3': 'audio/mpeg',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};
http
  .createServer((req, res) => {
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
      const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 };
      if (range) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + stat.size;
      res.writeHead(range ? 206 : 200, headers);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(src, { start, end }).pipe(res);
    });
  })
  .listen(3000, '0.0.0.0', () => console.log('Dawn — http://localhost:3000'));
