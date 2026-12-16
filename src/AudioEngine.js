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

  /**
   * Surf and wind come in sets, not as a drone: a wave washes in and draws
   * back every 4 to 5 seconds, and the wind gusts between waves now and then.
   * Both noise sources loop quietly underneath; envelopes are scheduled ahead.
   */
  buildBed() {
    const c = this.ctx;
    const surf = c.createBufferSource(); surf.buffer = this.noiseBuffer(6); surf.loop = true;
    this.surfLP = c.createBiquadFilter(); this.surfLP.type = 'lowpass'; this.surfLP.frequency.value = 300;
    this.surfG = c.createGain(); this.surfG.gain.value = 0.004;
    surf.connect(this.surfLP).connect(this.surfG).connect(this.master);

    const wind = c.createBufferSource(); wind.buffer = this.noiseBuffer(8, true); wind.loop = true;
    this.windBP = c.createBiquadFilter(); this.windBP.type = 'bandpass'; this.windBP.frequency.value = 600; this.windBP.Q.value = 0.8;
    this.windG = c.createGain(); this.windG.gain.value = 0.003;
    wind.connect(this.windBP).connect(this.windG).connect(this.master);

    surf.start(); wind.start();
    this.nextWave = c.currentTime + 0.8;
    this.nextGust = c.currentTime + 2.6;
    this.bedTimer = setInterval(() => this.scheduleBed(), 500);
  }

  scheduleBed() {
    const c = this.ctx, now = c.currentTime;
    if (c.state !== 'running') return;
    if (this.nextWave < now) this.nextWave = now + 0.2; // after a pause, start fresh
    while (this.nextWave < now + 1.5) {
      const t = this.nextWave, peak = 0.07 + Math.random() * 0.05, rise = 0.9 + Math.random() * 0.5, fall = 1.6 + Math.random() * 0.8;
      const g = this.surfG.gain, f = this.surfLP.frequency;
      g.setValueAtTime(0.004, t); g.linearRampToValueAtTime(peak, t + rise); g.exponentialRampToValueAtTime(0.004, t + rise + fall);
      f.setValueAtTime(280, t); f.linearRampToValueAtTime(620 + Math.random() * 200, t + rise); f.exponentialRampToValueAtTime(260, t + rise + fall);
      this.nextWave = t + 4 + Math.random();
    }
    if (this.nextGust < now) this.nextGust = now + 0.5;
    while (this.nextGust < now + 1.5) {
      const t = this.nextGust;
      if (Math.random() < 0.6) {
        const peak = 0.025 + Math.random() * 0.025, rise = 0.6 + Math.random() * 0.6, fall = 1.2 + Math.random() * 1.0;
        const g = this.windG.gain, f = this.windBP.frequency;
        g.setValueAtTime(0.003, t); g.linearRampToValueAtTime(peak, t + rise); g.exponentialRampToValueAtTime(0.003, t + rise + fall);
        f.setValueAtTime(450, t); f.linearRampToValueAtTime(900 + Math.random() * 400, t + rise); f.exponentialRampToValueAtTime(420, t + rise + fall);
      }
      this.nextGust = t + 4 + Math.random();
    }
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
  hornOrdinary(big = false, k = 1, force = false) {
    if (!this.ctx || (!force && this.ctx.currentTime - this.lastHorn < 1.2)) return;
    const c = this.ctx, t = c.currentTime; this.lastHorn = t;
    const base = (big ? 73.4 : 98) * k;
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

  /**
   * Each kind of craft answers the light in its own way, with a little
   * randomness so no two answers match: a pole knocked on the logs, a paddle
   * rapped on the gunwale, a dory man's tin horn, a conch, a bosun's whistle,
   * a brass mouth horn, a cranked foghorn or the packet's steam whistle.
   */
  craftCall(type) {
    if (!this.ctx || this.ctx.currentTime - this.lastHorn < 1.0) return;
    this.lastHorn = this.ctx.currentTime;
    const r = (a, b) => a + Math.random() * (b - a);
    const two = Math.random() < 0.4;
    switch (type) {
      case 'raft': this.woodKnock(r(150, 200), Math.random() < 0.5 ? 2 : 3, r(0.16, 0.24)); break;
      case 'canoe': this.woodKnock(r(330, 420), 2, r(0.11, 0.15)); break;
      case 'dory': this.tinHorn(r(300, 340), r(0.6, 0.9)); if (two) this.tinHorn(r(300, 340), r(0.4, 0.6), 0.95); break;
      case 'punt': this.tinHorn(r(250, 285), r(0.5, 0.8)); break;
      case 'spritpunt': this.tinHorn(r(280, 310), 0.35); this.tinHorn(r(360, 390), r(0.5, 0.7), 0.42); break;
      case 'gig': this.whistle(r(1900, 2200), two); break;
      case 'skiff': this.conch(r(190, 230), r(0.9, 1.3)); break;
      case 'sailboat': this.hornOrdinary(false, r(0.94, 1.06), true); if (two) setTimeout(() => this.hornOrdinary(false, r(0.94, 1.06), true), 1300); break;
      case 'schooner': this.hornOrdinary(true, r(0.95, 1.04), true); break;
      case 'packet': this.steamWhistle(r(0.96, 1.04), two); break;
      default: this.hornOrdinary(false, r(0.95, 1.05), true);
    }
  }

  woodKnock(f, n, gap) {
    const c = this.ctx, t0 = c.currentTime;
    for (let i = 0; i < n; i++) {
      const t = t0 + i * gap * (0.9 + Math.random() * 0.2);
      const o = c.createOscillator(); o.type = 'triangle';
      o.frequency.setValueAtTime(f * (1 + Math.random() * 0.06), t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.08);
      const g = c.createGain(); this.env(g, t, 0.002, 0.11, 0.12);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.2);
      const src = c.createBufferSource(); src.buffer = this._knock ||= this.noiseBuffer(0.05);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 4; bp.Q.value = 3;
      const kg = c.createGain(); this.env(kg, t, 0.001, 0.05, 0.03);
      src.connect(bp).connect(kg).connect(this.master); src.start(t);
    }
  }

  /** A fisherman's tin horn: thin, reedy, a little wobbly. */
  tinHorn(f, dur, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const out = c.createGain(); this.env(out, t, 0.06, 0.05, dur);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 3; bp.Q.value = 1.2;
    bp.connect(out).connect(this.master);
    const o = c.createOscillator(); o.type = 'square';
    o.frequency.setValueAtTime(f * 0.97, t); o.frequency.linearRampToValueAtTime(f, t + 0.08);
    o.frequency.linearRampToValueAtTime(f * 0.95, t + dur);
    const wob = c.createOscillator(); wob.frequency.value = 5 + Math.random() * 2;
    const wa = c.createGain(); wa.gain.value = f * 0.012; wob.connect(wa).connect(o.frequency);
    o.connect(bp); o.start(t); wob.start(t); o.stop(t + dur + 0.2); wob.stop(t + dur + 0.2);
  }

  /** A conch blown from a trap skiff: round, breathy, bending up into the note. */
  conch(f, dur) {
    const c = this.ctx, t = c.currentTime;
    const out = c.createGain(); this.env(out, t, 0.18, 0.09, dur);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = f * 5;
    lp.connect(out).connect(this.master);
    [[1, 'triangle', 0.6], [2, 'sine', 0.25], [3, 'sine', 0.08]].forEach(([m, ty, gv]) => {
      const o = c.createOscillator(); o.type = ty;
      o.frequency.setValueAtTime(f * m * 0.9, t); o.frequency.exponentialRampToValueAtTime(f * m, t + 0.2);
      o.frequency.linearRampToValueAtTime(f * m * 0.97, t + dur);
      const g = c.createGain(); g.gain.value = gv; o.connect(g).connect(lp); o.start(t); o.stop(t + dur + 0.3);
    });
    const n = c.createBufferSource(); n.buffer = this.noiseBuffer(dur + 0.3);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 4; bp.Q.value = 2;
    const ng = c.createGain(); ng.gain.value = 0.15; n.connect(bp).connect(ng).connect(lp); n.start(t);
  }

  /** The gig's coxswain on a bosun's call: a rise, a hold, sometimes a trill. */
  whistle(f, trill) {
    const c = this.ctx, t = c.currentTime, dur = trill ? 0.9 : 0.6;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f * 0.8, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
    if (trill) { const tr = c.createOscillator(); tr.frequency.value = 14; const ta = c.createGain(); ta.gain.setValueAtTime(0, t); ta.gain.setValueAtTime(f * 0.06, t + 0.4); tr.connect(ta).connect(o.frequency); tr.start(t); tr.stop(t + dur + 0.1); }
    o.frequency.setValueAtTime(f, t + dur - 0.1); o.frequency.exponentialRampToValueAtTime(f * 0.85, t + dur);
    const g = c.createGain(); this.env(g, t, 0.04, 0.03, dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.1);
  }

  /** The mail packet's steam whistle: a chord, with a hiss of steam. */
  steamWhistle(k, twice) {
    const c = this.ctx;
    const blast = (delay, dur) => {
      const t = c.currentTime + delay;
      const out = c.createGain(); this.env(out, t, 0.12, 0.06, dur);
      out.connect(this.master);
      [311, 370, 466].forEach((fq) => {
        const o = c.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(fq * k * 0.96, t); o.frequency.linearRampToValueAtTime(fq * k, t + 0.15);
        o.connect(out); o.start(t); o.stop(t + dur + 0.2);
      });
      const n = c.createBufferSource(); n.buffer = this.noiseBuffer(dur + 0.2);
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
      const ng = c.createGain(); ng.gain.value = 0.25; n.connect(hp).connect(ng).connect(out); n.start(t);
    };
    blast(0, twice ? 0.7 : 1.4);
    if (twice) blast(1.0, 1.2);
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

  /** Thunder: a crack (near) or a long low roll (far), filtered noise. */
  thunder() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, dur = 3.5 + Math.random() * 2.5;
    const src = c.createBufferSource(); src.buffer = this.noiseBuffer(dur, true);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(120, t + dur * 0.6);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.32, t + 0.05);
    for (let i = 1; i < 6; i++) g.gain.linearRampToValueAtTime(0.12 + Math.random() * 0.18, t + i * dur / 7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(lp).connect(g).connect(this.master); src.start(t); src.stop(t + dur + 0.1);
  }

  /** A whale's blow out on the water: a long breathy whoosh. */
  whaleBlow() {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = this.noiseBuffer(1.8);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
    bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(260, t + 1.4);
    const g = c.createGain(); this.env(g, t, 0.12, 0.09, 1.4);
    src.connect(bp).connect(g).connect(this.master); src.start(t);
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
    const f = 523 * (0.97 + Math.random() * 0.06);
    const strike = (delay, v = 1) => {
      const c = this.ctx, t = c.currentTime + delay;
      [[0.5, 0.012, 3.2], [1, 0.03, 2.6], [1.19, 0.012, 1.8], [1.5, 0.01, 1.5], [2.0, 0.014, 1.2], [2.74, 0.006, 0.7]].forEach(([m, g0, dec]) => {
        const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m;
        const g = c.createGain(); this.env(g, t, 0.003, g0 * v, dec);
        o.connect(g).connect(this.master); o.start(t); o.stop(t + dec + 0.1);
      });
      // the clapper's knock
      const src = c.createBufferSource(); src.buffer = this._knock ||= this.noiseBuffer(0.05);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 2;
      const kg = c.createGain(); this.env(kg, t, 0.001, 0.02, 0.04);
      src.connect(bp).connect(kg).connect(this.master); src.start(t);
    };
    strike(0, 0.8 + Math.random() * 0.3);
    if (lit) strike(0.28 + Math.random() * 0.1, 0.7 + Math.random() * 0.3);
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
