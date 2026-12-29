"""시간에 따른 변화: 기음과 청 대역이 차는 모습, 농음의 빠르기와 폭, 흔들림을 끈 음높이"""
import sys, glob, subprocess, numpy as np; sys.path.insert(0,'check')
from scipy.io import wavfile
from scipy.signal import stft, hilbert, butter, sosfiltfilt
from analyze import midi_of, analyze
def load(p): fs,x=wavfile.read(p); x=x.astype(float); return fs,(x.mean(1) if x.ndim>1 else x)
def track(p):
    fs,x=load(p); pitch=p.split('_')[-1][:-4]; f0=440*2**((midi_of(pitch)-69)/12)
    f,t,Z=stft(x,fs,nperseg=1024,noverlap=1024-128,window='hann'); A=np.abs(Z)
    i1=(f>f0*0.85)&(f<f0*1.15); ib=(f>max(1500,2.5*f0))&(f<9000)
    return t, A[i1].max(0), np.sqrt((A[ib]**2).sum(0))
print('== 소리가 차는 모습 (ms: 기음이 끝 크기의 50%, 90%에 이르는 때 / 청 대역이 50%, 90%에 이르는 때) ==')
for no in (1,12,13,15,24,25,27):
    p=sorted(glob.glob('out/dry/*.wav'))[no-1]; t,a1,ab=track(p); s=(t>1.0)&(t<2.0); e1,eb=a1[s].mean(),ab[s].mean(); on=0.05
    g=lambda a,e,q: (t[np.argmax(a>q*e)]-on)*1000
    print(f"{p.split('/')[-1][:-4]:<14s} 기음 {g(a1,e1,.5):4.0f} {g(a1,e1,.9):4.0f} | 청 대역 {g(ab,eb,.5):4.0f} {g(ab,eb,.9):4.0f} | 청/기음 {20*np.log10(eb/e1):.1f} dB")
def f0track(p,f0):
    fs,x=load(p); sos=butter(4,[f0*0.7,f0*1.4],'bandpass',fs=fs,output='sos'); y=sosfiltfilt(sos,x); ph=np.unwrap(np.angle(hilbert(y))); fi=np.diff(ph)*fs/(2*np.pi); return fs,fi,np.abs(hilbert(y))
print('== 농음 (임 B♭4) ==')
for v in (0.3,0.6,1.0):
    subprocess.run(['node','tools/render.mjs','dry',f'{{"dir":"vib_{v}","hold":4.0,"params":{{"vibrato":{v},"humanize":0}}}}'],check=True,capture_output=True)
    p=sorted(glob.glob(f'out/vib_{v}/*.wav'))[12]; f0=440*2**(1/12); fs,fi,am=f0track(p,f0); c=1200*np.log2(np.maximum(fi,1)/f0); h=int(.02*fs); c=np.convolve(c,np.ones(h)/h,'same'); am=np.convolve(am,np.ones(h)/h,'same')
    for a,b in ((0.6,1.2),(1.5,2.5),(3.0,4.0)):
        s=c[int(a*fs):int(b*fs)]; s0=s-s.mean(); zc=np.where((s0[:-1]<0)&(s0[1:]>=0))[0]; rate=(len(zc)-1)/((zc[-1]-zc[0])/fs) if len(zc)>2 else 0; A=am[int(a*fs):int(b*fs)]
        print(f"  농음 {v}: {a:.1f}~{b:.1f}s 빠르기 {rate:.2f} Hz, 폭 ±{(s.max()-s.min())/2:.1f} 센트, 가운데 {s.mean():+.2f} 센트, 크기 흔들림 ±{20*np.log10(A.max()/A.min())/2:.2f} dB")
print('== 흔들림을 끈 음높이 (humanize 0, 농음 0) ==')
subprocess.run(['node','tools/render.mjs','dry','{"dir":"exact","params":{"humanize":0}}'],check=True,capture_output=True)
c=[analyze(p)['cents'] for p in sorted(glob.glob('out/exact/*.wav'))]; print(f"  30음 센트 오차: 최대 절대값 {max(map(abs,c)):.3f}, 평균 {np.mean(c):+.3f}")
