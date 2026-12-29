// src의 모듈을 한 파일로 묶는다 → dist/daegeum-dsp.js (엔진, AudioWorklet 모듈 겸용), dist/daegeum-synth.js (화면 쪽 창구)
import fs from 'node:fs';
const strip = (f) => fs.readFileSync(f, 'utf8').split('\n').filter(l => !/^import .* from '.*';\s*$/.test(l) && !/^export \{ NOTES \};\s*$/.test(l)).join('\n').replace(/^export (const|function|class) /gm, '$1 ');
const head = `// 대금 합성음 엔진 1.0.0 (정악대금 30음). 만든 날 ${new Date().toISOString().slice(0, 10)}
// 이 파일 하나가 AudioWorklet 모듈이자 일반 모듈이다. 화면에서는 daegeum-synth.js를 쓴다.
// 청 소리 값은 tools/bake.mjs가 물리 모형으로 계산해 구운 것이다(녹음을 쓰지 않았다).
`;
const body = ['src/notes.mjs', 'src/model.mjs', 'src/voicing.mjs', 'src/trim.mjs', 'src/engine.mjs'].map(strip).join('\n');
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/daegeum-dsp.js', head + body + '\nexport { DaegeumEngine, DaegeumPort, harmonicsOf, NOTES, REG_NAMES, DEFAULTS, VERSION, f0Of };\n');
fs.copyFileSync('src/synth.mjs', 'dist/daegeum-synth.js');
for (const f of ['dist/daegeum-dsp.js', 'dist/daegeum-synth.js']) console.log(f, fs.statSync(f).size, 'bytes');
