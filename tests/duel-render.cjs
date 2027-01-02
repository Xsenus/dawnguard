'use strict';
// The same battle scenes at phone resolution, including Canvas rasterisation.
// No background-tab rAF or network/load time in the frame samples.
const assert = require('node:assert/strict');
const { createServer } = require('../server');
const { launch, stopFrames } = require('./art-browser.cjs');
async function profile() {
  const server = createServer({ file: ':memory:', origin: '', env: {} });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await launch();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await stopFrames(page);
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.evaluate(async () => {
      document.querySelector('#home').hidden = true;
      document.querySelector('#arena').hidden = false;
      await document.fonts.ready;
    });
    for (const quality of ['high', 'low']) {
      const result = await page.evaluate(async quality => {
        Paint.quality(quality);
        const ctx = document.querySelector('#field').getContext('2d');
        const result = {};
        for (const [name,n] of [['crowd', 1200], ['duel', 10], ['elite', 50], ['final', 12600]]) {
          Paint.clear();
          const kit = {...World.fresh(), next:n};
          await Paint.prepare(n,kit);
          const b = new Battle(n,kit);
          b.gate = null;
          if (name === 'crowd') {
            b.units = Array.from({length:135}, (_,id)=>({...b.units[0],id,type:id%9,
              hp:50,max:100,x:((id*97)%109)/63-0.87,y:0.11+((id*103)%137)/263}));
          } else {
            b.startDrill();
            Object.assign(b.boss, {attack:0.19,y:0.483});
            b.followers = 55;
            for (let i=0;i<3;i++) b.warn((i-1)*0.63,0.17,1.3,1,b.boss);
            for (const a of b.threats) a.life = 0.11;
          }
          function frame() {
            b.time += 1/60;
            Paint.paint(b,1/60);
            ctx.getImageData(0,0,1,1);
          }
          for (let i=0;i<30;i++) frame();
          const samples=[];
          for (let round=0;round<12;round++) {
            const start=performance.now();
            for (let i=0;i<20;i++) frame();
            samples.push((performance.now()-start)/20);
          }
          samples.sort((a,b)=>a-b);
          result[name] = {medianMs:+samples[6].toFixed(2),p90Ms:+samples[10].toFixed(2)};
        }
        return result;
      },quality);
      console.log(quality, JSON.stringify(result));
    }
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    server.close();
    server.closeAllConnections();
  }
}
profile().catch(e=>{ console.error(e); process.exitCode=1; });
