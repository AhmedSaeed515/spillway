// Tiny synth. No audio files: everything is generated, so it costs nothing to download.
export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.jetGain = null;
    this.enabled = true;
  }

  start() {
    if (this.ctx) return;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) { this.enabled = false; return; }
    this.ctx = new C();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);

    // jet loop: filtered noise
    const len = this.ctx.sampleRate * 1.2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.6;
    this.jetGain = this.ctx.createGain();
    this.jetGain.gain.value = 0;
    src.connect(lp).connect(this.jetGain).connect(this.master);
    src.start();
    this.jetFilter = lp;
  }

  noise(dur, freq, q, gain, type = 'bandpass') {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t); s.stop(t + dur + 0.02);
  }

  tone(freq, dur, gain, type = 'sine', slideTo) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  shot() { this.noise(0.11, 1500, 0.9, 0.32); this.tone(180, 0.09, 0.16, 'square', 70); }
  enemyShot() { this.noise(0.09, 900, 1.2, 0.10); }
  hit() { this.tone(1400, 0.05, 0.12, 'triangle', 900); }
  kill() { this.tone(700, 0.18, 0.18, 'triangle', 1400); }
  hurt() { this.noise(0.16, 400, 0.7, 0.22, 'lowpass'); this.tone(90, 0.2, 0.2, 'sine', 55); }
  reload() { this.noise(0.06, 2600, 2, 0.12); setTimeout(() => this.noise(0.07, 1600, 2, 0.14), 620); }
  line() { this.tone(320, 0.14, 0.12, 'sawtooth', 1100); this.noise(0.1, 3000, 2, 0.06); }
  brake() { this.noise(0.22, 700, 0.8, 0.2, 'lowpass'); }
  kick() { this.noise(0.12, 240, 0.8, 0.28, 'lowpass'); }
  burst() { this.noise(0.5, 500, 0.5, 0.3, 'lowpass'); this.tone(70, 0.5, 0.22, 'sine', 40); }
  capture() { this.tone(520, 0.5, 0.14, 'triangle', 1040); }

  setJet(on, amount = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.jetGain.gain.setTargetAtTime(on ? 0.16 * amount : 0, t, 0.08);
    this.jetFilter.frequency.setTargetAtTime(on ? 1400 : 700, t, 0.1);
  }

  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
}
