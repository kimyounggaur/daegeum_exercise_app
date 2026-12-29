// 가락을 한 번에 뽑는다(이어 불기와 끊어 불기 확인용).  node tools/phrase.mjs 파일 '[[음번호,박,이어불기],…]' [옵션 JSON]
import { DaegeumPort } from '../src/engine.mjs';
import { writeWav } from './wav.mjs';
const out = process.argv[2], seq = JSON.parse(process.argv[3]), o = process.argv[4] ? JSON.parse(process.argv[4]) : {}, FS = 48000, spb = 60 / (o.bpm || 60);
const p = new DaegeumPort(FS, o.params || {}); let t = 0.1;
seq.forEach(([no, beats, leg], i) => { const d = beats * spb; if (no > 0) { p.post({ type: 'on', note: no - 1, legato: !!leg, vel: o.vel, time: t }); const nx = seq[i + 1]; if (!(nx && nx[2] && nx[0] > 0)) p.post({ type: 'off', time: t + d * 0.88 }); } t += d; });
const n = Math.round((t + 1.6) * FS), L = new Float32Array(n), R = new Float32Array(n); for (let f = 0; f < n; f += 128) p.render(L.subarray(f, Math.min(n, f + 128)), R.subarray(f, Math.min(n, f + 128)), Math.min(128, n - f), f);
writeWav(out, [L, R], FS, 32); console.log(out, (n / FS).toFixed(2) + ' s');
