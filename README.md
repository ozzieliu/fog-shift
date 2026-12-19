# The Fog Shift (alpha)

A lighthouse idle game. You keep Haar Head Light over Haar Harbour, a new outport on the North Atlantic in the 1890s. It is always dusk, and the haar is in.

## Builds

Each build is named after a famous harbour, in no set order. The name shows on the title screen and at the foot of the Logbook. Add every new name here so none repeats.

| Build | Name | What changed |
| --- | --- | --- |
| Alpha 1 | (unnamed) | First playable |
| Alpha 2 | (unnamed) | Mirrored the land, first collision fix |
| Alpha 3 | (unnamed) | Beam in the air is the hitbox, boat lanes, both-side berths, calmer early game, waves |
| Alpha 4 | Nantucket | Rare parcels on the pier, build names |
| Alpha 5 | Valletta | Cove runs off screen (no pier), town on both banks with church, parcels in the square, outbound boats need the light, shorter and dimmer starting beam, route checks so boats stay off the rocks, more rocks and trees. Patches: 75% fewer rocks; offline earnings cut to about half of what an idle lamp earns (they were 1.4x to 6x too high) |
| Alpha 6 | Kinsale | Weather nights (clear, drizzle, thick haar), buildings for each upgrade, chimney smoke and lit windows, townsfolk visits with new lines, Letters collection in the Logbook |
| Alpha 7 | Hobart | Boats come in along the coast from both sides and give way (both alter to starboard head-on) instead of dancing; V-shaped wakes that linger; Kit no longer fetches parcels; clockwork renamed the revolving machine and slowed; lighter fog banks; fog meter by the weather; speech bubbles from the speaker's building; ship's bell on arrival and rope-and-knot on departure; graphics pass (ground mist, smooth terrain, wet rock in rain, beam pool of light); boat detail (trim, thwarts, filling sails, rowing, lanterns); phone layout and auto quality; boats out of the lamp's reach sail faster and boats in safe free their place |
| Alpha 8 | Portsmouth | Boats no longer spin while giving way; back to the Clockwork, now wound by hand: it runs for a set time per winding and caps idle and offline income |
| Alpha 9 | Lunenburg | Beam starts short (to the near rocks, 12.5) and each Long Glass adds a gentler 2.5; clear weather adds 10% instead of 20% |
| Alpha 10 | Stromness | Logbook redrawn as a period Journal of Vessels ledger; six Phase 1 craft (raft, canoe, dory, punt, spritsail punt, doctor's gig); craft answer the light with their own sounds and words; surf and wind come in sets, rain stays steady; rockier Haar Head with a beach on its east shore; thick haar rolls over the land and the beam parts it; lighthouse door, porch, stair windows and gallery brackets, keeper's house joined to the tower, clock face removed; compass moved up beside the sound button; Logbook simplified (tap a craft figure for its entry, Townsfolk section keeps letters and spoken lines); beach moved to the mainland east coast; Phase 2 inlet pass (big ships take turns, line up before the mouth, wider berth from rocks) |
| Alpha 11 | Lerwick | The lens explained: after the first red punt a crate washes up on the beach with a green glass prism, which opens the Lens tab; the rock moved east and now stops the beam, and sometimes glows red (only the green glass puts it out); a whale surfaces now and then, gannets dive, fulmars glide along the cliffs; dark vessels pass far out with no lights; lightning in rain, which sometimes shows a spectral wreck (the Heather beam holds it); one lens at a time: tap the lens pill to change glass, coloured glass carries about 80% as far as amber; the schooner with no wake passes along the coast and only turns in when the Sea-glass beam lures it; speech bubbles close with an X or a tap and no longer get stuck |
| Alpha 12 | Kirkwall | Tuned from 52 bot playthroughs: boats pay by size and cargo, share of the trip lit, and a quick passage (about 0.7x unlit to 2x lit and quick), Phase 1 pays about 1.5x more; first three red punts come on a schedule so curiosities are met early; Sea-glass costs 3 curiosities and the red glow waits until it is fitted; cheaper berths; spritsail punt and doctor's gig arrive with the second berth; outgoing boats clear sooner; whale, dark vessels, lightning and the wreck much rarer, fewer birds; new Town tab with berths and buildings bought with coin and curiosities (net loft, pilot's house, cooper, schoolroom, chandlery); Logbook townsfolk portraits with a bio that grows as they call and write; tabs shortened to Light, Town, Lens, Logbook; notices sit under the HUD, popups stay on screen, larger HUD on wide screens; fixed a crash when buying a town building |
| Alpha 13 | St. John's | Boats get a tinge of their own colour: muted hull, sail, trim and mast tints, a pennant on taller masts; from Phase 2, working boats go out and stay at a spot: handliners west of the light, lobstermen with their pots, a helmet diver over the wreck ground and an oyster scow in the shallows; lamp on them while they work and they work three times as fast, then they come home and pay; work spots are kept clear of the lanes and boats wait for the upper inlet to clear before setting out |
| Alpha 14 | Peterhead | Each sender's letters arrive in the order written; letters also come by bottle (washed up on the beach, from Ezra or Kit) or pinned at the lighthouse door; the Turning Gear adds less per level (about 3x the starting turn speed at the top level, was about 6x) |
| Alpha 15 | Tobermory | Seabirds follow the weather (gannets in clear air, gone in haar and rain; fulmars stay low by the cliffs in haar; they fly off and back in); the inlet is deeper and wider with calmer sheltered water, so the bed never shows and boats don't ground; rocks cast a real shadow down the beam (dark behind the rock, light on either side, boats in the shadow aren't lit); tap the clockwork pill to stop it (winding kept) and again to wind and start it; thick haar swallows unlit boats to grey shapes until the lamp finds them; rafts smaller; the red glow on the rock needs coloured glass held on it for 3 seconds |

## Run it

- **Easiest:** open `dist/the-fog-shift.html` in any modern browser. It is one self-contained file with no network needed (fonts fall back to Georgia offline).
- **From source:** serve this folder and open `index.html`, for example `npx http-server .`. ES modules don't load from `file://`, so the source version needs a server.
- **Rebuild the single file:** `cd tools && npm install && node build.mjs`

## How it plays

- **Aim:** move the mouse over the water, or drag on a phone. The lamp is heavy and lags behind your hand, then catches up. Grease the turning gear to make it quicker.
- **Lit vs. unlit:** boats creep through the fog when unlit. Once lit, they speed up about 4x, leave a bright wake and show "Making way". A boat that spends more of its trip in the light pays more when it docks.
- **Clockwork (Auto-Sweep):** an upgrade, not on by default. Once fitted and wound, it turns the lamp slowly across the sea 3 seconds after you stop aiming, and lingers on boats it lights. A winding runs 15 minutes, plus 15 per set of heavier weights (up to 2 hours). Tap the pill above the tabs to wind it.
- **Two phases:**
  - Phase 1 (the cove) brings rafts, birch canoes and Rodney punts.
  - Phase 2 starts after you raise a berth 3 times and the cove becomes a town. It brings trap skiffs, jack boats, banking schooners and the mail packet.
- **Strange visitors:**
  - **The red punt** looks like any punt until the beam touches her, and then she is gone (+1 Curiosity). If you leave her alone, she slips away near the cove.
  - **Schooner, no wake** (Phase 2): amber light passes through her. You need the Sea-glass lens to show her. Then she comes in and leaves 4 Curiosities.
- **Town growth:** each berth you raise adds buildings: the stage, flakes, houses, a church, the customs house and pier lamps.
- **Offline:** progress is saved in `localStorage`. When you come back, the "While You Kept Watch" card pays out for up to 8 hours away. Unlit boats creep in for the first 10 minutes away; after that, income only continues while the clockwork is still wound.

- **Parcels:** now and then a docking boat leaves a parcel on the pier. Tap or click it to open. Inside is a coin bundle, a letter from someone in the cove, or something odd (+1 Curiosity). Coins from boats stay automatic, so parcels are only extras.

## Code map (`src/`)

| File | What it does |
| --- | --- |
| `config.js` | All balance numbers, vessels, upgrades, townsfolk lines and log text |
| `GameState.js` | Currencies, levels, derived stats, phase, keeper's log |
| `SaveManager.js` | Save/load, offline income |
| `AudioEngine.js` | Web Audio synth: surf, wind, foghorns, gear hum, chimes, fog bell |
| `DioramaBuilder.js` | Terrain (mainland, peninsula on the left, cove on the right), sea, sky, fog, lighthouse, town |
| `BeamSystem.js` | Lagging lamp, volumetric cones (the cone as drawn on screen is the hit zone), screen-space aiming, spotlights, reticle, clockwork sweep, hit tests |
| `ShipManager.js` | Boat models, spread-out lanes, collision avoidance, routes, reveal/dissolve shader, docking, strange visitors |
| `ParcelManager.js` | Rare parcels in the town square: placement, tap picking, opening |
| `WeatherSystem.js` | Clear, drizzle and thick haar nights: gameplay multipliers, fog easing, rain |
| `VisitorManager.js` | Townsfolk who walk down with a lantern to say their piece |
| `ParticlePool.js` | Pooled wake/wisp particles and DOM popups |
| `UIController.js` | HUD, drawer tabs, Logbook, notices, townsfolk card, offline card |
| `main.js` | Renderer, camera framing, input, event wiring, story beats |

For debugging, `window.fogShift` in the console gives you `give(coins, curios)`, `buy(id)`, `step(seconds)` and `reset()`.

## Not in this alpha

- The Long Watch prestige and Keeper Relics
- The Aurora lens tier and the Wireless Mast
- Phase 3

The beam, boats and fog are tuned on desktop Chrome in software rendering, so they still need checking on a real phone.
