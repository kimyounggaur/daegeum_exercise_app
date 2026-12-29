// 대금 합성음을 들어 보는 화면. 소리는 daegeum-synth.js(엔진은 daegeum-dsp.js)가 낸다
import { DaegeumSynth, NOTES, REG_NAMES, harmonicsOf, f0Of } from './daegeum-synth.js';

const $ = (s) => document.querySelector(s);
const KEY = 'daegeum-sound:v1';
const FIRST = { cheong: 0.5, breath: 0.5, vibrato: 0.3, reverb: 0.35, a4: 440, tone: 1, humanize: 1 };
const synth = new DaegeumSynth({ params: { volume: 2 } });   // 엔진의 기준 크기보다 6dB 크게 낸다(단소 앱의 소리 크기와 비슷하게)
const st = { sel: 12, vel: 0.8, params: { ...FIRST }, held: null, want: null, onAt: 0, lastDown: 0, pid: null, demo: null, liveUntil: 0, offT: 0, W: 0, H: 0, norm: null };
const REG_SAY = ['낮은 음역입니다. 느리고 따뜻한 숨으로 붑니다.', '가운데 음역입니다. 맑고 또렷합니다.', '높은 음역입니다. 빠르고 날카로운 숨으로 불고, 청소리가 가장 셉니다.'];
const flat = (p) => p.replace('b', '♭');
const chSay = (c) => (c % 1 ? `${Math.floor(c)}~${Math.ceil(c)}` : String(c));

// ---- 음 단추
const regs = $('#regs');
[0, 1, 2].forEach((r) => {
  const h = document.createElement('p'); h.className = 'regh'; h.innerHTML = `<b>${REG_NAMES[r]}</b><span>${REG_SAY[r]}</span>`;
  const g = document.createElement('div'); g.className = 'reg'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', REG_NAMES[r]);
  NOTES.forEach((n, i) => {
    if (n.reg !== r) return;
    const b = document.createElement('button'), dots = 4 - Math.round(n.cheong);
    b.type = 'button'; b.dataset.i = i; b.setAttribute('aria-pressed', String(i === st.sel));
    b.setAttribute('aria-label', `${n.name}, ${flat(n.pitch)}, ${REG_NAMES[r]}, 청울림 활용도 ${chSay(n.cheong)}`);
    b.innerHTML = `<span class="han" aria-hidden="true">${n.hanja}</span><b>${n.name}</b><span class="p">${flat(n.pitch)}</span><span class="ch" aria-hidden="true">${[0, 1, 2].map((k) => `<i${k < dots ? ' class="x"' : ''}></i>`).join('')}</span>`;
    g.append(b);
  });
  regs.append(h, g);
});
const btn = (i) => regs.querySelector(`button[data-i="${i}"]`);

function select(i) {
  st.sel = i; const n = NOTES[i];
  regs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.i === i)));
  $('#n-han').textContent = n.hanja; $('#n-name').textContent = n.name;
  $('#n-pitch').textContent = `${flat(n.pitch)} · ${f0Of(n.midi, st.params.a4).toFixed(1)}Hz`;
  $('#n-reg').textContent = REG_NAMES[n.reg]; $('#n-ch').textContent = chSay(n.cheong);
  st.norm = null; draw(); save();
}
function mark(i) { regs.querySelectorAll('button.on').forEach((b) => b.classList.remove('on')); if (i != null) btn(i).classList.add('on'); }

// ---- 소리 켜기
function status(s, text) { const el = $('#state'); el.dataset.s = s; el.lastElementChild.textContent = text; }
function fail(e) { console.warn(e); status('bad', '이 브라우저에서는 소리를 켜지 못했습니다. 다른 브라우저에서 열어 보세요.'); }
async function ensure() {
  const was = synth.ready, p = synth.start();
  if (!was) {
    status('wait', '소리를 켜는 중입니다.'); await p; synth.set(st.params);
    status('on', synth.mode === 'worklet' ? `소리가 켜졌습니다. 실시간 엔진이 ${synth.ctx.sampleRate.toLocaleString('ko-KR')}Hz로 계산합니다.` : '소리가 켜졌습니다. 이 브라우저에서는 대신 쓰는 방식으로 계산합니다.');
  }
}
function soundOff() { clearTimeout(st.offT); if (st.held == null) { synth.noteOff(); mark(null); } }
async function press(i, legato) {
  st.lastDown = performance.now(); st.want = i; select(i);
  try { await ensure(); } catch (e) { return fail(e); }
  if (st.want !== i) { if (st.want == null && st.held == null) { synth.noteOn(i, { vel: st.vel }); mark(i); kick(); clearTimeout(st.offT); st.offT = setTimeout(soundOff, 900); } return; }   // 켜는 동안 손을 뗐으면 짧게 한 번 낸다
  clearTimeout(st.offT); synth.noteOn(i, { vel: st.vel, legato }); st.held = i; st.onAt = performance.now(); mark(i); kick();
}
function release() {
  st.want = null; st.lastDown = performance.now(); if (st.held == null) return;
  const wait = Math.max(0, 320 - (performance.now() - st.onAt)); st.held = null;      // 짧게 눌러도 0.3초는 낸다
  clearTimeout(st.offT); st.offT = setTimeout(soundOff, wait);
}

regs.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button[data-i]'); if (!b || (e.pointerType === 'mouse' && e.button !== 0)) return;
  stopDemo(); st.pid = e.pointerId; try { regs.setPointerCapture(e.pointerId); } catch (err) { /* 잡지 못해도 누르는 동안은 난다 */ }
  press(+b.dataset.i, false);
});
regs.addEventListener('pointermove', (e) => {          // 누른 채 옆 음으로 밀면 이어 분다
  if (e.pointerId !== st.pid) return;
  const el = document.elementFromPoint(e.clientX, e.clientY), b = el && el.closest ? el.closest('#regs button[data-i]') : null;
  if (b && +b.dataset.i !== (st.want ?? st.held)) press(+b.dataset.i, true);
});
const up = (e) => { if (e.pointerId !== st.pid) return; st.pid = null; release(); };
regs.addEventListener('pointerup', up); regs.addEventListener('pointercancel', up);
regs.addEventListener('click', async (e) => {            // 화면 읽기 프로그램처럼 누름과 뗌이 따로 오지 않을 때
  const b = e.target.closest('button[data-i]'); if (!b || performance.now() - st.lastDown < 900) return;
  stopDemo(); const i = +b.dataset.i; select(i); try { await ensure(); } catch (err) { return fail(err); }
  synth.noteOn(i, { vel: st.vel }); mark(i); kick(); clearTimeout(st.offT); st.offT = setTimeout(soundOff, 1000);
});
regs.addEventListener('keydown', (e) => {
  const b = e.target.closest('button[data-i]'); if (!b) return;
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) { stopDemo(); press(+b.dataset.i, false); } }
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault(); const j = Math.max(0, Math.min(NOTES.length - 1, +b.dataset.i + (e.key === 'ArrowRight' ? 1 : -1)));
    btn(j).focus(); if (st.held != null) press(j, true); else select(j);
  }
});
regs.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { stopDemo(); st.held = null; st.want = null; if (synth.ready) synth.stop(); mark(null); } });

// ---- 배음 그림: 막대는 엔진과 같은 식으로 계산한 값, 선은 지금 나는 소리
const cv = $('#spec'), cx = cv.getContext('2d'), FMAX = 10000, DBMIN = -70;
let bins = null;
function size() { const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); cx.setTransform(d, 0, 0, d, 0, 0); st.W = r.width; st.H = r.height; }
function draw(live) {
  const W = st.W, H = st.H; if (!W) return;
  const pl = 40, pr = 12, pt = 14, pb = 26, pw = W - pl - pr, ph = H - pt - pb;
  const X = (f) => pl + pw * f / FMAX, Y = (db) => pt + ph * Math.min(1, Math.max(0, db / DBMIN));
  cx.clearRect(0, 0, W, H);
  cx.fillStyle = '#f0c98a1c'; cx.fillRect(X(2000), pt, X(7000) - X(2000), ph);
  cx.font = '12px "Noto Sans KR", system-ui, sans-serif'; cx.lineWidth = 1; cx.textBaseline = 'middle';
  for (let db = 0; db >= DBMIN; db -= 10) {
    cx.strokeStyle = db % 20 ? '#ffffff0d' : '#ffffff24'; cx.beginPath(); cx.moveTo(pl, Y(db) + 0.5); cx.lineTo(W - pr, Y(db) + 0.5); cx.stroke();
    if (db % 20 === 0) { cx.fillStyle = '#9fbdb6'; cx.textAlign = 'right'; cx.fillText(db === 0 ? '0dB' : String(db), pl - 6, Y(db)); }
  }
  cx.textBaseline = 'alphabetic'; cx.textAlign = 'center'; cx.fillStyle = '#9fbdb6';
  for (let f = 0; f <= FMAX; f += 2000) cx.fillText(f ? `${f / 1000}kHz` : '0', Math.min(W - pr - 14, Math.max(pl + 4, X(f))), H - 8);
  const cur = harmonicsOf(st.sel, st.params, st.vel, FMAX), noCh = harmonicsOf(st.sel, { ...st.params, cheong: 0 }, st.vel, FMAX);
  if (live && synth.analyser) {
    const a = synth.analyser, n = a.frequencyBinCount; if (!bins || bins.length !== n) bins = new Float32Array(n); a.getFloatFrequencyData(bins);
    const hz = synth.ctx.sampleRate / a.fftSize, k0 = Math.round(cur.f0 / hz); let pk = -200; for (let k = Math.max(1, k0 - 4); k <= k0 + 4 && k < n; k++) pk = Math.max(pk, bins[k]);
    if (pk > -110) st.norm = st.norm == null ? pk : Math.max(pk, st.norm - 0.4);        // 기음의 봉우리를 0dB 자리에 맞춘다
    if (st.norm != null) {
      cx.strokeStyle = '#7be0a4'; cx.lineWidth = 1.4; cx.beginPath(); let px = -1, mx = -999, started = false;
      for (let k = 1; k < n && k * hz <= FMAX; k++) {
        const x = Math.round(X(k * hz)), v = bins[k] - st.norm;
        if (x !== px) { if (px >= 0) { const y = Y(Math.max(DBMIN, mx)); if (started) cx.lineTo(px, y); else { cx.moveTo(px, y); started = true; } } px = x; mx = v; } else mx = Math.max(mx, v);
      }
      cx.stroke();
    }
  }
  const lw = W > 700 ? 3 : 2; cx.lineWidth = lw; cx.lineCap = 'round';
  cur.db.forEach((db, k) => {
    const f = (k + 1) * cur.f0; if (f > FMAX || db < DBMIN) return;
    const gold = db - (noCh.db[k] ?? -200) > 1.5, x = X(f);
    cx.strokeStyle = cx.fillStyle = gold ? '#f0c98a' : '#e9f3f0'; cx.globalAlpha = live ? 0.55 : 1;
    cx.beginPath(); cx.moveTo(x, Y(DBMIN)); cx.lineTo(x, Y(db)); cx.stroke(); cx.beginPath(); cx.arc(x, Y(db), lw, 0, 7); cx.fill();
  });
  cx.globalAlpha = 1;
}
let raf = 0;
function loop() { raf = 0; const busy = st.held != null || st.demo; if (busy) st.liveUntil = performance.now() + 1800; const live = performance.now() < st.liveUntil; draw(live); if (live) raf = requestAnimationFrame(loop); else st.norm = null; }
function kick() { st.liveUntil = performance.now() + 1800; if (!raf) raf = requestAnimationFrame(loop); }
new ResizeObserver(() => { size(); draw(performance.now() < st.liveUntil); }).observe(cv);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => draw());

// ---- 소리 고르기
const KNOBS = {
  cheong: (v) => (v < 0.03 ? '막음' : v < 0.3 ? '팽팽한 청' : v < 0.65 ? '길든 청' : '얇고 느슨한 청'),
  vel: (v) => (v < 0.62 ? '여리게' : v < 0.95 ? '보통' : '세게'),
  breath: (v) => (v < 0.03 ? '없음' : v < 0.35 ? '적게' : v < 0.65 ? '보통' : '많이'),
  vibrato: (v) => (v < 0.01 ? '곧게' : `±${Math.round(38 * v)}센트`),
  reverb: (v) => (v < 0.03 ? '없음' : v < 0.45 ? '조금' : v < 0.75 ? '넉넉히' : '큰 방'),
  a4: (v) => `${v}Hz · 황종 ${f0Of(63, v).toFixed(1)}Hz`,
};
function save() { try { localStorage.setItem(KEY, JSON.stringify({ p: st.params, vel: st.vel, sel: st.sel, ans: answers(), note: $('#q-note').value })); } catch (e) { /* 저장하지 못해도 화면은 그대로 쓴다 */ } }
function knob(name) {
  const el = $(`#k-${name}`), v = +el.value; $(`#o-${name}`).textContent = KNOBS[name](v);
  if (name === 'vel') st.vel = v; else { st.params[name] = v; if (synth.ready) synth.set({ [name]: v }); }
  if (name === 'a4') $('#n-pitch').textContent = `${flat(NOTES[st.sel].pitch)} · ${f0Of(NOTES[st.sel].midi, v).toFixed(1)}Hz`;
}
for (const name of Object.keys(KNOBS)) $(`#k-${name}`).addEventListener('input', () => { knob(name); draw(performance.now() < st.liveUntil); save(); });
function toggle(id, key) { const v = $(id).checked ? 1 : 0; st.params[key] = v; if (synth.ready) synth.set({ [key]: v }); }
$('#k-tone').addEventListener('change', () => { toggle('#k-tone', 'tone'); draw(); save(); });
$('#k-human').addEventListener('change', () => { toggle('#k-human', 'humanize'); save(); });
function fill(p, vel) {
  for (const name of Object.keys(KNOBS)) { $(`#k-${name}`).value = name === 'vel' ? vel : p[name]; knob(name); }
  $('#k-tone').checked = p.tone !== 0; $('#k-human').checked = p.humanize !== 0; toggle('#k-tone', 'tone'); toggle('#k-human', 'humanize');
}
$('#reset').addEventListener('click', () => { fill(FIRST, 0.8); draw(); save(); });

// ---- 가락. note는 0~29, beats는 박, legato는 앞 음에 이어 불기
const T = (rows) => rows.map(([no, beats, leg]) => (no ? { note: no - 1, beats, legato: !!leg } : { rest: true, beats }));
const DEMOS = {
  all: { bpm: 132, seq: NOTES.map((n, i) => ({ note: i, beats: 1 })) },
  reg: { bpm: 60, seq: T([[1, 2], [13, 2], [25, 2], [0, 1], [6, 2], [18, 2], [30, 2]]) },
  tune: { bpm: 66, seq: T([[13, 2], [15, 1, 1], [13, 1, 1], [18, 3], [15, 1, 1], [13, 2], [11, 1, 1], [13, 1, 1], [8, 2], [6, 4]]) },
};
function stopDemo(ended) {
  if (!st.demo) return; st.demo = null;
  document.querySelectorAll('[data-demo]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  if (!ended) synth.stop(); mark(null);
}
document.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', async () => {
  const id = b.dataset.demo, same = st.demo === id; stopDemo(); if (same) return;
  try { await ensure(); } catch (e) { return fail(e); }
  st.demo = id; b.setAttribute('aria-pressed', 'true'); kick();
  synth.play(DEMOS[id].seq.map((s) => ({ ...s, vel: st.vel })), { bpm: DEMOS[id].bpm, onNote: (i, it) => { if (st.demo === id && !it.rest) { select(it.note); mark(it.note); } }, onEnd: () => { if (st.demo === id) stopDemo(true); } });
}));
$('#stop').addEventListener('click', () => { stopDemo(); st.held = null; if (synth.ready) synth.stop(); mark(null); });

// ---- 들어 보고 알려 주세요: 고른 답과 지금 값을 글로 만들어 복사한다
const QS = [['q1', '역취의 청소리 크기'], ['q2', '청소리의 음색'], ['q3', '저취의 소리'], ['q4', '숨소리의 양'], ['q5', '음이 시작되는 빠르기'], ['q6', '농음의 깊이'], ['q7', '전체로 듣기에']];
function answers() { const a = {}; for (const [q] of QS) { const el = document.querySelector(`input[name="${q}"]:checked`); if (el) a[q] = el.value; } return a; }
function report() {
  const a = answers(), p = st.params, f = (v) => (+v).toFixed(2), note = $('#q-note').value.trim();
  return ['대금 합성음을 들어 본 결과', ...QS.map(([q, t]) => `- ${t}: ${a[q] || '(고르지 않음)'}`), `- 가장 다르게 들리는 점: ${note || '(적지 않음)'}`,
    `고른 값: 청 ${f(p.cheong)}, 숨 세기 ${f(st.vel)}, 숨소리 ${f(p.breath)}, 농음 ${f(p.vibrato)}, 방 울림 ${f(p.reverb)}, 기준음 ${p.a4}Hz, 관 소리 ${p.tone ? '켬' : '끔'}, 잔 흔들림 ${p.humanize ? '켬' : '끔'}`].join('\n');
}
$('#ask').addEventListener('change', save); $('#q-note').addEventListener('input', save);
$('#copy').addEventListener('click', async () => {
  const text = report(), box = $('#copytext'); box.value = text;
  try { await navigator.clipboard.writeText(text); box.hidden = true; $('#copied').textContent = '복사했습니다. 대화에 붙여 주세요.'; }
  catch (e) { box.hidden = false; box.focus(); box.select(); $('#copied').textContent = '자동으로 복사하지 못했습니다. 아래 글을 직접 복사해 주세요.'; }
});

// ---- 처음 상태: 지난번에 고른 값이 있으면 되살린다
try {
  const s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (s && s.p) { fill({ ...FIRST, ...s.p }, s.vel || 0.8); if (Number.isInteger(s.sel) && NOTES[s.sel]) st.sel = s.sel; }
  if (s && s.ans) for (const [q] of QS) { const el = s.ans[q] && [...document.querySelectorAll(`input[name="${q}"]`)].find((x) => x.value === s.ans[q]); if (el) el.checked = true; }
  if (s && typeof s.note === 'string') $('#q-note').value = s.note;
} catch (e) { /* 저장된 값이 없거나 읽지 못하면 처음 값으로 */ }
size(); select(st.sel);
window.daegeumPage = { synth, st };
