'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const art = require('./artwork.cjs');
const sharp = require('sharp');
const version = require('../package.json').version;
const root = path.resolve(__dirname,'..');
const out = path.join(root, 'dist/publication');
const docs = 'docs/publishing/';
const media = docs + 'media/';
const movie = 'gameplay-16x9.mp4';
const text = (file) => fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n');
const save = (file,data) => {
  const target = path.join(out, file);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,data);
};
const copy = (from,to) => save(to,fs.readFileSync(path.join(root,from)));
const card = text(docs+'card.md').split('## Только для собственного сайта')[0]
  .replace(/Русская версия.*\n\n/,'').trim();
const channels = {
  yandex:'Сохранение поддерживается через аккаунт Яндекс Игр. В перерывах между боями возможна реклама площадки.',
  vk:'Начните игру во ВКонтакте. В перерывах между боями возможны объявления площадки.',
  ok:'Начните игру в Одноклассниках. В перерывах между боями возможны объявления площадки.',
  rustore:'Играйте без интернета. Сохранение остаётся на устройстве. При удалении приложения прогресс стирается.',
  xsenplay:'Войдите в XsenPlay, чтобы продолжить прерванный бой на другом устройстве.',
};
const capture = async (group,destination,width,height) => {
  const names = ['bridge','gate','stars','squad','charge','duel'];
  for (const [i,name] of names.entries()) {
    const source = media + group + '-' + name + '.jpg';
    const meta = await sharp(path.join(root,source)).metadata();
    if (meta.width !== width || meta.height !== height || meta.size > 3000000) throw Error(source);
    copy(source, destination + '/battle-0' + (i+1) + '.jpg');
  }
};
(async () => {
  await art(out);
  for (const [channel,note] of Object.entries(channels)) {
    const target = channel === 'yandex' ? channel + '/ru' : channel;
    save(target+'/card.md',card+'\n\n'+note+'\n');
    if (channel !== 'rustore') copy('dist/channels/dawn-'+channel+'-'+version+'.zip',channel+'/build/game.zip');
  }
  const apk = 'dawn-rustore-'+version+'-unsigned.apk';
  copy('dist/'+apk,'rustore/build/'+apk);
  copy('dist/channels/dawn.webp','xsenplay/dawn.webp');
  await capture('desktop','yandex/ru/desktop',1280,720);
  await capture('phone','yandex/ru/mobile',720,1280);
  await capture('vk','vk/screenshots',1200,600);
  await capture('vk','ok/media/screenshots',1200,600);
  await capture('phone','rustore/phone',720,1280);
  await capture('desktop','xsenplay/screenshots',1280,720);
  copy(media+movie,'yandex/ru/'+movie);
  copy(media+movie,'vk/video/promo.mp4');
  copy(media+movie,'ok/media/'+movie);
  copy(media+movie,'xsenplay/'+movie);
  copy(docs+'inventory.tsv','inventory.tsv');
  copy(docs+'channels.md','README.md');
  copy(docs+'channels.md','vk/launch.md');
  copy(docs+'channels.md','ok/launch.md');
  copy(docs+'channels.md','rustore/technical.md');
  const sums = [];
  for (const rel of fs.readdirSync(out,{recursive:true}).sort()) {
    const file = path.join(out,rel);
    if (!fs.statSync(file).isFile() || rel === 'SHA256SUMS') continue;
    const digest = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    sums.push(digest+'  '+rel.split(path.sep).join('/'));
  }
  save('SHA256SUMS',sums.join('\n')+'\n');
  console.log(sums.length,'files:',out);
})().catch(e => { console.error(e); process.exitCode = 1; });
