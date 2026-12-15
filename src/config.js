/**
 * config.js
 * All tunable numbers, vessel definitions, upgrade definitions and game copy
 * live here so balance and wording can be changed without touching systems.
 *
 * Copy follows the approved voice bible (1890s outport, Haar Head Light):
 * brass-plate UI, no exclamation marks, verbs of the trade on buttons.
 */

/**
 * Build name. Each build is named after a famous harbour, in no set order.
 * Names used so far are listed in README.md so they never repeat.
 */
export const BUILD = { name: 'Valletta', number: 5, stage: 'alpha' };

// ---------------------------------------------------------------------------
// World layout (world units ~ metres; -Z is out to sea, +Z is the mainland)
// ---------------------------------------------------------------------------
export const WORLD = {
  lighthouse: { x: -4.6, z: -9.2 },  // tip of the peninsula (left side of the screen)
  lanternHeight: 7.4,                 // above ground at the tip
  pier: { x: 3.6, zShore: 10.6, zEnd: 4.9 },
  coveMouth: { x: 3.4, z: 1.2 },
  spawnZ: -42,
  spawnHalfWidth: 26,
};

// ---------------------------------------------------------------------------
// Beam + aiming
// ---------------------------------------------------------------------------
export const BEAM = {
  baseTurnSpeed: 0.55,     // rad/s max angular speed at level 0 (deliberately slow)
  turnAccel: 1.6,          // rad/s^2, so the lamp "winds up" and lags the cursor
  turnSpeedPerLevel: 0.22, // added per Turning Gear level
  baseReach: 17,           // how far the beam carries at first (short and dim)
  reachPerLevel: 4,        // Long Glass
  baseHalfWidth: 0.13,     // radians, hit cone half-angle
  halfWidthPerLevel: 0.012,// Trim the Wick also widens a little
  litSpeedMult: 4.2,       // lit boats move this many times faster
  litSpeedPerLevel: 0.45,  // Trim the Wick
  idleTakeoverDelay: 3.0,  // s without input before clockwork takes over
};

/** Lens tiers. Offsets are radians from the aim line. */
export const LENS_TIERS = [
  { id: 'amber',    name: 'Amber',     color: 0xffb54a, css: '#f2b45a', offsets: [0] },
  { id: 'seaglass', name: 'Sea-glass', color: 0x8fe3c8, css: '#9fe3cc', offsets: [-0.17, 0.17] },
  { id: 'heather',  name: 'Heather',   color: 0xc59bd9, css: '#c9a2dc', offsets: [-0.3, 0, 0.3] },
];
// Which beam colour each beam slot uses at each lens tier
export const LENS_BEAM_COLORS = [
  ['amber'],
  ['amber', 'seaglass'],
  ['amber', 'seaglass', 'heather'],
];

// ---------------------------------------------------------------------------
// Vessels
// ---------------------------------------------------------------------------
// phase: 1 = the cove (rafts, canoes), 2 = the harbour grows
// kind:  ordinary | token (vanishes when lit) | silent (needs Sea-glass light)
export const VESSELS = {
  raft:     { phase: 1, kind: 'ordinary', weight: 5, speed: 0.42, reward: 3,  size: 1.0,
              name: 'Driftwood raft',
              entry: 'DRIFTWOOD RAFT. Lashed spruce, no sail. Crew one or two, usually wet. Comes in with what it can carry.' },
  canoe:    { phase: 1, kind: 'ordinary', weight: 4, speed: 0.55, reward: 5,  size: 1.0,
              name: 'Birch canoe',
              entry: 'BIRCH CANOE. Bark on spruce ribs, paddled. Crew one. Light enough to carry over the neck when the tickle is rough.' },
  punt:     { phase: 1, kind: 'ordinary', weight: 3, speed: 0.5,  reward: 8,  size: 1.1,
              name: 'Rodney punt',
              entry: 'RODNEY PUNT. Small clinker punt, oars. Crew two. Goes out for squid and comes back for supper.' },
  skiff:    { phase: 2, kind: 'ordinary', weight: 5, speed: 0.5,  reward: 16, size: 1.3,
              name: 'Trap skiff',
              entry: 'TRAP SKIFF. Open boat, sail and oar. Crew three. Comes in low in the water with fish, or high and quiet without.' },
  sailboat: { phase: 2, kind: 'ordinary', weight: 4, speed: 0.6,  reward: 22, size: 1.4,
              name: 'Jack boat',
              entry: 'JACK BOAT. Two-masted, tan sails. Crew three. Brings salt in and fish out, as long as the weather lets her.' },
  schooner: { phase: 2, kind: 'ordinary', weight: 2, speed: 0.5,  reward: 34, size: 1.9,
              name: 'Banking schooner',
              entry: 'BANKING SCHOONER. Two masts, dories nested on deck. Crew fourteen. Back from the Banks, and loud about it.' },
  packet:   { phase: 2, kind: 'ordinary', weight: 1, speed: 0.48, reward: 48, size: 1.9,
              name: 'Mail packet',
              entry: 'COASTAL MAIL PACKET. Iron steamer, one funnel. Calls when the schedule says and the fog permits. Mostly the fog.' },
  // Strange visitors
  redpunt:  { phase: 1, kind: 'token',  weight: 0, speed: 0.36, reward: 0, curio: 1, size: 1.1,
              name: 'The red punt',
              entry: 'THE RED PUNT. Port of registry: none. Seen off the point at dusk. Not seen once lit.' },
  stillwake:{ phase: 2, kind: 'silent', weight: 0, speed: 0.4,  reward: 0, curio: 4, size: 1.9,
              name: 'Schooner, no wake',
              entry: 'SCHOONER, NAME NOT GIVEN. Two masts, sails set in no wind. Throws no wake. Amber light passes through her. Sea-glass does not.' },
};

export const PHASE2_HARBOUR_LEVEL = 3; // Raise a berth this many times to grow the town

// ---------------------------------------------------------------------------
// Spawning + harbour
// ---------------------------------------------------------------------------
export const SPAWN = {
  baseInterval: 6.5,        // seconds between arrivals
  intervalPerHarbour: 0.55, // shaved per harbour level
  minInterval: 2.6,
  baseMaxBoats: 4,
  tokenChance: 0.05,        // red punt, per spawn
  tokenPerBell: 0.03,
  silentChance: 0.04,       // phase 2 only
  silentPerBell: 0.025,
};

export const HARBOUR = {
  unloadTime: 5.0,          // seconds at the berth
  unloadPerLevel: -0.5,
  minUnload: 2.0,
  berthsAt: [2, 2, 3, 3, 4, 4, 5], // berths by harbour level (both sides of the pier from the start)
};

export const OFFLINE = {
  capHours: 8,
  efficiency: 0.33,         // share of unlit throughput earned while away
  clockFactor: 1.7,         // clockwork roughly doubles idle income in play
  clockPerLevel: 0.1,
};

// ---------------------------------------------------------------------------
// Upgrades. cost(level) returns { coins, curios } for the NEXT level.
// ---------------------------------------------------------------------------
const grow = (base, mult, lvl) => Math.round(base * Math.pow(mult, lvl));

export const UPGRADES = [
  {
    id: 'gear', tab: 'light', max: 12,
    title: () => 'Grease the turning gear',
    desc: () => 'The lamp follows your hand quicker.',
    cost: (l) => ({ coins: grow(20, 1.55, l), curios: 0 }),
  },
  {
    id: 'wick', tab: 'light', max: 12,
    title: () => 'Trim the wick',
    desc: () => 'A brighter, wider beam. Lit boats make better speed.',
    cost: (l) => ({ coins: grow(35, 1.6, l), curios: 0 }),
  },
  {
    id: 'clock', tab: 'light', max: 8,
    title: (l) => (l === 0 ? 'Fit the clockwork' : 'Wind the clockwork tighter'),
    desc: (l) => (l === 0 ? 'The lamp turns on its own when you leave it.' : 'Clockwork sweeps faster and holds a boat longer.'),
    cost: (l) => ({ coins: l === 0 ? 140 : grow(120, 1.75, l), curios: 0 }),
  },
  {
    id: 'glass', tab: 'light', max: 6,
    title: () => 'Fit the long glass',
    desc: () => 'The beam carries further into the haar.',
    cost: (l) => ({ coins: grow(30, 1.7, l), curios: 0 }),
  },
  {
    id: 'harbour', tab: 'light', max: 6,
    title: () => 'Raise a berth',
    desc: (l) => (l + 1 === PHASE2_HARBOUR_LEVEL
      ? 'Room for more boats in the harbour. Enough houses now to call it a town.'
      : 'Room for more boats in the harbour. The town grows along the banks.'),
    cost: (l) => ({ coins: grow(60, 2.05, l), curios: 0 }),
  },
  {
    id: 'lens', tab: 'lens', max: 2,
    title: (l) => (l === 0 ? 'Grind the lens: Sea-glass' : 'Grind the lens: Heather'),
    desc: (l) => (l === 0
      ? 'Splits the light. A second beam, pale green, shows what amber will not.'
      : 'A third beam, the colour of the hills.'),
    cost: (l) => (l === 0 ? { coins: 260, curios: 5 } : { coins: 1800, curios: 18 }),
  },
  {
    id: 'bell', tab: 'lens', max: 6,
    title: () => 'Hang a fog bell',
    desc: () => 'Rung in thick weather. Stranger traffic answers it.',
    cost: (l) => ({ coins: grow(80, 1.8, l), curios: grow(2, 1.6, l) }),
  },
];

// ---------------------------------------------------------------------------
// Townsfolk lines. Triggered by events in main.js (see TALK triggers).
// Lines marked sample are the approved voice-bible samples; others are new
// and follow the same rules.
// ---------------------------------------------------------------------------
export const TOWNSFOLK = {
  maud:   { name: 'Maud Pardy',   role: 'storekeeper' },
  ezra:   { name: 'Ezra Flett',   role: 'fisherman' },
  kit:    { name: 'Kit Budden',   role: 'runs messages' },
  hollis: { name: 'Hollis Gosse', role: 'customs and mail' },
};

export const LINES = {
  opening:     { who: 'kit',    text: 'Is it true if the light goes out the whole sea comes up the landwash? Ezra says. I said I\'d ask.' },
  firstIn:     { who: 'maud',   text: 'Two canoes in, one raft. The raft\'s no use to me, but the man on it had salt fish. Put it on the slate.' },
  nineBoats:   { who: 'maud',   text: 'Seven boats tonight. Kit says nine. I don\'t pay for the two that weren\'t there.' },
  wick:        { who: 'maud',   text: 'Fog\'s in. Lamp oil\'s up a penny. Those two things aren\'t connected, and I\'ll thank you not to say so.' },
  firstToken:  { who: 'ezra',   text: 'There was a red punt off the point last night. There was not a red punt off the point last night. I\'ll leave you to choose.' },
  secondToken: { who: 'kit',    text: 'I waved at the red one. Nobody waved back. There wasn\'t anybody. Can I go out again tomorrow?' },
  firstSilent: { who: 'ezra',   text: 'My father said a boat that throws no wake has already been somewhere, and you don\'t ask where, and you don\'t wave, and you surely don\'t put a light on her. Then he lit one himself. So.' },
  phase2:      { who: 'hollis', text: 'I am obliged to record every vessel by name, tonnage and port of registry. I am not obliged to record vessels that decline to be there, and I would be grateful if they went on declining.' },
  firstPacket: { who: 'hollis', text: 'The mail is late. The fog, I am told, is customary. I have written to St. John\'s about both.' },
  clockwork:   { who: 'kit',    text: 'Does it turn by itself all night? Who winds it? Is it you? Ezra says it\'s you.' },
  lens:        { who: 'ezra',   text: 'Green glass in a lamp, and my father would have had something to say about it, and he\'d have said it at length, and then he\'d have come up the hill to look.' },
  harbour:     { who: 'maud',   text: 'Another berth. That\'s four boats I can be owed money by instead of three.' },
};

// Keeper's log templates (the keeper's own flat hand).
export const LOG = {
  in:      (t, v) => `${t}. ${v} into the cove.`,
  inLit:   (t, v) => `${t}. Put the light on a ${v.toLowerCase()}. Into the cove quick.`,
  token:   (t) => `${t}. Punt, red, off the point. Put the light on her. Sea empty. Logged regardless.`,
  silentAmber: (t) => `${t}. Schooner, no wake. Lamp went through her like she was weather.`,
  silent:  (t) => `${t}. Schooner, no wake, in under the green light. Nobody came ashore. Something was left on the stage.`,
  silentGone: (t) => `${t}. Schooner, no wake. Did not come in. Did not go out either.`,
  upgrade: (t, s) => `${t}. ${s}.`,
  grew:    (t) => `${t}. Lamps lit in houses past the store. Haar Harbour is a town now, near enough.`,
  start:   (t) => `${t}. Wind S, light. Fog thick. Lit the lamp.`,
};

export const UI = {
  hintAim: 'Notice. Boats make slow way in fog. Put the lamp on them and they find the cove quick.',
  hintAimTouch: 'Notice. Boats make slow way in fog. Drag on the water to turn the lamp onto them.',
  hintAimMouse: 'Notice. Boats make slow way in fog. Move the pointer over the water to turn the lamp onto them.',
  offlineTitle: 'While You Kept Watch',
  fogLabel: 'Fog, thick to the point',
  inSafe: 'In safe',
  passesThrough: 'Light passes through her',
  townGrew: 'Haar Harbour. A town now.',
};

// ---------------------------------------------------------------------------
// Parcels: rare extras left on the pier. Tap to open. Coins stay automatic.
// ---------------------------------------------------------------------------
export const PARCELS = {
  chance: 0.07,          // per ordinary boat docked
  phase2Bonus: 0.03,
  notBeforeBoats: 4,     // let the player learn the beam first
  tapRadiusPx: 34,
  odds: { coins: 0.5, letter: 0.35, odd: 0.15 },
};

// Letters that come in parcels (new copy, written to the voice bible).
export const PARCEL_LETTERS = [
  { id: 'maud1', who: 'maud', text: 'Two tins of oil, paid for. Send the tins back. I count them.' },
  { id: 'kit1', who: 'kit', text: 'Ezra says you can see the whole sea from up there. Can you see our house? I\'ll wave at six. Wave back if you can.' },
  { id: 'ezra1', who: 'ezra', text: 'Found this in the trap and it isn\'t mine, and it isn\'t anybody\'s I know of, and I\'ll not have it in the house. It\'s yours now. Mind it.' },
  { id: 'maud2', who: 'maud', text: 'Your tally for the month. You are owed forty cents. I have made it thirty, for the carrying.' },
  { id: 'kit2', who: 'kit', text: 'I found a crab with one claw. I named it Haar. Ma says it can\'t live in the house. Can it live at the light?' },
  { id: 'hollis1', who: 'hollis', phase: 2, text: 'Enclosed, one parcel, contents undeclared. I have declared them on your behalf as sundries. Kindly do not open it near the customs house.' },
];

// The keeper's log for odd things found in parcels.
export const PARCEL_ODD = [
  (t) => `${t}. Parcel in the square. A brass button, green with sea. No coat to go with it. Kept it.`,
  (t) => `${t}. Parcel in the square. A bottle, corked, dry inside. Nothing in it. Kept it anyway.`,
  (t) => `${t}. Parcel in the square. A mitten, knitted red, still warm. No child in the cove short a mitten.`,
  (t) => `${t}. Parcel in the square. A bell clapper. No bell. Logged.`,
];
