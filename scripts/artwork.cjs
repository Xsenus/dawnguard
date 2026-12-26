'use strict';
// Export the existing game artwork at the catalog sizes; no synthetic gameplay.
const {mkdirSync} = require('node:fs');
const {join, dirname} = require('node:path');
const sharp = require('sharp');
const art = join(__dirname, '../assets/cover.webp');
async function exportArt(root) {
  const destination = (file) => {
    const out = join(root, file);
    mkdirSync(dirname(out), {recursive:true});
    return out;
  };
  const icons = {
    'yandex/common/icon.png':512, 'vk/icons/universal-576.png':576,
    'vk/icons/catalog-278.png':278, 'vk/icons/small-150.png':150,
    'vk/icons/favicon-32.png':32, 'ok/media/icon.png':576, 'rustore/icon.png':512,
    'web/preview/favicon.png':32, 'web/preview/icon.png':512,
  };
  const covers = {
    'yandex/common/cover.png':[800,470], 'vk/images/snippet-1120.png':[1120,630],
    'ok/media/cover.png':[1120,630], 'web/preview/cover.png':[1200,630],
  };
  for (const [name, size] of Object.entries(icons))
    await sharp(art).extract({left:1096, top:0, width:550, height:550}).resize(size,size)
      .removeAlpha().png().toFile(destination(name));
  for (const [name, [width,height]] of Object.entries(covers))
    await sharp(art).resize({width,height,position:'right'}).removeAlpha().png().toFile(destination(name));
}
if (require.main === module) exportArt(join(__dirname, '../dist/publication')).catch((err) => {
  console.error(err);
  process.exitCode=1;
});
module.exports = exportArt;
