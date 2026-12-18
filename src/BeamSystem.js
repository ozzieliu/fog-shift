/**
 * BeamSystem.js
 * The lamp. Owns the beam heading, which chases the player's aim point with a
 * capped angular speed and acceleration, so it lags and catches up. Renders
 * volumetric cones (soft Fresnel edges, additive), a real SpotLight per beam
 * so boats and water light up, and light motes. The beam as drawn on screen
 * is the hit zone: aiming and hit tests are done in screen space. When the clockwork is fitted and the player leaves the lamp alone, it
 * sweeps by itself and lingers on boats.
 */
import * as THREE from 'three';
import { BEAM, LENS_TIERS, LENS_BEAM_COLORS } from './config.js';

const TAU = Math.PI * 2;

/** Point-in-triangle with an outward slack, triangle t = {L, A, B}. */
function inTriangle(p, t, slack) {
  const edge = (a, b) => {
    const ex = b.x - a.x, ey = b.y - a.y, len = Math.hypot(ex, ey) || 1e-6;
    return ((p.x - a.x) * ey - (p.y - a.y) * ex) / len; // signed distance
  };
  const d1 = edge(t.L, t.A), d2 = edge(t.A, t.B), d3 = edge(t.B, t.L);
  // Orientation can flip with the view; accept either winding
  return (d1 >= -slack && d2 >= -slack && d3 >= -slack) || (d1 <= slack && d2 <= slack && d3 <= slack);
}
export function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

const beamVert = `
  varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vW;
  void main(){
    vUv = uv;
    vW = (modelMatrix * vec4(position, 1.0)).xyz;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = -mv.xyz; vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }`;
const beamFrag = `
  uniform vec3 uColor; uniform float uTime; uniform float uIntensity;
  uniform vec2 uRes; uniform vec2 uLamp; uniform vec4 uRock[2];   // per rock (screen): centre angle, half angle, distance the shadow starts, on
  varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vW;
  // Shadow as seen on screen: angle and distance round the lamp, in aspect-corrected screen units
  float shade(){
    vec2 p = gl_FragCoord.xy / uRes * 2.0 - 1.0; p.x *= uRes.x / uRes.y;
    vec2 d = p - uLamp;
    float ang = atan(d.y, d.x), dist = length(d), k = 1.0;
    for (int i = 0; i < 2; i++) {
      vec4 r = uRock[i];
      if (r.w < 0.5) continue;
      float da = abs(mod(ang - r.x + 3.14159265, 6.2831853) - 3.14159265);
      float side = 1.0 - smoothstep(r.y * 0.85, r.y * 1.1, da);     // inside the rock's width as seen from the lamp
      float behind = smoothstep(r.z - 0.015, r.z + 0.03, dist);       // and past its near face
      k *= 1.0 - 0.95 * side * behind;
    }
    return k;
  }
  void main(){
    float along = vUv.y;                       // 1 at the lamp, 0 at the far end
    float fade = smoothstep(0.0, 0.75, along) * smoothstep(1.0, 0.94, along);
    float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
    float drift = 0.82 + 0.18 * sin(vUv.x * 31.4 + uTime * 0.9 - along * 9.0)
                       * sin(vUv.x * 12.6 - uTime * 0.6 + along * 4.0);
    gl_FragColor = vec4(uColor * uIntensity * fade * edge * drift * shade(), 1.0);
  }`;

export class BeamSystem {
  constructor(scene, state, lampWorld) {
    this.scene = scene;
    this.state = state;
    this.origin = lampWorld.clone();
    this.angle = -Math.PI * 0.3;        // start pointed out to the open sea, right of the point
    this.target = this.angle;
    this.omega = 0;                     // current angular velocity
    this.lastInput = -999;              // time of last player aim
    this.aimPoint = new THREE.Vector3();
    this.hasAim = false;
    this.clock = { dir: 1, holdT: 0, lockId: null };
    this.time = 0;
    this.beams = [];
    this.camera = null;   // set by main.js
    this._v = new THREE.Vector3(); this._w = new THREE.Vector3(); this._w2 = new THREE.Vector3(); this._w3 = new THREE.Vector3();
    this._s0 = {}; this._s1 = {}; this._s2 = {}; this._s3 = {}; this._s4 = {};
    this.build();
  }

  build() {
    this.pivot = new THREE.Group();
    this.pivot.position.copy(this.origin);
    this.scene.add(this.pivot);

    for (let i = 0; i < 3; i++) {
      const length = 1, radius = 1;
      const geo = new THREE.ConeGeometry(radius, length, 40, 1, true);
      geo.translate(0, -length / 2, 0);  // tip at origin
      geo.rotateZ(Math.PI / 2);          // open toward +X
      const mat = new THREE.ShaderMaterial({
        vertexShader: beamVert, fragmentShader: beamFrag,
        uniforms: { uColor: { value: new THREE.Color() }, uTime: { value: 0 }, uIntensity: { value: 0.5 }, uRes: { value: new THREE.Vector2(1, 1) }, uLamp: { value: new THREE.Vector2() }, uRock: { value: [new THREE.Vector4(), new THREE.Vector4()] } },
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const holder = new THREE.Group();           // yaw offset for the lens split
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      holder.add(mesh);
      this.pivot.add(holder);

      const spot = new THREE.SpotLight(0xffffff, 0, 60, 0.2, 0.65, 1.0);
      spot.position.copy(this.origin);
      this.scene.add(spot); this.scene.add(spot.target);

      if (i === 0) {
        // The rocks throw a real shadow: invisible stand-ins on layer 1, seen only by this light's shadow camera
        spot.castShadow = true;
        spot.shadow.mapSize.set(512, 512);
        spot.shadow.bias = -0.002;
        spot.shadow.camera.near = 1; spot.shadow.camera.far = 80;
        spot.shadow.camera.layers.set(1);
      }
      this.beams.push({ holder, mesh, mat, spot, offset: 0, colorId: 'amber', active: false, f: 1 });
    }
    this.rockProxies = [];

    // Light motes drifting in the main beam
    const N = 110;
    const g = new THREE.BufferGeometry();
    this.motePos = new Float32Array(N * 3);
    this.moteSeed = new Float32Array(N);
    for (let i = 0; i < N; i++) this.moteSeed[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(this.motePos, 3));
    this.moteMat = new THREE.PointsMaterial({ color: 0xffe0a0, size: 0.13, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
    this.motes = new THREE.Points(g, this.moteMat);
    this.motes.frustumCulled = false;
    this.pivot.add(this.motes);

    this.geo = [];   // per-beam screen-space triangles, refreshed each frame
    this.blockers = []; // rocks that stop the light: { x, z, r } in world units
    this.syncLens();
  }

  /** Apply lens tier + wick + long glass to the beams. */
  syncLens() {
    const s = this.state;
    // One glass at a time: a single beam in the colour of the glass fitted
    const tier = s.lensTier;
    const offsets = [0];
    const colors = [LENS_TIERS[tier].id];
    const reach = s.reach();
    const hw = s.halfWidth();
    // The cone is tilted down so it meets the water near the end of its reach
    const drop = this.origin.y;
    const tilt = Math.atan2(drop, reach * 0.9);
    const length = Math.hypot(reach, drop) * 1.05;
    const radius = Math.tan(hw * 1.15) * length;
    this.beams.forEach((b, i) => {
      b.active = i < offsets.length;
      b.holder.visible = b.active;
      if (!b.active) { b.spot.intensity = 0; return; }
      b.offset = offsets[i];
      b.colorId = colors[i];
      const col = LENS_TIERS.find((t) => t.id === colors[i]).color;
      b.mat.uniforms.uColor.value.setHex(col);
      b.mat.uniforms.uIntensity.value = (offsets.length > 1 ? 0.42 : 0.55) * s.brightness();
      b.mesh.scale.set(length, radius, radius);
      b.mesh.rotation.z = -tilt;
      b.holder.rotation.y = -b.offset;
      b.spot.color.setHex(col);
      b.spot.angle = hw * 1.25;
      b.spot.distance = reach * 1.6;
      b.spot.intensity = (offsets.length > 1 ? 40 : 55) * s.brightness();
    });
    this.reachNow = reach;
    this.coneTilt = tilt; this.coneLen = length; this.coneRadius = radius;
    const first = LENS_TIERS.find((t) => t.id === colors[0]);
    this.moteMat.color.setHex(tier === 0 ? 0xffe0a0 : 0xd8f4ff);
    this.lampColor = first.color;
  }

  /** Rocks that block the light, as seen from the lamp: centre angle, half angle, near-face distance. */
  setBlockers(rocks) {
    this.blockers = rocks.map((k) => {
      const dx = k.x - this.origin.x, dz = k.z - this.origin.z, d = Math.hypot(dx, dz);
      return { ...k, ang: Math.atan2(dz, dx), half: Math.asin(Math.min(1, k.r / d)), near: d - k.r * 0.7, d };
    });
    for (const p of this.rockProxies) this.scene.remove(p);
    this.rockProxies = this.blockers.map((k) => {
      // tall enough that the shadow runs on past the end of the beam
      const m = new THREE.Mesh(new THREE.CylinderGeometry(k.r * 0.95, k.r * 0.95, 16, 12), new THREE.MeshBasicMaterial());
      m.position.set(k.x, 7.5, k.z); m.castShadow = true; m.layers.set(1);
      this.scene.add(m);
      return m;
    });
  }

  /**
   * Each rock's shadow as the player sees it: from the lamp on screen, the
   * angle the rock covers and how far out its near face is (aspect-corrected
   * screen units, same as the hit test). The beam is drawn dark there and
   * nothing there counts as lit.
   */
  screenShadows() {
    const L = this.toScreen(this.origin, this.shLamp || (this.shLamp = {}));
    return (this._sh = this.blockers.map((k, i) => {
      const o = (this._shc ||= [])[i] || (this._shc[i] = { c: {}, e: {} });
      const C = this.toScreen(this._w3.set(k.x, 0.5, k.z), o.c);
      const cx = C.x, cy = C.y;
      const ang = Math.atan2(cy - L.y, cx - L.x), dC = Math.hypot(cx - L.x, cy - L.y);
      // widest edge of the rock as seen from the lamp
      const px = -Math.sin(k.ang) * k.r, pz = Math.cos(k.ang) * k.r;
      let half = 0, rs = 0;
      for (const sgn of [-1, 1]) {
        const E = this.toScreen(this._w3.set(k.x + px * sgn, 0.5, k.z + pz * sgn), o.e);
        half = Math.max(half, Math.abs(angleDiff(ang, Math.atan2(E.y - L.y, E.x - L.x))));
        rs = Math.max(rs, Math.hypot(E.x - cx, E.y - cy));
      }
      return { ang, half, near: dC - rs * 0.6 };
    }));
  }

  /** Is a boat at (x,z) in a rock's shadow (screen test, matching what is drawn)? */
  inShadow(x, z, r = 0) {
    if (!this.blockers.length || !this.camera) return false;
    const sh = this._sh || this.screenShadows(), L = this.shLamp;
    const P = this.toScreen(this._w3.set(x, 0.35, z), this._s0);
    const dx = P.x - L.x, dy = P.y - L.y, dist = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    for (const k of sh) {
      if (dist < k.near + 0.01) continue;
      if (Math.abs(angleDiff(ang, k.ang)) < k.half * 0.85) return true;
    }
    return false;
  }

  // ----- screen-space helpers --------------------------------------------------
  /** Project a world point to aspect-corrected screen units (x right, y up). */
  toScreen(v, out = { x: 0, y: 0, ok: true }) {
    const cam = this.camera;
    this._v.copy(v).project(cam);
    out.x = this._v.x * cam.aspect; out.y = this._v.y; out.ok = this._v.z < 1;
    return out;
  }

  /** World point along the cone's axis at fraction f of its length, for heading a. */
  axisPoint(a, f, out) {
    const ct = Math.cos(this.coneTilt), st = Math.sin(this.coneTilt), L = this.coneLen * f;
    return out.set(this.origin.x + Math.cos(a) * ct * L, this.origin.y - st * L, this.origin.z + Math.sin(a) * ct * L);
  }

  /** Screen triangle (lamp, far-left, far-right) of the cone at heading a. */
  coneTriangle(a, out, f = 1) {
    const L = this.toScreen(this.origin, out.L);
    this.axisPoint(a, f, this._w);
    const rx = -Math.sin(a) * this.coneRadius * f, rz = Math.cos(a) * this.coneRadius * f;
    this._w2.set(this._w.x + rx, this._w.y, this._w.z + rz);
    this.toScreen(this._w2, out.A);
    this._w2.set(this._w.x - rx, this._w.y, this._w.z - rz);
    this.toScreen(this._w2, out.B);
    // Also the projected side-to-side spread at the far end (the cone's visible width)
    this.toScreen(this._w, out.E);
    return out;
  }

  /** The heading whose beam, on screen, points from the lamp toward screen point (sx, sy). */
  headingForScreen(sx, sy) {
    const L = this.toScreen(this.origin, this._s0);
    const want = Math.atan2(sy - L.y, sx - L.x);
    let best = this.angle, bestErr = Infinity;
    const test = (a) => {
      const M = this.toScreen(this.axisPoint(a, 0.6, this._w), this._s1);
      const err = Math.abs(angleDiff(Math.atan2(M.y - L.y, M.x - L.x), want));
      if (err < bestErr) { bestErr = err; best = a; }
    };
    for (let i = 0; i < 120; i++) test((i / 120) * TAU - Math.PI);
    const coarse = best;
    for (let i = -10; i <= 10; i++) test(coarse + (i / 10) * (TAU / 120));
    return best;
  }

  /** Player aimed at a screen point (aspect-corrected units). */
  aimAtScreen(sx, sy, t) {
    this.target = this.headingForScreen(sx, sy);
    this.hasAim = true;
    this.lastInput = t;
    this.clock.lockId = null;
  }

  /** Aim at a world point (used by tests and the clockwork). */
  aimAt(point, t) {
    const p = this.toScreen(point, this._s2);
    this.aimAtScreen(p.x, p.y, t);
  }

  get playerControlling() { return this.time - this.lastInput < BEAM.idleTakeoverDelay; }
  get clockworkActive() {
    return this.state.clockRunning && !this.playerControlling;
  }

  /** Angles of each active beam (heading + lens offset). */
  beamAngles() {
    return this.beams.filter((b) => b.active).map((b) => ({ angle: this.angle + b.offset, colorId: b.colorId }));
  }

  /**
   * Which beams light a boat at (x,z)? The test is done on screen against the
   * beam exactly as drawn: the boat's on-screen position must fall inside the
   * cone's projected triangle (with a little slack for the boat's size).
   * Returns the colour ids lighting it, or null.
   */
  hits(x, z, r = 0.8, onRock = false) {
    this._w3.set(x, 0.35, z);
    const P = this.toScreen(this._w3, this._s3);
    if (!P.ok) return null;
    // slack: the boat's radius in screen units at its distance
    this._w3.set(x + r, 0.35, z);
    const P2 = this.toScreen(this._w3, this._s4);
    const slack = Math.hypot(P2.x - P.x, P2.y - P.y) * 0.8 + 0.006;
    if (!onRock && this.inShadow(x, z, r)) return null;  // the rock's own face is lit; only what's behind it is dark
    let out = null;
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      if (!b.active || !this.geo[i]) continue;
      if (inTriangle(P, this.geo[i], slack)) (out ||= []).push(b.colorId);
    }
    return out;
  }

  screenOf(p) { this._w3.set(p.x, 0.35, p.z); const s = this.toScreen(this._w3, this._s2); return [s.x, s.y]; }

  /** Clockwork: sweep, and linger on the nearest unlit boat. */
  /**
   * The clockwork: a slow, steady sweep across the seaward arc, the way a
   * weight-driven light turns. When the beam falls on a boat that needs it, the
   * machine lingers there a moment (longer with heavier weights), then goes on.
   */
  updateClockwork(dt, ships) {
    const s = this.state, c = this.clock;
    const speed = s.clockSweepSpeed();
    c.held ||= new Set();
    if (c.holdT > 0) {
      c.holdT -= dt;
      this.target = this.angle;            // ease to a stop and linger
      return;
    }
    for (const sh of ships) {
      if (sh.lit && sh.wantsLight && !c.held.has(sh.id)) {
        c.held.add(sh.id);
        if (c.held.size > 64) c.held.clear();
        c.holdT = s.clockHold();
        this.target = this.angle;
        return;
      }
    }
    // Sweep back and forth across the seaward arc (north = -Z = angle -PI/2)
    const centre = -Math.PI / 2 + 0.35, span = 1.25;
    this.target = this.angle + c.dir * Math.max(speed * 1.5, 0.3);
    const off = angleDiff(centre, this.angle);
    if (off > span) c.dir = -1; else if (off < -span) c.dir = 1;
  }

  update(dt, t, ships, audio) {
    this.time = t;
    if (this.clockworkActive) this.updateClockwork(dt, ships);

    // Chase the target with capped speed and acceleration. This is the lag.
    const s = this.state;
    const maxW = this.clockworkActive ? Math.min(s.turnSpeed(), s.clockSweepSpeed()) : s.turnSpeed();
    const acc = s.turnAccel();
    const diff = angleDiff(this.angle, this.target);
    // Velocity we'd like: slow down as we arrive (critically damped feel)
    const desired = Math.sign(diff) * Math.min(maxW, Math.sqrt(2 * acc * Math.abs(diff)) * 0.9);
    const dv = THREE.MathUtils.clamp(desired - this.omega, -acc * dt, acc * dt);
    this.omega += dv;
    this.angle += this.omega * dt;
    audio?.setTurning(Math.abs(this.omega) / Math.max(0.01, maxW) * (this.playerControlling ? 1 : 0.4));

    // Orient the cone group + spotlights
    this.pivot.rotation.y = -this.angle;
    const reach = this.reachNow;
    for (const b of this.beams) {
      b.mat.uniforms.uTime.value = t;
      if (!b.active) continue;
      const a = this.angle + b.offset;
      // A rock in the way throws a shadow down the beam (drawn in the shader, cast by the spotlight)
      b.f = 1;
      const R = b.mat.uniforms.uRock.value, sh = this.screenShadows();
      for (let k = 0; k < 2; k++) { const r = sh[k]; if (r) R[k].set(r.ang, r.half, r.near, 1); else R[k].set(0, 0, 0, 0); }
      b.mat.uniforms.uLamp.value.set(this.shLamp.x, this.shLamp.y);
      if (this.renderer) this.renderer.getDrawingBufferSize(b.mat.uniforms.uRes.value);
      b.mesh.scale.set(this.coneLen * b.f, this.coneRadius * b.f, this.coneRadius * b.f);
      b.spot.distance = reach * 1.6 * b.f;
      b.spot.target.position.set(this.origin.x + Math.cos(a) * reach * 0.8 * b.f, 0, this.origin.z + Math.sin(a) * reach * 0.8 * b.f);
    }

    // Motes drift outward along the main beam
    for (let i = 0; i < this.moteSeed.length; i++) {
      const sd = this.moteSeed[i];
      const along = ((sd * 7.31 + t * 0.03 * (0.5 + sd)) % 1) * reach * this.beams[0].f;
      const spread = Math.tan(s.halfWidth()) * along;
      this.motePos[i * 3] = along;
      this.motePos[i * 3 + 1] = -along * (this.origin.y / reach) * 0.85 + Math.sin(sd * 40 + t * 0.7) * spread * 0.5;
      this.motePos[i * 3 + 2] = Math.cos(sd * 57 + t * 0.5) * spread * 0.8;
      if (this.blockers.length) {
        const wa = this.angle + Math.atan2(this.motePos[i * 3 + 2], along);
        const wd = Math.hypot(along, this.motePos[i * 3 + 2]);
        if (this.inShadow(this.origin.x + Math.cos(wa) * wd, this.origin.z + Math.sin(wa) * wd)) this.motePos[i * 3 + 1] = -50;
      }
    }
    this.motes.geometry.attributes.position.needsUpdate = true;

    // Screen triangles for hit tests this frame
    for (let i = 0; i < this.beams.length; i++) {
      const b = this.beams[i];
      if (!b.active) continue;
      const g = this.geo[i] || (this.geo[i] = { L: {}, A: {}, B: {}, E: {} });
      this.coneTriangle(this.angle + b.offset, g, b.f);
    }
  }
}
