'use strict';
// Browser-only deployments. The native website retains its own server, passwords
// and checkout; XsenPlay or a platform SDK owns the player's identity here.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const sharp = require('sharp');
const woff = require('wawoff2');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist', 'channels');
const version = require('../package.json').version;
const hash = (data) => createHash('sha256').update(data).digest('hex');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
};
const channels = ['xsenplay', 'yandex', 'vk', 'ok', 'rustore'];
const requested = process.argv.slice(2);
if (!requested.every((name) => channels.includes(name))) throw Error('Unknown build channel');

async function compact(name) {
  const data = fs.readFileSync(path.join(root, 'assets', name));
  if (name.endsWith('.ttf')) return Buffer.from(await woff.compress(data));
  if (!name.endsWith('.webp')) return data;
  const detailed = /^(cover|bridge|ice|fire|lobby|roster|armory)\./.test(name);
  const width = name.startsWith('regions') ? 1152 : detailed ? 1456 : name.includes('-mini') ? 512 : 768;
  const quality = detailed ? 84 : 76;
  const key = hash(data) + '-' + width + '-' + quality + '-' + sharp.versions.webp;
  const cache = path.join(root, 'dist', 'webp-cache', key + '.webp');
  if (!fs.existsSync(cache)) {
    const compressed = await sharp(data)
      .resize({ width, withoutEnlargement: true })
      .webp({ quality, effort: 4, alphaQuality: 90 })
      .toBuffer();
    write(cache, compressed.length < data.length ? compressed : data);
  }
  return fs.readFileSync(cache);
}
async function resources() {
  const files = new Map();
  const images = fs.readdirSync(path.join(root, 'assets')).filter((name) => /^[a-z0-9-]+\.webp$/.test(name));
  const names = [...images, 'star.svg', 'audio/dawn.mp3', 'audio/realm.mp3', 'audio/siege.mp3',
    'fonts/cormorantgaramond.ttf', 'fonts/golostext.ttf'];
  for (const name of names) files.set('assets/' + name.replace(/\.ttf$/, '.woff2'), await compact(name));
  files.set('licenses.txt', Buffer.from(['cormorantgaramond', 'golostext']
    .map((name) => read('assets/fonts/' + name + '-LICENSE.txt')).join('\n')));
  const css = read('style.css').replaceAll("url('assets/", "url('./")
    .replaceAll('.ttf', '.woff2').replaceAll("format('truetype')", "format('woff2')");
  const style = 'assets/style-' + hash(css).slice(0, 8) + '.css';
  files.set(style, Buffer.from(css));
  return { files, style };
}
async function build(channel, {files, style}) {
  const to = path.join(out, channel);
  const dir = path.join(to, 'assets');
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (/^(dawn-[0-9a-f]{8}\.js|style-[0-9a-f]{8}\.css)$/.test(name))
        fs.unlinkSync(path.join(dir, name));
    }
  }
  const names = [];
  function put(name, data) {
    write(path.join(to, name), data);
    names.push(name);
  }
  for (const [name, data] of files) put(name, data);
  let html = read('index.html').replace('href="style.css"', 'href="./' + style + '"');
  const sources = [];
  html = html.replace(/  <script src="(src\/[a-z]+\.js)"><\/script>\n/g, (_, file) => {
    sources.push(file);
    return '';
  });
  if (sources.length !== 8 || !sources.includes('src/lesson.js') || !sources.includes('src/app.js')) throw Error('Review entry scripts');
  const js = [
    'const dawnChannel = ' + JSON.stringify(channel) + ';',
    'const dawnPurchases = ' + (channel === 'yandex' && process.env.DAWN_YANDEX_IAP === '1') + ';',
    channel === 'xsenplay' ? '' : read('src/channels.js'),
    ...sources.map(read),
  ].join('\n');
  const entry = 'assets/dawn-' + hash(js).slice(0, 8) + '.js';
  put(entry, js);
  const script = '<script type="module" crossorigin src="./' + entry + '"></script>';
  if (channel === 'yandex') html = html.replace('</head>', '  <script src="/sdk.js"></script>\n</head>');
  if (channel === 'vk' || channel === 'ok') {
    put('assets/bridge.js', fs.readFileSync(path.join(root, 'node_modules/@vkontakte/vk-bridge/dist/browser.min.js')));
    write(path.join(to, 'licenses.txt'), files.get('licenses.txt') + '\n' + read('node_modules/@vkontakte/vk-bridge/LICENSE'));
    html = html.replace('</head>', '  <script src="./assets/bridge.js"></script>\n</head>');
  }
  put('index.html', html.replace('</body>', '  ' + script + '\n</body>'));
  const zip = path.join(out, 'dawn-' + channel + '-' + version + '.zip');
  execFileSync(process.env.PYTHON || 'python', [path.join(__dirname, 'channel-zip.py'), to, zip],
    {input: JSON.stringify(names.sort())});
  const bytes = fs.readFileSync(zip);
  console.log(channel, bytes.length, 'bytes', hash(bytes), entry);
  if (channel === 'xsenplay' && bytes.length > 25 * 1024 ** 2) throw Error('XsenPlay ZIP exceeds 25 MiB');
}
(async () => {
  const assets = await resources();
  fs.mkdirSync(out, {recursive:true});
  await sharp(path.join(root, 'assets/cover.webp')).resize({width:800, height:470, position:'right'})
    .webp({quality:86}).toFile(path.join(out, 'dawn.webp'));
  for (const channel of (requested.length ? requested : channels)) await build(channel, assets);
})().catch((err) => { console.error(err); process.exitCode = 1; });
