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
import { VESSELS, WORLD } from './config.js';
import { landField, inletCentreX } from './DioramaBuilder.js';

const V3 = (x, z) => new THREE.Vector3(x, 0, z);
// Lanes: incoming boats spread side by side on the open water. In the inlet,
// incoming boats keep to the west half and outgoing boats to the east half.
const LANES = [-1.6, -0.8, 0, 0.8, 1.6];
const IN_LANE = -0.9, OUT_LANE = 0.9;
const SAFE_Z = 9;          // past this line a boat is in safe (paid)
const CLEAR_Z = -24;       // an outgoing boat past this line is clear of the point (paid)
const END_Z = 30;          // the inlet runs off screen; boats are removed here
// Toy scale: small boats read larger than life so they can be aimed at on a phone
const BOAT_SCALE = { raft: 1.6, canoe: 1.6, punt: 1.55, redpunt: 1.55, skiff: 1.35, sailboat: 1.25, schooner: 1.0, stillwake: 1.0, packet: 1.0 };

// ---------------------------------------------------------------------------
// Reveal material: standard PBR + uniforms injected into the fog + colour code
// ---------------------------------------------------------------------------
function revealMat(color, u, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.82, flatShading: true, ...opts });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uReveal = u.reveal;
    shader.uniforms.uDissolve = u.dissolve;
    shader.uniforms.uGhost = u.ghost;
    shader.fragmentShader = 'uniform float uReveal;\nuniform float uDissolve;\nuniform float uGhost;\n' + shader.fragmentShader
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
        #endif
        // A ghost hull has a cold rim
        if (uGhost > 0.0) {
          float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
          gl_FragColor.rgb += vec3(0.45, 0.95, 0.8) * pow(rim, 2.0) * uGhost * uReveal;
        }`);
  };
  m.customProgramCacheKey = () => 'reveal-v1';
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
  const mast = (x, h, mat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, h, 5), mat); m.position.set(x, h / 2 + 0.1, 0); g.add(m); };
  const sail = (x, h, w, mat, y0 = 0.35) => {
    const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(-w, 0); s.lineTo(0, h); s.lineTo(0, 0);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat); m.position.set(x, y0, 0.01); g.add(m);
    return m;
  };
  const wood = revealMat(0x6b4a2f, u);
  const darkWood = revealMat(0x4a3524, u);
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
      const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), revealMat(0xc9b48a, u));
      hull.scale.set(0.85, 0.16, 0.2); hull.position.y = 0.04; g.add(hull);
      figure(-0.25, 0, 0.9);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.6, 0.04), darkWood); pad.position.set(-0.2, 0.25, 0.18); pad.rotation.x = 0.7; g.add(pad);
      lanternPos.set(0.5, 0.35, 0);
      break;
    }
    case 'punt':
    case 'redpunt': {
      const col = type === 'redpunt' ? 0x8c2a1e : 0x51626b;
      const hull = new THREE.Mesh(hullGeo(1.35, 0.26, 0.58, 0.3, 0.85), revealMat(col, u));
      hull.position.y = 0.06; g.add(hull);
      const thwart = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.5), wood); thwart.position.set(0, 0.2, 0); g.add(thwart);
      if (type === 'punt') { figure(-0.1, 0); figure(0.35, 0, 0.9); }
      const oar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.04), darkWood); oar.position.set(-0.1, 0.2, 0.42); oar.rotation.y = 0.3; g.add(oar);
      lanternPos.set(-0.55, 0.45, 0);
      break;
    }
    case 'skiff': {
      const hull = new THREE.Mesh(hullGeo(1.9, 0.36, 0.75), revealMat(0x3f5a4a, u)); hull.position.y = 0.1; g.add(hull);
      mast(0.25, 1.3, darkWood);
      sail(0.24, 1.0, 0.75, revealMat(0xb49a74, u, { side: THREE.DoubleSide }));
      figure(-0.5, 0.12); figure(-0.15, -0.15); figure(0.55, 0.1, 0.9);
      lanternPos.set(-0.85, 0.65, 0);
      break;
    }
    case 'sailboat': {
      const hull = new THREE.Mesh(hullGeo(2.3, 0.4, 0.8), revealMat(0x7d3326, u)); hull.position.y = 0.12; g.add(hull);
      const sailMat = revealMat(0xa8794a, u, { side: THREE.DoubleSide });
      mast(0.45, 1.7, darkWood); mast(-0.45, 1.4, darkWood);
      sail(0.44, 1.35, 0.8, sailMat); sail(-0.46, 1.1, 0.7, sailMat);
      figure(-0.85, 0.1); figure(0.0, -0.15);
      lanternPos.set(-1.05, 0.7, 0);
      break;
    }
    case 'schooner':
    case 'stillwake': {
      const ghost = type === 'stillwake';
      const opts = ghost ? { transparent: true, opacity: 0.55, depthWrite: false, emissive: 0x3fbf9a, emissiveIntensity: 0.6 } : {};
      const hull = new THREE.Mesh(hullGeo(3.4, 0.55, 1.0), revealMat(ghost ? 0x2c4b47 : 0x26313a, u, opts));
      hull.position.y = 0.16; g.add(hull);
      const sailMat = revealMat(ghost ? 0x9fd6c5 : 0xcfc6b2, u, { side: THREE.DoubleSide, ...opts });
      const spar = ghost ? revealMat(0x3c5a55, u, opts) : darkWood;
      mast(0.6, 2.6, spar); mast(-0.7, 2.9, spar);
      sail(0.58, 2.1, 1.1, sailMat, 0.5); sail(-0.72, 2.4, 1.25, sailMat, 0.5);
      // jib on the bowsprit
      const bs = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 4), spar); bs.rotation.z = Math.PI / 2 - 0.15; bs.position.set(1.85, 0.5, 0); g.add(bs);
      const jib = new THREE.Shape(); jib.moveTo(0, 0); jib.lineTo(1.6, 0); jib.lineTo(0, 1.9);
      const jm = new THREE.Mesh(new THREE.ShapeGeometry(jib), sailMat); jm.position.set(0.65, 0.5, 0); g.add(jm);
      if (!ghost) {
        for (let i = 0; i < 3; i++) { const d = new THREE.Mesh(hullGeo(0.7, 0.12, 0.28), revealMat(0xb49a74, u)); d.position.set(-0.1 + i * 0.12, 0.5 + i * 0.07, 0); g.add(d); }
        figure(-1.3, 0.2); figure(-0.2, -0.3); figure(1.1, 0.15);
      }
      lanternPos.set(-1.55, 0.9, 0);
      break;
    }
    case 'packet': {
      const hull = new THREE.Mesh(hullGeo(3.6, 0.6, 1.05, 0.15, 0.8), revealMat(0x1d1f22, u)); hull.position.y = 0.18; g.add(hull);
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
    default: break;
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  const sc = BOAT_SCALE[type] ?? 1.3;
  const outer = new THREE.Group();
  g.scale.setScalar(sc);
  outer.add(g);
  return { group: outer, lanternPos: lanternPos.multiplyScalar(sc), funnel: funnel && funnel.multiplyScalar(sc) };
}

// ---------------------------------------------------------------------------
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
      s = { type, u, group: m.group, glow, funnel: m.funnel, lanternPos: m.lanternPos };
      this.scene.add(s.group);
    }
    s.group.visible = true;
    s.u.reveal.value = 0; s.u.dissolve.value = 0;
    return s;
  }

  release(s) {
    s.group.visible = false;
    (this.pools[s.type] ||= []).push(s);
  }

  pickType() {
    const st = this.state;
    if (st.phase >= 2 && Math.random() < st.silentChance()) return 'stillwake';
    if (st.totals.boats >= 8 && Math.random() < st.tokenChance() && !this.ships.some((s) => s.type === 'redpunt')) return 'redpunt';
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
  safeRoute(pts) {
    const grad = (x, z) => {
      const e = 0.5;
      return [landField(x + e, z) - landField(x - e, z), landField(x, z + e) - landField(x, z - e)];
    };
    for (let iter = 0; iter < 12; iter++) {
      const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      let worst = null, worstF = -Infinity, worstU = 0;
      for (let i = 0; i <= 80; i++) {
        const u = i / 80;
        const p = c.getPointAt(u);
        const clear = p.z > 3 ? 1.3 : 2.2;    // the inlet is narrow; the open sea is not
        const f = landField(p.x, p.z) + clear;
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
    if (outbound === null) outbound = type !== 'redpunt' && type !== 'stillwake' && st.totals.boats >= 3 && Math.random() < 0.35;
    const def = VESSELS[type];
    const s = this.acquire(type);
    let pts, x0 = 0, lane = 0;
    if (!outbound) {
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
      if (x0 < -2) pts.push(V3(x0 * 0.55 - 2 + lane, -24), V3(-0.5 + lane * 0.6, -14.5), V3(2.0 + lane * 0.6, -4));
      else pts.push(V3(x0 * 0.6 + lane, -24), V3(x0 * 0.3 + 3 + lane * 0.6, -10));
      pts.push(...this.inletPath(IN_LANE, [2, 8, 15, 22, END_Z]));
    } else {
      // Leaving: out of the inlet in the east lane, then out to sea past the point
      x0 = 4 + Math.random() * 20;
      pts = this.inletPath(OUT_LANE, [END_Z, 22, 15, 8]);
      pts.push(V3(inletCentreX(2) + 1.6, 1), V3(8 + Math.random() * 3, -8), V3(x0, -22), V3(x0, -46));
    }
    pts = this.safeRoute(pts);
    Object.assign(s, {
      id: NEXT_ID++, def, kind: def.kind, alive: true,
      mode: outbound ? 'leaving' : 'approach', curve: new THREE.CatmullRomCurve3(pts, false, 'centripetal'),
      u_: 0, speed: def.speed * 0.6, pos: pts[0].clone(), heading: 0,
      lit: false, litTime: 0, litDist: 0, totalDist: 0, everLit: false, paid: false,
      revealFloor: outbound ? 0.7 : 0.18, timer: 0, vanishT: 0, wakeAcc: 0, amberNoted: false,
      seed: Math.random() * 10, startX: x0, lane,
      base: pts[0].clone(), avoid: new THREE.Vector3(), push: new THREE.Vector3(), brake: false,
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
      if (this.ships.length < st.maxBoats()) this.spawn(undefined, st.totals.boats + this.ships.length < 2);
      this.spawnT = st.spawnInterval() * (0.7 + Math.random() * 0.6);
    }
    this.separate();
    for (const s of this.ships) this.updateShip(s, dt, t);
    for (let i = this.ships.length - 1; i >= 0; i--) {
      if (!this.ships[i].alive) { this.release(this.ships[i]); this.ships.splice(i, 1); }
    }
  }

  /**
   * Collision avoidance: boats closer than their combined size drift apart
   * sideways (slowly), and a boat coming up behind another eases off.
   */
  separate() {
    const list = this.ships;
    for (const s of list) { s.push.set(0, 0, 0); s.brake = false; }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive || a.vanishT > 0) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.alive || b.vanishT > 0) continue;
        const dx = b.base.x - a.base.x, dz = b.base.z - a.base.z;
        const d = Math.hypot(dx, dz) || 0.001;
        const minD = 1.1 * (a.def.size + b.def.size) + 0.4;
        if (d < minD) {
          const k = (minD - d) / minD;
          const nx = dx / d, nz = dz / d;
          a.push.x -= nx * k; a.push.z -= nz * k;
          b.push.x += nx * k; b.push.z += nz * k;
        }
        if (d < minD * 1.8) {
          if (Math.cos(a.heading) * dx + Math.sin(a.heading) * dz > d * 0.6) a.brake = true;
          if (-(Math.cos(b.heading) * dx + Math.sin(b.heading) * dz) > d * 0.6) b.brake = true;
        }
      }
    }
    // Keep off the rocks: land pushes boats back toward open water
    for (const s of list) {
      const f = landField(s.pos.x, s.pos.z);
      if (f > -1.0) {
        const e = 0.5;
        const gx = landField(s.pos.x + e, s.pos.z) - landField(s.pos.x - e, s.pos.z);
        const gz = landField(s.pos.x, s.pos.z + e) - landField(s.pos.x, s.pos.z - e);
        const gl = Math.hypot(gx, gz) || 1;
        const k = Math.min(1.5, (f + 1.0) * 1.5);
        s.push.x -= (gx / gl) * k; s.push.z -= (gz / gl) * k;
      }
    }
  }

  updateShip(s, dt, t) {
    const st = this.state;
    const hits = !s.paid && s.vanishT === 0 ? this.beam.hits(s.pos.x, s.pos.z, 0.5 * s.def.size) : null;

    // --- strange visitors react to light differently
    let effectiveLit = !!hits;
    if (s.kind === 'silent' && hits) {
      const shows = hits.some((c) => c !== 'amber');
      if (!shows) {
        effectiveLit = false;
        if (!s.amberNoted) { s.amberNoted = true; this.events.silentAmber?.(s); }
      }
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
    let want = s.lit ? base * st.litMult() : base * st.wx.unlit;
    if (s.paid) want = base * 2;
    if (s.vanishT > 0) want *= 0.3;
    if (s.brake) want *= 0.5;
    s.speed += (want - s.speed) * Math.min(1, dt * (want > s.speed ? 2.2 : 1.5));

    // --- movement along the curve
    const step = s.speed * dt;
    s.u_ = Math.min(1, s.u_ + step / s.length);
    if (!s.paid) { s.totalDist += step; if (s.lit) s.litDist += step; }
    this.place(s, t);
    if (s.u_ >= 1) s.alive = false;

    // --- sideways nudge: never faster than a fraction of the boat's own speed
    const cap = 1.8 * s.def.size;
    const wx = s.push.x * cap * 1.2 - s.avoid.x * 0.3, wz = s.push.z * cap * 1.2 - s.avoid.z * 0.3;
    const wl = Math.hypot(wx, wz);
    const maxStep = 0.35 * Math.max(s.speed, 0.25) * dt;
    if (wl > 1e-5) { const k = Math.min(1, maxStep / wl); s.avoid.x += wx * k; s.avoid.z += wz * k; }
    const al = s.avoid.length();
    if (al > cap) s.avoid.multiplyScalar(cap / al);
    s.pos.set(s.base.x + s.avoid.x, 0, s.base.z + s.avoid.z);
    s.group.position.x = s.pos.x; s.group.position.z = s.pos.z;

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
    if (s.mode === 'leaving' && !s.paid && s.pos.z < CLEAR_Z) {
      s.paid = true;
      this.events.departed?.(s, litShare());
    }
    if (s.mode === 'leaving' && s.pos.z < -28) {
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

    if (s.kind !== 'silent' && s.vanishT === 0 && s.speed > 0.05) {
      const strength = THREE.MathUtils.clamp((s.speed / s.def.speed - 1) / (st.litMult() - 1), 0, 1);
      s.wakeAcc += dt * (5 + strength * 26) * s.def.size;
      while (s.wakeAcc > 1) {
        s.wakeAcc -= 1;
        const back = -0.5 * s.def.size;
        this.particles.wake(s.pos.x + Math.cos(s.heading) * back, s.pos.z + Math.sin(s.heading) * back, s.heading, strength);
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

  /** Number of boats currently making slow way unlit (for hints). */
  unlitCount() { return this.ships.filter((s) => s.mode === 'approach' && !s.everLit && s.kind === 'ordinary').length; }
}
