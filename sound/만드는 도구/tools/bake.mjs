// 청 떨림을 계산해 음마다, 세기마다 청 소리의 배음(크기와 위상)을 굽는다.
//   node tools/bake.mjs  →  out/voicing.json (살펴보는 용), src/voicing.mjs (엔진에 넣는 값)
import fs from 'node:fs';
import { NOTES, f0Of } from '../src/notes.mjs';
import { FM, MEM_PATCHES, F_AIR, D_LEVELS, K_TOP, driveWave, duffing, fft } from '../src/model.mjs';
const M = 2048, L_BAKE = 0.8;
const all = [], bytes = []; let worstPh = 0, worstNon = 0;
for (const n of NOTES) {
  const f0 = f0Of(n.midi), K = Math.floor(K_TOP / f0), d2 = driveWave(f0, L_BAKE, 2 * M);
  const Hr = D_LEVELS.map(() => new Float64Array(K + 1)), Hi = D_LEVELS.map(() => new Float64Array(K + 1));
  const wn = Math.sqrt(MEM_PATCHES.reduce((s, c) => s + c[3] ** 2, 0));
  for (const [fm, Q, ds, w] of MEM_PATCHES) {
    const st = [0, 0]; let y;
    for (const d of [0.01, 0.03, 0.05]) duffing(d2, f0 / fm, Q, d * ds, st, 24, 1);            // 작은 세기에서 올라오며 푼다
    D_LEVELS.forEach((D, j) => {
      const yy = duffing(d2, f0 / fm, Q, D * ds, st, 40, 2);
      let dif = 0, nrm = 0; for (let i = 0; i < M; i++) { dif += (yy[i] - yy[M + i]) ** 2; nrm += yy[M + i] ** 2; }
      worstNon = Math.max(worstNon, Math.sqrt(dif / nrm));
      const re = Float64Array.from(yy.subarray(M)), im = new Float64Array(M); fft(re, im, false);
      for (let k = 1; k <= K; k++) {                         // 청 소리는 막의 가속도: (k f0 / FM)^2
        const f = k * f0, lp = 1 / Math.sqrt(1 + (f / F_AIR) ** 4), s = ((f / FM) ** 2) / (M / 2) * w / wn * lp;   // 부호: 청 소리와 지공 소리가 서로 더해지는 쪽
        Hr[j][k] += s * re[k]; Hi[j][k] += s * im[k];
      }
    });
  }
  const lv = D_LEVELS.map((D, j) => {
    const amp = [], ph = [];
    for (let k = 1; k <= K; k++) { amp.push(k === 1 ? 0 : Math.hypot(Hr[j][k], Hi[j][k])); ph.push(Math.atan2(Hi[j][k], Hr[j][k])); }   // cos(kθ+ph) 꼴. 기음은 관 소리의 것만 쓴다
    return { D, amp, ph };
  });
  // 이웃한 세기 사이의 위상 차(큰 배음만)
  for (let j = 1; j < lv.length; j++) { const pk = Math.max(...lv[j].amp); for (let k = 0; k < K; k++) if (lv[j].amp[k] > pk * 0.1 && lv[j - 1].amp[k] > pk * 0.03) { let d = Math.abs(lv[j].ph[k] - lv[j - 1].ph[k]) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d; worstPh = Math.max(worstPh, d); } }
  all.push({ no: n.no, name: n.name, pitch: n.pitch, f0, K, levels: lv });
  bytes.push(K);
  for (const l of lv) for (let k = 0; k < K; k++) {
    const db = 20 * Math.log10(l.amp[k] + 1e-12);
    bytes.push(Math.max(0, Math.min(255, Math.round((db + 110) * 2))), ((Math.round(l.ph[k] / (2 * Math.PI) * 256) % 256) + 256) % 256);
  }
}
fs.mkdirSync('out', { recursive: true });
fs.writeFileSync('out/voicing.json', JSON.stringify({ D_LEVELS, notes: all.map(a => ({ ...a, levels: a.levels.map(l => ({ D: l.D, db: l.amp.map(v => +(20 * Math.log10(v + 1e-12)).toFixed(1)), ph: l.ph.map(v => +v.toFixed(3)) })) })) }));
const b64 = Buffer.from(Uint8Array.from(bytes)).toString('base64');
fs.writeFileSync('src/voicing.mjs', `// tools/bake.mjs가 만든 값. 손으로 고치지 않는다. 음마다 [배음 수 K, (세기 ${D_LEVELS.length}단계 × K개의 크기, 위상)]\nexport const VOICING = '${b64}';\n`);
console.log(`notes ${all.length}, bytes ${bytes.length}, base64 ${b64.length}; 주기에서 벗어남 최대 ${(worstNon * 100).toFixed(3)}%, 이웃 세기 위상 차 최대 ${(worstPh * 180 / Math.PI).toFixed(0)}도`);
