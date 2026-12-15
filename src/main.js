/**
 * main.js
 * Boots The Fog Shift: renderer, camera framing, input, and the glue between
 * systems (GameState, SaveManager, AudioEngine, DioramaBuilder, BeamSystem,
 * ShipManager, ParticlePool, UIController). Story beats and townsfolk lines
 * are triggered here from game events.
 */
import * as THREE from 'three';
import { GameState } from './GameState.js';
import { SaveManager } from './SaveManager.js';
import { AudioEngine } from './AudioEngine.js';
import { DioramaBuilder } from './DioramaBuilder.js';
import { BeamSystem } from './BeamSystem.js';
import { ShipManager } from './ShipManager.js';
import { ParticlePool, PopupPool } from './ParticlePool.js';
import { UIController } from './UIController.js';
import { BUILD, LINES, LOG, UI, VESSELS, PARCELS, PARCEL_LETTERS, PARCEL_ODD } from './config.js';
import { ParcelManager } from './ParcelManager.js';
import { landField } from './DioramaBuilder.js';

// ---------------------------------------------------------------------------
// Renderer + scene
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 1, 400);

const state = new GameState();
const saves = new SaveManager(state);
const audio = new AudioEngine();
const diorama = new DioramaBuilder(scene);
diorama.build();
diorama.buildEnvironment(renderer);
const particles = new ParticlePool(scene);
const popups = new PopupPool(document.getElementById('popups'));
const beam = new BeamSystem(scene, state, diorama.lampWorld);
beam.camera = camera;

// ---------------------------------------------------------------------------
// Camera framing: keep a fixed "safe box" of the diorama in view at any aspect
// (portrait phones first). The camera looks north over the mainland.
// ---------------------------------------------------------------------------
const camTarget = new THREE.Vector3(0.4, 0, -4.5);
let camDist = 50;
function layout() {
  const w = window.innerWidth, h = window.innerHeight;
  const aspect = w / h;
  renderer.setSize(w, h, false);
  camera.aspect = aspect;
  camera.fov = aspect < 0.8 ? 46 : 40;
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const safeW = 25, safeH = 38; // world units that must stay on screen
  camDist = Math.max((safeW / 2) / (half * aspect), (safeH / 2) / half);
  const pitch = THREE.MathUtils.degToRad(aspect < 0.8 ? 60 : 54);
  // In portrait, nudge the target up the screen so the HUD doesn't cover the cove
  camTarget.set(aspect < 0.8 ? 2.8 : 2.4, 0, aspect < 0.8 ? -3.6 : -4.2);
  camera.position.set(camTarget.x, Math.sin(pitch) * camDist, camTarget.z + Math.cos(pitch) * camDist);
  camera.lookAt(camTarget);
  camera.updateProjectionMatrix();
  particles.mat.uniforms.uScale.value = h * 0.9;
  applyFog();
}
function applyFog() {
  const f = state.fogThickness();
  scene.fog.near = camDist * (0.62 - f * 0.12);
  scene.fog.far = camDist * (1.75 - f * 0.35);
  for (const s of diorama.fogBanks) s.material.opacity = 0.14 + f * 0.22;
}
window.addEventListener('resize', layout);

// ---------------------------------------------------------------------------
// Game events from the ships
// ---------------------------------------------------------------------------
const tmpV = new THREE.Vector3();
const above = (s, y = 1.4) => tmpV.set(s.pos.x, y * 1.5 * s.def.size, s.pos.z);
const once = (flag) => { if (state.flags[flag]) return false; state.flags[flag] = true; return true; };
const say = (key) => { if (once('line_' + key)) ui.say(LINES[key]); };

const events = {
  firstLit(s) {
    if (s.kind === 'ordinary') {
      popups.show(above(s), 'Making way', 'lit');
      audio.hornOrdinary(s.def.size > 1.5);
      if (once('firstLit')) ui.notice('Lit, she makes for the cove at speed. Unlit, she creeps.', 5);
    } else if (s.kind === 'silent') {
      popups.show(above(s), 'Shown in the green light', 'note');
      audio.hornStrange();
    }
  },
  docked(s, litShare) {
    if (s.kind === 'silent') {
      state.addCurios(s.def.curio);
      state.totals.silents++;
      state.markSeen(s.type);
      popups.show(above(s, 1.8), `+${s.def.curio} curiosities`, 'curio');
      state.addLog(LOG.silent(state.timeText()));
      audio.curio();
      return;
    }
    const reward = Math.max(1, Math.round(s.def.reward * (1 + litShare)));
    state.addCoins(reward);
    state.totals.boats++;
    if (litShare > 0.25) state.totals.litBoats++;
    state.markSeen(s.type);
    popups.show(above(s), `${UI.inSafe}. +${reward} coin`, 'coin');
    audio.chime(litShare > 0.25);
    state.addLog((litShare > 0.25 ? LOG.inLit : LOG.in)(state.timeText(), s.def.name));
    if (state.totals.boats === 3) say('firstIn');
    if (state.totals.boats === 9) say('nineBoats');
    if (s.type === 'packet') say('firstPacket');
    if (parcels.maybeLeave(s.def.phase)) {
      audio.bell(330, 0.03, 0.2, 0.6);
      if (once('firstParcel')) ui.notice(`Notice. A parcel off the ${s.def.name.toLowerCase()}, left in the square. ${usedTouch ? 'Tap' : 'Click'} it to open.`, 7);
    }
  },
  departed(s, litShare) {
    const reward = Math.max(1, Math.round(s.def.reward * 0.6 * (1 + litShare)));
    state.addCoins(reward);
    popups.show(above(s), `Clear of the point. +${reward} coin`, 'coin');
    audio.chime(litShare > 0.25);
    state.addLog(`${state.timeText()}. ${s.def.name} out past the point${litShare > 0.25 ? ', under the light' : ''}.`);
  },
  tokenLit(s) {
    state.addCurios(s.def.curio);
    state.totals.tokens++;
    state.markSeen('redpunt');
    popups.show(above(s), `+${s.def.curio} curiosity`, 'curio');
    state.addLog(LOG.token(state.timeText()));
    audio.vanish();
    particles.wisps(s.pos.x, s.pos.z, 50, [0.85, 0.78, 0.72]);
    if (state.totals.tokens === 1) { say('firstToken'); ui.notice('Entered in the log: one curiosity. The lens can be ground to show more.', 6); }
    if (state.totals.tokens === 2) say('secondToken');
  },
  silentAmber(s) {
    popups.show(above(s, 2), UI.passesThrough, 'note');
    if (once('silentAmberLog')) {
      state.addLog(LOG.silentAmber(state.timeText()));
      say('firstSilent');
      if (state.lensTier === 0) ui.notice('Notice. Amber light does not show every vessel.', 6);
    }
  },
  vanished(s, why) {
    if (s.kind === 'silent' && why === 'gone') state.addLog(LOG.silentGone(state.timeText()));
  },
};

const ships = new ShipManager(scene, state, beam, particles, events);

// ---------------------------------------------------------------------------
// Parcels: rare, tap to open. Extras only (coin bundle, a letter, something odd).
// ---------------------------------------------------------------------------
let parcels; // created after saves load (below)
function openParcel(i) {
  const pos = parcels.open(i).clone();
  pos.y += 0.6;
  audio.unlock();
  audio.chime(true);
  const t = state.timeText();
  const roll = Math.random();
  const letters = PARCEL_LETTERS.filter((l) => !state.flags['letter_' + l.id] && (l.phase || 1) <= state.phase);
  const o = PARCELS.odds;
  if (roll < o.odd && state.totals.boats >= 6) {
    state.addCurios(1);
    popups.show(pos, '+1 curiosity', 'curio');
    state.addLog(PARCEL_ODD[Math.floor(Math.random() * PARCEL_ODD.length)](t));
    audio.curio();
  } else if (roll < o.odd + o.letter && letters.length) {
    const l = letters[Math.floor(Math.random() * letters.length)];
    state.flags['letter_' + l.id] = true;
    const c = Math.max(5, Math.round(state.avgReward() * 3));
    state.addCoins(c);
    popups.show(pos, `A letter. +${c} coin`, 'coin');
    ui.say({ who: l.who, text: l.text });
    state.addLog(`${t}. Parcel in the square. A letter, from ${TOWN_NAMES[l.who]}.`);
  } else {
    const c = Math.max(12, Math.round(state.avgReward() * (6 + Math.random() * 5)));
    state.addCoins(c);
    popups.show(pos, `Parcel. +${c} coin`, 'coin');
    state.addLog(`${t}. Parcel in the square. Coin, wrapped in oilcloth. ${c} of it.`);
  }
  saves.save();
}
const TOWN_NAMES = { maud: 'Mrs. Pardy', ezra: 'Ezra Flett', kit: 'the Budden child', hollis: 'Mr. Gosse' };

// ---------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------
const UPGRADE_LOG = {
  gear: 'Greased the turning gear', wick: 'Trimmed the wick', clock: 'Fitted the clockwork',
  harbour: 'Raised a berth at the stage', lens: 'Ground the lens', bell: 'Hung the fog bell higher', glass: 'Fitted the long glass',
};
const popping = [];
function syncTown(animate) {
  const shown = diorama.setTownLevel(state.levels.harbour);
  if (animate) for (const o of shown) { o.scale.setScalar(0.01); popping.push({ o, t: 0, s: o.userData.baseScale ?? 1 }); }
  diorama.bellFrame.visible = state.levels.bell > 0;
}

const ui = new UIController(state, {
  buy(id) {
    audio.unlock();
    if (!state.buy(id)) return;
    audio.purchase();
    const l = state.levels[id];
    let text = UPGRADE_LOG[id];
    if (id === 'clock' && l > 1) text = 'Wound the clockwork tighter';
    if (id === 'bell' && l === 1) text = 'Hung a fog bell by the tower';
    if (id === 'lens') text = l === 1 ? 'Ground the lens to sea-glass. Two beams now' : 'Ground the lens again. Heather, three beams';
    state.addLog(LOG.upgrade(state.timeText(), text));
    if (id === 'wick' && l === 1) say('wick');
    if (id === 'clock' && l === 1) { say('clockwork'); ui.notice('The clockwork takes the lamp when you leave it be.', 5); }
    if (id === 'lens' && l === 1) say('lens');
    if (id === 'harbour' && l === 1) say('harbour');
    if (id === 'bell') audio.fogBell();
    beam.syncLens();
    syncTown(true);
    applyFog();
    saves.save();
  },
  toggleClock() {
    state.autoSweepOn = !state.autoSweepOn;
    audio.unlock();
  },
  toggleMute() {
    audio.unlock();
    audio.setMuted(!audio.muted);
    ui.setMuted(audio.muted);
    try { localStorage.setItem('fogshift.muted', audio.muted ? '1' : '0'); } catch (e) { /* ignore */ }
  },
});

state.on((type) => {
  if (type === 'phase') {
    state.addLog(LOG.grew(state.timeText()));
    ui.notice(UI.townGrew, 5);
    say('phase2');
  }
  if (type === 'wallet') applyFog();
});

// ---------------------------------------------------------------------------
// Input: drag on the water (touch) or move the pointer (mouse) to aim.
// The lamp follows at its own pace.
// ---------------------------------------------------------------------------
const ndc = new THREE.Vector2();
const aimRing = document.getElementById('aim-ring');
let pointerDown = false;
let usedTouch = false;
let elapsed = 0;

function aimFromEvent(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  // Aim in screen space: the beam as drawn swings to point at your finger
  beam.aimAtScreen(ndc.x * camera.aspect, ndc.y, elapsed);
  aimRing.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`;
}
canvas.addEventListener('pointerdown', (e) => {
  // A tap on a parcel opens it instead of turning the lamp
  const pi = started ? parcels.pick(e.clientX, e.clientY, canvas.getBoundingClientRect()) : -1;
  if (pi >= 0) { if (e.pointerType !== 'mouse') usedTouch = true; openParcel(pi); return; }
  pointerDown = true;
  if (e.pointerType !== 'mouse') usedTouch = true;
  audio.unlock();
  canvas.setPointerCapture?.(e.pointerId);
  aimFromEvent(e);
  if (ui.tab && e.pointerType !== 'mouse') ui.openTab(null); // tap the sea to close the drawer on phones
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') canvas.style.cursor = started && parcels.pick(e.clientX, e.clientY, canvas.getBoundingClientRect()) >= 0 ? 'pointer' : '';
  if (e.pointerType === 'mouse' || pointerDown) aimFromEvent(e);
});
const up = () => { pointerDown = false; };
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---------------------------------------------------------------------------
// Start, saves, offline
// ---------------------------------------------------------------------------
document.getElementById('build-name').textContent = `${BUILD.name} (${BUILD.stage} ${BUILD.number})`;
const savedAt = saves.load();
parcels = new ParcelManager(scene, state, camera);
try { if (localStorage.getItem('fogshift.muted') === '1') { audio.muted = true; ui.setMuted(true); } } catch (e) { /* ignore */ }
syncTown(false);
beam.syncLens();
let pendingOffline = saves.computeOffline(savedAt);
let started = false;
let hintTimer = 6;

function grantOffline(r) {
  ui.showOffline(r, () => {
    state.addCoins(r.coins);
    if (r.curios) state.addCurios(r.curios);
    state.totals.boats += r.boats;
    state.addLog(`${state.timeText()}. Back on watch. ${r.boats} boats came in by themselves. Tally taken.`);
    saves.save();
  });
}

document.getElementById('start').addEventListener('click', () => {
  audio.unlock();
  audio.setMuted(audio.muted);
  document.getElementById('title').classList.add('gone');
  started = true;
  if (!state.log.length) state.addLog(LOG.start(state.timeText()));
  if (pendingOffline) { grantOffline(pendingOffline); pendingOffline = null; }
});

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); saves.save(); }
  else if (hiddenAt && started) {
    const r = saves.computeOffline(hiddenAt);
    if (r) grantOffline(r);
    hiddenAt = 0;
  }
});
window.addEventListener('pagehide', () => saves.save());

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
let lastT = performance.now();
let bellT = 20;
function frame() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  elapsed += dt;
  step(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

function step(dt) {
  const t = elapsed;
  diorama.update(dt, t);
  // Whitecaps flecking the open water
  if (Math.random() < dt * 9) {
    const x = -22 + Math.random() * 44, z = -34 + Math.random() * 36;
    if (landField(x, z) < -1.5) particles.whitecap(x, z);
  }
  if (started) {
    ships.update(dt, t);
    state.clockMinutes += dt / 6;               // one watch-minute every six seconds
    if (state.clockMinutes > 22 * 60) state.clockMinutes = 18 * 60 + 40;
    saves.tick(dt);
    // Tutorial nudges
    hintTimer -= dt;
    if (hintTimer <= 0 && !state.flags.firstLit) {
      ui.notice(usedTouch ? UI.hintAimTouch : (matchMedia('(pointer: coarse)').matches ? UI.hintAimTouch : UI.hintAimMouse), 7);
      hintTimer = 24;
    }
    if (t > 28) say('opening');
    if (state.levels.bell > 0) { bellT -= dt; if (bellT <= 0) { bellT = 26 + Math.random() * 14; audio.fogBell(); } }
  }
  beam.update(dt, t, ships.targets, started ? audio : null);
  parcels.update(dt, t);
  particles.update(dt, camera, scene.fog);
  popups.update(dt, camera, window.innerWidth, window.innerHeight);
  ui.update(dt, beam.angle);
  aimRing.classList.toggle('on', beam.hasAim && beam.playerControlling);
  // Town buildings pop up when built
  for (let i = popping.length - 1; i >= 0; i--) {
    const p = popping[i]; p.t += dt;
    const k = Math.min(1, p.t / 0.8);
    const e = 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2; // ease out back
    p.o.scale.setScalar(Math.max(0.01, e) * p.s);
    if (k >= 1) { p.o.scale.setScalar(p.s); popping.splice(i, 1); }
  }
  // Lamp core glows in the lens colour
  diorama.lampCore.material.color.setHex(beam.lampColor);
}

layout();
requestAnimationFrame(frame);

// Debug + test hooks (harmless in play): window.fogShift
window.fogShift = {
  state, ships, beam, saves, camera, scene, renderer,
  give(c = 1000, q = 20) { state.addCoins(c); state.addCurios(q); },
  buy(id) { ui.h.buy(id); },
  landField,
  get parcels() { return parcels; }, openParcel,
  step(seconds, fps = 30) { for (let i = 0; i < seconds * fps; i++) { elapsed += 1 / fps; step(1 / fps); } renderer.render(scene, camera); },
  start() { document.getElementById('start').click(); },
  reset() { saves.wipe(); location.reload(); },
  VESSELS,
};
