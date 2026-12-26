'use strict';
// Capture the unmodified game and HUD at fixed 60 Hz simulation ticks.
// Nothing is mixed into the recording. The source soundtrack stays in the game.
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const {writeFileSync, mkdirSync} = require('node:fs');
const {resolve, join} = require('node:path');
const root = resolve(__dirname,'..');
const target = process.env.DAWN_PREVIEW || 'http://127.0.0.1:18196/dawn/';
if (!['localhost','127.0.0.1'].includes(new URL(target).hostname)) throw Error('Local preview required');
const output = join(root,'docs/publishing/media');
mkdirSync(output,{recursive:true});
const video = process.argv.includes('--video');

async function shoot(browser, width, height, group) {
  const mobile = height>width;
  const p = await browser.newPage({viewport:{width,height}, deviceScaleFactor:1, hasTouch:mobile, isMobile:mobile});
  const errors = [];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('response',r=>{if(r.status()>=400) errors.push(r.url());});
  await p.addInitScript(()=>{
    const native=window.requestAnimationFrame.bind(window);
    let next,now;
    window.requestAnimationFrame=f=>f.name==='loop' ? (next=f,1) : native(f);
    window.advanceFrame=()=>{
      now ??= performance.now();
      now += 1000/30;
      next(now);
    };
  });
  await p.goto(target,{waitUntil:'networkidle'});
  await p.evaluate(()=>document.fonts.ready);
  await p.getByRole('button',{name:'В бой',exact:true}).click();
  await p.getByRole('region',{name:'Бой'}).waitFor();
  await p.waitForTimeout(250);
  const movie=video && group==='desktop';
  let encoder;
  if(movie){
    encoder=spawn(process.env.FFMPEG || 'ffmpeg',[
      '-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg','-framerate','30','-i','pipe:0',
      '-an','-c:v','libx264','-threads','2','-pix_fmt','yuv420p','-crf','20','-preset','fast','-movflags','+faststart',
      join(output,'gameplay-16x9.mp4')
    ],{stdio:['pipe','ignore','inherit']});
  }
  const shots=new Map([[78,'bridge'],[151,'gate'],[205,'stars'],[293,'squad'],[377,'charge'],[501,'duel']]);
  const actions=new Map([[34,'+ArrowRight'],[46,'-ArrowRight'],[115,'+ArrowLeft'],[137,'-ArrowLeft'],
    [201,'Space'],[224,'+ArrowRight'],[239,'-ArrowRight'],[316,'+ArrowLeft'],[332,'-ArrowLeft'],
    [399,'+ArrowRight'],[411,'-ArrowRight'],[477,'Space']]);
  let frames=0;
  try{
    for(let frame=0;frame<600;frame++){
      const key=actions.get(frame);
      if(key?.startsWith('+')) await p.keyboard.down(key.slice(1));
      else if(key?.startsWith('-')) await p.keyboard.up(key.slice(1));
      else if(key) await p.keyboard.press(key);
      const ended=await p.evaluate(()=>{window.advanceFrame();return !document.querySelector('#modal').hidden});
      if(ended)break;
      if(movie||shots.has(frame)){
        const jpeg=await p.screenshot({type:'jpeg',quality:91,scale:'css'});
        if(shots.has(frame)) writeFileSync(join(output,group+'-'+shots.get(frame)+'.jpg'),jpeg);
        if(movie&&!encoder.stdin.write(jpeg)) await once(encoder.stdin,'drain');
      }
      frames++;
    }
  } finally {
    if(movie){
      const ended=once(encoder,'close');
      encoder.stdin.end();
      if((await ended)[0]!==0)throw Error('ffmpeg failed');
    }
    console.log(group,width,height,frames,'frames',errors);
    await p.close();
  }
  if(errors.length||frames<330)throw Error('Recording stopped early or has errors');
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM});
  try{
    await shoot(browser,1280,720,'desktop');
    await shoot(browser,720,1280,'phone');
    await shoot(browser,1200,600,'vk');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
