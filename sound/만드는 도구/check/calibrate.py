"""음마다 들리는 크기(K 가중 LUFS)를 재서 src/trim.mjs를 고친다. 목표: 저취 -22, 평취 -20.5, 역취 -19 LUFS (숨 세기 0.8, 기본값)"""
import subprocess, re, json, sys, numpy as np
sys.path.insert(0,'check'); from analyze import analyze
import glob
TARGET=[-22.0,-20.5,-19.0]
src=open('src/notes.mjs').read(); regs=[int(r) for r in re.findall(r"\[\d+,'[^']+','[^']+','[^']+',\d+,(\d),",src)]
def cur(): return json.loads(re.search(r'TRIM = (\[.*?\]);',open('src/trim.mjs').read()).group(1))
def put(t): open('src/trim.mjs','w').write("// check/calibrate.py가 만든 값. 음마다 들리는 크기를 고르게 하는 보정(dB)\nexport const TRIM = "+json.dumps([round(v,2) for v in t])+";\n")
for it in range(3):
    subprocess.run(['node','tools/render.mjs','dry','{"dir":"cal"}'],check=True,capture_output=True)
    rows=[analyze(p) for p in sorted(glob.glob('out/cal/*.wav'))]; t=cur(); err=[TARGET[regs[i]]-r['lufs'] for i,r in enumerate(rows)]
    print(f"{it}: 오차 최대 {max(map(abs,err)):.2f} LU, peak 최대 {20*np.log10(max(r['peak'] for r in rows)):.1f} dBFS")
    if max(map(abs,err))<0.05: break
    put([a+b for a,b in zip(t,err)])
