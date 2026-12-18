/**
 * SaveManager.js
 * localStorage persistence plus offline ("While You Kept Watch") income.
 * Storage can be missing or throw (private mode, sandboxed frames), so every
 * access is wrapped and the game runs fine without it.
 */
import { OFFLINE } from './config.js';

const KEY = 'fogshift.save.v1';

export class SaveManager {
  constructor(state) {
    this.state = state;
    this.timer = 0;
  }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      this.state.load(data);
      return data.savedAt || null;
    } catch (e) {
      console.warn('[FogShift] save could not be read', e);
      return null;
    }
  }

  save() {
    try {
      const data = this.state.toJSON();
      data.savedAt = Date.now();
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) { /* storage unavailable: play on without saving */ }
  }

  wipe() {
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  }

  /** Call every frame; saves every few seconds. */
  tick(dt) {
    this.timer += dt;
    if (this.timer > 5) { this.timer = 0; this.save(); }
  }

  /**
   * Work out what was earned while away. Unlit boats still crawl in; the
   * clockwork lamp brings them quicker. Returns null if away < 60 s.
   */
  computeOffline(savedAt, now = Date.now()) {
    if (!savedAt) return null;
    const away = Math.min((now - savedAt) / 1000, OFFLINE.capHours * 3600);
    if (away < 60) return null;
    const s = this.state;
    // Unlit throughput: capped by how many boats fit on the water and how long
    // an unlit crossing takes. Tuned against the live game left idle, so time
    // away earns about half of what an idle lamp earns with the game open.
    const route = 62;                                  // typical route length
    const rate = Math.min(1 / s.spawnInterval(), s.maxBoats() / (route / 0.5));
    const clockF = s.hasClockwork ? OFFLINE.clockFactor + (s.levels.clock - 1) * OFFLINE.clockPerLevel : 1;
    // Idle income is capped by the winding: boats creep in for a few minutes on
    // their own, and for as long as the clockwork runs it brings in more.
    const runSecs = s.clockRunning ? Math.min(away, s.clockLeft) : 0;
    const creepSecs = Math.min(away, Math.max(OFFLINE.unwoundMins * 60, runSecs));
    const arrivals = rate * OFFLINE.efficiency * (creepSecs + runSecs * (clockF - 1));
    const boats = Math.floor(arrivals);
    const coins = Math.floor(arrivals * s.avgReward() * OFFLINE.weatherFactor);
    // A few strange things are always seen on a long watch.
    const curios = Math.floor(arrivals * s.tokenChance() / s.wx.strange * 0.3);
    return { seconds: away, boats, coins, curios, runSecs, ranDown: s.clockRunning && away > s.clockLeft, unwound: s.hasClockwork && s.clockLeft <= 0, stopped: s.hasClockwork && s.clockLeft > 0 && s.clockStopped };
  }
}
