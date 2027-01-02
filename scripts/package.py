"""Reproducible site archives. Only the files explicitly listed here can ship."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from hashlib import sha256
import json
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
version = json.loads((root / 'package.json').read_text())['version']
public = [
    'index.html', 'style.css', 'assets/star.svg',
    *('src/' + s + '.js' for s in 'app battle cloud lesson paint replay sound world'.split()),
    *('assets/' + s + '.webp' for s in 'guard-mini horde-mini relics-mini armory roster bridge cover faces fire guard horde ice lords lobby regions regions2 regions3 regions4 regions5 regions6 regions7 regions8 regions9 regions10 regions11 regions12 regions13 regions14 regions15 regions16 regions17 regions18 regions19 regions20 regions21 regions22 regions23 regions31 airship regions30 talisman regions29 bloom regions28 plume regions27 gale regions26 prism regions25 corona regions24 carillon chronos ember spire dream tides meridian jade tempest aurora dragon celestial solstice astral grove verdant storm zenith eclipse ascendants sentinels relics mythic portraits'.split()),
    *('assets/audio/' + s + '.mp3' for s in 'dawn realm siege'.split()),
    *('assets/fonts/' + s + ext for s in ['cormorantgaramond','golostext'] for ext in ['.ttf','-LICENSE.txt']),
]
private = ['server.js','server/api.js','server/profile.js','server/simulation.js','server/shop.js',
           'scripts/backup.js','scripts/demo.js','scripts/revoke.js','docs/publishing/commerce.md','package.json','docs/publishing/web.md']

def pack(kind, files):
    out = dist / f'dawn-{kind}-{version}.zip'
    with ZipFile(out, 'w') as archive:
        for name in sorted(files):
            p = root / name
            if p.resolve() != p or not p.is_file():
                raise ValueError(name)
            item = ZipInfo(name, (2020,1,1,0,0,0))
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            data = p.read_bytes()
            if p.suffix in {'.js', '.json', '.css', '.svg', '.html', '.txt', '.md'}:
                data = data.replace(b'\r\n', b'\n')
            if name == 'package.json':
                manifest = json.loads(data)
                manifest.pop('devDependencies', None)
                manifest['scripts'] = {k: manifest['scripts'][k] for k in ['start','backup','demo','revoke']}
                data = (json.dumps(manifest, indent=2) + '\n').encode()
            archive.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(out) as archive:
        if archive.testzip() or archive.namelist() != sorted(files):
            raise ValueError(out)
    return out

dist.mkdir(exist_ok=True)
client, server = pack('web',public), pack('server',private)
# Only the extracted release is visible to the test process. No real accounts.
with tempfile.TemporaryDirectory() as sandbox:
    for item in (client,server):
        with ZipFile(item) as archive:
            archive.extractall(sandbox)
    subprocess.run(['node', '-e', r'''
const {createServer}=require('./server.js');
const assert=require('node:assert/strict');
const server=createServer({file:':memory:',origin:''});
server.listen(0,'127.0.0.1',async()=>{
  try{
    const root='http://127.0.0.1:'+server.address().port;
    const html=await (await fetch(root)).text();
    assert.ok(html.includes('id="profile"'));
    for(const [,url] of html.matchAll(/(?:src|href)="((?:assets|src)\/[^"]+|style.css)"/g)){
      const r=await fetch(root+'/'+url);
      assert.equal(r.status,200,url);
      await r.arrayBuffer();
    }
    const api=async(path,body,cookie='')=>{
      const r=await fetch(root+'/api/'+path,{method:body?'POST':'GET',
      headers:{'X-Dawn':'1','Content-Type':'application/json',cookie},body:body?JSON.stringify(body):undefined});
      assert.equal(r.status,200,path);
      return {data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}
    }
    assert.equal((await api('shop')).data.enabled,false);
    for (const asset of ['guard-mini','horde-mini','relics-mini','lobby','armory','roster','regions3','regions4','regions5','regions6','regions7','regions8','regions9','regions10','regions11','regions12','regions13','regions14','regions15','regions16','regions17','regions18','regions19','regions20','regions21','regions22','regions23','regions31','airship','regions30','talisman','regions29','bloom','regions28','plume','regions27','gale','regions26','prism','regions25','corona','regions24','carillon','chronos','ember','spire','dream','tides','meridian','jade','tempest','aurora','dragon','celestial','solstice','astral','grove','verdant','storm','zenith','eclipse','ascendants','sentinels','mythic','portraits'])assert.equal((await fetch(root+'/assets/'+asset+'.webp')).status,200);
    const creds={name:'QA_Test',password:crypto.randomUUID()};
    const {data:{profile:p},cookie}=await api('register',creds);
    const Replay=require('./src/replay'),Battle=require('./src/battle');
    const run=Replay.create(1,p.state,crypto.randomUUID()), b=new Battle(1,p.state);
    while(b.status==='battle' && run.steps<10800)Replay.step(b,run,false);
    await api('sync',{player:p.id,id:run.id,type:'fight',revision:0,run},cookie);
    assert.equal((await api('login',creds)).data.profile.state.next,2);
    assert.equal((await api('leaderboard')).data.top.length,1);
  }finally{server.close()}
});
'''], cwd=sandbox,check=True)
files = (client,server,dist/'Dawn.html')
checks = ''.join(sha256(p.read_bytes()).hexdigest()+'  '+p.name+'\n' for p in files)
(dist/'SHA256SUMS').write_text(checks,encoding='utf-8')
print('Isolated web + server checks passed.\n'+checks)
