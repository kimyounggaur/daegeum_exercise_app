"""뽑은 30음을 잰다: 음높이, 배음, 청 대역, 숨소리, 들리는 크기, 소리 나는 시간.  python3 check/analyze.py out/dry [--json 파일]"""
import sys, json, glob, os, numpy as np
from scipy.io import wavfile
from scipy.signal import lfilter, get_window
NAMES={'C':0,'Db':1,'D':2,'Eb':3,'E':4,'F':5,'Gb':6,'G':7,'Ab':8,'A':9,'Bb':10,'B':11}
def midi_of(p): return 12*(int(p[-1])+1)+NAMES[p[:-1]]
def kweight(x, fs):
    assert fs==48000
    y=lfilter([1.53512485958697,-2.69169618940638,1.19839281085285],[1,-1.69065929318241,0.73248077421585],x)
    return lfilter([1.0,-2.0,1.0],[1,-1.99004745483398,0.99007225036621],y)
def analyze(path, a4=440.0):
    fs,x=wavfile.read(path); sc=1.0 if x.dtype.kind=='f' else float(2**(8*x.dtype.itemsize-1)); x=x.astype(np.float64)/sc; x=x.mean(1) if x.ndim>1 else x
    base=os.path.basename(path)[:-4]; no,name,pitch=base.split('_'); f_nom=a4*2**((midi_of(pitch)-69)/12)
    a,b=int(0.9*fs),int(2.1*fs); seg=x[a:b]; n=len(seg); w=get_window('blackmanharris',n); X=np.abs(np.fft.rfft(seg*w))/(w.sum()/2); fr=np.fft.rfftfreq(n,1/fs)
    def peak(f, tol=0.03):
        lo,hi=np.searchsorted(fr,f*(1-tol)),np.searchsorted(fr,f*(1+tol)); i=lo+np.argmax(X[lo:hi]); 
        if 0<i<len(X)-1 and X[i]>0:
            l,c,r=np.log(X[i-1]+1e-30),np.log(X[i]+1e-30),np.log(X[i+1]+1e-30); d=0.5*(l-r)/(l-2*c+r); return fr[i]+d*(fr[1]-fr[0]), X[i]
        return fr[i],X[i]
    f0,a1=peak(f_nom); cents=1200*np.log2(f0/f_nom)
    K=int(min(20000,fs*0.46)//f0); H=np.array([peak(k*f0,0.012)[1] for k in range(1,K+1)]); Hdb=20*np.log10(H/a1+1e-12)
    fk=f0*np.arange(1,K+1)
    def band(lo,hi,kmin=1): m=(fk>=lo)&(fk<hi)&(np.arange(1,K+1)>=kmin); return 10*np.log10((H[m]**2).sum()/a1**2+1e-30)
    # 숨소리: 배음 사이의 값으로 잡음 밀도를 어림한다(블랙맨해리스 창의 잡음 폭으로 고친다)
    P=X**2; enbw=n*(w**2).sum()/w.sum()**2; noise=0.0
    for k in range(0,K):
        lo,hi=np.searchsorted(fr,(k+0.3)*f0),np.searchsorted(fr,(k+0.7)*f0)
        if hi>lo+2: noise+=np.median(P[lo:hi])/np.log(2)/enbw/2*(f0/(fr[1]-fr[0]))    # 배음 한 칸(f0)만큼의 잡음 에너지
    tone=(H**2).sum()/2; hnr=10*np.log10(tone/(noise+1e-30))
    xk=kweight(x,fs); lufs=-0.691+10*np.log10(np.mean(xk[a:b]**2)+1e-30)
    # 소리 나는 시간과 사라지는 시간(10ms RMS)
    h=int(0.005*fs); env=np.sqrt(np.convolve(x**2,np.ones(2*h)/(2*h),'same')); top=np.median(env[a:b]); on=int(0.05*fs); off=int(2.25*fs)
    t10=np.argmax(env[on:]>0.1*top)/fs; t90=np.argmax(env[on:]>0.9*top)/fs; rel=np.argmax(env[off:]<0.1*top)/fs
    # 2k~8k 대역(청 소리 자리)이 다 차는 시간
    return dict(no=int(no),name=name,pitch=pitch,f0=f0,cents=cents,peak=float(np.abs(x).max()),rms=float(20*np.log10(np.sqrt(np.mean(seg**2))+1e-30)),lufs=lufs,
                h=[round(float(v),1) for v in Hdb[:12]],buzz=band(1500,9000,3),hi=band(5000,12000),hnr=hnr,att=(t10,t90),rel=rel,top=float(Hdb[1:].max()) if K>1 else -200,ktop=int(np.argmax(Hdb[1:])+2) if K>1 else 0)
if __name__=='__main__':
    d=sys.argv[1]; rows=[analyze(p) for p in sorted(glob.glob(d+'/*.wav'))]
    print(' no 음       f0(Hz)  센트   peak   LUFS   청대역  5k+   HNR  나는시간(ms)  끝(ms) | h2  h3  h4  h5  h6  h7  h8  h9')
    for r in rows:
        print(f"{r['no']:3d} {r['name']:<4s}{r['pitch']:>4s} {r['f0']:8.2f} {r['cents']:+5.1f} {20*np.log10(r['peak']+1e-12):6.1f} {r['lufs']:6.1f} {r['buzz']:6.1f} {r['hi']:6.1f} {r['hnr']:5.1f}  {r['att'][0]*1000:4.0f}~{r['att'][1]*1000:4.0f}  {r['rel']*1000:5.0f} | "+' '.join(f"{v:4.0f}" for v in r['h'][1:9]))
    c=np.array([r['cents'] for r in rows]); l=np.array([r['lufs'] for r in rows])
    print(f"센트: 평균 {c.mean():+.2f}, 최대 절대값 {np.abs(c).max():.2f} | LUFS: {l.min():.1f} ~ {l.max():.1f}")
    if '--json' in sys.argv: json.dump(rows,open(sys.argv[sys.argv.index('--json')+1],'w'),ensure_ascii=False)
