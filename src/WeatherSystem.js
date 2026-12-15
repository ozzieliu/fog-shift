/**
 * WeatherSystem.js
 * Each night rolls one of three weathers (clear, drizzle, thick haar) and turns
 * every 6 to 10 minutes of play. Gameplay multipliers go into state.wx; the
 * look (fog distance, fog banks, rain streaks, wet sheen, wind in the trees)
 * eases over about ten seconds so a change rolls in rather than snapping.
 */
import * as THREE from 'three';
import { WEATHER } from './config.js';

const RAIN_N = 520;

export class WeatherSystem {
  constructor(scene, state, onChange) {
    this.scene = scene;
    this.state = state;
    this.onChange = onChange;          // (kind, previous) => void
    const k = WEATHER.kinds[state.weather.kind];
    // Smoothed look values
    this.mix = { fogNear: k.fogNear, fogFar: k.fogFar, rain: k.rain, banks: k.banks, wind: k.wind, reach: k.reach };
    this.applyGameplay(k, true);
    this.buildRain();
    this.syncT = 0;
  }

  get kind() { return this.state.weather.kind; }
  get def() { return WEATHER.kinds[this.state.weather.kind]; }

  applyGameplay(k, snap = false) {
    const wx = this.state.wx;
    wx.unlit = k.unlit; wx.reward = k.reward; wx.strange = k.strange;
    if (snap) wx.reach = k.reach;
  }

  /** Pick a different weather than the current one, haar a little rarer. */
  roll() {
    const options = Object.keys(WEATHER.kinds).filter((id) => id !== this.kind);
    const w = options.map((id) => (id === 'haar' ? 0.8 : 1));
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < options.length; i++) { r -= w[i]; if (r <= 0) return options[i]; }
    return options[0];
  }

  set(kind) {
    const prev = this.kind;
    if (!WEATHER.kinds[kind]) return;
    this.state.weather.kind = kind;
    this.state.weather.left = WEATHER.minSecs + Math.random() * (WEATHER.maxSecs - WEATHER.minSecs);
    this.applyGameplay(this.def);
    this.onChange?.(kind, prev);
  }

  buildRain() {
    const pos = new Float32Array(RAIN_N * 6);
    this.rainSeed = new Float32Array(RAIN_N * 3);
    for (let i = 0; i < RAIN_N; i++) {
      this.rainSeed[i * 3] = -24 + Math.random() * 50;
      this.rainSeed[i * 3 + 1] = Math.random() * 26;
      this.rainSeed[i * 3 + 2] = -34 + Math.random() * 54;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xb9c6d4, transparent: true, opacity: 0, depthWrite: false, fog: true });
    this.rain = new THREE.LineSegments(g, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);
  }

  /** Advance the clock (only while playing) and ease the look. */
  update(dt, playing) {
    if (playing) {
      this.state.weather.left -= dt;
      if (this.state.weather.left <= 0) this.set(this.roll());
    }
    const k = this.def;
    const e = Math.min(1, dt * 0.12);   // ~10 s to settle
    for (const key of ['fogNear', 'fogFar', 'rain', 'banks', 'wind', 'reach']) this.mix[key] += (k[key] - this.mix[key]) * e;
    this.state.wx.reach = this.mix.reach;

    // Rain streaks fall and wrap; slanted a touch by the wind
    const r = this.mix.rain;
    this.rain.visible = r > 0.02;
    if (this.rain.visible) {
      this.rainMat.opacity = 0.32 * r;
      const p = this.rain.geometry.attributes.position.array;
      const sd = this.rainSeed;
      for (let i = 0; i < RAIN_N; i++) {
        let y = sd[i * 3 + 1] - dt * 22;
        if (y < 0) y += 26;
        sd[i * 3 + 1] = y;
        const x = sd[i * 3] + y * 0.12, z = sd[i * 3 + 2];
        p[i * 6] = x; p[i * 6 + 1] = y; p[i * 6 + 2] = z;
        p[i * 6 + 3] = x - 0.09; p[i * 6 + 4] = y + 0.75; p[i * 6 + 5] = z;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
  }
}
