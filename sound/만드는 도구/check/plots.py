import sys, glob, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from scipy.io import wavfile
from scipy.signal import spectrogram
d=sys.argv[1]; out=sys.argv[2]; files=sorted(glob.glob(d+'/*.wav'))
pick=[0,5,11,12,14,17,22,24,27,29]
fig,ax=plt.subplots(2,5,figsize=(22,8))
for a,i in zip(ax.ravel(),pick):
    fs,x=wavfile.read(files[i]); x=x.astype(float); x=x.mean(1) if x.ndim>1 else x
    f,t,S=spectrogram(x,fs,nperseg=2048,noverlap=1792,window='hann'); a.pcolormesh(t,f/1000,10*np.log10(S+1e-16),vmin=-130,vmax=-40,shading='auto',cmap='magma'); a.set_ylim(0,14); a.set_title(files[i].split('/')[-1][:-4].replace('_',' ').encode('ascii','ignore').decode()+f' #{i+1}')
plt.tight_layout(); plt.savefig(out+'_spec.png',dpi=70); plt.close()
fig,ax=plt.subplots(5,6,figsize=(24,15))
for a,p in zip(ax.ravel(),files):
    fs,x=wavfile.read(p); x=x.astype(float); x=x.mean(1) if x.ndim>1 else x; seg=x[int(.9*fs):int(2.1*fs)]; w=np.blackman(len(seg)); X=20*np.log10(np.abs(np.fft.rfft(seg*w))/(w.sum()/2)+1e-12); fr=np.fft.rfftfreq(len(seg),1/fs)
    a.plot(fr/1000,X,lw=.5); a.set_xlim(0,12); a.set_ylim(-120,-10); a.set_title('#'+p.split('/')[-1][:2]+' '+p.split('_')[-1][:-4],fontsize=9); a.grid(alpha=.3)
plt.tight_layout(); plt.savefig(out+'_ltas.png',dpi=60); plt.close()
