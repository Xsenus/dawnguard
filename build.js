'use strict';
// Build a portable edition that works from a file URL, with no network or third party dependencies.
const fs=require('node:fs');
const path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const memo={};
function embed(f){
  const key=f.replace(/^assets\//,'');
  if(memo[key])return memo[key];
  const mime={'.webp':'image/webp','.mp3':'audio/mpeg','.svg':'image/svg+xml','.ttf':'font/ttf'}[path.extname(f)];
  const url='data:'+mime+';base64,'+fs.readFileSync(path.join(__dirname,'assets',key)).toString('base64');
  return memo[key]=url;
}
const css=read('style.css').replace(/url\('([^']+)'\)/g,(_,src)=>'url('+embed(src)+')');
let html=read('index.html').replace(/<link rel="preload".+>/,'').replace(/<link rel="stylesheet".+>/,()=>'<style>'+css+'</style>')
.replace('assets/star.svg',()=>embed('star.svg')).replace(/<script src="([^"]+)"><\/script>/g,(_,src)=>'<script>\n'+read(src)+'\n</script>');
const files={};
for(const name of ['bridge','ice','fire','regions','regions2','horde','guard','relics','lords'])files[name+'.webp']=embed(name+'.webp');
for(const name of fs.readdirSync('assets/audio'))files['audio/'+name]=embed('audio/'+name);
html=html.replace('</head>',()=>'<script>window.embedded='+JSON.stringify(files)+'</script></head>');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/Dawn.html',html);
console.log('Portable game saved to dist/Dawn.html');
