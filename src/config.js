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
export const BUILD = { name: "St. John's", number: 13, stage: 'alpha' };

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
  turnSpeedPerLevel: 0.092, // added per Turning Gear level (max level 12: about 3x the start)
  turnAccelPerLevel: 0.12,  // wind-up gets quicker too, gently
  baseReach: 12.5,         // at first the beam just reaches the near rocks (short and dim)
  reachPerLevel: 2.5,      // Long Glass, a gentle step each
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
  raft:     { phase: 1, kind: 'ordinary', weight: 5, speed: 0.42, reward: 5,  size: 1.0,
              name: 'Driftwood raft', plural: 'Rafts',
              entry: 'DRIFTWOOD RAFT. Lashed spruce, no sail. Crew one or two, usually wet. Comes in with what it can carry.' },
  canoe:    { phase: 1, kind: 'ordinary', weight: 4, speed: 0.55, reward: 7,  size: 1.0,
              name: 'Birch canoe', plural: 'Canoes',
              entry: 'BIRCH CANOE. Bark on spruce ribs, paddled. Crew one. Light enough to carry over the neck when the tickle is rough.' },
  dory:     { phase: 1, kind: 'ordinary', weight: 4, speed: 0.48, reward: 9,  size: 1.05,
              name: 'Banks dory', plural: 'Dories',
              entry: 'BANKS DORY. Flat bottom, flared sides, two pair of oars. Crew two. Nests five high on a schooner\u2019s deck, and rows better than it looks.' },
  punt:     { phase: 1, kind: 'ordinary', weight: 3, speed: 0.5,  reward: 12, size: 1.1,
              name: 'Rodney punt', plural: 'Punts',
              entry: 'RODNEY PUNT. Small clinker punt, oars. Crew two. Goes out for squid and comes back for supper.' },
  spritpunt:{ phase: 1, minHarbour: 2, kind: 'ordinary', weight: 1.5, speed: 0.56, reward: 16, size: 1.15,
              name: 'Spritsail punt', plural: 'Sprit punts',
              entry: 'SPRITSAIL PUNT. A punt with ideas. One small sail on a sprit, oars for when the wind changes its mind. Crew two.' },
  gig:      { phase: 1, minHarbour: 2, kind: 'ordinary', weight: 0.8, speed: 0.6, reward: 22, size: 1.2,
              name: 'Doctor\u2019s gig', plural: 'Gigs',
              entry: 'DOCTOR\u2019S GIG. Long and narrow, four oars, painted black. Crew four and the doctor. Comes when somebody is sick, and does not stop to talk.' },
  skiff:    { phase: 2, kind: 'ordinary', weight: 5, speed: 0.5,  reward: 19, size: 1.3,
              name: 'Trap skiff', plural: 'Skiffs',
              entry: 'TRAP SKIFF. Open boat, sail and oar. Crew three. Comes in low in the water with fish, or high and quiet without.' },
  sailboat: { phase: 2, kind: 'ordinary', weight: 4, speed: 0.6,  reward: 26, size: 1.4,
              name: 'Jack boat', plural: 'Jack boats',
              entry: 'JACK BOAT. Two-masted, tan sails. Crew three. Brings salt in and fish out, as long as the weather lets her.' },
  schooner: { phase: 2, kind: 'ordinary', weight: 2, speed: 0.5,  reward: 40, size: 1.9,
              name: 'Banking schooner', plural: 'Schooners',
              entry: 'BANKING SCHOONER. Two masts, dories nested on deck. Crew fourteen. Back from the Banks, and loud about it.' },
  packet:   { phase: 2, kind: 'ordinary', weight: 1, speed: 0.48, reward: 58, size: 1.9,
              name: 'Mail packet', plural: 'Mail packets',
              entry: 'COASTAL MAIL PACKET. Iron steamer, one funnel. Calls when the schedule says and the fog permits. Mostly the fog.' },
  // Working boats (Phase 2): they go out, work a spot, and come home with a catch.
  // Lit while they work, they work three times as fast.
  handliner:{ phase: 2, minHarbour: 3, kind: 'worker', weight: 0, speed: 0.5, reward: 30, size: 1.2, work: 70,
              name: 'Handliner', plural: 'Handliners', job: 'fish', spots: [[-8, -13], [-7, -14.8]],
              entry: 'HANDLINER. Open boat, two men, lines over the side in the lee of Haar Head. Comes home when the fish stop or the light says so.' },
  lobster:  { phase: 2, minHarbour: 3, kind: 'worker', weight: 0, speed: 0.48, reward: 26, size: 1.1, work: 60,
              name: 'Lobster dory', plural: 'Lobster dories', job: 'pots', spots: [[12.5, -11], [7.5, -12.5], [13, -15]],
              entry: 'LOBSTER DORY. One man, a string of pots on painted buoys round the rock. Hauls by hand, and by lamplight when it is given.' },
  diver:    { phase: 2, minHarbour: 4, kind: 'worker', weight: 0, speed: 0.45, reward: 48, size: 1.25, work: 90,
              name: 'Diving boat', plural: 'Diving boats', job: 'dive', spots: [[9, -19.5], [2.5, -23]],
              entry: 'DIVING BOAT. A punt with an air pump and two men to turn it, and a third man down on the wreck in a copper helmet. Salvage, by the pound.' },
  oyster:   { phase: 2, minHarbour: 5, kind: 'worker', weight: 0, speed: 0.42, reward: 36, size: 1.15, work: 80,
              name: 'Oyster scow', plural: 'Oyster scows', job: 'rake', spots: [[12.5, 1.6], [14.5, 0]],
              entry: 'OYSTER SCOW. Flat as a door, worked with a long rake over the beds off the beach. Slow, patient, and paid by the barrel.' },
  // Strange visitors
  redpunt:  { phase: 1, kind: 'token',  weight: 0, speed: 0.36, reward: 0, curio: 1, size: 1.1,
              name: 'The red punt',
              entry: 'THE RED PUNT. Port of registry: none. Seen off the point at dusk. Not seen once lit.' },
  stillwake:{ phase: 2, kind: 'silent', weight: 0, speed: 0.4,  reward: 0, curio: 2, size: 1.9,
              name: 'Schooner, no wake',
              entry: 'SCHOONER, NAME NOT GIVEN. Two masts, sails set in no wind. Throws no wake. Amber light passes through her. Sea-glass does not.' },
};

// What a boat's crew does when the light finds her, by how she is driven,
// and the short words over a boat come in or gone out (never the same twice running)
export const CRAFT_CALLS = {
  how: { handliner: 'oar', lobster: 'oar', diver: 'oar', oyster: 'pole', raft: 'pole', canoe: 'paddle', dory: 'oar', punt: 'oar', gig: 'oar', spritpunt: 'sail', skiff: 'sail', sailboat: 'sail', schooner: 'sail', packet: 'steam' },
  lit: {
    pole:   ['Making way', 'Poling in', 'Leaning on the pole'],
    paddle: ['Making way', 'Paddling hard', 'Digging in'],
    oar:    ['Making way', 'Oars out', 'Pulling for the harbour', 'Giving way together'],
    sail:   ['Making way', 'Bearing up', 'Sheets in', 'Standing in for the harbour'],
    steam:  ['Making way', 'Full ahead', 'Steam up'],
  },
  quick: ['Quick passage', 'Smart passage', 'In handsomely'],
  home: { fish: ['Fish in', 'A good catch', 'Holds full'], pots: ['Pots hauled', 'Lobsters in'], dive: ['Up from the wreck', 'Salvage in'], rake: ['Oysters in', 'Barrels full'] },
  work: { fish: ['Lines down', 'Fish on'], pots: ['Hauling', 'Pots up'], dive: ['Pumping', 'Diver down'], rake: ['Raking', 'Working the beds'] },
  in:  ['In safe', 'Safe in', 'Inside the point', 'In under the light', 'Home'],
  out: ['Clear of the point', 'Away to sea', 'Out past the head', 'Clear and away'],
};

export const PHASE2_HARBOUR_LEVEL = 3; // Raise a berth this many times to grow the town

// ---------------------------------------------------------------------------
// Spawning + harbour
// ---------------------------------------------------------------------------
export const SPAWN = {
  baseInterval: 5.5,        // seconds between arrivals
  intervalPerHarbour: 0.55, // shaved per harbour level
  minInterval: 2.6,
  baseMaxBoats: 4,
  tokenChance: 0.04,        // red punt, per spawn
  tokenAtBoats: [8, 20, 34], // the first three red punts come at these counts, so curiosities are learnt early
  tokenPerBell: 0.03,
  silentChance: 0.03,       // phase 2 only
  silentPerBell: 0.025,
};

export const HARBOUR = {
  unloadTime: 5.0,          // seconds at the berth
  unloadPerLevel: -0.5,
  minUnload: 2.0,
  berthsAt: [2, 2, 3, 3, 4, 4, 5], // berths by harbour level (both sides of the pier from the start)
};

/** The clockwork runs for a set time per winding; heavier weights run longer. */
export const CLOCK = {
  baseMins: 15,           // first fitting
  perLevelMins: 15,       // each set of heavier weights (8 levels: up to 2 hours)
};

export const OFFLINE = {
  unwoundMins: 10,          // with no clockwork running, boats only creep in for the first few minutes away
  capHours: 8,
  weatherFactor: 0.96,      // average of the three weathers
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
    title: (l) => (l === 0 ? 'Fit the clockwork' : 'Hang heavier weights'),
    desc: (l) => (l === 0 ? `A falling weight turns the lamp, slow and steady, when you leave it be. Runs ${CLOCK.baseMins} minutes a winding.` : `Runs ${CLOCK.perLevelMins} minutes longer a winding, turns a touch quicker, and lingers longer on a boat.`),
    cost: (l) => ({ coins: l === 0 ? 140 : grow(120, 1.75, l), curios: 0 }),
  },
  {
    id: 'glass', tab: 'light', max: 6,
    title: () => 'Fit the long glass',
    desc: () => 'The beam carries further into the haar.',
    cost: (l) => ({ coins: grow(30, 1.7, l), curios: 0 }),
  },
  {
    id: 'harbour', tab: 'town', max: 6,
    title: () => 'Raise a berth',
    desc: (l) => (l + 1 === PHASE2_HARBOUR_LEVEL
      ? 'Room for more boats in the harbour. Enough houses now to call it a town.'
      : 'Room for more boats in the harbour. The town grows along the banks.'),
    cost: (l) => ({ coins: grow(50, 2.0, l), curios: 0 }),
  },
  {
    id: 'lens', tab: 'lens', max: 2,
    title: (l) => (l === 0 ? 'Grind the lens: Sea-glass' : 'Grind the lens: Heather'),
    desc: (l) => (l === 0
      ? 'Green glass, to fit in place of the amber. Shows what amber passes over: a glow on the rock, a schooner with no wake. Does not carry as far.'
      : 'Glass the colour of the hills. Holds what the lightning shows. Does not carry as far.'),
    cost: (l) => (l === 0 ? { coins: 220, curios: 3 } : { coins: 1800, curios: 14 }),
  },
  {
    id: 'bell', tab: 'lens', max: 6,
    title: () => 'Hang a fog bell',
    desc: () => 'Rung in thick weather. Stranger traffic answers it.',
    cost: (l) => ({ coins: grow(80, 1.8, l), curios: grow(2, 1.6, l) }),
  },
  // ----- Town: buildings that pay their way. Coin, and curiosities. -----
  {
    id: 'netloft', tab: 'town', max: 3,
    title: (l) => (l === 0 ? 'Build a net loft' : 'Lengthen the net loft'),
    desc: () => 'Nets mended under a roof. Every boat in safe pays a tenth more.',
    cost: (l) => ({ coins: grow(90, 2.3, l), curios: l + 1 }),
  },
  {
    id: 'pilot', tab: 'town', max: 3,
    title: (l) => (l === 0 ? 'Build a pilot\u2019s house' : 'Take on another pilot'),
    desc: () => 'A pilot rows out to boats the lamp is not on. Unlit boats creep a little quicker.',
    cost: (l) => ({ coins: grow(140, 2.3, l), curios: l + 1 }),
  },
  {
    id: 'cooper', tab: 'town', max: 2,
    title: (l) => (l === 0 ? 'Set up a cooper' : 'A second cooper\u2019s bench'),
    desc: () => 'Barrels for what comes in. Boats leave parcels in the square more often.',
    cost: (l) => ({ coins: grow(200, 2.4, l), curios: l + 2 }),
  },
  {
    id: 'school', tab: 'town', max: 1,
    title: () => 'Open a schoolroom',
    desc: () => 'Kit goes to it, under protest. Townsfolk come down to the light more often, and you come to know them sooner.',
    cost: () => ({ coins: 260, curios: 2 }),
  },
  {
    id: 'chandlery', tab: 'town', max: 3,
    title: (l) => (l === 0 ? 'Open a chandlery' : 'Stock the chandlery'),
    desc: () => 'Rope, tar and stores for boats going out. Outgoing boats pay a quarter more and make for sea quicker.',
    cost: (l) => ({ coins: grow(300, 2.2, l), curios: l + 2 }),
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

/**
 * What the keeper comes to know of each of them, entered in the keeper's own
 * plain hand. One entry on meeting, more as they call and write
 * (BIO_AT: how many things heard or read before each entry; the schoolroom brings them sooner).
 * DRAFT copy, for Ozzie's review.
 */
export const BIO_AT = [1, 4, 8];
export const TOWNSFOLK_BIO = {
  maud: [
    'Keeps the store on the east bank, and the book that goes with it. Counts everything twice. Has not been wrong yet, by her count.',
    'Widowed the year the Banks took the Mary Pardy. Does not say more. Keeps the schooner\'s bell under the counter and rings it for closing.',
    'Gives credit to every boat in the harbour and writes it all down. Has never once asked for it back. The book says otherwise.',
  ],
  ezra: [
    'Orkney man. Fishes the near grounds in a punt older than he is. Talks the long way round, and gets there.',
    'Father kept a light on the Pentland Firth. Ezra will not go up a lighthouse stair. Says he has seen enough of the top of one.',
    'Sets one more trap than he hauls, every season. Will not say who it is for.',
  ],
  kit: [
    'Eleven. Runs messages for the store, the stage, and anyone with a penny. Asks questions faster than they can be answered.',
    'Keeps a crab named Haar in a bucket. Waves at the light at six. Has been told the lamp does not wave back. Waves anyway.',
    'Father on the Banks this season. Kit counts the schooners in. Has not said which one.',
  ],
  hollis: [
    'Officer of Customs and Mails, sent from St. John\'s. Wears the cap indoors. Has a form for most things.',
    'Writes to the Department every week. The Department writes back twice a year. He files both.',
    'Keeps a second ledger, for vessels without papers. It has more entries than the first. He has not sent it in.',
  ],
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
  prism:       { who: 'ezra',   text: 'Sea-glass, they call that, and there\'s men in Kirkwall would give a week\'s wages to know who cut it, and men in Kirkwall would give two to not know. Grind it in. Then we\'ll both know.' },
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
// Four from each sender make a set. Mr. Gosse writes only once the town is a town.
export const PARCEL_LETTERS = [
  { id: 'maud1', who: 'maud', text: 'Two tins of oil, paid for. Send the tins back. I count them.' },
  { id: 'maud2', who: 'maud', text: 'Your tally for the month. You are owed forty cents. I have made it thirty, for the carrying.' },
  { id: 'maud3', who: 'maud', text: 'Candles, six. One is broken. It was broken when it came to me, so it was broken when it came to you.' },
  { id: 'maud4', who: 'maud', text: 'I have put your name in the book under keeper. Before that it said lamp. I thought you should know you were promoted.' },
  { id: 'ezra1', who: 'ezra', text: 'Found this in the trap and it isn\'t mine, and it isn\'t anybody\'s I know of, and I\'ll not have it in the house. It\'s yours now. Mind it.' },
  { id: 'ezra2', who: 'ezra', text: 'A bit of salt fish, and it\'s the good end, and don\'t let Maud tell you there is no good end, because she sells both and she knows. Eat it hot.' },
  { id: 'ezra3', who: 'ezra', text: 'My father kept a light on the Pentland Firth for eleven years, and he said the lamp was the easy part, and the hard part was being the only one awake. Thought you\'d want to know somebody was.' },
  { id: 'ezra4', who: 'ezra', text: 'There\'s a knot in this string my grandmother tied, and nobody\'s untied it since, and I\'d sooner you didn\'t either. Hang it by the lamp. It does no harm.' },
  { id: 'kit1', who: 'kit', text: 'Ezra says you can see the whole sea from up there. Can you see our house? I\'ll wave at six. Wave back if you can.' },
  { id: 'kit2', who: 'kit', text: 'I found a crab with one claw. I named it Haar. Ma says it can\'t live in the house. Can it live at the light?' },
  { id: 'kit3', who: 'kit', text: 'Did you wave? I waved. I think you waved. Ma says it was the lamp going round. Was it?' },
  { id: 'kit4', who: 'kit', text: 'Haar the crab is doing well. Is it true crabs can live a hundred years? Will you still be the keeper then? Who will?' },
  { id: 'hollis1', who: 'hollis', phase: 2, text: 'Enclosed, one parcel, contents undeclared. I have declared them on your behalf as sundries. Kindly do not open it near the customs house.' },
  { id: 'hollis2', who: 'hollis', phase: 2, text: 'The Department asks that the light be kept burning between sunset and sunrise. I have assured them it is. I have not mentioned the other hours, as they did not ask.' },
  { id: 'hollis3', who: 'hollis', phase: 2, text: 'A letter for you came to the customs house by mistake. I have not read it. It says the fog will lift on Thursday. I would not rely on it.' },
  { id: 'hollis4', who: 'hollis', phase: 2, text: 'Enclosed, a copy of the harbour regulations. Section four concerns vessels without names. It is blank. I left it so.' },
];

// When a sender's four letters are all in, they come by in person.
export const LETTER_SET_LINES = {
  maud: 'That\'s four letters from me, and four times you never wrote back. I\'ve stopped counting. I have not stopped counting.',
  ezra: 'Letters are the only thing that comes in off the sea wanting nothing from you, mostly, and I\'d not trust the ones that do want something, and I\'d read them anyway.',
  kit: 'You got all my letters? All four? Ma said they\'d blow away. Can I write you a fifth one?',
  hollis: 'Four letters, all delivered, none returned. The postal service of Haar Harbour stands at a perfect record. I shall try not to spoil it.',
};

// ---------------------------------------------------------------------------
// Weather. Each night rolls one; it turns every 6 to 10 minutes of play.
// reach / unlit / reward / strange multiply gameplay; fog, rain, banks, wind drive the look.
// ---------------------------------------------------------------------------
export const WEATHER = {
  kinds: {
    clear:   { name: 'Clear',      reach: 1.1, unlit: 1.0,  reward: 1.0,  strange: 0.5, fogNear: 1.18, fogFar: 1.22, rain: 0, banks: 0.55, wind: 0.4,
      notice: 'Clear. The lamp carries further tonight.' },
    drizzle: { name: 'Drizzle',    reach: 0.9, unlit: 0.85, reward: 1.15, strange: 1.0, fogNear: 1.0,  fogFar: 1.0,  rain: 1, banks: 1.0,  wind: 0.7,
      notice: 'Drizzle. Boats make slower way. They pay a little more for the trouble.' },
    haar:    { name: 'Thick haar', reach: 0.75, unlit: 0.7,  reward: 1.3,  strange: 2.0, fogNear: 0.84, fogFar: 0.86, rain: 0, banks: 1.5,  wind: 1.0,
      notice: 'Thick haar. The lamp reaches short and boats crawl. They pay well, and stranger things are about.' },
  },
  first: 'clear',
  firstChange: 240,      // seconds of play before the first change
  minSecs: 360,
  maxSecs: 600,
};

// ---------------------------------------------------------------------------
// Townsfolk visits: someone walks down to the square with a lantern. Tap them
// to hear it. Ignored, they go home and the line goes in the Logbook.
// Each trigger lists lines in order of preference; a line with phase 2 is
// skipped until the town has grown.
// ---------------------------------------------------------------------------
export const VISITS = {
  gapSecs: 180,          // at most one visit this often
  waitSecs: 40,          // how long they wait at the square
  queueMax: 3,
};
export const VISIT_LINES = {
  wx_clear: [
    { who: 'maud', text: 'Clear tonight. Fourteen boats by my count, which is the only count.' },
    { who: 'kit', text: 'You can see the stars. Can you see them from up there better? Are they closer?' },
  ],
  wx_drizzle: [
    { who: 'kit', text: 'Does rain put the lamp out? It doesn\'t, does it? Ezra said to ask you, so I\'m asking.' },
    { who: 'maud', text: 'Rain. Boats come in slower and wetter, and charge me for both.' },
  ],
  wx_haar: [
    { who: 'ezra', text: 'Haar\'s coming up the bay like an old dog to the stove, and it\'ll lie down there, and it\'ll not be shifted before morning. Light the lamp.' },
    { who: 'hollis', phase: 2, text: 'Visibility is recorded as nil. I have entered it as nil. Something was entered beside it in another hand. I have left it.' },
  ],
  boats10: [{ who: 'kit', text: 'Ten boats. Is that a lot? Ezra says it\'s a start. A start of what?' }],
  boats50: [{ who: 'ezra', text: 'Fifty boats in, and not one of them on the rocks, and my father would have said that was luck, and then he\'d have looked up the hill at the light and said nothing. That\'s praise, from him.' }],
  boats100: [{ who: 'maud', text: 'A hundred boats since the light was lit. Ninety-one paid. I have the names of the other nine.' }],
  boats250: [
    { who: 'hollis', phase: 2, text: 'Two hundred and fifty vessels entered. The ledger has required a second volume. I have written to St. John\'s for a third, in good time.' },
    { who: 'maud', text: 'Two hundred and fifty. I\'ve run out of slate. I\'m on the door now.' },
  ],
  boats500: [{ who: 'ezra', text: 'Five hundred boats, and I\'ve stood on the stage for most of them, and I\'ve stopped looking out at the fog and started looking up at the light, and I don\'t know when that changed. So.' }],
  firstOut: [
    { who: 'hollis', phase: 2, text: 'A vessel has cleared for sea without informing this office. I shall record her as departed, and she may record me as disappointed.' },
    { who: 'kit', text: 'That one went out again. Where do they go? Do they come back? Do you light them all the way?' },
  ],
  firstLetter: [{ who: 'kit', text: 'Did you get a letter? Who from? I won\'t tell. I\'ll only tell Ma.' }],
  b_chandlery: [
    { who: 'hollis', phase: 2, text: 'A chandlery has opened on the east bank. I asked the proprietor for his licence. He asked me what a licence was. We are both learning.' },
    { who: 'maud', text: 'A chandlery, on my side of the water. Rope and tar. He doesn\'t sell flour. I\'ve checked.' },
  ],
  b_oilshed: [{ who: 'maud', text: 'An oil shed by the warehouse. Your oil, my shed, his barrels. I\'ve written down whose is what.' }],
  b_lookout: [{ who: 'kit', text: 'There\'s a lookout on the church now. Can I go up? Ma says only on Sundays. Is it Sunday?' }],
  b_netloft: [{ who: 'ezra', text: 'There\'s a net loft now, and a man can mend under a roof, and I\'ll not say I miss the rain on my neck. I do, a bit.' }],
  b_cooperage: [{ who: 'maud', text: 'A cooper. Barrels, at last. Everything that comes in can go out again in something.' }],
  b_pilot: [{ who: 'ezra', text: 'There\'s a pilot\'s house on the bank, and a pilot in it, and he\'s a Budden by his mother, so he\'ll know the rocks and he\'ll not take money from me for it.' }],
  b_school: [{ who: 'kit', text: 'There\'s a school. I have to go to it. Is there a school at the light? There isn\'t, is there?' }],
  b_customs: [{ who: 'hollis', text: 'The customs house is open. I am in it. That is, at present, the whole of the service.' }],
  b_bell: [{ who: 'ezra', text: 'Church bell rang when the last boat came in, and the minister says it wasn\'t him, and I believe him, and I\'d still like to know who.' }],
};

// Logbook names for townsfolk (the keeper writes them formally)
export const TOWN_NAMES = { maud: 'Mrs. Pardy', ezra: 'Ezra Flett', kit: 'the Budden child', hollis: 'Mr. Gosse' };

// The keeper's log for odd things found in parcels.
export const PARCEL_ODD = [
  'Parcel. A brass button, green with sea. No coat.',
  'Parcel. A bottle, corked, dry, empty.',
  'Parcel. A red mitten, still warm.',
  'Parcel. A bell clapper. No bell.',
];
