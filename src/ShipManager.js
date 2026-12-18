/**
 * ShipManager.js
 * Spawns boats out in the haar, moves them along curved routes into the cove,
 * docks them at berths, and sends them back out. Unlit boats crawl; lit boats
 * make good speed. Every boat uses a "reveal" material: an injected uniform
 * that lifts the boat out of fog and silhouette when the beam is on it, and a
 * dissolve uniform for things that should not be there.
 *
 * Strange visitors:
 *  - token  (the red punt): looks like any punt until lit, then it is gone.
 *  - silent (schooner, no wake): amber light passes through her; Sea-glass
 *    or Heather light shows her, and she comes in and leaves something.
 */
import * as THREE from 'three';
import { VESSELS, WORLD, SPAWN } from './config.js';
import { landField, inletCentreX } from './DioramaBuilder.js';

const V3 = (x, z) => new THREE.Vector3(x, 0, z);
// Lanes: incoming boats spread side by side on the open water. In the inlet,
// incoming boats keep to the west half and outgoing boats to the east half.
const LANES = [-1.6, -0.8, 0, 0.8, 1.6];
// Bigger boats keep further over, so inbound and outbound pass with room
// Small craft keep to their side of the inlet; the big ships take turns, so they keep nearer the middle
const laneW = (size) => (size >= 1.3 ? 1.0 : Math.min(1.5, 0.5 + 0.45 * size));
const inLane = (size) => -laneW(size), outLane = (size) => laneW(size);
const SAFE_Z = 9;          // past this line a boat is in safe (paid)
const CLEAR_Z = -21;       // an outgoing boat past this line is clear of the point (paid)
const END_Z = 30;          // the inlet runs off screen; boats are removed here
// Toy scale: small boats read larger than life so they can be aimed at on a phone
const BOAT_SCALE = { handliner: 1.4, lobster: 1.5, diver: 1.45, oyster: 1.45, raft: 1.3, canoe: 1.6, dory: 1.55, punt: 1.55, spritpunt: 1.5, gig: 1.45, redpunt: 1.55, skiff: 1.35, sailboat: 1.25, schooner: 1.0, stillwake: 1.0, packet: 1.0 };

// ---------------------------------------------------------------------------
// Reveal material: standard PBR + uniforms injected into the fog + colour code
// ---------------------------------------------------------------------------
/** How thick the haar is over the water (0..1), set each frame by main. Unlit boats go grey in it; the lamp brings them out. */
export const HAAR = { value: 0 };
function revealMat(color, u, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.82, flatShading: true, ...opts });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uReveal = u.reveal;
    shader.uniforms.uDissolve = u.dissolve;
    shader.uniforms.uGhost = u.ghost;
    shader.uniforms.uHaar = HAAR;
    shader.fragmentShader = 'uniform float uReveal;\nuniform float uDissolve;\nuniform float uGhost;\nuniform float uHaar;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Silhouette in the fog until the light finds her
        diffuseColor.rgb *= mix(0.3, 1.0, uReveal);
        // Screen-space dissolve for boats that leave by not being there
        float dh = fract(sin(dot(floor(gl_FragCoord.xy * 0.5), vec2(12.9898, 78.233))) * 43758.5453);
        if (dh < uDissolve) discard;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance *= uReveal;`)
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
          float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
          gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor * (0.72 - 0.6 * uReveal) );
          // Thick haar swallows an unlit boat to a grey shape; the lamp brings her out
          gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * 0.82, uHaar * 0.72 * (1.0 - smoothstep(0.7, 0.98, uReveal)) );  // only the lamp itself (reveal near 1) shows her
        #endif
        // A ghost hull has a cold rim
        if (uGhost > 0.0) {
          float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
          gl_FragColor.rgb += vec3(0.45, 0.95, 0.8) * pow(rim, 2.0) * uGhost * uReveal;
        }`);
  };
  m.customProgramCacheKey = () => 'reveal-v2';
  return m;
}

/** Box hull tapered toward the bow (+X) and a little at the stern. */
function hullGeo(len, h, w, bowTaper = 0.12, sternTaper = 0.7) {
  const g = new THREE.BoxGeometry(len, h, w, 4, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / (len / 2); // -1 stern .. 1 bow
    let k = 1;
    if (x > 0.2) k = THREE.MathUtils.lerp(1, bowTaper, (x - 0.2) / 0.8);
    else if (x < -0.6) k = THREE.MathUtils.lerp(1, sternTaper, (-x - 0.6) / 0.4);
    p.setZ(i, p.getZ(i) * k);
    if (p.getY(i) < 0) p.setZ(i, p.getZ(i) * 0.6); // narrower keel
  }
  g.computeVertexNormals();
  return g;
}

let glowTex = null;
function getGlowTex() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,235,190,1)'); gr.addColorStop(0.25, 'rgba(255,190,110,0.55)'); gr.addColorStop(1, 'rgba(255,160,80,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/**
 * A triangular sail as a small grid, with a belly baked into z. Scaling the
 * mesh on z then fills or slackens the sail without rebuilding it.
 */
function sailGeo(h, w, n = 6) {
  const pos = [], idx = [];
  // rows from foot (y=0) to head (y=h); each row runs from the luff (x=0) back to the leech
  for (let r = 0; r <= n; r++) {
    const fy = r / n, rowW = w * (1 - fy);
    for (let c = 0; c <= n; c++) {
      const fx = c / n;
      pos.push(-rowW * fx, h * fy, Math.sin(Math.PI * fx) * Math.sin(Math.PI * Math.min(1, fy * 1.2 + 0.1)) * 0.22 * w);
    }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const a = r * (n + 1) + c, b = a + 1, d = a + n + 1, e = d + 1;
    idx.push(a, b, d, b, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// Boat models. Forward is +X. Returns { group, lanternPos, funnel }.
// ---------------------------------------------------------------------------
function buildModel(type, u) {
  const g = new THREE.Group();
  const coat = revealMat(0x2d2a2a, u);
  const skin = revealMat(0xb08870, u);
  const figure = (x, z, s = 1) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * s, 0.09 * s, 0.28 * s, 6), coat);
    b.position.set(x, 0.24 * s, z); g.add(b);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.065 * s, 6, 5), skin);
    h.position.set(x, 0.43 * s, z); g.add(h);
  };
  const mast = (x, h, mat) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, h, 5), mat); m.position.set(x, h / 2 + 0.1, 0); g.add(m);
    // A small pennant at the masthead, in the boat's own colour
    if (mat === mastWood && h > 1.0) {
      if (!paint.flag) paint.flag = revealMat(0x8e3b2a, u, { side: THREE.DoubleSide });
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.14, 0, -0.34, -0.07, 0], 3));
      fg.computeVertexNormals();
      const f = new THREE.Mesh(fg, paint.flag); f.position.set(x, h + 0.1, 0); g.add(f);
    }
  };
  const anim = { sails: [], paddles: [], work: [] };
  const workProp = (m) => { m.visible = false; anim.work.push(m); g.add(m); return m; };
  const sail = (x, h, w, mat, y0 = 0.35) => {
    if (!paint.sail.includes(mat)) paint.sail.push(mat);
    const m = new THREE.Mesh(sailGeo(h, w), mat); m.position.set(x, y0, 0.01); g.add(m);
    anim.sails.push(m);
    return m;
  };
  // Gunwale trim and thwarts so hulls read as built boats, not blocks
  const trim = (len, w, y, bow = 0.12, stern = 0.7) => {
    const t = new THREE.Mesh(hullGeo(len * 1.02, 0.045, w * 1.06, bow, stern), trimWood);
    t.position.y = y; g.add(t);
  };
  const oarPair = (x, y, len) => {
    for (const side of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(x, y, side * 0.26); g.add(piv);
      const oar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, len), darkWood); oar.position.z = side * len * 0.42; piv.add(oar);
      const ob = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 0.2), darkWood); ob.position.z = side * len * 0.85; piv.add(ob);
      anim.paddles.push({ p: piv, axis: 'y', amp: 0.45 * side, rollAmp: 0.15 * side });
    }
  };
  const thwarts = (xs, w, y) => xs.forEach((x) => { const th = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, w * 0.85), wood); th.position.set(x, y, 0); g.add(th); });
  const wood = revealMat(0x6b4a2f, u);
  const darkWood = revealMat(0x4a3524, u);
  // Paint a boat can carry in her own colours (set again each time she sails, see livery())
  const mastWood = revealMat(0x4a3524, u);
  const trimWood = revealMat(0x6b4a2f, u);
  const paint = { hull: [], sail: [], mast: mastWood, trim: trimWood, flag: null };
  let lanternPos = new THREE.Vector3(0, 0.6, 0);
  let funnel = null;

  switch (type) {
    case 'raft': {
      for (let i = 0; i < 5; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6), i % 2 ? wood : darkWood);
        log.rotation.z = Math.PI / 2; log.position.set(0, 0.05, -0.32 + i * 0.16); g.add(log);
      }
      figure(-0.2, 0.05);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 4), darkWood); pole.position.set(0.4, 0.4, -0.2); g.add(pole);
      lanternPos.set(0.4, 0.78, -0.2);
      break;
    }
    case 'canoe': {
      const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), revealMat(0xc9b48a, u)); paint.hull.push(hull.material);
      hull.scale.set(0.85, 0.16, 0.2); hull.position.y = 0.04; g.add(hull);
      figure(-0.25, 0, 0.9);
      // Paddle on a pivot at the paddler's hands, so it can dig and pull
      const piv = new THREE.Group(); piv.position.set(-0.2, 0.34, 0.14); g.add(piv);
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.62, 0.03), darkWood); shaft.position.y = -0.2; piv.add(shaft);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.02), darkWood); blade.position.y = -0.5; piv.add(blade);
      piv.rotation.x = 0.5;
      anim.paddles.push({ p: piv, axis: 'z', amp: 0.7 });
      const gun = new THREE.Mesh(new THREE.TorusGeometry(1, 0.02, 4, 16), wood); gun.scale.set(0.84, 0.19, 1); gun.rotation.x = Math.PI / 2; gun.position.y = 0.1; g.add(gun);
      lanternPos.set(0.5, 0.35, 0);
      break;
    }
    case 'punt':
    case 'redpunt': {
      const col = type === 'redpunt' ? 0x8c2a1e : 0x51626b;
      const hull = new THREE.Mesh(hullGeo(1.35, 0.26, 0.58, 0.3, 0.85), revealMat(col, u)); paint.hull.push(hull.material);
      hull.position.y = 0.06; g.add(hull);
      const thwart = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.5), wood); thwart.position.set(0, 0.2, 0); g.add(thwart);
      if (type === 'punt') { figure(-0.1, 0); figure(0.35, 0, 0.9); }
      trim(1.35, 0.58, 0.2, 0.3, 0.85);
      for (const side of [-1, 1]) {
        const piv = new THREE.Group(); piv.position.set(-0.05, 0.22, side * 0.3); g.add(piv);
        const oar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.85), darkWood); oar.position.z = side * 0.35; piv.add(oar);
        const ob = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.015, 0.22), darkWood); ob.position.z = side * 0.72; piv.add(ob);
        anim.paddles.push({ p: piv, axis: 'y', amp: 0.45 * side, rollAmp: 0.15 * side });
      }
      lanternPos.set(-0.55, 0.45, 0);
      break;
    }
    case 'dory': {
      // Flat bottom, strongly flared sides, sharp at both ends (tombstone stern)
      const hull = new THREE.Mesh(hullGeo(1.45, 0.24, 0.5, 0.12, 0.3), revealMat(0x9a8a5c, u)); paint.hull.push(hull.material);
      hull.position.y = 0.06; g.add(hull);
      trim(1.45, 0.56, 0.19, 0.12, 0.3); thwarts([-0.25, 0.25], 0.5, 0.17);
      figure(-0.25, 0); figure(0.25, 0);
      oarPair(-0.25, 0.27, 0.8); oarPair(0.25, 0.27, 0.8);
      lanternPos.set(0.6, 0.4, 0);
      break;
    }
    case 'spritpunt': {
      const hull = new THREE.Mesh(hullGeo(1.4, 0.27, 0.6, 0.3, 0.85), revealMat(0x6b5642, u)); paint.hull.push(hull.material);
      hull.position.y = 0.06; g.add(hull);
      trim(1.4, 0.6, 0.2, 0.3, 0.85); thwarts([0.25], 0.6, 0.2);
      mast(0.35, 1.05, mastWood);
      sail(0.34, 0.85, 0.62, revealMat(0xa48a66, u, { side: THREE.DoubleSide }), 0.3);
      // the sprit, set diagonally across the sail
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.95, 4), darkWood);
      sp.position.set(0.05, 0.75, 0.03); sp.rotation.z = 0.95; g.add(sp);
      figure(-0.4, 0); figure(-0.05, 0.08, 0.9);
      lanternPos.set(-0.62, 0.45, 0);
      break;
    }
    case 'gig': {
      // Long, narrow, black: four rowers and a passenger in the stern
      const hull = new THREE.Mesh(hullGeo(2.1, 0.24, 0.48, 0.1, 0.55), revealMat(0x23242a, u)); paint.hull.push(hull.material);
      hull.position.y = 0.06; g.add(hull);
      trim(2.1, 0.48, 0.18, 0.1, 0.55); thwarts([-0.45, -0.1, 0.25, 0.6], 0.48, 0.16);
      for (const x of [-0.45, -0.1, 0.25, 0.6]) figure(x, 0, 0.85);
      figure(-0.8, 0, 0.95);
      oarPair(-0.28, 0.24, 0.95); oarPair(0.42, 0.24, 0.95);
      lanternPos.set(-0.95, 0.5, 0);
      break;
    }
    case 'skiff': {
      const hull = new THREE.Mesh(hullGeo(1.9, 0.36, 0.75), revealMat(0x3f5a4a, u)); paint.hull.push(hull.material); hull.position.y = 0.1; g.add(hull);
      trim(1.9, 0.75, 0.29); thwarts([-0.35, 0.3], 0.75, 0.26);
      mast(0.25, 1.3, mastWood);
      sail(0.24, 1.0, 0.75, revealMat(0xb49a74, u, { side: THREE.DoubleSide }));
      figure(-0.5, 0.12); figure(-0.15, -0.15); figure(0.55, 0.1, 0.9);
      lanternPos.set(-0.85, 0.65, 0);
      break;
    }
    case 'sailboat': {
      const hull = new THREE.Mesh(hullGeo(2.3, 0.4, 0.8), revealMat(0x7d3326, u)); paint.hull.push(hull.material); hull.position.y = 0.12; g.add(hull);
      trim(2.3, 0.8, 0.33); thwarts([-0.4, 0.15, 0.7], 0.8, 0.29);
      const sailMat = revealMat(0xa8794a, u, { side: THREE.DoubleSide });
      mast(0.45, 1.7, mastWood); mast(-0.45, 1.4, mastWood);
      sail(0.44, 1.35, 0.8, sailMat); sail(-0.46, 1.1, 0.7, sailMat);
      figure(-0.85, 0.1); figure(0.0, -0.15);
      lanternPos.set(-1.05, 0.7, 0);
      break;
    }
    case 'schooner':
    case 'stillwake': {
      const ghost = type === 'stillwake';
      const opts = ghost ? { transparent: true, opacity: 0.55, depthWrite: false, emissive: 0x3fbf9a, emissiveIntensity: 0.6 } : {};
      const hull = new THREE.Mesh(hullGeo(3.4, 0.55, 1.0), revealMat(ghost ? 0x2c4b47 : 0x26313a, u, opts)); paint.hull.push(hull.material);
      hull.position.y = 0.16; g.add(hull);
      if (!ghost) trim(3.4, 1.0, 0.44);
      const sailMat = revealMat(ghost ? 0x9fd6c5 : 0xcfc6b2, u, { side: THREE.DoubleSide, ...opts });
      const spar = ghost ? revealMat(0x3c5a55, u, opts) : mastWood;
      mast(0.6, 2.6, spar); mast(-0.7, 2.9, spar);
      sail(0.58, 2.1, 1.1, sailMat, 0.5); sail(-0.72, 2.4, 1.25, sailMat, 0.5);
      // jib on the bowsprit
      const bs = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 4), spar); bs.rotation.z = Math.PI / 2 - 0.15; bs.position.set(1.85, 0.5, 0); g.add(bs);
      const jm = new THREE.Mesh(sailGeo(1.9, 1.6), sailMat); jm.scale.x = -1; jm.position.set(0.65, 0.5, 0); g.add(jm);
      anim.sails.push(jm);
      if (!ghost) {
        for (let i = 0; i < 3; i++) { const d = new THREE.Mesh(hullGeo(0.7, 0.12, 0.28), revealMat(0xb49a74, u)); d.position.set(-0.1 + i * 0.12, 0.5 + i * 0.07, 0); g.add(d); }
        figure(-1.3, 0.2); figure(-0.2, -0.3); figure(1.1, 0.15);
      }
      lanternPos.set(-1.55, 0.9, 0);
      break;
    }
    case 'packet': {
      const hull = new THREE.Mesh(hullGeo(3.6, 0.6, 1.05, 0.15, 0.8), revealMat(0x1d1f22, u)); paint.hull.push(hull.material); hull.position.y = 0.18; g.add(hull);
      const stripe = new THREE.Mesh(hullGeo(3.62, 0.08, 1.07, 0.15, 0.8), revealMat(0xa52a20, u)); stripe.position.y = 0.0; g.add(stripe);
      const house = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 0.7), revealMat(0xe4ddcf, u)); house.position.set(-0.3, 0.68, 0); g.add(house);
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.8, 8), revealMat(0x22201f, u)); f.position.set(0.1, 1.2, 0); g.add(f);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.14, 8), revealMat(0xa52a20, u)); band.position.set(0.1, 1.45, 0); g.add(band);
      mast(1.1, 1.6, darkWood);
      funnel = new THREE.Vector3(0.1, 1.65, 0);
      // lit portholes
      const port = revealMat(0xffd9a0, u, { emissive: 0xffa040, emissiveIntensity: 2 });
      for (let i = 0; i < 4; i++) { const pw = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.1), port); pw.position.set(-0.8 + i * 0.32, 0.7, 0.36); g.add(pw); }
      figure(-1.1, 0.2);
      lanternPos.set(1.1, 1.75, 0);
      break;
    }
    // ----- working boats -----
    case 'handliner': {
      const hull = new THREE.Mesh(hullGeo(1.7, 0.32, 0.68), revealMat(0x55624f, u)); hull.position.y = 0.08; g.add(hull);
      trim(1.7, 0.68, 0.25); thwarts([-0.3, 0.3], 0.68, 0.23);
      mast(0.35, 1.1, mastWood);
      figure(-0.35, 0.18); figure(0.2, -0.18);
      oarPair(-0.05, 0.3, 0.85);
      // hand lines over the side, only while she works
      for (const [x, z] of [[-0.35, 0.4], [0.2, -0.4]]) {
        const line = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.7, 3), darkWood);
        line.position.set(x, 0.05, z * 1.3); line.rotation.x = z > 0 ? 0.5 : -0.5; workProp(line);
      }
      lanternPos.set(-0.75, 0.55, 0);
      break;
    }
    case 'lobster': {
      const hull = new THREE.Mesh(hullGeo(1.45, 0.24, 0.5, 0.12, 0.3), revealMat(0x8a7a52, u)); hull.position.y = 0.06; g.add(hull);
      trim(1.45, 0.56, 0.19, 0.12, 0.3); thwarts([0], 0.5, 0.17);
      figure(0, 0);
      oarPair(0, 0.27, 0.8);
      // a pot on the thwart, and buoys strung out round her while she hauls
      const pot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.22), darkWood); pot.position.set(-0.45, 0.22, 0); g.add(pot);
      const buoyMat = revealMat(0xb0442e, u);
      for (const [x, z] of [[1.4, 0.9], [0.4, 1.6], [-1.1, 1.3], [1.7, -0.7]]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.22, 6), buoyMat); b.position.set(x, 0.06, z); workProp(b);
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.25, 3), darkWood); st.position.set(x, 0.25, z); workProp(st);
      }
      lanternPos.set(0.6, 0.4, 0);
      break;
    }
    case 'diver': {
      const hull = new THREE.Mesh(hullGeo(1.6, 0.3, 0.72, 0.3, 0.85), revealMat(0x4a4f55, u)); hull.position.y = 0.07; g.add(hull);
      trim(1.6, 0.72, 0.24, 0.3, 0.85);
      // the air pump, a box with a wheel either side, and two men to turn it
      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.3), revealMat(0x6b2f22, u)); pump.position.set(0.1, 0.3, 0); g.add(pump);
      for (const z of [-0.18, 0.18]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 4, 10), revealMat(0x8a8a86, u)); w.position.set(0.1, 0.34, z); g.add(w); }
      figure(-0.25, 0.2); figure(0.45, -0.2);
      oarPair(-0.3, 0.27, 0.85);
      const hose = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 4), revealMat(0x2a2a2c, u));
      hose.position.set(0.3, 0.05, 0.55); hose.rotation.x = 0.9; workProp(hose);
      // the helmet, just awash, before he goes down
      const helm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), revealMat(0xb07a3a, u, { metalness: 0.5, roughness: 0.4 })); helm.position.set(0.35, 0.02, 0.95); workProp(helm);
      lanternPos.set(-0.7, 0.5, 0);
      break;
    }
    case 'oyster': {
      // a flat scow, square at both ends
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.2, 0.8), revealMat(0x6b5a44, u)); hull.position.y = 0.05; g.add(hull);
      const tr = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.04, 0.84), trimWood); tr.position.y = 0.16; g.add(tr);
      for (let i = 0; i < 2; i++) { const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.24, 8), wood); bar.position.set(-0.55 + i * 0.25, 0.27, 0.2); g.add(bar); }
      figure(0.3, 0);
      const rake = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.8, 4), darkWood); rake.position.set(0.55, 0.3, 0.45); rake.rotation.x = 1.0; g.add(rake);
      anim.paddles.push({ p: rake, axis: 'x', amp: 0.15 });
      // stakes marking the beds
      for (const [x, z] of [[1.6, 1.0], [-1.4, 1.2], [1.8, -1.1], [-1.5, -1.0], [0.1, 1.6]]) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.55, 4), darkWood); st.position.set(x, 0.15, z); workProp(st);
      }
      lanternPos.set(-0.75, 0.45, 0);
      break;
    }
    default: break;
  }
  // A real lantern where the glow sits; it brightens with the reveal when she is lit
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.08), revealMat(0xffd9a0, u, { emissive: 0xffa040, emissiveIntensity: 2.2 }));
  lantern.position.copy(lanternPos); g.add(lantern);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  const sc = BOAT_SCALE[type] ?? 1.3;
  const outer = new THREE.Group();
  g.scale.setScalar(sc);
  outer.add(g);
    for (const k of ['hull', 'sail']) paint[k] = paint[k].map((m) => ({ m, base: m.color.clone() }));
  paint.mastBase = mastWood.color.clone(); paint.trimBase = trimWood.color.clone();
  return { group: outer, lanternPos: lanternPos.multiplyScalar(sc), funnel: funnel && funnel.multiplyScalar(sc), anim, paint };
}

// ---------------------------------------------------------------------------
// Liveries: each boat that sails gets her own touch of colour. Muted, the way
// outport boats were painted from whatever the store had: a tinge, never bright.
// ---------------------------------------------------------------------------
const PAINT = {
  hull: [0x8e3b2a, 0x4d6273, 0x51603f, 0xb08a3c, 0x2a2a2c, 0xd9d3c4, 0x6b3a4a],
  trim: [0xd9d3c4, 0xb08a3c, 0x8e3b2a, 0x3f5a4a, 0x4d6273, 0x6b4a2f],
  sail: [0xb49a74, 0x9a5a3a, 0xa8a49a, 0xb89a5a, 0xcfc6b2, 0x8a6a52],
  mast: [0x4a3524, 0xd9d3c4, 0xb08a3c, 0x5d6d5a, 0x2a2a2c],
  flag: [0x8e3b2a, 0x3f5a7a, 0xb08a3c, 0x51603f, 0xd9d3c4, 0x6b3a4a],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const _c = new THREE.Color();
function livery(s) {
  const p = s.paint;
  if (!p || s.type === 'redpunt' || s.type === 'stillwake' || s.type === 'packet') return;
  const hullK = Math.random() < 0.35 ? 0 : 0.2 + Math.random() * 0.25;   // some keep their own colour
  const hc = pick(PAINT.hull);
  for (const { m, base } of p.hull) m.color.copy(base).lerp(_c.setHex(hc), hullK);
  const sc = pick(PAINT.sail);
  for (const { m, base } of p.sail) m.color.copy(base).lerp(_c.setHex(sc), 0.55);
  p.trim.color.copy(p.trimBase).lerp(_c.setHex(pick(PAINT.trim)), 0.5);
  p.mast.color.copy(p.mastBase).lerp(_c.setHex(pick(PAINT.mast)), 0.6);
  if (p.flag) p.flag.color.setHex(pick(PAINT.flag));
}

let NEXT_ID = 1;

export class ShipManager {
  constructor(scene, state, beam, particles, events) {
    this.scene = scene;
    this.state = state;
    this.beam = beam;
    this.particles = particles;
    this.events = events;       // callbacks implemented by main.js
    this.ships = [];
    this.pools = {};            // type -> [ship objects ready for reuse]
    this.spawnT = 1.5;
    this.tmp = new THREE.Vector3();
  }

  // ----- creation + pooling -------------------------------------------------
  acquire(type) {
    const pool = this.pools[type] || (this.pools[type] = []);
    let s = pool.pop();
    if (!s) {
      const u = { reveal: { value: 0 }, dissolve: { value: 0 }, ghost: { value: type === 'stillwake' ? 1 : 0 } };
      const m = buildModel(type, u);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: type === 'stillwake' ? 0x9ff5d6 : 0xffffff }));
      glow.scale.setScalar(1.2);
      glow.position.copy(m.lanternPos);
      m.group.add(glow);
      s = { type, u, group: m.group, glow, funnel: m.funnel, lanternPos: m.lanternPos, anim: m.anim, paint: m.paint, stroke: Math.random() * 6 };
      this.scene.add(s.group);
    }
    s.group.visible = true;
    s.u.reveal.value = 0; s.u.dissolve.value = 0;
    livery(s);
    return s;
  }

  release(s) {
    s.group.visible = false;
    if (s.ring) s.ring.visible = false;
    for (const m of s.anim?.work || []) m.visible = false;
    (this.pools[s.type] ||= []).push(s);
  }

  pickType() {
    const st = this.state;
    if (st.phase >= 2 && Math.random() < st.silentChance()) return 'stillwake';
    const noPunt = !this.ships.some((s) => s.type === 'redpunt');
    // The first few red punts come on a schedule, so curiosities are met early; after that, by chance
    const due = SPAWN.tokenAtBoats[st.totals.tokens];
    if (noPunt && due != null && st.totals.boats >= due && st.totals.boats >= (this.puntDueAt ?? -99) + 6) { this.puntDueAt = st.totals.boats; return 'redpunt'; }
    if (st.totals.boats >= 8 && Math.random() < st.tokenChance() && noPunt) return 'redpunt';
    const pool = st.ordinaryPool();
    // Phase 2 still sends the odd raft or canoe, but fewer
    let total = 0;
    const weights = pool.map(([id, v]) => { const w = v.phase < st.phase ? v.weight * 0.35 : v.weight; total += w; return [id, w]; });
    let r = Math.random() * total;
    for (const [id, w] of weights) { r -= w; if (r <= 0) return id; }
    return weights[0][0];
  }

  /**
   * Route finding: nudge waypoints until the whole curve keeps clear of land
   * (the shore, Haar Head and the rock islets). The first and last points stay.
   */
  safeRoute(pts, size = 1, skipSpot = null) {
    // Boats at work are treated like a little island: routes bend round them
    const spots = this.ships.filter((o) => o.kind === 'worker' && o.spot && o.spot !== skipSpot && (o.mode === 'working' || o.mode === 'toWork')).map((o) => o.spot);
    const field = (x, z) => {
      let f = landField(x, z);
      for (const [sx, sz] of spots) f = Math.max(f, 1.2 - Math.hypot(x - sx, z - sz) * 0.6);
      return f;
    };
    const grad = (x, z) => {
      const e = 0.5;
      return [field(x + e, z) - field(x - e, z), field(x, z + e) - field(x, z - e)];
    };
    for (let iter = 0; iter < 20; iter++) {
      const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      let worst = null, worstF = -Infinity, worstU = 0;
      for (let i = 0; i <= 80; i++) {
        const u = i / 80;
        const p = c.getPointAt(u);
        const clear = p.z > 3 ? 1.3 : 2.0 + 0.35 * size;    // the inlet is narrow; the open sea is not; big hulls want more room
        const f = (p.z < -5 ? field(p.x, p.z) : landField(p.x, p.z)) + clear;
        if (f > 0 && f > worstF) { worstF = f; worst = p; worstU = u; }
      }
      if (!worst) return pts;
      // Push the nearest inner waypoint away from the land
      let k = 1, best = Infinity;
      for (let j = 1; j < pts.length - 1; j++) {
        const d = pts[j].distanceTo(worst);
        if (d < best) { best = d; k = j; }
      }
      const [gx, gz] = grad(worst.x, worst.z);
      const gl = Math.hypot(gx, gz) || 1;
      pts[k].x -= (gx / gl) * Math.min(2, worstF + 0.6);
      pts[k].z -= (gz / gl) * Math.min(2, worstF + 0.6);
    }
    return pts;
  }

  /** Path up the inlet in a given lane, from depth z0 to z1 (world). */
  inletPath(lane, zs) { return zs.map((z) => V3(inletCentreX(z) + lane, z)); }

  spawn(type = this.pickType(), near = false, outbound = null) {
    const st = this.state;
    // Big ships line up on the inlet before the mouth instead of cutting the corner
    const lk = VESSELS[type] && VESSELS[type].size >= 1.3 ? 0.15 : 0.6;
    if (outbound === null) outbound = type !== 'redpunt' && type !== 'stillwake' && st.totals.boats >= 3 && Math.random() < 0.35;
    const def = VESSELS[type];
    const s = this.acquire(type);
    let pts, x0 = 0, lane = 0;
    const fromSide = !near && type !== 'stillwake' && Math.random() < 0.35;
    let passing = false;
    if (type === 'stillwake') {
      // She stands along the coast and past, unless the green light turns her in
      const side = Math.random() < 0.5 ? -1 : 1;
      const z0 = -22 + Math.random() * 5;
      x0 = side * 40;
      pts = [V3(x0, z0), V3(side * 16, z0 + 1), V3(0, z0 - 1), V3(-side * 16, z0 + 0.5), V3(-side * 42, z0)];
      passing = true;
    } else if (!outbound && fromSide) {
      // In from the side: along the coast from the east or west, then into the inlet
      const side = Math.random() < 0.5 ? -1 : 1;
      lane = LANES[Math.floor(Math.random() * LANES.length)];
      const z0 = -12 - Math.random() * 14;
      x0 = side * 36;
      pts = [V3(x0, z0), V3(side * 22, z0 + 1.5 + lane * 0.4)];
      if (side < 0) pts.push(V3(-12, -17 + lane * 0.4), V3(-0.5 + lane * 0.6, -14.5), V3(2.0 + lane * lk, -4));
      else pts.push(V3(12, z0 * 0.5 + lane * 0.4), V3(4.5 + lane * lk, -3));
      pts.push(...this.inletPath(inLane(def.size), [2, 5, 8, 15, 22, END_Z]));
    } else if (!outbound) {
      // Lanes: pick the start point farthest from boats already out there
      let bestGap = -1;
      for (let k = 0; k < 6; k++) {
        const cand = (Math.random() * 2 - 1) * WORLD.spawnHalfWidth * (near ? 0.5 : 1);
        let gap = Infinity;
        for (const o of this.ships) if (o.mode === 'approach' && o.pos.z < -18) gap = Math.min(gap, Math.abs(o.startX - cand));
        if (gap > bestGap) { bestGap = gap; x0 = cand; }
      }
      const use = LANES.map((l) => this.ships.filter((o) => o.mode === 'approach' && o.lane === l).length);
      const minUse = Math.min(...use);
      const free = LANES.filter((_, i) => use[i] === minUse);
      lane = free[Math.floor(Math.random() * free.length)];
      pts = [V3(x0, near ? -28 : WORLD.spawnZ)];
      // From the left, round Haar Head's point; otherwise straight for the inlet
      if (x0 < -2) pts.push(V3(x0 * 0.55 - 2 + lane, -24), V3(-0.5 + lane * 0.6, -14.5), V3(2.0 + lane * lk, -4));
      else pts.push(V3(x0 * 0.6 + lane, -24), V3(x0 * 0.3 + 3 + lane * 0.6, -10));
      pts.push(...this.inletPath(inLane(def.size), [2, 5, 8, 15, 22, END_Z]));
    } else {
      // Leaving: out of the inlet in the east lane, then out to sea past the point
      x0 = 4 + Math.random() * 20;
      pts = this.inletPath(outLane(def.size), [END_Z, 22, 15, 8]);
      pts.push(V3(inletCentreX(2) + 1.6, 1), V3(8 + Math.random() * 3, -8));
      // Some head off along the coast to the east instead of straight out
      if (Math.random() < 0.4) { const zc = -16 - Math.random() * 8; pts.push(V3(18, zc), V3(30, zc - 2), V3(44, zc - 3)); }
      else pts.push(V3(x0, -22), V3(x0, -46));
    }
    pts = this.safeRoute(pts, def.size);
    Object.assign(s, {
      id: NEXT_ID++, def, kind: def.kind, alive: true,
      mode: outbound ? 'leaving' : 'approach', curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal'),
      u_: 0, speed: def.speed * 0.6, pos: pts[0].clone(), heading: 0,
      lit: false, litTime: 0, litDist: 0, totalDist: 0, everLit: false, paid: false,
      revealFloor: outbound ? 0.7 : 0.18, timer: 0, vanishT: 0, wakeAcc: 0, amberNoted: false,
      seed: Math.random() * 10, startX: x0, lane,
      base: pts[0].clone(), avoid: new THREE.Vector3(), push: new THREE.Vector3(), brake: 1,
      yieldSide: 0, yieldT: 0, yieldDist: 0, faceH: null, passing,
      age: 0, cargo: 0.85 + Math.random() * 0.35,
    });
    s.length = s.curve.getLength();
    this.ships.push(s);
    this.place(s, 0);
    return s;
  }

  /** Boats the clockwork may want to light. */
  get targets() {
    const lensOk = this.state.lensTier > 0;
    for (const s of this.ships) {
      s.wantsLight = s.alive && !s.paid && s.vanishT === 0 && (s.kind !== 'silent' || lensOk);
      s.recentlyLit = s.litTime > 2.5 && s.kind === 'ordinary';
    }
    return this.ships;
  }

  // ----- per-frame -----------------------------------------------------------
  update(dt, t) {
    const st = this.state;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      // Boats already in safe (sailing on up the inlet, off screen) don't hold a place on the water
      const out = this.ships.filter((x) => !x.paid && x.mode !== 'working').length;   // boats at work hold no place in the traffic
      if (out < st.maxBoats() && this.ships.length < st.maxBoats() + 4) this.spawn(undefined, st.totals.boats + this.ships.length < 2);
      this.spawnT = st.spawnInterval() * (0.7 + Math.random() * 0.6);
    }
    // Working boats go out from the harbour in Phase 2, a few at a time
    this.workT = (this.workT ?? 20) - dt;
    if (this.workT <= 0) {
      this.workT = 25 + Math.random() * 25;
      const maxW = st.phase >= 2 ? Math.min(4, st.levels.harbour - 1) : 0;
      // launch only when the upper inlet is clear, so she doesn't crowd a boat going out
      const busy = this.ships.some((x) => x.alive && x.pos.z > 11);
      if (busy) this.workT = 4;
      else if (this.ships.filter((x) => x.kind === 'worker').length < maxW) this.spawnWorker();
    }
    this.separate();
    for (const s of this.ships) this.updateShip(s, dt, t);
    for (let i = this.ships.length - 1; i >= 0; i--) {
      if (!this.ships[i].alive) { this.release(this.ships[i]); this.ships.splice(i, 1); }
    }
  }

  /**
   * Collision avoidance, the way boats give way: when two get close, one of
   * them yields. The yielding boat slows (down to a stop if it must) and eases
   * off to one side, and keeps to that side until it is clear. No pushing back
   * and forth, so no dance. Land still pushes everyone toward open water.
   */
  separate() {
    const list = this.ships;
    for (const s of list) { s.push.set(0, 0, 0); s.brake = 1; }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive || a.vanishT > 0) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.alive || b.vanishT > 0) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz) || 0.001;
        const minD = 1.0 * (a.def.size + b.def.size) + 0.5;
        if (d > minD * 2.2) continue;
        // Who gives way: the one with the other ahead of it; if both, the slower or later one
        const aAhead = (Math.cos(a.heading) * dx + Math.sin(a.heading) * dz) / d;   // b is ahead of a
        const bAhead = -(Math.cos(b.heading) * dx + Math.sin(b.heading) * dz) / d;  // a is ahead of b
        if (aAhead < 0.2 && bAhead < 0.2 && d > minD) continue;                      // moving apart
        let y, o;
        // Harbour rule: near the inlet, boats going out wait for boats coming in
        const inA = a.mode === 'approach' || a.mode === 'home', inB = b.mode === 'approach' || b.mode === 'home';
        // A boat at work holds her spot; the other goes round
        if (a.mode === 'working' || b.mode === 'working') { y = a.mode === 'working' ? b : a; o = y === a ? b : a; if (y.mode === 'working') continue; }
        // Going out to work, she gives way to everyone under way
        else if ((a.mode === 'toWork') !== (b.mode === 'toWork') && Math.min(a.pos.z, b.pos.z) > -6) { y = a.mode === 'toWork' ? a : b; o = y === a ? b : a; }
        else if (inA !== inB && Math.min(a.pos.z, b.pos.z) > -6) { y = inA ? b : a; o = y === a ? b : a; }
        else if (aAhead > 0.2 && bAhead <= 0.2) { y = a; o = b; }
        else if (bAhead > 0.2 && aAhead <= 0.2) { y = b; o = a; }
        else if (a.lit !== b.lit) { y = a.lit ? b : a; o = y === a ? b : a; }        // the lit boat has right of way
        else { y = a.id > b.id ? a : b; o = y === a ? b : a; }
        // Slow down smoothly as the gap closes
        const k = THREE.MathUtils.clamp((d - minD * 0.95) / (minD * 1.2), 0, 1);
        y.brake = Math.min(y.brake, 0.05 + 0.95 * k);
        // Too close: the other boat eases off too, so nobody runs anyone down
        if (d < minD * 1.1) o.brake = Math.min(o.brake, 0.25 + 0.75 * THREE.MathUtils.clamp((d - minD * 0.6) / (minD * 0.5), 0, 1));
        // Pick a side once per encounter and keep it
        const headOn = aAhead > 0.5 && bAhead > 0.5 && Math.cos(a.heading - b.heading) < -0.3;
        if (headOn) y.yieldSide = 1;            // rule of the road: both alter to starboard
        else if (y.yieldT <= 0) {
          const ox = o.pos.x - y.pos.x, oz = o.pos.z - y.pos.z;
          const cross = Math.cos(y.heading) * oz - Math.sin(y.heading) * ox;   // >0: other is to starboard
          y.yieldSide = cross > 0 ? -1 : 1;
        }
        y.yieldDist = 0.75 * (y.def.size + o.def.size);
        y.yieldT = 2.5;
        // Head to head and close: the other boat steers off a little too, to the opposite side
        if (headOn && d < minD * 1.6) {
          o.yieldSide = 1;
          o.yieldDist = 0.4 * (y.def.size + o.def.size);
          o.yieldT = 1.5;
        }
      }
    }
    // Keep off the rocks: land pushes boats back toward open water
    for (const s of list) {
      // Bigger hulls keep a wider berth from the bank
      const m = 1.0 + 0.25 * s.def.size;
      const f = landField(s.pos.x, s.pos.z) + m - 1.0;
      if (f > -1.0) {
        const e = 0.5;
        const gx = landField(s.pos.x + e, s.pos.z) - landField(s.pos.x - e, s.pos.z);
        const gz = landField(s.pos.x, s.pos.z + e) - landField(s.pos.x, s.pos.z - e);
        const gl = Math.hypot(gx, gz) || 1;
        const k = Math.min(1.5, (f + 1.0) * 1.5);
        s.push.x -= (gx / gl) * k; s.push.z -= (gz / gl) * k;
      }
    }
    // The inlet is one ship wide for the big ones: a big ship going out waits up
    // the inlet (out of sight) while a big ship is coming in, then follows her out.
    const big = (o) => o.alive && o.vanishT === 0 && o.def.size >= 1.3;
    for (const s of list) {
      // anything going out waits up the inlet while a big ship comes in; working boats too
      if (!big(s) && s.mode !== 'toWork' && !(s.mode === 'leaving' && s.def.size >= 1.1)) continue;
      if ((s.mode === 'leaving' || s.mode === 'toWork') && s.pos.z > 22) {
        // waiting up the inlet while a big ship is inside it, coming in
        if (list.some((o) => o !== s && big(o) && o.mode === 'approach' && o.pos.z > 0 && o.pos.z < s.pos.z - 3)) s.brake = 0;
      }
    }
  }

  updateShip(s, dt, t) {
    s.age += dt;
    const st = this.state;
    const hits = !s.paid && s.vanishT === 0 ? this.beam.hits(s.pos.x, s.pos.z, 0.5 * s.def.size) : null;

    // --- strange visitors react to light differently
    let effectiveLit = !!hits;
    if (s.kind === 'silent' && hits) {
      const shows = hits.some((c) => c !== 'amber');
      if (!shows) {
        effectiveLit = false;
        if (!s.amberNoted) { s.amberNoted = true; this.events.silentAmber?.(s); }
      } else if (s.passing) this.lure(s);
    }
    if (s.kind === 'token' && hits && s.vanishT === 0) {
      s.litTime += dt;
      if (s.litTime > 0.2) { s.vanishT = 0.0001; this.events.tokenLit?.(s); }
    }

    if (effectiveLit && !s.lit) {
      s.lit = true;
      if (!s.everLit) { s.everLit = true; this.events.firstLit?.(s); }
    } else if (!effectiveLit && s.lit) s.lit = false;
    if (s.lit) s.litTime += dt;

    // --- reveal: lit = full, once-lit boats stay readable, others are shapes
    if (s.everLit && s.kind !== 'token') s.revealFloor = Math.max(s.revealFloor, 0.6);
    if (s.pos.z > 4) s.revealFloor = Math.max(s.revealFloor, 0.85);  // in the inlet, by the town lamps
    const revealTarget = s.kind === 'token' ? (hits ? 1 : 0.35) : (s.lit ? 1 : s.revealFloor);
    s.u.reveal.value += (revealTarget - s.u.reveal.value) * Math.min(1, dt * (s.lit ? 5 : 1.2));

    // --- speed: crawl unlit, make way lit. Once paid, they go about their business.
    const base = s.def.speed;
    // Unlit, they creep: quicker with pilots on the water, and outgoing boats know the way out
    let want = s.lit ? base * st.litMult() : base * st.wx.unlit * (1 + 0.15 * st.levels.pilot) * (s.mode === 'leaving' || s.mode === 'toWork' ? 1.5 + 0.25 * st.levels.chandlery : 1);
    // Out beyond the lamp's reach boats make honest way; it is the last stretch,
    // in the thick of it by the coast, where they need the light
    if (!s.lit && !s.paid && s.pos.z < -6) {
      const d = Math.hypot(s.pos.x - this.beam.origin.x, s.pos.z - this.beam.origin.z);
      want *= 1 + 1.4 * THREE.MathUtils.clamp((d - st.reach() - 2) / 6, 0, 1);
    }
    if (s.paid || (s.mode === 'toWork' && s.pos.z > 2)) want = base * 2;   // in safe, or up the inlet going out to work
    if (s.vanishT > 0) want *= 0.3;
    want *= s.brake;
    s.speed += (want - s.speed) * Math.min(1, dt * (want > s.speed ? 2.2 : 1.5));

    // --- movement along the curve
    const step = s.mode === 'working' ? 0 : s.speed * dt;
    s.u_ = Math.min(1, s.u_ + step / s.length);
    if (!s.paid) { s.totalDist += step; if (s.lit) s.litDist += step; }
    this.place(s, t);
    if (s.passing && s.u_ > 0.96 && s.vanishT === 0) this.startVanish(s, 'gone');
    if (s.kind === 'worker') this.updateWork(s, dt);
    else if (s.u_ >= 1) s.alive = false;

    // --- giving way: ease toward a side offset while yielding, back to the line after.
    // The offset moves slowly (never faster than a third of the boat's speed), so it reads as steering.
    s.yieldT -= dt;
    const cap = 2.2 * s.def.size;
    // In the narrow inlet there is no room to sheer off far: slow down instead
    const side = s.yieldT > 0 ? s.yieldSide * (s.pos.z > 2 ? Math.min(s.yieldDist, 0.5) : s.yieldDist) : 0;
    const tx = -Math.sin(s.heading) * side + s.push.x * cap, tz = Math.cos(s.heading) * side + s.push.z * cap;
    const wx = tx - s.avoid.x, wz = tz - s.avoid.z;
    const wl = Math.hypot(wx, wz);
    const maxStep = 0.4 * Math.max(s.speed, s.def.speed, 0.3) * dt;
    if (wl > 1e-5) { const k = Math.min(1, maxStep / wl, dt * 1.2); s.avoid.x += wx * k; s.avoid.z += wz * k; }
    const al = s.avoid.length();
    if (al > cap) s.avoid.multiplyScalar(cap / al);
    const px = s.pos.x, pz = s.pos.z;
    s.pos.set(s.base.x + s.avoid.x, 0, s.base.z + s.avoid.z);
    s.group.position.x = s.pos.x; s.group.position.z = s.pos.z;
    // Bow points where she is actually going (curve plus any giving way), turned smoothly
    // Only the forward part of the motion counts, and the bow never swings more than
    // ~30 degrees off the course line. When a boat slows to give way, the sideways
    // drift used to dominate and she would swing round; now she just crabs a touch.
    const mx = s.pos.x - px, mz = s.pos.z - pz;
    const fx = Math.cos(s.heading), fz = Math.sin(s.heading);
    const fwd = mx * fx + mz * fz, lat = -mx * fz + mz * fx;
    const dev = fwd > 1e-5 ? THREE.MathUtils.clamp(Math.atan2(lat, fwd), -0.5, 0.5) : 0;
    const wantH = s.heading + dev;
    if (s.faceH === null) s.faceH = wantH;
    let dh = wantH - s.faceH; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    s.faceH += THREE.MathUtils.clamp(dh * Math.min(1, dt * 2.5), -1.0 * dt, 1.0 * dt);   // boats turn at most ~1 rad/s
    s.group.rotation.y = -s.faceH;

    // --- milestones
    const litShare = () => (s.totalDist > 0 ? s.litDist / s.totalDist : 0);
    if (s.mode === 'approach' && s.vanishT === 0) {
      if (s.kind === 'token' && s.pos.z > -2) this.startVanish(s, 'unseen');
      else if (s.kind === 'silent' && !s.everLit && s.pos.z > 1) this.startVanish(s, 'gone');
      else if (!s.paid && s.pos.z > SAFE_Z) {
        s.paid = true;
        this.events.docked?.(s, litShare());
        if (s.kind === 'silent') this.startVanish(s, 'docked');
      }
    }
    if (s.mode === 'leaving' && !s.paid && (s.pos.z < CLEAR_Z || s.pos.x > 17)) {
      s.paid = true;
      this.events.departed?.(s, litShare());
    }
    if (s.mode === 'leaving' && s.paid && (s.pos.z < -27 || s.pos.x > 24)) {
      s.u.dissolve.value = Math.min(1, s.u.dissolve.value + dt * 0.3);
      if (s.u.dissolve.value >= 1) s.alive = false;
    }

    // --- vanishing (strange things)
    if (s.vanishT > 0) {
      s.vanishT += dt;
      s.u.dissolve.value = Math.min(1, s.vanishT / 1.4);
      if (Math.random() < dt * 30) this.particles.wisps(s.pos.x, s.pos.z, 2, s.kind === 'token' ? [0.85, 0.75, 0.7] : [0.6, 0.95, 0.85]);
      if (s.vanishT > 1.6) s.alive = false;
    }

    // --- lantern glow + wake
    const glowOn = s.kind === 'token' ? 0.15 : (s.lit ? 1 : s.everLit ? 0.4 : s.pos.z > 4 ? 0.5 : 0.2);
    s.glow.material.opacity += (glowOn * (1 - s.u.dissolve.value) - s.glow.material.opacity) * Math.min(1, dt * 4);
    s.glow.scale.setScalar(1.1 + (s.lit ? 0.4 : 0) + Math.sin(t * 6 + s.seed) * 0.05);

    // Sails fill as she makes way (slack and luffing when crawling); paddles pull faster too
    const way = THREE.MathUtils.clamp(s.speed / (s.def.speed * 2.5), 0, 1);
    for (const sl of s.anim.sails) sl.scale.z = 0.25 + way * 0.95 + Math.sin(t * (2 + way * 3) + s.seed) * (0.12 - way * 0.08);
    s.stroke += dt * (1.6 + way * 5);
    for (const pd of s.anim.paddles) {
      const ph = Math.sin(s.stroke);
      if (pd.axis === 'z') pd.p.rotation.z = ph * pd.amp;
      else { pd.p.rotation.y = ph * pd.amp; pd.p.rotation.x = Math.cos(s.stroke) * (pd.rollAmp || 0); }
    }

    if (s.kind !== 'silent' && s.vanishT === 0 && s.speed > 0.05) {
      const strength = THREE.MathUtils.clamp((s.speed / s.def.speed - 1) / (st.litMult() - 1), 0, 1);
      // One pair of foam flecks per stretch of water travelled, so the V keeps its shape at any speed
      s.wakeAcc += (s.speed * dt) / (0.16 + 0.04 * s.def.size) + dt * 0.6;
      while (s.wakeAcc > 1) {
        s.wakeAcc -= 1;
        const back = -0.45 * s.def.size;
        this.particles.wake(s.pos.x + Math.cos(s.faceH) * back, s.pos.z + Math.sin(s.faceH) * back, s.faceH, strength, s.def.size);
      }
    }
    if (s.funnel && Math.random() < dt * 6 && s.u.dissolve.value < 0.5) {
      this.tmp.copy(s.funnel).applyMatrix4(s.group.matrixWorld);
      this.particles.emit(this.tmp.x, this.tmp.y, this.tmp.z, 0.1, 0.5, 0.05, 2.5, 0.5, 0.12, 0.55, 0.55, 0.6, 0.5);
    }
  }

  place(s, t) {
    const p = s.curve.getPointAt(s.u_);
    const tan = s.curve.getTangentAt(Math.min(0.999, s.u_));
    s.base.copy(p);
    if (s.avoid) s.pos.set(p.x + s.avoid.x, 0, p.z + s.avoid.z); else s.pos.copy(p);
    const h = Math.atan2(tan.z, tan.x);
    s.heading = h;
    s.group.position.set(s.pos.x, Math.sin(t * 1.5 + s.seed) * 0.04, s.pos.z);
    s.group.rotation.set(Math.sin(t * 1.1 + s.seed) * 0.04, -h, Math.sin(t * 1.3 + s.seed) * 0.03);
  }

  startVanish(s, why) {
    if (s.vanishT > 0) return;
    s.vanishT = 0.0001;
    this.events.vanished?.(s, why);
  }

  /** The green light turns a passing ship: a new course, from where she is, into the inlet. */
  lure(s) {
    s.passing = false;
    const fx = Math.cos(s.heading), fz = Math.sin(s.heading);
    const p0 = s.base.clone();
    const pts = [p0, V3(p0.x + fx * 3, p0.z + fz * 3 + 1.5), V3(p0.x * 0.4 + 2, -8), V3(2.0, -3)];
    pts.push(...this.inletPath(inLane(s.def.size), [2, 5, 8, 15, 22, END_Z]));
    s.curve = new THREE.CatmullRomCurve3(this.safeRoute(pts, s.def.size), false, 'centripetal');
    s.length = s.curve.getLength();
    s.u_ = 0;
    this.events.lured?.(s);
  }

  // ----- working boats --------------------------------------------------------
  /** Send a working boat out from the harbour to a free spot for her trade. */
  spawnWorker() {
    const st = this.state;
    const types = Object.entries(VESSELS).filter(([, v]) => v.kind === 'worker' && (v.minHarbour || 0) <= st.levels.harbour).map(([id]) => id);
    if (!types.length) return null;
    // the trade with fewest boats out goes next
    types.sort((a, b) => this.ships.filter((x) => x.type === a).length - this.ships.filter((x) => x.type === b).length || Math.random() - 0.5);
    for (const type of types) {
      const def = VESSELS[type];
      const free = def.spots.filter(([x, z]) => !this.ships.some((o) => o.kind === 'worker' && o.spot && o.spot[0] === x && o.spot[1] === z));
      if (!free.length) continue;
      const spot = free[Math.floor(Math.random() * free.length)];
      const s = this.spawn(type, false, true);
      const pts = this.inletPath(outLane(def.size), [END_Z, 22, 15, 8]);
      // out of the mouth on the east side, the way boats leave, then across to her spot
      pts.push(V3(inletCentreX(2) + 1.6, 1), V3(8 + Math.random() * 2, -7));
      const [sx, sz] = spot;
      if (sx < 4) pts.push(V3((8 + sx) / 2, Math.min(sz, -7) - 3));
      pts.push(V3(sx, sz));
      s.curve = new THREE.CatmullRomCurve3(this.safeRoute(pts, def.size, spot), false, 'centripetal');
      s.length = s.curve.getLength();
      Object.assign(s, { mode: 'toWork', u_: 0, spot, work: 0, workLit: 0, workCalled: false, revealFloor: 0.7 });
      this.place(s, 0);
      return s;
    }
    return null;
  }

  updateWork(s, dt) {
    const def = s.def;
    if (s.mode === 'toWork' && s.u_ >= 0.999) {
      s.mode = 'working';
      for (const m of s.anim.work) m.visible = true;
      this.events.workStart?.(s);
    }
    if (s.mode === 'working') {
      const k = s.lit ? 3 : 1;
      s.work += dt * k; if (s.lit) s.workLit += dt * k;
      if (s.lit && !s.workCalled) { s.workCalled = true; this.events.workLit?.(s); }
      // the diver's air comes up in bubbles; the others make a little stir
      if (Math.random() < dt * (def.job === 'dive' ? 6 : 1.5) * k) this.particles.wisps(s.pos.x + (Math.random() - 0.3) * 1.2, s.pos.z + 0.9 + Math.random() * 0.6, 1, [0.75, 0.85, 0.9]);
      this.workRing(s, s.work / def.work);
      if (s.work >= def.work) this.goHome(s);
    }
    if (s.mode === 'home' && !s.paid && s.pos.z > SAFE_Z) {
      s.paid = true;
      this.events.workHome?.(s, s.work > 0 ? s.workLit / s.work : 0);
    }
    if (s.mode !== 'working' && s.mode !== 'toWork' && s.u_ >= 1) { s.alive = false; if (s.ring) s.ring.visible = false; }
  }

  goHome(s) {
    s.mode = 'home';
    for (const m of s.anim.work) m.visible = false;
    if (s.ring) s.ring.visible = false;
    const p0 = s.base.clone();
    const pts = [p0, V3((p0.x + 2) / 2, Math.min(-4, (p0.z - 3) / 2)), V3(2.0, -3)];
    pts.push(...this.inletPath(inLane(s.def.size), [2, 5, 8, 15, 22, END_Z]));
    s.curve = new THREE.CatmullRomCurve3(this.safeRoute(pts, s.def.size), false, 'centripetal');
    s.length = s.curve.getLength();
    s.u_ = 0; s.everLit = false; s.lit = false; s.litDist = 0; s.totalDist = 0;
  }

  /** A faint ring on the water round a working boat: how far through her work she is. */
  workRing(s, f) {
    if (!s.ring) {
      s.ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.4, 40, 1, 0, 0.01), new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }));
      s.ring.rotation.x = -Math.PI / 2;
      this.scene.add(s.ring);
      s.ringF = -1;
    }
    s.ring.visible = true;
    s.ring.position.set(s.pos.x, 0.06, s.pos.z);
    s.ring.material.opacity = s.lit ? 0.7 : 0.35;
    if (Math.abs(f - s.ringF) > 0.02) {
      s.ringF = f;
      s.ring.geometry.dispose();
      s.ring.geometry = new THREE.RingGeometry(1.25 * s.def.size, 1.4 * s.def.size, 40, 1, Math.PI / 2, -Math.max(0.01, Math.min(1, f)) * Math.PI * 2);
    }
  }

  /** Number of boats currently making slow way unlit (for hints). */
  unlitCount() { return this.ships.filter((s) => s.mode === 'approach' && !s.everLit && s.kind === 'ordinary').length; }
}
