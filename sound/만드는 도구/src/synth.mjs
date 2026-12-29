// 대금 합성음을 화면에서 쓰는 창구.
//   const synth = new DaegeumSynth();
//   단추.onpointerdown = async () => { await synth.start(); synth.noteOn(12); };   // 처음 한 번은 사용자가 누른 순간에 start()
//   단추.onpointerup = () => synth.noteOff();
//   synth.set({ cheong: 0.7, vibrato: 0.2 });
import { DaegeumPort, harmonicsOf, NOTES, REG_NAMES, DEFAULTS, VERSION, f0Of } from './daegeum-dsp.js';
export { harmonicsOf, NOTES, REG_NAMES, DEFAULTS, VERSION, f0Of };

export class DaegeumSynth {
  // opts: context(이미 있는 AudioContext), dspUrl(daegeum-dsp.js 주소), params(처음 값), destination(이을 노드), forceScript(시험용)
  constructor(opts = {}) {
    this.opts = opts; this.params = { ...DEFAULTS, ...(opts.params || {}) }; this.ctx = opts.context || null;
    this.mode = null; this.node = null; this.out = null; this.analyser = null; this._starting = null; this._timers = new Set();
  }
  get ready() { return !!this.mode; }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }
  // 사용자가 누른 순간에 부른다. 여러 번 불러도 한 번만 준비한다
  start() {
    if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; this.ctx = new AC({ latencyHint: 'interactive' }); }
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 아이폰 무음 스위치에서도 소리가 나게 한다. 안 되면 그대로 둔다 */ }
    if (this.ctx.state !== 'running') this.ctx.resume();
    if (!this._starting) this._starting = this._build();
    return this._starting;
  }
  async _build() {
    const ctx = this.ctx, url = this.opts.dspUrl || new URL('./daegeum-dsp.js', import.meta.url).href;
    this.out = ctx.createGain(); this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 4096; this.analyser.smoothingTimeConstant = 0.6;
    this.out.connect(this.analyser); this.analyser.connect(this.opts.destination || ctx.destination);
    let ok = false;
    if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined' && !this.opts.forceScript) {
      try {
        await ctx.audioWorklet.addModule(url);
        this.node = new AudioWorkletNode(ctx, 'daegeum-voice', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: this.params });
        this._post = (m) => this.node.port.postMessage(m); this.mode = 'worklet'; ok = true;
      } catch (e) { console.warn('AudioWorklet을 쓰지 못해 ScriptProcessor로 바꿉니다.', e); }
    }
    if (!ok) {                                         // 오래된 브라우저: 같은 엔진을 화면 쪽에서 돌린다
      const port = new DaegeumPort(ctx.sampleRate, this.params), sp = ctx.createScriptProcessor(1024, 0, 2); let frame = null;
      sp.onaudioprocess = (ev) => { const b = ev.outputBuffer, n = b.length; if (frame === null || Math.abs(frame - ev.playbackTime * ctx.sampleRate) > n) frame = Math.round(ev.playbackTime * ctx.sampleRate); port.render(b.getChannelData(0), b.getChannelData(1), n, frame); frame += n; };
      this.node = sp; this._post = (m) => port.post(m); this.mode = 'script';
    }
    this.node.connect(this.out); this._post({ type: 'prepare' });
    return this.mode;
  }
  set(params) { Object.assign(this.params, params); if (this._post) this._post({ type: 'set', params }); }
  // note: 0~29(30음 순서). opt: vel(숨 세기 0.2~1.2), legato(앞 음에 이어 불기), time(오디오 시계 초)
  noteOn(note, opt = {}) { if (this._post) this._post({ type: 'on', note, vel: opt.vel, legato: !!opt.legato, time: opt.time }); }
  noteOff(opt = {}) { if (this._post) this._post({ type: 'off', time: opt.time }); }
  stop() { for (const t of this._timers) clearTimeout(t); this._timers.clear(); if (this._post) this._post({ type: 'allOff' }); }
  // 가락 불기. seq: [{note, beats, legato, vel, rest}], opt: bpm, gap(음 사이를 떼는 비율), onNote(i, item) 화면 표시용
  // 돌려주는 값: 전체 길이(초)
  play(seq, opt = {}) {
    const spb = 60 / (opt.bpm || 60), t0 = this.now + 0.08; let t = t0;
    seq.forEach((it, i) => {
      const dur = (it.beats || 1) * spb;
      if (!it.rest) {
        const next = seq[i + 1], tie = next && next.legato && !next.rest;
        this.noteOn(it.note, { vel: it.vel, legato: it.legato, time: t });
        if (!tie) this.noteOff({ time: t + dur * (1 - (opt.gap == null ? 0.12 : opt.gap)) });
      }
      if (opt.onNote) { const id = setTimeout(() => { this._timers.delete(id); opt.onNote(i, it); }, Math.max(0, (t - this.now) * 1000)); this._timers.add(id); }
      t += dur;
    });
    if (opt.onEnd) { const id = setTimeout(() => { this._timers.delete(id); opt.onEnd(); }, (t - this.now) * 1000 + 50); this._timers.add(id); }
    return t - t0;
  }
}
