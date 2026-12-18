/**
 * GameState.js
 * Single source of truth for the economy and progression. Systems read derived
 * stats from here; nothing else mutates currencies or levels directly.
 */
import {
  BEAM, SPAWN, HARBOUR, UPGRADES, VESSELS, PHASE2_HARBOUR_LEVEL, LENS_TIERS, WEATHER, CLOCK,
} from './config.js';

export class GameState {
  constructor() {
    this.reset();
    this.listeners = new Set();
  }

  reset() {
    this.coins = 0;
    this.curios = 0;
    this.levels = Object.fromEntries(UPGRADES.map((u) => [u.id, 0]));
    this.totals = { boats: 0, litBoats: 0, coins: 0, curios: 0, tokens: 0, silents: 0 };
    this.seen = {};          // vessel id -> count guided / sighted
    this.journal = [];       // Journal of Vessels: one row per watch
    this.flags = {};         // one-off story/tutorial flags
    this.heard = {};         // townsfolk lines heard, by speaker (for the Logbook)
    this.clockLeft = 0;      // seconds the clockwork will run before it needs winding
    this.clockStopped = false; // stopped by hand: the weight is held, the winding kept
    this.clockMinutes = 18 * 60 + 40; // the watch starts at 6.40 p.m.
    this.parcels = 0;        // unopened parcels in the square
    this.weather = { kind: WEATHER.first, left: WEATHER.firstChange };
    // Live weather multipliers (reach eases in; the rest switch at once). Set by WeatherSystem.
    this.wx = { reach: 1, unlit: 1, reward: 1, strange: 1 };
    this.boatsTonight = 0;   // since the page was opened; lights windows in town
  }

  /** Notify UI that something changed. */
  emit(type, data) { for (const fn of this.listeners) fn(type, data); }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  // ----- derived stats ------------------------------------------------------
  get phase() { return this.levels.harbour >= PHASE2_HARBOUR_LEVEL ? 2 : 1; }
  get lensTier() { return this.lensSel; }
  get lens() { return LENS_TIERS[this.levels.lens]; }
  get hasClockwork() { return this.levels.clock > 0; }
  /** Seconds one winding runs at the current level. */
  clockRun() { return this.levels.clock > 0 ? (CLOCK.baseMins + (this.levels.clock - 1) * CLOCK.perLevelMins) * 60 : 0; }
  get clockRunning() { return this.hasClockwork && this.clockLeft > 0 && !this.clockStopped; }
  wind() { if (!this.hasClockwork) return false; const was = this.clockLeft; this.clockLeft = this.clockRun(); this.clockStopped = false; this.emit('wound', { was }); return true; }

  turnSpeed() { return BEAM.baseTurnSpeed + this.levels.gear * BEAM.turnSpeedPerLevel; }
  turnAccel() { return BEAM.turnAccel * (1 + this.levels.gear * BEAM.turnAccelPerLevel); }
  reach() { return (BEAM.baseReach + this.levels.glass * BEAM.reachPerLevel) * this.wx.reach * (this.lensSel > 0 ? 0.8 : 1); }
  /** The glass fitted right now (one at a time): 0 amber, 1 sea-glass, 2 heather. */
  get lensSel() { return Math.min(this.flags.lensSel || 0, this.levels.lens); }
  set lensSel(v) { this.flags.lensSel = Math.max(0, Math.min(v, this.levels.lens)); this.emit('lens'); }
  halfWidth() { return BEAM.baseHalfWidth + this.levels.wick * BEAM.halfWidthPerLevel; }
  litMult() { return BEAM.litSpeedMult + this.levels.wick * BEAM.litSpeedPerLevel; }
  brightness() { return 0.62 + this.levels.wick * 0.09; }
  clockSweepSpeed() { return 0.16 + this.levels.clock * 0.035; } // rad/s: a real light's slow, steady turn
  clockHold() { return 1.5 + this.levels.clock * 0.5; } // seconds the machine lingers on a boat

  spawnInterval() {
    return Math.max(SPAWN.minInterval, SPAWN.baseInterval - this.levels.harbour * SPAWN.intervalPerHarbour);
  }
  maxBoats() { return SPAWN.baseMaxBoats + this.levels.harbour; }
  berths() { return HARBOUR.berthsAt[Math.min(this.levels.harbour, HARBOUR.berthsAt.length - 1)]; }
  unloadTime() { return Math.max(HARBOUR.minUnload, HARBOUR.unloadTime + this.levels.harbour * HARBOUR.unloadPerLevel); }
  tokenChance() { return (SPAWN.tokenChance + this.levels.bell * SPAWN.tokenPerBell) * this.wx.strange; }
  silentChance() { return this.phase < 2 ? 0 : (SPAWN.silentChance + this.levels.bell * SPAWN.silentPerBell) * this.wx.strange; }


  /** Fog thickness 0..1, rises with Curiosities gathered (drives fog density + strangeness). */
  fogThickness() { return Math.min(1, 0.15 + this.totals.curios * 0.025); }

  /** Ordinary vessels that can currently arrive, as [id, def] pairs. */
  ordinaryPool() {
    return Object.entries(VESSELS).filter(([, v]) => v.kind === 'ordinary' && v.phase <= this.phase && (v.minHarbour || 0) <= this.levels.harbour);
  }

  /** Average coins per arrival for the current pool (used for offline income). */
  avgReward() {
    const pool = this.ordinaryPool();
    let w = 0, r = 0;
    for (const [, v] of pool) { w += v.weight; r += v.weight * v.reward; }
    return w ? r / w : 0;
  }

  // ----- economy --------------------------------------------------------------
  addCoins(n) { this.coins += n; this.totals.coins += n; this.emit('wallet'); }
  addCurios(n) { this.curios += n; this.totals.curios += n; this.emit('wallet'); }

  upgrade(id) { return UPGRADES.find((u) => u.id === id); }
  nextCost(id) {
    const u = this.upgrade(id);
    const l = this.levels[id];
    if (l >= u.max) return null;
    return u.cost(l);
  }
  canAfford(id) {
    const c = this.nextCost(id);
    return !!c && this.coins >= c.coins && this.curios >= c.curios;
  }
  /** Some upgrades are hidden until they make sense. */
  isVisible(id) {
    if (id === 'lens') return !!this.flags.prism || !!this.flags.legacyLens || this.levels.lens > 0;
    if (id === 'bell') return this.totals.curios > 0 || this.totals.tokens > 0;
    if (id === 'clock') return this.totals.boats >= 3;
    // Town buildings once curiosities are known (they cost some), the bigger ones as the town grows
    if (id === 'netloft' || id === 'pilot') return this.totals.curios > 0 || this.levels[id] > 0;
    if (id === 'cooper') return this.levels.harbour >= 1 && this.totals.curios > 0;
    if (id === 'school') return this.levels.harbour >= 2 && this.totals.curios > 0;
    if (id === 'chandlery') return this.levels.harbour >= 2 && this.totals.curios > 0;
    return true;
  }
  buy(id) {
    if (!this.canAfford(id)) return false;
    const c = this.nextCost(id);
    const phaseBefore = this.phase;
    this.coins -= c.coins;
    this.curios -= c.curios;
    this.levels[id] += 1;
    this.emit('upgrade', { id, level: this.levels[id] });
    if (this.phase !== phaseBefore) this.emit('phase', { phase: this.phase });
    this.emit('wallet');
    return true;
  }

  // ----- keeper's log + clock ------------------------------------------------
  /** In-game clock text in period style, e.g. "6.52 p.m." */
  timeText() {
    const m = Math.floor(this.clockMinutes) % (24 * 60);
    let h = Math.floor(m / 60);
    const mm = String(m % 60).padStart(2, '0');
    const pm = h >= 12;
    h = h % 12 || 12;
    return `${h}.${mm} ${pm ? 'p.m' : 'a.m'}`;
  }
  // ----- Journal of Vessels ---------------------------------------------------
  /** The row for the current watch (starts one if there is none). */
  get watch() { if (!this.journal.length) this.newWatch(); return this.journal[this.journal.length - 1]; }
  newWatch() {
    const dirs = ['N.', 'N.E.', 'E.', 'S.E.', 'S.', 'S.W.', 'W.', 'N.W.'];
    const force = ['light', 'light', 'fresh', 'moderate'];
    const wind = `${dirs[Math.floor(Math.random() * dirs.length)]} ${force[Math.floor(Math.random() * force.length)]}`;
    const day = this.journal.length ? this.journal[this.journal.length - 1].day + 1 : 1;
    this.journal.push({ day, c: {}, wind, wx: [WEATHER.kinds[this.weather.kind].name], r: [] });
    if (this.journal.length > 120) this.journal.splice(0, this.journal.length - 120);
    this.emit('log');
  }
  /** Tally a vessel on tonight's line. */
  tally(type) { const w = this.watch; w.c[type] = (w.c[type] || 0) + 1; this.emit('log'); }
  /** A terse remark on tonight's line. odd = strange (red ink). line = a townsperson's words, to hear again. */
  remark(text, odd = false, line = null) {
    if (!text) return;
    const w = this.watch;
    if (w.r.some((x) => x.t === text)) return;
    w.r.push(line ? { t: text, o: odd ? 1 : 0, l: line } : { t: text, o: odd ? 1 : 0 });
    if (w.r.length > 6) w.r.shift();
    this.emit('log');
  }
  /** Weather turned during the watch. */
  noteWeather(name) { const w = this.watch; if (w.wx[w.wx.length - 1] !== name && w.wx.length < 3) { w.wx.push(name); this.emit('log'); } }

  /** Keep what a townsperson said, so it can be read again in the Logbook. */
  hear(who, text) {
    if (!who || !text) return;
    const list = (this.heard[who] ||= []);
    if (list.includes(text)) return;
    list.push(text);
    if (list.length > 60) list.shift();
    this.emit('log');
  }
  markSeen(id) {
    const first = !this.seen[id];
    this.seen[id] = (this.seen[id] || 0) + 1;
    if (first) this.emit('discover', { id });
    return first;
  }

  // ----- persistence ----------------------------------------------------------
  toJSON() {
    return {
      v: 1, coins: this.coins, curios: this.curios, levels: this.levels, totals: this.totals,
      seen: this.seen, journal: this.journal, flags: this.flags, heard: this.heard, clockLeft: this.clockLeft, clockStopped: this.clockStopped,
      clockMinutes: this.clockMinutes, parcels: this.parcels, weather: this.weather,
    };
  }
  load(d) {
    if (!d || d.v !== 1) return;
    this.coins = d.coins ?? 0;
    this.curios = d.curios ?? 0;
    Object.assign(this.levels, d.levels || {});
    Object.assign(this.totals, d.totals || {});
    this.seen = d.seen || {};
    this.journal = Array.isArray(d.journal) ? d.journal : [];
    this.flags = d.flags || {};
    this.heard = d.heard && typeof d.heard === 'object' ? d.heard : {};
    // Older saves had no winding: give them a fresh wind so nothing stops on load
    this.clockLeft = d.clockLeft ?? (this.levels.clock > 0 ? this.clockRun() : 0);
    this.clockStopped = !!d.clockStopped;
    this.clockMinutes = d.clockMinutes ?? this.clockMinutes;
    this.parcels = d.parcels ?? 0;
    if (d.weather && WEATHER.kinds[d.weather.kind]) this.weather = { kind: d.weather.kind, left: d.weather.left ?? WEATHER.minSecs };
  }
}
