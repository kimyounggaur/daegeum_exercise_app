"""숨소리와 흔들림을 끄고, 배음 아닌 성분(접힘, 표 읽기 오차)과 딸깍 소리를 찾는다"""
import sys, glob, subprocess, numpy as np; sys.path.insert(0,'check')
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, get_window
from analyze import midi_of
def load(p): fs,x=wavfile.read(p); x=x.astype(np.float64); return fs,(x.mean(1) if x.ndim>1 else x)
fsr=int(sys.argv[1]) if len(sys.argv)>1 else 48000
subprocess.run(['node','tools/render.mjs','dry',f'{{"dir":"pure","fs":{fsr},"params":{{"humanize":0,"breath":0}}}}'],check=True,capture_output=True)
worst=(-999,''); 
for p in sorted(glob.glob('out/pure/*.wav')):
    fs,x=load(p); f0=440*2**((midi_of(p.split('_')[-1][:-4])-69)/12); seg=x[int(.9*fs):int(2.1*fs)]; n=len(seg); w=get_window('blackmanharris',n); X=np.abs(np.fft.rfft(seg*w))/(w.sum()/2); fr=np.fft.rfftfreq(n,1/fs)
    k=np.round(fr/f0); mask=(np.abs(fr-k*f0)>np.maximum(12,0.004*fr))&(fr>40); a1=X[(fr>f0*.97)&(fr<f0*1.03)].max(); lvl=20*np.log10(X[mask].max()/a1+1e-30); fw=fr[mask][np.argmax(X[mask])]
    if lvl>worst[0]: worst=(lvl,f"{p.split('/')[-1][:-4]} {fw:.0f}Hz")
print(f"[{fsr}Hz] 배음 아닌 성분의 최대: 기음보다 {worst[0]:.1f} dB ({worst[1]})")
# 딸깍: 숨소리만 끄고(흔들림은 켠 채) 14kHz 위의 순간 크기
subprocess.run(['node','tools/render.mjs','dry',f'{{"dir":"click","fs":{fsr},"params":{{"breath":0}}}}'],check=True,capture_output=True)
sos=butter(8,14000,'highpass',fs=fsr,output='sos'); worst=(-999,'')
for p in sorted(glob.glob('out/click/*.wav')):
    fs,x=load(p); y=np.abs(sosfilt(sos,x)); pk=20*np.log10(y.max()+1e-30); full=20*np.log10(np.abs(x).max()); t=np.argmax(y)/fs
    if pk-full>worst[0]: worst=(pk-full,f"{p.split('/')[-1][:-4]} t={t:.3f}s 절대 {pk:.1f} dBFS")
print(f"[{fsr}Hz] 14kHz 위 순간 최대: 전체 봉우리보다 {worst[0]:.1f} dB ({worst[1]})")
