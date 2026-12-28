import os,json,wave,subprocess
import numpy as np
from pathlib import Path
src=Path('/workspace/dawnguard')
parts=[]
def add(name,file,start,end,fade=0.07):
 p=file+'.wav' if not file.endswith('.mp3') else str(src/'assets/audio'/file)
 a=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',p,'-ac','1','-ar','32000','-f','f32le','-']),dtype='<f4').copy()[int(start*32000):int(end*32000)]
 peak=np.abs(a).max()
 idx=np.nonzero(np.abs(a)>peak*.05)[0][0]
 a=a[max(idx-550,0):];a*=.78/peak
 a[:32]*=np.linspace(0,1,32)
 n=min(int(fade*32000),int(.24*len(a)))
 a[-n:]*=np.linspace(1,0,n)
 parts.append((name,a))
 print(name,len(a)/32000,int(20*np.log10(peak)),round(10*np.log10((a*a).mean()),1))
def export(data,filename):
 subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar','32000','-ac','1','-i','-','-codec:a','libmp3lame','-q:a','2',filename],input=data.astype('<f4').tobytes(),check=True)
add('tick','interface',0,.26)
add('open','interface',1.45,2.2)
add('close','interface',4.26,4.98)
add('locked','interface',10.3,11)
add('coin','interface',7.72,9.78,.16)
add('equip','draw',0,.93)
add('forge','hit.mp3',0,.75)
add('pick','pick.mp3',0,1.67,.24)
add('bow','bow.mp3',0,.48)
add('pierce','metal',1.9,2.7)
add('bounce','axe',.01,.67)
add('ice','arcana',.055,1.22,.21)
add('blast','arcana',2,3.44,.34)
add('chain','arcana',3.92,4.83,.18)
add('venom','metal',0,.31)
add('stun','events',9.97,11.19,.25)
add('moon','metal',9.93,10.6)
add('sun','arcana',6.08,7.47,.2)
add('rift','arcana',7.99,8.8)
add('flame','arcana',8.93,10.48,.21)
add('grunt','beasts',0,.97)
add('snarl','beasts',1.97,2.99)
add('wolf','beasts',4.02,5.08)
add('eagle','beasts',8.05,9.38,.2)
add('slain','beasts',9.98,11.92,.17)
add('impact','events',0,.42)
add('break','events',1.98,3.71,.26)
add('rock','events',4.07,6.54,.4)
add('horn','events',7.97,9.94,.39)
add('quake','events',11.97,14.23,.3)
add('warning','warning',0,.92)
add('arrows','barrage',0,2.18,.24)
add('roar','roar',0,2.58,.22)
add('victory','finish',0,3.36,.32)
add('defeat','finish',3.92,6.51,.3)
add('march','march',0,14,.01)
# crossfade the original tape to loop it
x=parts[-1][1]
n=16000
x[-n:]=x[-n:]*np.linspace(1,0,n)+x[:n]*np.linspace(0,1,n)
parts[-1]=('march',x[n:])
gap=np.zeros(3200);idx=len(gap); manifest={}
for name,a in parts:
 manifest[name]=[round(idx/32000,5),round(len(a)/32000,5)]
 idx+=len(a)+len(gap)
bank=np.concatenate([gap]+[k for _,a in parts for k in (a,gap)])
export(bank, str(src/'assets/audio/realm.mp3'))
print('total',len(bank)/32000)
open('indexes','w').write(json.dumps(manifest))
