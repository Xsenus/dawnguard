'use strict';
// Package the browser game with its images, audio and fonts in a single document.
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const memo = {};
function embed(f) {
  const key = f.replace(/^assets\//, '');
  if (memo[key]) return memo[key];
  const mime = { '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf' }[
    path.extname(f)
  ];
  if (!mime) throw new Error('Unsupported asset: ' + f);
  const url =
    'data:' + mime + ';base64,' + fs.readFileSync(path.join(__dirname, 'assets', key)).toString('base64');
  return (memo[key] = url);
}
// Refer to shared textures by CSS variable, so each resource is encoded once.
const textures = new Set([
  'guard.webp',
  'relics.webp',
  'cover.webp',
  'mythic.webp',
  'sentinels.webp',
  'ascendants.webp',
  'eclipse.webp',
  'zenith.webp',
  'storm.webp',
  'verdant.webp',
  'grove.webp',
  'astral.webp',
  'solstice.webp',
  'celestial.webp',
  'dragon.webp',
  'aurora.webp',
  'tempest.webp',
  'jade.webp',
  'meridian.webp',
  'tides.webp',
  'dream.webp',
  'spire.webp',
  'ember.webp',
  'chronos.webp',
  'carillon.webp',
]);
const variable = (name) => '--img-' + path.basename(name, '.webp');
const css = read('style.css').replace(/url\(\s*['"]?(assets\/[^'")\s]+)['"]?\s*\)/g, (_, src) =>
  textures.has(path.basename(src)) ? 'var(' + variable(src) + ')' : 'url(' + embed(src) + ')',
);
let html = read('index.html')
  .replace(/<link rel="preload"[^>]*>/g, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => '<style>' + css + '</style>')
  .replace('assets/star.svg', () => embed('star.svg'))
  .replace(/<script src="([^"]+)"><\/script>/g, (_, src) => '<script>\n' + read(src) + '\n</script>');
const files = {};
for (const name of [
  'bridge',
  'ice',
  'fire',
  'regions',
  'regions2',
  'regions3',
  'regions4',
  'regions5',
  'regions6',
  'regions7',
  'regions8',
  'regions9',
  'regions10',
  'regions11',
  'regions12',
  'regions13',
  'regions14',
  'regions15',
  'regions16',
  'regions17',
  'regions18',
  'regions19',
  'regions20',
  'regions21',
  'regions22',
  'regions23',
  'regions24',
  'carillon',
  'chronos',
  'ember',
  'spire',
  'dream',
  'tides',
  'meridian',
  'jade',
  'tempest',
  'aurora',
  'dragon',
  'celestial',
  'solstice',
  'astral',
  'grove',
  'verdant',
  'storm',
  'zenith',
  'eclipse',
  'ascendants',
  'sentinels',
  'mythic',
  'horde',
  'guard',
  'relics',
  'lords',
  'cover',
])
  files[name + '.webp'] = embed(name + '.webp');
for (const name of fs.readdirSync(path.join(__dirname, 'assets/audio')))
  files['audio/' + name] = embed('audio/' + name);
const initStyles = [...textures]
  .map(
    (name) =>
      'document.documentElement.style.setProperty("' +
      variable(name) +
      '","url("+window.embedded["' +
      name +
      '"]+")")',
  )
  .join('\n');
html = html.replace(
  '</head>',
  () => '<script>window.embedded=' + JSON.stringify(files) + ';\n' + initStyles + '\n</script></head>',
);
const fontLicenses = ['cormorantgaramond', 'golostext']
  .map((name) => read('assets/fonts/' + name + '-LICENSE.txt'))
  .join('\n');
html = html.replace(
  '</body>',
  () => '<script type="text/plain" id="font-licenses">\n' + fontLicenses + '\n</script>\n</body>',
);
if (/<script src=|<link rel="stylesheet"|url\(['"]?assets\//.test(html))
  throw new Error('Unresolved resource in portable build');
const out = path.join(__dirname, 'dist');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'Dawn.html'), html);
console.log('Portable game saved to dist/Dawn.html');
