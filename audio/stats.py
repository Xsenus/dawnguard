import numpy as np,wave
for n in 'metal arcana interface beasts events finish march'.split():
 w=wave.open(n+'.wav'); x=np.frombuffer(w.readframes(w.getnframes()),dtype='int16').reshape(-1,w.getnchannels()).astype(float).mean(1)/32768
 pk=np.max(np.abs(x.reshape(-1,w.getframerate()//20)),axis=1)
 print(n,10*np.log10(np.mean(x*x)))
 for t in range(0,len(pk),20):
  print(t,''.join(' .:oX#'[min(5,max(0,int(5.5+np.log10(max(1e-5,y))*2)))] for y in pk[t:t+20]))
