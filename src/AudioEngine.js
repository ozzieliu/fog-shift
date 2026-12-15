/**
 * AudioEngine.js
 * Zero-asset Web Audio synth: surf + wind bed, foghorns, a clockwork hum while
 * the lamp is turning, chimes when boats come in, and the uneasy tones for
 * strange visitors. Unlocked on the first user gesture.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.started = false;
    this.lastHorn = 0;
  }

  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
    } catch (e) { return; }
    this.started = true;
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    // Gentle limiter so stacked events never clip
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 6;
    this.master.connect(comp).connect(this.ctx.destination);
    this.buildBed();
    this.buildHum();
    this.buildRain();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.15);
  }

  noiseBuffer(seconds, brown = false) {
    const len = this.ctx.sampleRate * seconds;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
      else {
        b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048;
        d[i] = (b0 + b1 + b2 + w * 0.15) * 0.5;
      }
    }
    return buf;
  }

  /** Surf (pink noise with a slow swell) and wind (brown noise, band-passed). */
  buildBed() {
    const c = this.ctx;
    const surf = c.createBufferSource(); surf.buffer = this.noiseBuffer(6); surf.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    const g = c.createGain(); g.gain.value = 0.11;
    const swell = c.createOscillator(); swell.frequency.value = 0.11;
    const swellAmt = c.createGain(); swellAmt.gain.value = 0.07;
    swell.connect(swellAmt).connect(g.gain);
    const lfoF = c.createGain(); lfoF.gain.value = 220; swell.connect(lfoF).connect(lp.frequency);
    surf.connect(lp).connect(g).connect(this.master);

    const wind = c.createBufferSource(); wind.buffer = this.noiseBuffer(8, true); wind.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.7;
    const wg = c.createGain(); wg.gain.value = 0.05;
    const gust = c.createOscillator(); gust.frequency.value = 0.047;
    const gustAmt = c.createGain(); gustAmt.gain.value = 380;
    gust.connect(gustAmt).connect(bp.frequency);
    wind.connect(bp).connect(wg).connect(this.master);

    surf.start(); swell.start(); wind.start(); gust.start();
  }

  /** Rain hiss, faded in and out by the weather. */
  buildRain() {
    const c = this.ctx;
    const src = c.createBufferSource(); src.buffer = this.noiseBuffer(5); src.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1400;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500;
    this.rainGain = c.createGain(); this.rainGain.gain.value = 0;
    src.connect(hp).connect(lp).connect(this.rainGain).connect(this.master);
    src.start();
  }

  /** 0..1 rain level (eased by the weather). */
  setRain(level) {
    if (!this.rainGain) return;
    this.rainGain.gain.setTargetAtTime(level * 0.09, this.ctx.currentTime, 0.5);
  }

  /** A far-off foghorn somewhere down the coast, for thick haar. */
  distantHorn() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const out = c.createGain(); this.env(out, t, 0.8, 0.035, 2.8);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240;
    f.connect(out).connect(this.master);
    [1, 1.008].forEach((m) => {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 61.7 * m;
      o.connect(f); o.start(t); o.stop(t + 3.8);
    });
  }

  /** Church bell across the water when a boat comes in safe. */
  churchBell() { this.bell(392, 0.03, 0, 2.6); this.bell(784, 0.008, 0, 1.4); }

  /** Low mechanical hum + tick for the turning gear. Level set each frame. */
  buildHum() {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 55;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180;
    const tick = c.createOscillator(); tick.type = 'square'; tick.frequency.value = 7;
    const tickAmt = c.createGain(); tickAmt.gain.value = 0.4;
    this.humGain = c.createGain(); this.humGain.gain.value = 0;
    const am = c.createGain(); am.gain.value = 0.6;
    tick.connect(tickAmt).connect(am.gain);
    o.connect(f).connect(am).connect(this.humGain).connect(this.master);
    o.start(); tick.start();
    this.humOsc = o; this.tickOsc = tick;
  }

  /** 0..1 how hard the gear is working this frame. */
  setTurning(amount) {
    if (!this.humGain) return;
    const t = this.ctx.currentTime;
    this.humGain.gain.setTargetAtTime(Math.min(1, amount) * 0.05, t, 0.08);
    this.tickOsc.frequency.setTargetAtTime(5 + amount * 7, t, 0.2);
  }

  env(g, t, a, peak, rel) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + rel);
  }

  /** Warm brass foghorn for an ordinary boat caught in the light. */
  hornOrdinary(big = false) {
    if (!this.ctx || this.ctx.currentTime - this.lastHorn < 1.2) return;
    const c = this.ctx, t = c.currentTime; this.lastHorn = t;
    const base = big ? 73.4 : 98;
    const out = c.createGain(); this.env(out, t, 0.25, 0.09, 1.6);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = big ? 380 : 520;
    f.connect(out).connect(this.master);
    [1, 1.005, 2].forEach((m, i) => {
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(base * m, t);
      o.frequency.linearRampToValueAtTime(base * m * 0.985, t + 1.7);
      const g = c.createGain(); g.gain.value = i === 2 ? 0.2 : 0.5;
      o.connect(g).connect(f); o.start(t); o.stop(t + 2);
    });
  }

  /** Detuned, hollow horn for strange visitors. */
  hornStrange() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const out = c.createGain(); this.env(out, t, 0.6, 0.07, 2.6);
    out.connect(this.master);
    [146.8, 155.6, 220.1].forEach((fq) => {
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(fq, t);
      o.frequency.linearRampToValueAtTime(fq * 0.94, t + 3);
      o.connect(out); o.start(t); o.stop(t + 3.3);
    });
  }

  /** A boat vanishing: a soft downward shimmer. */
  vanish() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = this.noiseBuffer(2);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 8;
    bp.frequency.setValueAtTime(2400, t); bp.frequency.exponentialRampToValueAtTime(300, t + 1.8);
    const g = c.createGain(); this.env(g, t, 0.05, 0.25, 1.7);
    src.connect(bp).connect(g).connect(this.master); src.start(t);
    this.bell(392, 0.04, 0.3);
  }

  bell(freq, gain = 0.05, delay = 0, decay = 1.6) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay;
    [1, 2.76, 5.4].forEach((m, i) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freq * m;
      const g = c.createGain(); this.env(g, t, 0.005, gain / (i + 1), decay / (i + 1));
      o.connect(g).connect(this.master); o.start(t); o.stop(t + decay + 0.1);
    });
  }

  /**
   * A ship's bell, struck once for a boat in, twice ("two bells") when she came in
   * under the light. Bronze partials, long ring.
   */
  shipsBell(lit = false) {
    if (!this.ctx) return;
    const strike = (delay) => {
      const c = this.ctx, t = c.currentTime + delay;
      const f = 523;
      [[0.5, 0.012, 3.2], [1, 0.03, 2.6], [1.19, 0.012, 1.8], [1.5, 0.01, 1.5], [2.0, 0.014, 1.2], [2.74, 0.006, 0.7]].forEach(([m, g0, dec]) => {
        const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
        const g = c.createGain(); this.env(g, t, 0.003, g0, dec);
        o.connect(g).connect(this.master); o.start(t); o.stop(t + dec + 0.1);
      });
      // the clapper's knock
      const src = c.createBufferSource(); src.buffer = this._knock ||= this.noiseBuffer(0.05);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 2;
      const kg = c.createGain(); this.env(kg, t, 0.001, 0.02, 0.04);
      src.connect(bp).connect(kg).connect(this.master); src.start(t);
    };
    strike(0);
    if (lit) strike(0.32);
  }

  /**
   * Rope work: a line creaking taut through a fairlead and a knot snugged down,
   * for a boat cast off and away past the point.
   */
  ropeKnot() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    // Creak: a short train of resonant clicks, pitch rising as the rope takes the strain
    for (let i = 0; i < 14; i++) {
      const tt = t + i * 0.022 + Math.random() * 0.006;
      const src = c.createBufferSource(); src.buffer = this._knock ||= this.noiseBuffer(0.05);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 9;
      bp.frequency.value = 420 + i * 26;
      const g = c.createGain(); this.env(g, tt, 0.001, 0.05 * (0.5 + 0.5 * Math.sin(i / 13 * Math.PI)), 0.03);
      src.connect(bp).connect(g).connect(this.master); src.start(tt);
    }
    // The knot pulled down: a soft woody thump
    const tk = t + 0.42;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(190, tk); o.frequency.exponentialRampToValueAtTime(70, tk + 0.12);
    const g = c.createGain(); this.env(g, tk, 0.002, 0.08, 0.16);
    o.connect(g).connect(this.master); o.start(tk); o.stop(tk + 0.25);
  }

  /** Winding the clock: a run of ratchet clicks, quickening, then the pawl drops. */
  windClock() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    let tt = t;
    for (let i = 0; i < 16; i++) {
      tt += 0.09 - i * 0.003;
      const src = c.createBufferSource(); src.buffer = this._knock ||= this.noiseBuffer(0.05);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200 - i * 40; bp.Q.value = 6;
      const g = c.createGain(); this.env(g, tt, 0.0008, 0.06, 0.025);
      src.connect(bp).connect(g).connect(this.master); src.start(tt);
    }
    this.bell(880, 0.012, tt - t + 0.08, 0.5);
  }

  /** Marimba-ish arpeggio (kept for parcels). */
  chime(lit = false) {
    if (!this.ctx) return;
    const notes = lit ? [392, 494, 587, 784] : [392, 494, 587];
    notes.forEach((n, i) => {
      const c = this.ctx, t = c.currentTime + i * 0.085;
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = n;
      const g = c.createGain(); this.env(g, t, 0.006, 0.07, 0.5);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.6);
    });
  }

  curio() { [659, 831, 988, 1319].forEach((n, i) => this.bell(n, 0.035, i * 0.11, 1.2)); }
  purchase() { [523, 659, 784].forEach((n, i) => this.bell(n, 0.04, i * 0.06, 0.8)); }
  fogBell() { this.bell(220, 0.08, 0, 3.2); }
}
