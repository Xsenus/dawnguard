'use strict';
// Optional asset pipeline. Pack the game art into two small WebP sheets for
// menus. Only rerun when adding art. Release builds use the checked-in sheets.
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const assert = require('node:assert/strict');
const W = require('../src/world');
const assets = path.join(__dirname, '..', 'assets');
const chapters = [
  'sentinels',
  'ascendants',
  'eclipse',
  'zenith',
  'storm',
  'verdant',
  'grove',
  'astral',
  'solstice',
  'celestial',
  'dragon',
  'aurora',
  'tempest',
  'jade',
  'meridian',
  'tides',
  'dream',
  'spire',
  'ember',
  'chronos',
  'carillon',
  'corona',
  'prism',
  'gale',
  'plume',
  'bloom',
  'talisman',
  'airship',
];
// Source rows differ slightly in height on the early atlases.
const crop = {
  eclipse: [296, 630, 918],
  zenith: [301, 623, 909],
  storm: [302, 625, 920],
  verdant: [306, 627, 940],
  solstice: [294, 597, 891],
  celestial: [306, 621, 908],
  dragon: [295, 625, 935],
  aurora: [303, 627, 935],
  tempest: [310, 627, 936],
  ember: [316, 626, 928],
  chronos: [313, 627, 932],
};
const convert = (args) => execFileSync('convert', args, { cwd: assets });
function pack(name, columns, rows, size, entries) {
  assert.equal(entries.length, columns * rows);
  const args = [];
  for (const [sheet, index, n = 4] of entries) {
    // Normalize input dimensions, including 1256px sprite sets.
    const span = 1254 / n,
      row = Math.floor(index / n),
      x = Math.round((index % n) * span);
    const sizes = [0, ...(crop[sheet] || [313, 627, 941]), 1254];
    const y = n === 4 ? sizes[row] : row * span,
      h = n === 4 ? sizes[row + 1] - y : span;
    args.push(
      '(',
      sheet + '.webp',
      '-resize',
      '1254x1254!',
      '-gravity',
      'NorthWest',
      '-crop',
      Math.floor(span) - 6 + 'x' + (h - 6) + '+' + (x + 3) + '+' + (y + 3),
      '+repage',
      '-resize',
      size - 2 + 'x' + (size - 2) + '!',
      '-background',
      'none',
      '-gravity',
      'center',
      '-extent',
      size + 'x' + size,
      ')',
    );
  }
  // Append each row separately to keep the canvas bounded.
  const lines = [];
  const cell = args.length / entries.length;
  for (let row = 0; row < rows; row++)
    lines.push('(', ...args.slice(row * cell * columns, (row + 1) * cell * columns), '+append', ')');
  convert([
    '-regard-warnings',
    ...lines,
    '-append',
    '-define',
    'webp:method=6',
    '-quality',
    '84',
    name + '.webp',
  ]);
}
const portraits = W.heroes.map((_, i) =>
  i < 8 ? [i < 4 ? 'faces' : 'portraits', i % 4, 2] : [chapters[(i - 8) >> 2], i % 4],
);
const gear = Array.from({ length: W.weapons.length + 4 }, (_, i) =>
  i < 16 ? ['relics', i] : i < 20 ? ['mythic', i - 4] : [chapters[(i - 20) >> 2], 8 + (i % 4)],
);
// The first expansion used separate icons for its four weapons and relics.
for (let i = 4; i < 8; i++) gear.push(['mythic', i]);
pack('roster', 4, portraits.length / 4, 144, portraits);
pack('armory', 4, gear.length / 4, 112, gear);
// Top row matches the four navigation buttons. Bottom row is the coin,
// shop jewel, and the two starting portraits. Full atlases wait for a collection.
pack('lobby', 4, 2, 144, [
  ...[0, 1, 2, 3].map((i) => ['nav', i, 2]),
  gear[12],
  gear[18],
  portraits[0],
  portraits[1],
]);
