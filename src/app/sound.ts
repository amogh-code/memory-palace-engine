/** Everything you hear is made here, from noise and sine waves. */
export class Sound {
  private c: AudioContext | null = null; private out!: GainNode; private air!: GainNode; private bugs!: GainNode; private noise!: AudioBuffer; private room!: ConvolverNode; on = false; private bird = 0; private night = false;
  /** Silent until someone asks for sound. */
  start() {
    if (!this.on) return; if (this.c) { void this.c.resume(); return; }
    try {
      const c = (this.c = new AudioContext()), n = c.sampleRate * 2; this.out = c.createGain(); this.out.gain.value = this.on ? 0.8 : 0; this.out.connect(c.destination);
      this.noise = c.createBuffer(1, n, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const ir = c.createBuffer(2, c.sampleRate * 2.2, c.sampleRate); for (let k = 0; k < 2; k++) { const q = ir.getChannelData(k); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); }
      this.room = c.createConvolver(); this.room.buffer = ir; const w = c.createGain(); w.gain.value = 0.35; this.room.connect(w).connect(this.out);
      const water = c.createBufferSource(); water.buffer = this.noise; water.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 0.5; this.air = c.createGain(); this.air.gain.value = 0.018; water.connect(f).connect(this.air).connect(this.out); water.start();
      const lf = c.createOscillator(), lg = c.createGain(); lf.frequency.value = 0.17; lg.gain.value = 240; lf.connect(lg).connect(f.frequency); lf.start();
      const cr = c.createOscillator(), am = c.createGain(), sq = c.createOscillator(), sg = c.createGain(); cr.frequency.value = 4300; sq.type = 'square'; sq.frequency.value = 17; sg.gain.value = 0.5; am.gain.value = 0.5; sq.connect(sg).connect(am.gain); this.bugs = c.createGain(); this.bugs.gain.value = 0; cr.connect(am).connect(this.bugs).connect(this.out); cr.start(); sq.start();
    } catch { this.c = null; }
  }
  toggle(): boolean { this.on = !this.on; this.start(); if (this.c && this.on) this.setNight(this.night); if (this.c) this.out.gain.setTargetAtTime(this.on ? 0.8 : 0, this.c.currentTime, 0.05); return this.on; }
  setNight(n: boolean) { this.night = n; if (this.c) this.bugs.gain.setTargetAtTime(n ? 0.0045 : 0, this.c.currentTime, 1.2); }
  private tone(f: number, a: number, len: number, type: OscillatorType = 'sine', wet = true, when = 0, to?: number) { const c = this.c; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + when; o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.006); g.gain.exponentialRampToValueAtTime(1e-4, t + len); o.connect(g); g.connect(this.out); if (wet) g.connect(this.room); o.start(t); o.stop(t + len + 0.05); }
  private hiss(f: number, q: number, a: number, len: number, to = f, wet = true, attack = 0.004) { const c = this.c; if (!c) return; const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.noise; b.type = 'bandpass'; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + len); b.Q.value = q; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + attack); g.gain.exponentialRampToValueAtTime(1e-4, t + len); s.connect(b).connect(g); g.connect(this.out); if (wet) g.connect(this.room); s.start(t, Math.random()); s.stop(t + len + 0.05); }
  foot() { this.hiss(260 + Math.random() * 120, 1.1, 0.16, 0.09); this.hiss(1900, 0.8, 0.025, 0.05); }
  door() { this.tone(62, 0.35, 1.1, 'triangle', true, 0, 44); this.hiss(340, 6, 0.13, 1.5, 210, true, 0.3); }
  touch(k: number) { this.tone(210 + (k % 7) * 38, 0.13, 0.35, 'triangle'); this.hiss(900, 1, 0.05, 0.07); }
  cloth() { this.hiss(700, 0.6, 0.22, 0.85, 3600, true, 0.16); }
  lamp(k: number) { const f = [392, 440, 523.25, 587.33, 659.25, 783.99][k % 6]; [1, 2.01, 2.99, 4.2].forEach((h, i) => this.tone(f * h, 0.15 / (i * 1.5 + 1), 2.6 / (i * 0.7 + 1), 'sine', true, 0.12)); this.hiss(2400, 0.7, 0.05, 0.3, 700); }
  drop() { this.tone(170, 0.16, 0.28, 'triangle', true, 0, 85); }
  step(dt: number) { if (!this.c || this.night || (this.bird -= dt) > 0) return; this.bird = 3 + Math.random() * 8; const f = 2300 + Math.random() * 1300, n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) this.tone(f * (1 + Math.random() * 0.12), 0.012, 0.13, 'sine', true, i * 0.17, f * (1.25 - Math.random() * 0.4)); }
}
