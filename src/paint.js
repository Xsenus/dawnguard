'use strict';
const Paint=(()=>{
  const names=['horde','lords','guard','relics','bridge','regions','regions2','ice','fire'];
  const images={};
  const field=document.querySelector('#field'), c=field.getContext('2d',{alpha:false});
  const dust=document.querySelector('#dust'), dc=dust.getContext('2d');
  const media=key=>window.embedded?.[key]||('assets/'+key);
  const ready=Promise.all(names.map(name=>{
    const i=images[name]=new Image();
    i.src=media(name+'.webp');return i.decode();
  }));
  let W,H,unit,zoom,ratio,particles=[],shakes=0,flash=0;
  let bg=document.createElement('canvas'),cached='';
  let lastDust=-100;
  const motes=Array.from({length:88},()=>[Math.random(),Math.random(),.5+1.6*Math.random(),Math.random()]);
  function size(){
    W=innerWidth;H=innerHeight;ratio=Math.min(devicePixelRatio||1,2,Math.max(1,1900/W));
    for(const [el,ct] of [[field,c],[dust,dc]]){
      el.width=Math.round(W*ratio);el.height=Math.round(H*ratio);
      ct.setTransform(ratio,0,0,ratio,0,0);
    }
    unit=Math.min(W*.134,H*.094);
    zoom=Math.max(1,Math.min(1.47,1.58-W/H*.37));
    cached='';
  }
  size();window.addEventListener('resize',size);
  function idle(t){
    if(t-lastDust<.033)return;
    lastDust=t;
    dc.clearRect(0,0,W,H);dc.fillStyle='#ffcf68';dc.shadowColor='#ff8400';dc.shadowBlur=6;
    for(const [x,y,r,k] of motes){
      dc.globalAlpha=(.46+.43*Math.sin(t*1.7+x*50))*r/2;
      dc.beginPath();dc.ellipse(W*x+Math.sin(k*10+t*.47)*23,H*(1-((y+t*.028*r)%1)),r*.73,r*1.4,.51,0,Math.PI*2);dc.fill();
    }
  }
  const screenY=y=>y*H;
  const half=y=>Math.min((.087+y*.337)*W*zoom,W*.491);
  const screenX=(x,y)=>W/2+x*half(y);
  const scale=y=>.48+.65*y;
  function background(b){
    const l=b.level;
    if(cached!==l.n){
      const ctx=bg.getContext('2d');
      bg.width=field.width;bg.height=field.height;
      ctx.scale(ratio,ratio);
      const key=l.region[2],i=images[key],v=l.region[3];
      const tiles=key.startsWith('regions')?2:1;
      const sw=i.width/tiles,sh=i.height/tiles;
      ctx.drawImage(i,sw*(v%tiles)+1,sh*Math.floor(v/tiles)+1,sw-2,sh-2,W*(1-zoom)/2,0,W*zoom,H);
      const tint=ctx.createLinearGradient(0,0,0,H);
      tint.addColorStop(0,'#000d1d60');tint.addColorStop(.42,'#110e0d10');tint.addColorStop(1,'#0c0b1336');
      ctx.fillStyle=tint;ctx.fillRect(0,0,W,H);
      if(Math.floor((l.n-1)/10)%2){ctx.fillStyle=['#3549a02f','#cb521624','#331c6b3b'][l.n%3];ctx.fillRect(0,0,W,H)}
      cached=l.n;
    }
    c.drawImage(bg,0,0,W,H);
    c.fillStyle=l.chapter===4?'#e1faff':l.chapter===3?'#aeff82':'#ffd788';
    for(const [x,y,r,k] of motes){
      c.globalAlpha=.35+.26*Math.sin(k*9+b.time*2);
      const falling=l.chapter===4||l.chapter===1;
      c.beginPath();c.arc(x*W+14*Math.sin(b.time*.81+r*3),H*((y+b.time*.034*r)%1)*(falling?1:-1)+(falling?0:H),r,0,Math.PI*2);c.fill();
    }
    c.globalAlpha=1;
  }
  function tile(sheet,idx,x,y,s){
    const i=images[sheet],n=sheet==='lords'?3:4,cell=i.width/n;
    let h=cell,sy=Math.floor(idx/n)*cell;
    if(sheet==='guard'&&idx>=8){if(idx<12)h=227;else sy=854,h=395}
    c.drawImage(i,cell*(idx%n)+2,sy+2,cell-4,h-4,x-s/2,y-s*h/cell,s,s*h/cell);
  }
  function oval(x,y,rx,ry,col,stroke=false){
    c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);
    if(stroke){c.strokeStyle=col;c.stroke()}else{c.fillStyle=col;c.fill()}
  }
  function line(x1,y1,x2,y2,col,lw){
    c.lineWidth=lw;c.strokeStyle=col;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();
  }
  function light(x,y,r,col,amt=.72){
    const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,col+'00');
    c.save();c.globalAlpha=amt;c.globalCompositeOperation='lighter';c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);c.restore();
  }
  function words(s,x,y,size,color='#ffeed1',max=900){
    c.font='600 '+size+'px Golos, sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.lineWidth=3.4;c.strokeStyle='#07161dd9';c.lineJoin='round';c.strokeText(s,x,y,max);c.fillStyle=color;c.fillText(s,x,y,max);
  }
  function gate(g,b){
    const y=screenY(g.y),r=half(g.y),u=Math.max(40,unit*scale(g.y)),w=r*.91;
    const h=Math.min(Math.max(54,u*1.42),H*.17);
    g.options.forEach((o,i)=>{
      const x=W/2+(i===0?-1:1)*r*.49;
      const [a,t]=Battle.label(o);
      const [lightCol,base]=o.kind==='drain'?['#ff7154','#921824']:o.kind==='mage'||o.kind==='weapon'?['#e3acff','#6032bb']:['eagle','dwarf','rain','power'].includes(o.kind)?['#ffdf78','#91551b']:['#7ffbff','#046686'];
      const lit=(b.x>=0?1:0)===i;
      c.save();c.translate(x,y);
      const back=c.createLinearGradient(0,-h,0,0);
      back.addColorStop(0,base+'ef');back.addColorStop(.66,base+'bd');back.addColorStop(1,lightCol+'70');
      c.shadowColor=lightCol;c.shadowBlur=lit?13:5;c.lineWidth=lit?2.5:1.6;c.strokeStyle=lightCol;
      c.beginPath();c.moveTo(-w/2,0);c.lineTo(-w/2,-h*.83);c.lineTo(-w*.36,-h*.95);c.lineTo(0,-h);c.lineTo(w*.36,-h*.95);c.lineTo(w/2,-h*.83);c.lineTo(w/2,0);c.closePath();
      c.fillStyle=back;c.fill();c.stroke();c.shadowBlur=0;
      line(-w/2,-3,w/2,-3,lightCol,1);
      for(const side of [-1,1]){
        const end=side*w/2;
        line(end,0,end,-h*.91,'#5e3b22',6);
        line(end,0,end,-h*.91,'#ffd991',3);
        oval(end,-h*.9,4,6,lightCol);
        for(let j=0;j<7;j++){
          const f=(j*.147+b.time*.89)%1;
          oval(end-side*(3+Math.sin(j*19+b.time)*4),-h*f*.9,1,1.8,'#fff7cd');
        }
      }
      if(o.kind==='weapon')tile('relics',o.v,0,-h*.38,h*.55);
      else words(a,0,-h*.62,Math.min(h*.405,w*.27),'#fffce7',w*.93);
      words(t,0,-h*.22,Math.max(12,Math.min(20,h*.21)),'#fffde5',w*.88);
      if(lit){
        c.beginPath();c.moveTo(0,-h-3);c.lineTo(-8,-h-14);c.lineTo(8,-h-14);c.closePath();c.fillStyle='#ffdf85';c.fill();
      }
      c.restore();
    });
  }
  function enemy(u,b){
    const big=u.boss,l=b.level;
    let s=unit*scale(u.y)*(big?2.55+.45*l.tier:u.type===8||u.type===5?1.24:u.type===4?.75:.96);
    const x=screenX(u.x,u.y),y=screenY(u.y);
    const phase=u.freeze>0?0:b.time*(u.type===4?16:10)+u.id*7;
    const step=Math.abs(Math.sin(phase));
    const idx=big?l.bossSprite:u.type?u.type+3:Math.floor(phase*.68)%4;
    oval(x,y,s*.40,s*.105,'#100d10a2');
    if(u.frost>0||u.freeze>0)light(x,y-s*.45,s*.79,'#75e0ff');
    if(u.dot>0)light(x,y-s*.5,s*.66,'#ff6323');
    if(big)light(x,y-s*.48,s*.78,l.tier===3?'#ff7300':'#95000b',.66);
    const sheet=big&&l.tier===3&&l.chapter<9?'lords':'horde';
    const elevation=step*s*(big?.016:.068);
    tile(sheet,idx,x,y-elevation,s);
    if(u.flash>0)light(x,y-s*.51,s*.52,'#fff1c8',u.flash*9);
    if(!big&&u.hp<u.max*.98&&s>22){
      const top=y-s*1.07;
      c.fillStyle='#220e16';c.fillRect(x-s*.32,top,s*.64,4);
      c.fillStyle='#f45b39';c.fillRect(x-s*.32,top,s*.64*u.hp/u.max,3);
    }
  }
  function friends(b){
    const y=.836,x=screenX(b.x,y),sy=screenY(y),s=unit;
    const amount=Math.min(46,b.followers), cols=Math.min(10,Math.ceil(Math.sqrt(amount*2)));
    const step=Math.min(unit*.53,W*.48/Math.max(1,cols));
    const base=World.clamp(x,Math.max(cols*step/2+8, W/2-half(.9)+cols*step*.45),Math.min(W-cols*step/2-8,W/2+half(.9)-cols*step*.45));
    const ink=World.heroes[b.hero][7];
    c.lineWidth=2;oval(x,sy,s*.51,s*.15,ink,true);
    for(let i=0;i<amount;i++){
      const row=Math.floor(i/cols),col=i%cols;
      let px=base+(col-(Math.min(cols,amount-row*cols)-1)*.5)*step+(row%2?step*.12:0);
      let py=sy+s*(.25+row*.34)+Math.sin(i+b.time*4)*1.5;
      const sz=Math.min(unit*.85,step*1.57);
      oval(px,py,sz*.34,sz*.12,'#150d16a3');
      tile('guard',Math.floor(b.time*8+i)%4,px,py,sz);
    }
    for(const [j,key] of ['mage','guard','dwarf'].entries()){
      for(let i=0;i<Math.min(3,b[key]);i++){
        const sx=World.clamp(x+((j+i)%2?-1:1)*s*(.78+(i+j)*.5),s*.39,W-s*.39);
        tile('guard',[4,5,7][j],sx,sy+s*(i*.25-.16+j*.07),s*.78);
      }
    }
    if(b.shield>0){light(x,sy-.39*s,s,'#75dbff',.46);oval(x,sy-.5*s,s*.84,s,'#96edff',true)}
    light(x,sy-.34*s,s*.65,ink,.44);
    tile('guard',12+b.hero,x,sy,s*1.03);
    for(let i=0;i<Math.min(4,b.eagle);i++){
      const sx=World.clamp(x+Math.cos(b.time*1.64+i*Math.PI*.71)*s*1.65,s*.53,W-s*.53);
      tile('guard',8+Math.floor(b.time*9+i)%4,sx,sy-s*(1.46+.22*Math.sin(b.time*3+i)),s*1.16);
    }
    const label=String(b.followers+1+b.mage+b.eagle+b.dwarf+b.guard);
    const f=clampSize(s*.26,14,24);
    const ty=sy-s*1.46;
    const tw=label.length*f*.7+19;
    c.lineWidth=1;c.strokeStyle='#ffdb81';c.fillStyle='#092a34ec';c.beginPath();c.roundRect(x-tw/2,ty-f*.7,tw,f*1.4,6);c.fill();c.stroke();
    words(label,x,ty,f);
  }
  const clampSize=World.clamp;
  function shot(p,b){
    const x=screenX(p.x,p.y),y=screenY(p.y)-unit*scale(p.y)*.48;
    const dx=x-screenX(p.u.x,p.u.y),dy=y-(screenY(p.u.y)-unit*.38);
    const d=Math.hypot(dx,dy)||1;
    const size=unit*.44;
    const grad=c.createLinearGradient(x,y,x+dx*size/d,y+dy*size/d);
    grad.addColorStop(0,p.color);grad.addColorStop(1,p.color+'00');
    line(x,y,x+dx*size/d,y+dy*size/d,grad,Math.max(2,unit*.053));
    if(p.kind==='flame'&&p.origin==='hero'){
      light(x,y,size*.7,'#ff560d',.92);tile('relics',11,x,y+size*.3,size*.7);
    }else if(['moon','bounce','stun'].includes(p.kind)&&p.origin==='hero'){
      c.save();c.translate(x,y);c.rotate(b.time*18);tile('relics',({moon:8,bounce:2,stun:7})[p.kind],0,size*.38,size*.76);c.restore();
    }else{
      light(x,y,unit*.13,p.color,.84);oval(x,y,2.4,2.4,'#ffffe8');
    }
  }
  function threat(a,b){
    const x=screenX(a.x,.84),y=screenY(.84),r=half(.84)*a.radius;
    const from=a.source||{x:a.x,y:0};
    const charge=1-a.life/a.max;
    const top=from.y*H;
    c.beginPath();c.moveTo(screenX(a.x-a.radius,from.y),top);c.lineTo(x-r,y);c.lineTo(x+r,y);c.lineTo(screenX(a.x+a.radius,from.y),top);c.closePath();
    c.fillStyle='rgba(255,24,0,'+(.085+charge*.19)+')';c.fill();
    c.strokeStyle='#ff5848';c.lineWidth=1;c.stroke();
    oval(x,y,r,unit*.27,'#ed260961');
    c.lineWidth=2.5;oval(x,y,r,unit*.27,'#ff9569',true);
    oval(x,y,r*charge,unit*.27*charge,'#ff4629b9');
    words('!',x,y+unit*.34,24,'#ffba94');
    const t=charge**1.8,px=screenX(from.x,from.y)*(1-t)+x*t,py=top*(1-t)+y*t;
    light(px,py,unit*.48,'#ff4200');oval(px,py,unit*.075,unit*.112,'#ffeaa0');
  }
  function fx(event,v,b,effects){
    function ring(px,py,col,s=1){
      particles.push({x:px,y:py,col,s,ring:true,life:.36,max:.36})
    }
    function burst(px,py,col,n){
      for(let i=0;i<n;i++){
        const a=Math.random()*Math.PI*2,f=Math.random()*.32+.036,t=Math.random()*.37+.22;
        particles.push({x:px,y:py,col,vx:Math.cos(a)*f,vy:Math.sin(a)*f-.14,life:t,max:t});
      }
    }
    if(event==='impact'){
      const {p,u}=v;
      if(['ice','blast','stun','rift','flame'].includes(p.kind))ring(u.x,u.y,p.color,.74);
      burst(u.x,u.y-.019,p.color,3);
    }
    if(event==='death')burst(v.x,v.y-.018,'#ffce72',7);
    if(event==='hurt'){shakes=.22;flash=.39}
    if(event==='gate'||event==='coin'){burst(b.x,.77,'#7effda',40);ring(b.x,.83,'#9bffd5',2.2)}
    if(event==='chain')particles.push({...v,zap:true,life:.19,max:.19});
    if(event==='land'){ring(v.x,.84,'#ff5140',1.45);burst(v.x,.84,'#ff5731',15)}
    if(event==='boss'||event==='fall')shakes=.45;
    if(event==='fall'){burst(v.x,v.y,'#ffcf6a',80);ring(v.x,v.y,'#fff2a3',4)}
    if(event==='skill'){
      shakes=.3;
      for(let i=0;i<18;i++)burst(Math.random()*1.7-.85,Math.random()*.8,v[7],7);
      ring(b.x,.79,v[7],9);
      particles.push({cover:true,life:.55,max:.55,col:v[7]});
    }
    if(!effects)shakes=0;
    if(particles.length>460)particles.splice(0,particles.length-460);
  }
  function paint(b,dt){
    c.save();shakes=Math.max(0,shakes-dt);
    if(shakes>0)c.translate((Math.random()-.5)*24*shakes,(Math.random()-.5)*24*shakes);
    background(b);
    for(const a of b.threats)threat(a,b);
    for(const u of b.units.slice().sort((a,d)=>a.y-d.y))enemy(u,b);
    for(const p of b.shots)shot(p,b);
    for(const o of b.drops){
      const x=screenX(o.x,o.y),y=screenY(o.y),s=unit*.61;
      light(x,y,s,'#ffee64',.8);
      oval(x,y,s*.59,s*.59,'#132820cf');c.lineWidth=2;oval(x,y,s*.59,s*.59,'#ffe9a8',true);
      tile(['coin','heal'].includes(o.kind)?'relics':'guard',{coin:12,heal:9,mage:4,eagle:9,guard:5,dwarf:7}[o.kind],x,y+s*.46,s*.9);
    }
    if(b.gate)gate(b.gate,b);
    friends(b);
    c.globalCompositeOperation='lighter';
    particles=particles.filter(p=>{
      p.life-=dt;if(p.life<=0)return false;
      const k=p.life/p.max;
      c.globalAlpha=k;
      if(p.cover){c.globalAlpha=k*.32;c.fillStyle=p.col;c.fillRect(0,0,W,H)}
      else if(p.zap){
        let x=screenX(p.from.x,p.from.y),y=screenY(p.from.y)-unit*.33;
        for(let i=5;i>0;i--){
          const nx=x+(screenX(p.to.x,p.to.y)-x)/i+(i===1?0:Math.random()*18-9);
          const ny=y+(screenY(p.to.y)-unit*.33-y)/i;
          line(x,y,nx,ny,p.color,2.3);x=nx;y=ny;
        }
      } else if(p.ring){
        c.lineWidth=3*k;
        oval(screenX(p.x,p.y),screenY(p.y),unit*p.s*(1-k),unit*p.s*.52*(1-k),p.col,true);
      }else{
        p.x+=dt*p.vx;p.y+=dt*p.vy;p.vy+=dt*.75;
        const x=screenX(p.x,p.y),y=screenY(p.y);
        line(x,y,x+p.vx*27,y+p.vy*22,p.col,2.5*k);
      }
      return true;
    });
    c.restore();
    if(flash>0){c.fillStyle='rgba(230,20,20,'+flash*.48+')';c.fillRect(0,0,W,H);flash=Math.max(0,flash-dt)}
  }
  function clear(){particles=[];shakes=flash=0}
  return {ready,idle,paint,fx,clear,media,aim:x=>(x-W/2)/half(.823)};
})();
