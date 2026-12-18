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
import { ShipManager, HAAR as SHIP_HAAR } from './ShipManager.js';
import { ParticlePool, PopupPool } from './ParticlePool.js';
import { UIController } from './UIController.js';
import { BUILD, LINES, LOG, UI, VESSELS, PARCELS, PARCEL_LETTERS, PARCEL_ODD, VISIT_LINES, LETTER_SET_LINES, TOWN_NAMES, WEATHER, CRAFT_CALLS } from './config.js';
import { WeatherSystem } from './WeatherSystem.js';
import { VisitorManager } from './VisitorManager.js';
import { ParcelManager } from './ParcelManager.js';
import { Wonders } from './Wonders.js';
import { landField, heightAt as landHeight, BEAM_ROCKS } from './DioramaBuilder.js';

// ---------------------------------------------------------------------------
// Renderer + scene
// ---------------------------------------------------------------------------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
// Small, dense phone screens look sharp enough at 1.75x and run much cooler
renderer.setPixelRatio(Math.min(window.devicePixelRatio, Math.min(screen.width, screen.height) < 500 ? 1.75 : 2));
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
beam.setBlockers(BEAM_ROCKS);
// Where the beam comes down, a soft pool of light warms the nearby cliffs and water
const beamPool = new THREE.PointLight(0xffc070, 0, 9, 1.6);
scene.add(beamPool);
beam.camera = camera;
beam.renderer = renderer;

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
  const m = weather ? weather.mix : { fogNear: 1, fogFar: 1, banks: 1 };
  scene.fog.near = camDist * (0.62 - f * 0.12) * m.fogNear;
  scene.fog.far = camDist * (1.75 - f * 0.35) * m.fogFar;
  // Light, see-through banks: they veil a boat, never blot it out
  const bank = Math.min(0.34, (0.09 + f * 0.12) * m.banks);
  for (const s of diorama.fogBanks) s.userData.baseOp = bank;
}
let weather = null; // created once the save is loaded
window.addEventListener('resize', layout);

// ---------------------------------------------------------------------------
// Game events from the ships
// ---------------------------------------------------------------------------
const tmpV = new THREE.Vector3();
const tmpSmoke = new THREE.Vector3();
const above = (s, y = 1.4) => tmpV.set(s.pos.x, y * 1.5 * s.def.size, s.pos.z);
const once = (flag) => { if (state.flags[flag]) return false; state.flags[flag] = true; return true; };
const say = (key) => { if (once('line_' + key)) ui.say(LINES[key]); };
/** Queue a townsfolk visit for a trigger. once=false lets a trigger repeat (weather). */
function visit(key, repeat = false) {
  const lines = (VISIT_LINES[key] || []).filter((l) => (l.phase || 1) <= state.phase);
  if (!lines.length || !visitors) return;
  if (!repeat && !once('visit_' + key)) return;
  const n = (state.flags['visitn_' + key] = (state.flags['visitn_' + key] || 0) + 1);
  const line = repeat ? lines[(n - 1) % lines.length] : lines[0];
  visitors.request({ ...line, key });
}
let visitors = null;
let lastChurchBell = -99;

// Pick a phrase, never the same one twice running for the same moment
const lastCall = {};
function callFor(list, key) {
  let p = list[Math.floor(Math.random() * list.length)];
  if (p === lastCall[key] && list.length > 1) p = list[(list.indexOf(p) + 1) % list.length];
  return (lastCall[key] = p);
}

/**
 * What a boat pays: her size and cargo (each boat carries a little more or less),
 * how much of the trip the lamp was on her, and how quick the passage was.
 * Unlit the whole way: about 0.7x. Lit all the way and quick: about 2x.
 */
function payFor(s, litShare, mult) {
  const ideal = s.totalDist / Math.max(0.01, s.def.speed * state.litMult());
  const quickness = THREE.MathUtils.clamp((ideal / Math.max(1, s.age) - 0.35) / 0.45, 0, 1);
  const k = 0.7 + 0.8 * litShare + 0.5 * quickness * litShare;
  const reward = Math.max(1, Math.round(s.def.reward * (s.cargo || 1) * k * mult * state.wx.reward));
  return { reward, quick: litShare > 0.85 && quickness > 0.6 };
}

const events = {
  firstLit(s) {
    if (s.kind === 'ordinary') {
      popups.show(above(s), callFor(CRAFT_CALLS.lit[CRAFT_CALLS.how[s.type]] || CRAFT_CALLS.lit.oar, 'lit'), 'lit');
      audio.craftCall(s.type);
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
      state.remark('Schooner, no wake, in under the green light. Something left on the stage.', true);
      audio.curio();
      return;
    }
    const { reward, quick } = payFor(s, litShare, 1 + 0.1 * state.levels.netloft);
    state.addCoins(reward);
    state.totals.boats++;
    state.boatsTonight++;
    diorama.windowsLit = 1 + Math.floor(state.boatsTonight / 3);
    if ([10, 50, 100, 250, 500].includes(state.totals.boats)) visit('boats' + state.totals.boats);
    if (state.levels.bell > 0 && elapsed - lastChurchBell > 6) { lastChurchBell = elapsed; audio.churchBell(); }
    if (litShare > 0.25) state.totals.litBoats++;
    state.markSeen(s.type);
    popups.show(above(s), `${quick ? callFor(CRAFT_CALLS.quick, 'quick') : callFor(CRAFT_CALLS.in, 'in')}. +${reward} coin`, 'coin');
    audio.shipsBell(litShare > 0.25);
    state.tally(s.type);
    if (state.totals.boats === 3) say('firstIn');
    if (state.totals.boats === 9) say('nineBoats');
    if (s.type === 'packet') say('firstPacket');
    if (parcels.maybeLeave(s.def.phase)) {
      audio.bell(330, 0.03, 0.2, 0.6);
      if (once('firstParcel')) ui.notice(`Notice. A parcel off the ${s.def.name.toLowerCase()}, left in the square. ${usedTouch ? 'Tap' : 'Click'} it to open.`, 7);
    }
  },
  departed(s, litShare) {
    const { reward } = payFor(s, litShare, 0.6 * (1 + 0.25 * state.levels.chandlery));
    state.addCoins(reward);
    visit('firstOut');
    popups.show(above(s), `${callFor(CRAFT_CALLS.out, 'out')}. +${reward} coin`, 'coin');
    audio.ropeKnot();
    state.tally(s.type);
  },
  tokenLit(s) {
    state.addCurios(s.def.curio);
    state.totals.tokens++;
    state.markSeen('redpunt');
    popups.show(above(s), `+${s.def.curio} curiosity`, 'curio');
    state.remark('Red punt off the point. Lit her. Not there.', true);
    audio.vanish();
    particles.wisps(s.pos.x, s.pos.z, 50, [0.85, 0.78, 0.72]);
    if (state.totals.tokens === 1) { say('firstToken'); ui.notice('Entered in red: one curiosity. And something has come ashore on the beach.', 7); }
    if (!state.flags.prism) parcels.placeCrate();
    if (state.totals.tokens === 2) say('secondToken');
  },
  // ----- working boats -----
  workStart(s) {
    if (once('firstWorker')) ui.notice(`A ${s.def.name.toLowerCase()} has gone out to work. Put the lamp on her while she works and she works three times as fast.`, 8);
  },
  workLit(s) {
    popups.show(above(s), callFor(CRAFT_CALLS.work[s.def.job] || ['Working'], 'work'), 'lit');
    audio.craftCall(s.type);
  },
  workHome(s, share) {
    const reward = Math.max(1, Math.round(s.def.reward * (s.cargo || 1) * (0.7 + 0.8 * share) * (1 + 0.1 * state.levels.netloft) * state.wx.reward));
    state.addCoins(reward);
    state.totals.boats++;
    state.boatsTonight++;
    state.markSeen(s.type);
    state.tally(s.type);
    popups.show(above(s), `${callFor(CRAFT_CALLS.home[s.def.job] || CRAFT_CALLS.in, 'home')}. +${reward} coin`, 'coin');
    audio.shipsBell(share > 0.25);
  },
  lured(s) {
    popups.show(above(s, 2), 'She turns for the harbour', 'note');
    if (once('firstLured')) state.remark('Schooner, no wake. Turned her in with the green glass.', true);
  },
  silentAmber(s) {
    popups.show(above(s, 2), UI.passesThrough, 'note');
    if (once('silentAmberLog')) {
      state.remark('Schooner, no wake. Light went through her.', true);
      say('firstSilent');
      if (state.lensTier === 0) ui.notice('Notice. Amber light does not show every vessel.', 6);
    }
  },
  vanished(s, why) {
    if (s.kind === 'silent' && why === 'gone') state.remark('Schooner, no wake. Did not come in.', true);
  },
};

const ships = new ShipManager(scene, state, beam, particles, events);
let flashK = 0;
const flashEl = document.getElementById('flash');
const wonders = new Wonders(scene, state, beam, particles, {
  popup: (pos, text, kind) => popups.show(pos.clone(), text, kind),
  remark: (text, odd = false) => state.remark(text, odd),
  curio: (n, pos) => { state.addCurios(n); state.totals.wonders = (state.totals.wonders || 0) + n; popups.show(pos.clone(), `+${n} ${n === 1 ? 'curiosity' : 'curiosities'}`, 'curio'); audio.curio(); },
  audio,
  flash: (k) => { flashK = k; if (flashEl) { flashEl.classList.remove('on'); void flashEl.offsetWidth; flashEl.classList.add('on'); } },
  lensHint: () => { if (state.levels.lens === 0 && once('glowHint')) ui.notice('Amber shows nothing on the rock. The green glass might.', 6); },
}, BEAM_ROCKS[0]);

// ---------------------------------------------------------------------------
// Parcels: rare, tap to open. Extras only (coin bundle, a letter, something odd).
// ---------------------------------------------------------------------------
let parcels; // created after saves load (below)
/** The crate on the beach: the first lens prism, and with it the Lens tab. */
function openPrism(i) {
  const pos = parcels.open(i).clone(); pos.y += 0.8;
  audio.unlock(); audio.chime(true);
  state.flags.prism = true;
  popups.show(pos, 'A prism of green glass', 'curio');
  state.remark('Crate on the beach. No mark. Green glass, packed in straw.', true);
  ui.notice('Packed in straw: a prism of green glass, cut for a lens. A card, in no hand you know: \u201CAmber shows what is there. This shows what else is.\u201D The Lens tab is open.', 10);
  setTimeout(() => say('prism'), 4000);
  ui.markBadge?.('lens');
  saves.save();
}
/**
 * The next letter: each sender's letters come in the order written, so a
 * story told across four letters reads right. Senders take turns at random.
 */
function nextLetter(from = null) {
  const heads = [];
  for (const who of Object.keys(TOWN_NAMES)) {
    if (from && !from.includes(who)) continue;
    const l = PARCEL_LETTERS.find((x) => x.who === who && !state.flags['letter_' + x.id]);
    if (l && (l.phase || 1) <= state.phase) heads.push(l);
  }
  return heads.length ? heads[Math.floor(Math.random() * heads.length)] : null;
}
const LETTER_WAYS = {
  parcel: { pop: 'A letter', log: 'Parcel. Letter from' },
  bottle: { pop: 'A letter in a bottle', log: 'Bottle on the beach. Letter from' },
  door:   { pop: 'A letter on the door', log: 'Pinned to the door. Letter from' },
};
// Who sends letters which way: anyone by parcel or the door, but only Ezra and Kit by bottle
const BOTTLE_FROM = ['ezra', 'kit'];
function deliverLetter(l, pos, way = 'parcel') {
  const w = LETTER_WAYS[way];
  state.flags['letter_' + l.id] = true;
  const c = Math.max(5, Math.round(state.avgReward() * 3));
  state.addCoins(c);
  popups.show(pos, `${w.pop}. +${c} coin`, 'coin');
  ui.say({ who: l.who, text: l.text });
  state.remark(`${w.log} ${TOWN_NAMES[l.who]}.`, false, { who: l.who, text: l.text });
  visit('firstLetter');
  // All four from one hand: they come down to the square in person
  if (PARCEL_LETTERS.filter((x) => x.who === l.who).every((x) => state.flags['letter_' + x.id]) && once('letterset_' + l.who)) {
    state.addCurios(1);
    popups.show(pos.clone().setY(pos.y + 1.2), '+1 curiosity. A full set', 'curio');
    visitors.request({ who: l.who, text: LETTER_SET_LINES[l.who], key: 'set_' + l.who });
  }
}
/** Now and then a letter comes by bottle or is pinned to the lighthouse door. */
let letterT = 200 + Math.random() * 120;
function maybeSpecialLetter(dt) {
  if (state.totals.boats < 12 || parcels.isOut('bottle') || parcels.isOut('door')) return;
  letterT -= dt;
  if (letterT > 0) return;
  letterT = 420 + Math.random() * 300;
  const canBottle = !!nextLetter(BOTTLE_FROM);
  const way = canBottle && Math.random() < 0.5 ? 'bottle' : (nextLetter() ? 'door' : null);
  if (!way || !parcels.placeSpecial(way)) return;
  audio.bell(392, 0.03, 0.2, 0.5);
  const act = usedTouch ? 'Tap' : 'Click';
  if (way === 'bottle' && once('firstBottle')) ui.notice(`Something has washed up on the beach. A bottle, corked, with paper in it. ${act} it to open.`, 7);
  if (way === 'door' && once('firstDoor')) ui.notice(`Someone has pinned a letter to the lighthouse door. ${act} it to read.`, 7);
}
function openParcel(i) {
  const kind = parcels.items[i].special;
  if (kind === 'prism') { openPrism(i); return; }
  const pos = parcels.open(i).clone();
  pos.y += 0.6;
  audio.unlock();
  audio.chime(true);
  if (kind === 'bottle' || kind === 'door') {
    const l = nextLetter(kind === 'bottle' ? BOTTLE_FROM : null) || nextLetter();
    if (l) deliverLetter(l, pos, kind);
    else { const c = Math.max(12, Math.round(state.avgReward() * 6)); state.addCoins(c); popups.show(pos, `Coin, folded in paper. +${c} coin`, 'coin'); state.remark(`${kind === 'bottle' ? 'Bottle on the beach' : 'Pinned to the door'}. Coin, ${c}. No name.`); }
    saves.save();
    return;
  }
  const roll = Math.random();
  const letter = nextLetter();
  const o = PARCELS.odds;
  if (roll < o.odd && state.totals.boats >= 6) {
    state.addCurios(1);
    popups.show(pos, '+1 curiosity', 'curio');
    state.remark(PARCEL_ODD[Math.floor(Math.random() * PARCEL_ODD.length)], true);
    audio.curio();
  } else if (roll < o.odd + o.letter && letter) {
    deliverLetter(letter, pos, 'parcel');
  } else {
    const c = Math.max(12, Math.round(state.avgReward() * (6 + Math.random() * 5)));
    state.addCoins(c);
    popups.show(pos, `Parcel. +${c} coin`, 'coin');
    state.remark(`Parcel. Coin, ${c}.`);
  }
  saves.save();
}

// ---------------------------------------------------------------------------
// Upgrades
// ---------------------------------------------------------------------------
const UPGRADE_LOG = {
  gear: 'Gear greased.', wick: 'Wick trimmed.', clock: 'Clockwork fitted.',
  harbour: 'Berth raised.', lens: 'Lens ground.', bell: 'Fog bell hung higher.', glass: 'Long glass fitted.',
  netloft: 'Net loft built.', pilot: 'Pilot taken on.', cooper: 'Cooper set up.', school: 'Schoolroom opened.', chandlery: 'Chandlery stocked.',
};
const popping = [];
function syncTown(animate) {
  const shown = diorama.setTownLevel(state.levels.harbour);
  const props = diorama.setUpgrades(state.levels);
  shown.push(...props.shown);
  if (animate) {
    for (const o of shown) { o.scale.setScalar(0.01); popping.push({ o, t: 0, s: o.userData.baseScale ?? 1 }); }
    for (const key of props.keys) visit('b_' + key);
  }
  diorama.bellFrame.visible = state.levels.bell > 0;
}

const ui = new UIController(state, {
  buy(id) {
    audio.unlock();
    if (!state.buy(id)) return;
    audio.purchase();
    const l = state.levels[id];
    let text = UPGRADE_LOG[id];
    if (id === 'clock' && l > 1) text = 'Heavier weights hung.';
    if (id === 'bell' && l === 1) text = 'Fog bell hung.';
    if (id === 'lens') text = l === 1 ? 'Lens ground. Sea-glass.' : 'Lens ground. Heather.';
    state.remark(text);
    if (id === 'wick' && l === 1) say('wick');
    if (id === 'clock') state.wind();
    if (id === 'clock' && l === 1) { say('clockwork'); ui.notice(`The clockwork turns the lamp when you leave it be. It runs ${Math.round(state.clockRun() / 60)} minutes a winding. ${usedTouch ? "Tap" : "Click"} it to stop it, and again to wind it and set it going.`, 7); }
    if (id === 'lens') { state.lensSel = l; beam.syncLens(); }
    if (id === 'lens' && l === 1) { say('lens'); ui.notice(`Sea-glass fitted. ${usedTouch ? 'Tap' : 'Click'} the lens to change glass. Coloured glass does not carry as far as amber.`, 8); }
    if (id === 'harbour' && l === 1) say('harbour');
    if (id === 'harbour' && l === 4) visit('b_customs');
    if (id === 'bell' && l === 1) visit('b_bell');
    if (id === 'bell') audio.fogBell();
    beam.syncLens();
    syncTown(true);
    applyFog();
    saves.save();
  },
  /** One pill: tap a running clockwork to stop it (the winding is kept); tap a stopped or run-down one to wind it full and start it. */
  windClock() {
    audio.unlock();
    if (!state.hasClockwork) return;
    if (state.clockRunning) {
      state.clockStopped = true;
      audio.ropeKnot();
      state.remark('Clock stopped.');
      if (once('firstClockStop')) ui.notice(`Clockwork stopped. The lamp is yours. ${usedTouch ? 'Tap' : 'Click'} again to wind it and set it going.`, 6);
    } else {
      state.wind();
      audio.windClock();
      state.remark('Clock wound.');
    }
    saves.save();
  },
  switchLens() {
    audio.unlock();
    if (state.levels.lens === 0) { ui.notice('Only the amber glass is fitted. Grind another in the Lens tab.', 5); return; }
    state.lensSel = (state.lensSel + 1) % (state.levels.lens + 1);
    beam.syncLens();
    audio.bell(state.lensSel === 0 ? 660 : state.lensSel === 1 ? 740 : 830, 0.03, 0, 0.5);
    ui.dirty = true;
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
    state.remark('Lamps lit past the store. A town now.');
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
  if (started && visitors.pick(e.clientX, e.clientY, canvas.getBoundingClientRect())) { visitors.hear(); return; }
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
parcels = new ParcelManager(scene, state, camera, diorama.doorWorld);
// Saves from before the prism crate already had the Lens tab: keep it, and still wash the crate up
if (state.totals.curios > 0 && !state.flags.prism) { state.flags.legacyLens = true; parcels.placeCrate(); }
weather = new WeatherSystem(scene, state, (kind) => {
  const def = WEATHER.kinds[kind];
  state.noteWeather(def.name);
  ui.setWeather(kind, true);
  ui.notice(def.notice, 6);
  visit('wx_' + kind, true);
  beam.syncLens();
  saves.save();
});
ui.setWeather(state.weather.kind);
// Where each townsperson speaks from: their visitor figure if they're out, else their own door
const HOMES = { maud: [8.0, 8.6, 2.2], ezra: [6.7, 7.0, 2.4], kit: [-2.9, 9.0, 1.9], hollis: [7.4, 16.0, 2.4] };
ui.talkAnchor = (who) => {
  const a = visitors.active;
  if (a && a.line.who === who && a.phase !== 'out') tmpV.copy(a.f.g.position).setY(a.f.g.position.y + 1.4);
  else { const h = HOMES[who] || HOMES.maud; tmpV.set(h[0], landHeight(h[0], h[1]) + h[2], h[1]); }
  tmpV.project(camera);
  return { x: (tmpV.x * 0.5 + 0.5) * window.innerWidth, y: (-tmpV.y * 0.5 + 0.5) * window.innerHeight };
};
visitors = new VisitorManager(scene, state, camera, document.getElementById('visits'), (line, heard) => {
  const name = TOWN_NAMES[line.who];
  const text = `\u201C${line.text.replace(/'/g, '\u2019')}\u201D`;
  if (heard) {
    ui.say(line);
    state.remark(`${name} called.`, false, line);
  } else {
    state.remark(`${name} called. Left word.`, false, line);
  }
});
try { if (localStorage.getItem('fogshift.muted') === '1') { audio.muted = true; ui.setMuted(true); } } catch (e) { /* ignore */ }
syncTown(false);
beam.syncLens();
let pendingOffline = saves.computeOffline(savedAt);
if (savedAt && state.clockRunning) state.clockLeft = Math.max(0, state.clockLeft - Math.min((Date.now() - savedAt) / 1000, 8 * 3600));
let started = false;
let hintTimer = 6;

function grantOffline(r) {
  ui.showOffline(r, () => {
    state.addCoins(r.coins);
    if (r.curios) state.addCurios(r.curios);
    state.totals.boats += r.boats;
    state.remark(`Away. ${r.boats} in by themselves.`);
    saves.save();
  });
}

document.getElementById('start').addEventListener('click', () => {
  audio.unlock();
  audio.setMuted(audio.muted);
  document.getElementById('title').classList.add('gone');
  started = true;
  if (!state.journal.length) { state.newWatch(); state.remark('Lit the lamp.'); }
  if (pendingOffline) { grantOffline(pendingOffline); pendingOffline = null; }
});

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); saves.save(); }
  else if (hiddenAt && started) {
    const r = saves.computeOffline(hiddenAt);
    if (state.clockRunning) state.clockLeft = Math.max(0, state.clockLeft - (Date.now() - hiddenAt) / 1000);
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
let hornT = 12;
let smokeT = 0, audioT = 0, lastReach = 0;
// Phones: if frames run slow for a few seconds, drop to a lighter quality tier
// (fewer pixels first, then no shadows), so the lamp stays smooth to aim.
let perfAcc = 0, perfN = 0, perfTier = 0;
function watchPerf(frameMs) {
  if (!started || document.hidden || perfTier >= 2) return;
  perfAcc += frameMs; perfN++;
  if (perfN < 180) return;
  const avg = perfAcc / perfN; perfAcc = 0; perfN = 0;
  if (avg > 26) {
    perfTier++;
    if (perfTier === 1) renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    if (perfTier === 2) { renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }
    layout();
  }
}
function frame() {
  const now = performance.now();
  watchPerf(now - lastT);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  elapsed += dt;
  step(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

function step(dt) {
  const t = elapsed;
  weather.update(dt, started);
  diorama.wind = weather.mix.wind;
  // Rain wets the rock and grass; haar thickens the ground mist
  diorama.land.material.roughness = 0.95 - weather.mix.rain * 0.4;
  diorama.mist.material.uniforms.uDensity.value = 0.7 + (weather.mix.banks - 0.55) * 0.9;
  // Thick haar rolls in over the land too: Haar Head and the town go grey
  const haarNow = THREE.MathUtils.clamp((weather.mix.banks - 1.05) / 0.45, 0, 1);
  diorama.haarVeil.material.uniforms.uDensity.value = haarNow;
  diorama.haarVeil.visible = haarNow > 0.01;
  diorama.haarBank = haarNow * 0.3;
  SHIP_HAAR.value = haarNow;
  diorama.setBeam(beam.origin, beam.angle, state.halfWidth(), beam.reachNow || state.reach(), dt);
  diorama.update(dt, t);
  wonders.update(dt, t, { started, glowOK: state.levels.lens > 0, boats: state.totals.boats, rain: weather.mix.rain, wind: weather.mix.wind, wx: weather.kind });
  // Lightning lifts the whole scene for a breath
  flashK = Math.max(0, flashK - dt * 3.2);
  diorama.hemi.intensity = 1.9 + flashK * (5 + Math.sin(t * 60) * 2);
  applyFog();
  {
    // Fog meter beside the weather: how thick it is right now (weather plus the deepening haar)
    const m = weather.mix;
    ui.fogNow = Math.min(1, Math.max(0.05, 0.35 + state.fogThickness() * 0.35 + (1 / m.fogNear - 1) * 1.5 + (m.banks - 1) * 0.15));
  }
  if (Math.abs(state.wx.reach - lastReach) > 0.004) { lastReach = state.wx.reach; beam.syncLens(); }
  audioT -= dt;
  if (audioT <= 0) { audioT = 0.5; audio.setRain(weather.mix.rain); }
  // Chimney smoke drifting downwind, and steam from the gear house
  smokeT -= dt;
  if (smokeT <= 0) {
    smokeT = 0.18;
    const hs = diorama.visibleHouses();
    if (hs.length) {
      const h = hs[Math.floor(Math.random() * hs.length)];
      const p = h.localToWorld(tmpSmoke.copy(h.userData.chimney));
      const w = weather.mix.wind;
      particles.emit(p.x, p.y, p.z, 0.25 + w * 0.5, 0.32, -0.05, 4.5, 0.35, 0.09, 0.62, 0.62, 0.66, 0.35);
    }
    if (state.levels.gear > 0 && Math.random() < 0.5) {
      const v = diorama.steamAt;
      particles.emit(v.x, v.y, v.z, 0.2, 0.6, 0, 2.2, 0.25, 0.12, 0.75, 0.75, 0.78, 0.4);
    }
  }
  // Whitecaps flecking the open water
  if (Math.random() < dt * 9) {
    const x = -22 + Math.random() * 44, z = -34 + Math.random() * 36;
    if (landField(x, z) < -1.5) particles.whitecap(x, z);
  }
  if (started) {
    ships.update(dt, t);
    state.clockMinutes += dt / 6;               // one watch-minute every six seconds
    if (state.clockMinutes > 22 * 60) { state.clockMinutes = 18 * 60 + 40; state.newWatch(); }
    saves.tick(dt);
    // The weight falls while the clock is wound; when it reaches the bottom the lamp stops turning
    if (state.clockRunning) {
      state.clockLeft -= dt;
      if (state.clockLeft <= 0) {
        state.clockLeft = 0;
        state.remark('Clockwork run down.');
        ui.notice(`The clockwork has run down. ${usedTouch ? 'Tap' : 'Click'} it to wind.`, 6);
      }
    }
    // Tutorial nudges
    hintTimer -= dt;
    if (hintTimer <= 0 && !state.flags.firstLit) {
      ui.notice(usedTouch ? UI.hintAimTouch : (matchMedia('(pointer: coarse)').matches ? UI.hintAimTouch : UI.hintAimMouse), 7);
      hintTimer = 24;
    }
    if (t > 28) say('opening');
    if (visitors.active && once('firstVisitor')) ui.notice(`Notice. ${TOWN_NAMES[visitors.active.line.who].replace('the Budden child', 'Kit Budden')} has come down with a lantern. ${usedTouch ? 'Tap' : 'Click'} them to hear what they came to say.`, 7);
    // Haar: a far-off horn now and then
    if (weather.kind === 'haar') { hornT -= dt; if (hornT <= 0) { hornT = 35 + Math.random() * 30; audio.distantHorn(); } }
    maybeSpecialLetter(dt);
    if (state.levels.bell > 0) { bellT -= dt; if (bellT <= 0) { bellT = 26 + Math.random() * 14; audio.fogBell(); } }
  }
  beam.update(dt, t, ships.targets, started ? audio : null);
  parcels.update(dt, t);
  visitors.update(dt, t, started);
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
  {
    const r = (beam.reachNow || 15) * Math.min(0.82, beam.beams[0].f * 0.9);
    beamPool.position.set(beam.origin.x + Math.cos(beam.angle) * r, 1.6, beam.origin.z + Math.sin(beam.angle) * r);
    beamPool.color.setHex(beam.lampColor);
    beamPool.intensity = 9 * state.brightness();
  }
  // Lamp core glows in the lens colour
  diorama.lampCore.material.color.setHex(beam.lampColor);
}

layout();
requestAnimationFrame(frame);

// Debug + test hooks (harmless in play): window.fogShift
window.fogShift = {
  state, ships, beam, saves, camera, scene, renderer, audio,
  give(c = 1000, q = 20) { state.addCoins(c); state.addCurios(q); },
  buy(id) { ui.h.buy(id); },
  landField,
  get parcels() { return parcels; }, openParcel, wonders,
  get weather() { return weather; }, get visitors() { return visitors; }, diorama, ui,
  step(seconds, fps = 30) { for (let i = 0; i < seconds * fps; i++) { elapsed += 1 / fps; step(1 / fps); } renderer.render(scene, camera); },
  start() { document.getElementById('start').click(); },
  reset() { saves.wipe(); location.reload(); },
  VESSELS,
};
