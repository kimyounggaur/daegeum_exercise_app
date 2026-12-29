// 30음을 파일로 뽑는다.  node tools/render.mjs [꼴] [옵션 JSON]
//   꼴: raw(검사용, 실수 WAV, 한 줄) | dry(울림·농음 없음, 검사용)
import fs from 'node:fs';
import { DaegeumEngine, NOTES } from '../src/engine.mjs';
import { writeWav } from './wav.mjs';
const kind = process.argv[2] || 'raw', extra = process.argv[3] ? JSON.parse(process.argv[3]) : {};
const FS = extra.fs || 48000, HOLD = extra.hold || 2.2, TAIL = extra.tail || 1.3, PRE = 0.05;
const params = kind === 'dry' ? { reverb: 0, vibrato: 0, ...extra.params } : { ...extra.params };
const dir = `out/${extra.dir || kind}`; fs.mkdirSync(dir, { recursive: true });
const t0 = process.hrtime.bigint(); let frames = 0;
for (let i = 0; i < NOTES.length; i++) {
  const e = new DaegeumEngine(FS, params), n = Math.round((PRE + HOLD + TAIL) * FS), L = new Float32Array(n), R = new Float32Array(n);
  const on = Math.round(PRE * FS), off = Math.round((PRE + HOLD) * FS);
  e.process(L, R, on, 0); e.noteOn(i, { vel: extra.vel || 0.8 }); e.process(L, R, off - on, on); e.noteOff(); e.process(L, R, n - off, off);
  frames += n;
  const nm = `${String(NOTES[i].no).padStart(2, '0')}_${NOTES[i].name}_${NOTES[i].pitch}`;
  writeWav(`${dir}/${nm}.wav`, kind === 'dry' ? [L] : [L, R], FS, 32);
}
const sec = Number(process.hrtime.bigint() - t0) / 1e9;
console.log(`${dir}: ${NOTES.length} files, ${(frames / FS).toFixed(1)} s of audio in ${sec.toFixed(2)} s (실시간의 ${(frames / FS / sec).toFixed(0)}배)`);
