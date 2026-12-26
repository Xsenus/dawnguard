'use strict';
// Web-only textures. One 192px cell is enough for the smaller battle canvas.
// Keep the original atlases for high quality, large screens and standalone play.
const path = require('node:path');
const { execFileSync } = require('node:child_process');
for (const atlas of ['guard', 'horde', 'relics']) {
  execFileSync(
    'convert',
    [
      atlas + '.webp',
      '-filter',
      'Lanczos',
      '-resize',
      '768x768',
      '-quality',
      '90',
      '-define',
      'webp:method=6',
      atlas + '-mini.webp',
    ],
    { cwd: path.join(__dirname, '..', 'assets') },
  );
}
