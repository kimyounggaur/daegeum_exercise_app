// 대금 합성음 엔진. 브라우저의 AudioWorklet과 Node에서 같은 코드로 돈다.
//   소리 = 관 소리(숨 세기에 따라 밝아지는 낮은 배음) + 청 소리(더핑 진동자로 구운 배음) + 숨소리(관 울림을 지난 바람 소리)
//   숨 세기 → 관의 울림 → 청을 흔드는 세기 순서로 이어져, 소리가 커지면 청 소리가 뒤따라 피어난다.
import { NOTES, f0Of } from './notes.mjs';
import { D_LEVELS, CORE_LEVELS, corePartials, fft } from './model.mjs';
import { VOICING } from './voicing.mjs';
import { TRIM } from './trim.mjs';

// cheong 청의 느슨한 정도(0 막음~1 매우 느슨), breath 숨소리, vibrato 농음 깊이, reverb 방 울림, a4 기준음 Hz,
// humanize 숨과 음높이의 잔 흔들림, tone 관 소리의 크기(0이면 청 소리와 숨소리만 남는다)
export const VERSION = '1.0.0';
export const DEFAULTS = { cheong: 0.5, breath: 0.5, vibrato: 0.3, reverb: 0.35, a4: 440, volume: 1, humanize: 1, tone: 1 };

const NL = D_LEVELS.length, LOG_R = Math.log(D_LEVELS[1] / D_LEVELS[0]), D0 = D_LEVELS[0];
const KAPPA = 0.32;                                   // 청 소리를 섞는 크기
const CH_T = [1, 0.7, 0.3, 0.07];                     // 청울림 활용도 1~4에 따른 청 흔들림 배율
const REG = [                                         // 취법마다의 값: 저취, 평취, 역취
  { att: 0.045, rel: 0.070, bend: 24, noise: -21 },
  { att: 0.030, rel: 0.055, bend: 18, noise: -26 },
  { att: 0.022, rel: 0.045, bend: 14, noise: -30 },
];
const CTRL = 32;                                      // 제어 값을 고치는 간격(표본 수)
const TWO_PI = 2 * Math.PI;
const dB = (x) => 10 ** (x / 20);
// 청울림 활용도(1~4, 반 단계 포함)를 흔들림 배율로
const chOf = (c) => CH_T[Math.floor(c) - 1] * (c % 1 ? Math.sqrt(CH_T[Math.floor(c)] / CH_T[Math.floor(c) - 1]) : 1);
// 청의 느슨한 정도(0~1)를 흔드는 세기의 배율로. 0.5에서 3.4배, 1에서 12배
const sDOf = (u) => u <= 0 ? 0 : 3.4 * Math.pow(3.53, 2 * u - 1) * Math.min(1, u / 0.1);
// 숨 세기 L을 관 소리 표의 자리(0~3)로
function corePos(L) { let cp = L <= CORE_LEVELS[0] ? 0 : 3; for (let j = 0; j < 3; j++) if (L > CORE_LEVELS[j] && L <= CORE_LEVELS[j + 1]) cp = j + (L - CORE_LEVELS[j]) / (CORE_LEVELS[j + 1] - CORE_LEVELS[j]); return Math.min(cp, 2.9999); }

function b64(s) {
  const T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', map = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) map[T.charCodeAt(i)] = i;
  const out = new Uint8Array(Math.floor(s.length * 3 / 4)); let o = 0, acc = 0, bits = 0;
  for (let i = 0; i < s.length; i++) { const v = map[s.charCodeAt(i)]; if (v < 0) continue; acc = ((acc << 6) | v) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; } }
  return out.subarray(0, o);
}
let BAKED = null;
function baked() {                                   // 구운 값을 풀어 음마다 {K, 위치}로 둔다
  if (BAKED) return BAKED;
  const u = b64(VOICING), list = []; let p = 0;
  for (let i = 0; i < NOTES.length; i++) { const K = u[p++]; list.push({ K, at: p }); p += NL * K * 2; }
  return (BAKED = { u, list });
}

// 한 음의 파형 표. 표본화 주파수와 기준음(a4)에 맞춰 만든다
class Tables {
  constructor(idx, fs, a4) {
    const n = NOTES[idx], f0 = f0Of(n.midi, a4), { u, list } = baked(), bk = list[idx];
    const N = n.reg === 0 ? 2048 : n.reg === 1 ? 1024 : 512, W = N + 1;
    const K = Math.min(bk.K, Math.floor(0.46 * fs / (f0 * 1.06)), N / 2 - 1);      // 농음으로 올라가도 접히지 않게
    this.f0 = f0; this.N = N; this.W = W; this.note = n;
    const re = new Float64Array(N), im = new Float64Array(N);
    const put = (dst, at) => { fft(re, im, true); for (let i = 0; i < N; i++) dst[at + i] = re[i]; dst[at + N] = re[0]; };
    this.core = new Float32Array(W * CORE_LEVELS.length);
    CORE_LEVELS.forEach((L, j) => {
      re.fill(0); im.fill(0);
      for (const p of corePartials(f0Of(n.midi), L)) if (p.k <= K) { re[p.k] = p.amp / 2 * Math.cos(p.ph); im[p.k] = p.amp / 2 * Math.sin(p.ph); re[N - p.k] = re[p.k]; im[N - p.k] = -im[p.k]; }
      put(this.core, j * W);
    });
    this.buzz = new Float32Array(W * NL);
    for (let j = 0; j < NL; j++) {
      re.fill(0); im.fill(0);
      for (let k = 1; k <= K; k++) {
        const q = bk.at + (j * bk.K + (k - 1)) * 2, a = u[q] === 0 ? 0 : 10 ** ((u[q] / 2 - 110) / 20), ph = u[q + 1] / 256 * TWO_PI;
        re[k] = a / 2 * Math.cos(ph); im[k] = a / 2 * Math.sin(ph); re[N - k] = re[k]; im[N - k] = -im[k];
      }
      put(this.buzz, j * W);
    }
  }
}

// 고른 잡음(되풀이해도 같은 값)
class Rand { constructor(seed) { this.s = (seed | 0) || 1; } next() { let s = this.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.s = s; return (s | 0) / 2147483648; } }
// 느리게 흔들리는 값: 잡음을 1차 저역 통과에 두 번 넣는다. 표준편차를 1로 맞춘다
class Wander {
  constructor(rand, fc, rate) { this.r = rand; const a = Math.exp(-TWO_PI * fc / rate); this.a = a; this.g = (1 + a) ** 1.5 / Math.sqrt((1 - a) * (1 + a * a)); this.y1 = 0; this.y2 = 0; }
  next() { const a = this.a; this.y1 = a * this.y1 + (1 - a) * this.r.next() * 1.7320508; this.y2 = a * this.y2 + (1 - a) * this.y1; return this.y2 * this.g; }
}

class Voice {
  constructor(eng, id) {
    this.e = eng; this.on = false; const fs = eng.fs, cr = fs / CTRL; this.id = id;
    this.rand = new Rand(0x9e3779b1 ^ (id * 0x85ebca6b));
    this.wJit = new Wander(this.rand, 9, cr); this.wDrift = new Wander(this.rand, 0.6, cr);
    this.wShim = new Wander(this.rand, 14, cr); this.wSlow = new Wander(this.rand, 1.5, cr); this.wIrr = new Wander(this.rand, 110, cr);
    this.comb = new Float32Array(1024); this.left = 0;
    this.kc = 1 - Math.exp(-TWO_PI * 3500 / fs);       // 관 울림 고리 안의 저역 통과
  }
  start(idx, vel, legato, from) {
    const e = this.e, tb = e.tables(idx), n = tb.note, R = REG[n.reg];
    this.tb = tb; this.R = R; this.idx = idx; this.on = true; this.gate = true; this.vel = vel; this.legato = legato;
    this.t = 0; this.ph = 0; this.vph = 0; this.fastRel = false; this.rand.s = (this.rand.s ^ Math.imul(idx + 1, 0x9e3779b1)) || 1;
    this.pb = from ? from.pb : 0; this.a = 0;          // 이어 불 때는 숨이 이어지고 관의 울림만 새로 선다
    this.tauB = 6 / tb.f0 + 0.006;
    this.chT = chOf(n.cheong);
    this.gain = dB(TRIM[idx]);                         // 음마다 들리는 크기를 맞춘 값
    this.combLen = e.fs / (tb.f0 / n.mode) - (1 - this.kc) / this.kc;      // 운지한 관의 첫 울림에 맞춘 지연(고리 안 필터의 지연을 뺀다)
    this.comb.fill(0); this.cw = 0; this.cl = 0; this.hp = 0; this.lp = 0; this.lq = 0; this.hx = 0;
    this.inc = tb.f0 / e.fs; this.gC = 0; this.gB = 0; this.gN = 0; this.cpos = 0; this.bpos = 0; this.first = true;
  }
  release(fast) { this.gate = false; if (fast) this.fastRel = true; }
  // 제어 값 한 번 고치기. 돌려주는 값: 다음 CTRL 표본 끝에서의 목표
  control() {
    const e = this.e, P = e.p, R = this.R, dt = CTRL / e.fs, tb = this.tb, hz = P.humanize; this.t += dt;
    const soft = this.legato;
    const target = this.gate ? this.vel * (1 + (soft ? 0 : 0.08) * Math.exp(-this.t / 0.08)) : 0;
    const tau = this.gate ? (soft ? R.att * 0.6 : R.att) : (this.fastRel ? 0.016 : R.rel);
    this.pb += (target - this.pb) * (1 - Math.exp(-dt / tau));
    const shim = hz * (0.012 * this.wShim.next() + 0.03 * this.wSlow.next());
    const drive = Math.max(0, (this.pb * (1 + shim) - 0.12) / 0.88);
    const ease = soft ? Math.min(1, this.t / 0.006) : 1;      // 이어 불 때 첫 6ms는 천천히
    this.a += (drive * ease - this.a) * (1 - Math.exp(-dt / (this.fastRel ? 0.005 : soft && this.t < 0.08 ? this.tauB * 0.5 : this.tauB)));   // 다음 음으로 넘어갈 때 앞 음은 5ms로 꺼진다
    // 농음: 느리게 시작해 빨라지고 깊어진다
    const v = P.vibrato; let vc = 0, vam = 0;
    if (v > 0 && this.t > 0.45) {
      const tv = this.t - 0.45, depth = Math.min(1, tv / 0.9), rate = 3.4 + 1.9 * (1 - Math.exp(-tv / 1.2));
      this.vph += rate * dt; const s = Math.sin(TWO_PI * this.vph) + 0.12 * Math.sin(2 * TWO_PI * this.vph);
      vc = 38 * v * depth * s; vam = 0.25 * v * depth * s;
    }
    const rel = Math.min(1, this.pb / Math.max(this.vel, 1e-3));
    const cents = -R.bend * Math.pow(1 - rel, 1.5) + vc + hz * (1.2 * this.wJit.next() + 1.0 * this.wDrift.next());
    const L = this.a * (1 + vam);
    const cp = corePos(L);
    let D = sDOf(P.cheong) * this.chT * L; D *= 1 + hz * 0.07 * D / (1 + D) * this.wIrr.next();
    let bp = 0, gB = 0;
    if (D > 1e-6) { if (D < D0) { gB = D / D0; } else { gB = 1; bp = Math.min(NL - 1, Math.log(D / D0) / LOG_R); } }
    const chiff = soft ? 0 : 2.5 * Math.exp(-this.t / 0.025);
    const nz = P.breath <= 0 ? 0 : dB(R.noise + (P.breath - 0.5) * 24) * Math.pow(this.pb, 1.2) * (1 + (this.gate ? chiff : 0));
    return { inc: tb.f0 * Math.pow(2, cents / 1200) / e.fs, gC: L * this.gain * P.tone, cpos: cp, gB: gB * KAPPA * this.gain, bpos: Math.min(bp, NL - 1.0001), gN: nz * this.gain * 4.2 };
  }
  // n개 표본을 out에 더한다
  render(out, off, n) {
    const tb = this.tb, N = tb.N, W = tb.W, core = tb.core, buzz = tb.buzz, comb = this.comb, rand = this.rand, fs = this.e.fs;
    const kh = Math.exp(-TWO_PI * 600 / fs), kl = 1 - Math.exp(-TWO_PI * 5200 / fs), kc = this.kc;
    const cl = this.combLen, ci = cl | 0, cf = cl - ci;
    let i = 0;
    while (i < n) {
      if (this.left === 0 || this.first) {
        const c = this.control();
        if (this.first) { this.inc = c.inc; this.gC = 0; this.gB = 0; this.gN = 0; this.cpos = c.cpos; this.bpos = c.bpos; this.first = false; }   // 크기는 0에서 올린다
        this.left = CTRL; const k = 1 / CTRL;
        this.dInc = (c.inc - this.inc) * k; this.dC = (c.gC - this.gC) * k; this.dB = (c.gB - this.gB) * k; this.dN = (c.gN - this.gN) * k; this.dcp = (c.cpos - this.cpos) * k; this.dbp = (c.bpos - this.bpos) * k;
        if (!this.gate && this.a < 2e-4 && this.pb < 2e-4) { this.on = false; return; }
      }
      const m = Math.min(this.left, n - i);
      let ph = this.ph, inc = this.inc, gC = this.gC, gB = this.gB, gN = this.gN, cpos = this.cpos, bpos = this.bpos, hp = this.hp, hx = this.hx, lp = this.lp, lq = this.lq, cw = this.cw, cst = this.cl;
      const dInc = this.dInc, dC = this.dC, dBz = this.dB, dN = this.dN, dcp = this.dcp, dbp = this.dbp;
      for (let j = 0; j < m; j++) {
        ph += inc; if (ph >= 1) ph -= 1;
        const x = ph * N, i0 = x | 0, fr = x - i0;
        let q = (cpos | 0), w = cpos - q, b = q * W + i0;
        const c0 = core[b] + (core[b + 1] - core[b]) * fr; b += W; const c1 = core[b] + (core[b + 1] - core[b]) * fr;
        let s = (c0 + (c1 - c0) * w) * gC;
        q = (bpos | 0); w = bpos - q; b = q * W + i0;
        const z0 = buzz[b] + (buzz[b + 1] - buzz[b]) * fr; b += W; const z1 = buzz[b] + (buzz[b + 1] - buzz[b]) * fr;
        s += (z0 + (z1 - z0) * w) * gB;
        // 숨소리: 600~6000Hz 바람 소리를 관 울림(빗 모양)에 넣고, 음의 주기에 맞춰 세기를 흔든다
        const wn = rand.next();
        hp = kh * (hp + wn - hx); hx = wn; lq += kl * (hp - lq); lp += kl * (lq - lp);
        let r = cw - ci; if (r < 0) r += 1024; let r1 = r - 1; if (r1 < 0) r1 += 1024;
        const d = comb[r] + (comb[r1] - comb[r]) * cf;
        cst += kc * (d - cst);
        const y = lp + 0.7 * cst; comb[cw] = y; cw = (cw + 1) & 1023;
        const tri = ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph;                // 주기에 맞춘 흔들림(세모꼴)
        s += (0.45 * lp + 0.55 * 0.3 * y) * (1 + 0.45 * tri) * gN;
        out[off + i + j] += s;
        inc += dInc; gC += dC; gB += dBz; gN += dN; cpos += dcp; bpos += dbp;
      }
      this.ph = ph; this.inc = inc; this.gC = gC; this.gB = gB; this.gN = gN; this.cpos = cpos; this.bpos = bpos; this.hp = hp; this.hx = hx; this.lp = lp; this.lq = lq; this.cw = cw; this.cl = Math.abs(cst) < 1e-20 ? 0 : cst;
      this.left -= m; i += m;
    }
  }
}

// 방 울림: 지연선 여덟 개를 서로 섞는다(FDN)
class Reverb {
  constructor(fs) {
    const L = [1423, 1637, 1811, 2017, 2239, 2473, 2707, 2953].map(v => Math.round(v * fs / 48000));
    this.n = 8; this.len = L; this.buf = L.map(l => new Float32Array(l)); this.idx = new Int32Array(8); this.lp = new Float64Array(8); this.o = new Float64Array(8);
    const rt = 1.5; this.g = L.map(l => Math.pow(10, -3 * l / (fs * rt))); this.d = Math.exp(-TWO_PI * 5200 / fs);
    this.pre = new Float32Array(Math.round(0.014 * fs)); this.pi = 0; this.energy = 0;
  }
  // x: 들어오는 소리(한 줄), wet을 L, R에 더한다
  process(x, L, R, off, n, wet) {
    const { buf, idx, lp, o, g, len, pre } = this, d = this.d, pn = pre.length; let pi = this.pi, en = 0;
    for (let i = 0; i < n; i++) {
      const xin = pre[pi]; pre[pi] = x[off + i]; if (++pi >= pn) pi = 0;
      let sum = 0; for (let k = 0; k < 8; k++) { o[k] = buf[k][idx[k]]; sum += o[k]; }
      sum *= 0.25;
      for (let k = 0; k < 8; k++) { const v = (o[k] - sum) * g[k]; lp[k] = v + (lp[k] - v) * d; buf[k][idx[k]] = xin * 0.35 + lp[k]; if (++idx[k] >= len[k]) idx[k] = 0; }
      const l = (o[0] - o[2] + o[4] - o[6]) * 0.5, r = (o[1] - o[3] + o[5] - o[7]) * 0.5;
      L[off + i] += l * wet; R[off + i] += r * wet; en += l * l + r * r;
    }
    this.pi = pi; this.energy = en / Math.max(1, n);
    if (this.energy < 1e-18) for (let k = 0; k < 8; k++) if (Math.abs(lp[k]) < 1e-20) lp[k] = 0;
  }
}

// 화면 표시용: 한 음의 배음 크기(dB, 관 소리의 기음을 0으로)를 계산한다. 엔진이 소리 낼 때와 같은 식과 같은 구운 값을 쓴다
export function harmonicsOf(idx, params, vel = 0.8, fmax = 10000) {
  const P = { ...DEFAULTS, ...(params || {}) }, n = NOTES[idx], f0n = f0Of(n.midi), { u, list } = baked(), bk = list[idx];
  const L = Math.max(0, (vel - 0.12) / 0.88), K = Math.min(bk.K, Math.floor(fmax / f0n)), re = new Float64Array(K + 1), im = new Float64Array(K + 1);
  const cp = corePos(L), cj = cp | 0, cw = cp - cj; let a1 = 1e-9;
  for (const [lv, wt] of [[cj, 1 - cw], [cj + 1, cw]]) for (const p of corePartials(f0n, CORE_LEVELS[lv])) if (p.k <= K) { const a = wt * L * p.amp; if (p.k === 1) a1 += a; re[p.k] += a * P.tone * Math.cos(p.ph); im[p.k] += a * P.tone * Math.sin(p.ph); }
  const D = sDOf(P.cheong) * chOf(n.cheong) * L;
  if (D > 1e-6) {
    const g = D < D0 ? D / D0 : 1, bp = D < D0 ? 0 : Math.min(NL - 1.0001, Math.log(D / D0) / LOG_R), bj = bp | 0, bw = bp - bj;
    for (const [lv, wt] of [[bj, 1 - bw], [bj + 1, bw]]) for (let k = 1; k <= K; k++) { const q = bk.at + (lv * bk.K + (k - 1)) * 2; if (u[q] === 0) continue; const a = wt * g * KAPPA * 10 ** ((u[q] / 2 - 110) / 20), ph = u[q + 1] / 256 * TWO_PI; re[k] += a * Math.cos(ph); im[k] += a * Math.sin(ph); }
  }
  const db = []; for (let k = 1; k <= K; k++) db.push(20 * Math.log10(Math.hypot(re[k], im[k]) / a1 + 1e-9));
  return { f0: f0Of(n.midi, P.a4), db };
}

export class DaegeumEngine {
  constructor(sampleRate, params) {
    this.fs = sampleRate; this.p = { ...DEFAULTS, ...(params || {}) };
    this.voices = [0, 1, 2, 3].map(i => new Voice(this, i + 1)); this.cur = null; this.cache = new Map();
    this.rev = new Reverb(sampleRate); this.mono = new Float32Array(4096); this.idle = 0;
  }
  tables(idx) { const key = idx + ':' + this.p.a4; let t = this.cache.get(key); if (!t) { t = new Tables(idx, this.fs, this.p.a4); this.cache.set(key, t); } return t; }
  prepare() { for (let i = 0; i < NOTES.length; i++) this.tables(i); }       // 모든 음의 표를 미리 만든다
  set(params) { for (const k in params) if (k in this.p && Number.isFinite(+params[k])) this.p[k] = +params[k]; }
  noteOn(idx, opt) {
    idx = Math.max(0, Math.min(NOTES.length - 1, idx | 0)); const o = opt || {}, vel = Math.max(0.2, Math.min(1.2, o.vel == null ? 0.8 : o.vel));
    const prev = this.cur && this.cur.on && this.cur.gate ? this.cur : null, legato = !!(o.legato && prev);
    if (prev) prev.release(true);
    let v = this.voices.find(x => !x.on); if (!v) { v = this.voices.filter(x => x !== this.cur).sort((a, b) => a.a - b.a)[0]; }
    v.start(idx, vel, legato, legato ? prev : null); v.left = 0; this.cur = v; this.idle = 0;
  }
  noteOff() { if (this.cur && this.cur.gate) this.cur.release(false); }
  allOff() { for (const v of this.voices) if (v.on) v.release(true); }
  get sounding() { return this.voices.some(v => v.on) || this.rev.energy > 1e-12; }
  // L, R의 off부터 n개를 채운다(덮어쓴다)
  process(L, R, n, off) {
    off = off || 0; if (this.mono.length < off + n) this.mono = new Float32Array(off + n);
    const mono = this.mono, P = this.p; for (let i = 0; i < n; i++) mono[off + i] = 0;
    for (const v of this.voices) if (v.on) v.render(mono, off, n);
    const vol = P.volume, wet = 1.15 * Math.pow(P.reverb, 1.5);   // 기본값 0.35에서 울림 소리가 마른 소리보다 약 18dB 작다
    for (let i = 0; i < n; i++) {                      // 크기를 곱한 뒤 0.7을 넘는 부분만 부드럽게 눌러 1을 넘지 않게 한다
      let s = mono[off + i] * vol; if (s > 0.7) s = 0.7 + 0.3 * Math.tanh((s - 0.7) / 0.3); else if (s < -0.7) s = -0.7 - 0.3 * Math.tanh((-s - 0.7) / 0.3);
      mono[off + i] = s; L[off + i] = s; R[off + i] = s;
    }
    this.rev.process(mono, L, R, off, n, wet);
  }
}

// 시각이 붙은 메시지를 표본 단위로 맞춰 엔진에 넣는다. AudioWorklet과 대신 쓰는 ScriptProcessor가 함께 쓴다.
//   메시지: {type:'on', note, vel, legato, time} {type:'off', time} {type:'set', params} {type:'allOff'} {type:'prepare'}
//   time은 오디오 시계(초). 없으면 바로 넣는다
export class DaegeumPort {
  constructor(sampleRate, params) { this.e = new DaegeumEngine(sampleRate, params); this.fs = sampleRate; this.q = []; this.warm = NOTES.length; }
  post(m) {
    if (m.type === 'prepare') { this.warm = 0; return; }   // 표는 소리가 없는 틈에 한 음씩 미리 만든다(render 참고)
    if (m.time != null) { m.frame = Math.round(m.time * this.fs); let i = this.q.length; while (i > 0 && this.q[i - 1].frame > m.frame) i--; this.q.splice(i, 0, m); } else this.apply(m);
  }
  apply(m) { const e = this.e; if (m.type === 'on') e.noteOn(m.note, m); else if (m.type === 'off') e.noteOff(); else if (m.type === 'set') e.set(m.params); else if (m.type === 'allOff') { this.q.length = 0; e.allOff(); } }
  // frame: 이 묶음의 첫 표본 번호
  render(L, R, n, frame) {
    const q = this.q; let pos = 0;
    while (q.length && q[0].frame < frame + n) { const m = q.shift(), at = Math.max(pos, Math.min(n, m.frame - frame)); if (at > pos) { this.e.process(L, R, at - pos, pos); pos = at; } this.apply(m); }
    if (pos < n) this.e.process(L, R, n - pos, pos);
    if (this.warm < NOTES.length && !this.e.voices.some(v => v.on)) this.e.tables(this.warm++);
  }
}

if (typeof AudioWorkletProcessor !== 'undefined' && typeof registerProcessor === 'function') {
  class DaegeumProcessor extends AudioWorkletProcessor {
    constructor(o) { super(); this.p = new DaegeumPort(sampleRate, o && o.processorOptions); this.port.onmessage = (ev) => { this.p.post(ev.data); if (ev.data.type === 'prepare') this.port.postMessage({ type: 'ready' }); }; }
    process(inputs, outputs) { const out = outputs[0]; this.p.render(out[0], out[1] || out[0], out[0].length, currentFrame); return true; }
  }
  registerProcessor('daegeum-voice', DaegeumProcessor);
}
export { NOTES };
