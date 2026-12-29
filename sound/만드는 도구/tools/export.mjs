// 전달용 음원을 뽑는다: 30음 WAV(방 울림 있음, 48kHz 24비트 두 줄), 30음 WAV(울림과 농음 없음, 한 줄), 가락 세 개
import fs from 'node:fs';
import { DaegeumEngine, DaegeumPort, NOTES } from '../src/engine.mjs';
import { writeWav } from './wav.mjs';
const FS = 48000, VOL = 2, out = 'out/final';   // 엔진의 기준 크기보다 6dB 크게(봉우리 약 -5dBFS)
for (const d of ['wav', 'wav_dry', 'demo']) fs.mkdirSync(`${out}/${d}`, { recursive: true });
const fade = (ch, n) => { const f = Math.round(0.06 * FS); for (const c of ch) for (let i = 0; i < f; i++) c[n - 1 - i] *= i / f; };
const name = (n) => `${String(n.no).padStart(2, '0')}_${n.name}_${n.pitch}`;
function one(i, params, hold, tail) {
  const e = new DaegeumEngine(FS, { volume: VOL, ...params }), n = Math.round((0.03 + hold + tail) * FS), L = new Float32Array(n), R = new Float32Array(n), a = Math.round(0.03 * FS), b = Math.round((0.03 + hold) * FS);
  e.process(L, R, a, 0); e.noteOn(i, { vel: 0.8 }); e.process(L, R, b - a, a); e.noteOff(); e.process(L, R, n - b, b); fade([L, R], n); return [L, R];
}
let peak = 0;
NOTES.forEach((n, i) => {
  const [L, R] = one(i, {}, 2.6, 2.2); writeWav(`${out}/wav/${name(n)}.wav`, [L, R], FS, 24);
  const [M] = one(i, { reverb: 0, vibrato: 0 }, 2.6, 0.5); writeWav(`${out}/wav_dry/${name(n)}.wav`, [M], FS, 24);
  for (const v of L) peak = Math.max(peak, Math.abs(v));
});
// 가락: [음 번호(1~30, 0은 쉼), 박, 이어 불기]
export const DEMOS = {
  '30음 차례로': { bpm: 132, seq: NOTES.map(n => [n.no, 1, 0]) },
  '세 취법 견주기': { bpm: 60, seq: [[1, 2, 0], [13, 2, 0], [25, 2, 0], [0, 1, 0], [6, 2, 0], [18, 2, 0], [30, 2, 0]] },
  '지어낸 가락': { bpm: 66, seq: [[13, 2, 0], [15, 1, 1], [13, 1, 1], [18, 3, 0], [15, 1, 1], [13, 2, 0], [11, 1, 1], [13, 1, 1], [8, 2, 0], [6, 4, 0]] },
};
for (const [nm, d] of Object.entries(DEMOS)) {
  const p = new DaegeumPort(FS, { volume: VOL }), spb = 60 / d.bpm; let t = 0.15;
  d.seq.forEach(([no, beats, leg], i) => { const dur = beats * spb; if (no > 0) { p.post({ type: 'on', note: no - 1, legato: !!leg, time: t }); const nx = d.seq[i + 1]; if (!(nx && nx[2] && nx[0] > 0)) p.post({ type: 'off', time: t + dur * 0.88 }); } t += dur; });
  const n = Math.round((t + 2.4) * FS), L = new Float32Array(n), R = new Float32Array(n); for (let f = 0; f < n; f += 128) { const m = Math.min(128, n - f); p.render(L.subarray(f, f + m), R.subarray(f, f + m), m, f); }
  fade([L, R], n); writeWav(`${out}/demo/${nm}.wav`, [L, R], FS, 24); for (const v of L) peak = Math.max(peak, Math.abs(v));
  console.log(nm, (n / FS).toFixed(1) + ' s');
}
console.log('봉우리 최대', (20 * Math.log10(peak)).toFixed(1), 'dBFS');
