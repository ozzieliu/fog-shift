/**
 * DioramaBuilder.js
 * Builds the world: dusk sky, haar fog, animated sea, the mainland with the
 * peninsula (Haar Head) and the cove (Haar Harbour), the lighthouse, and the
 * town buildings that appear as the harbour grows.
 *
 * Layout: the camera looks north (-Z) from above the mainland. The mainland
 * fills the bottom of the screen, Haar Head runs out to sea on the right, the
 * cove opens on the left, and the open sea fades into fog at the top.
 */
import * as THREE from 'three';
import { WORLD } from './config.js';

// ---------------------------------------------------------------------------
// Land shape: a signed "distance inland" field, then a height profile.
// ---------------------------------------------------------------------------
// The land is authored in a "raw" frame and mirrored on X into the world, so
// Haar Head sits on the left and the cove + town on the right (right-thumb play).
const MIRROR = -1;
const PEN_A = new THREE.Vector2(3.2, 7.0);              // raw: where Haar Head meets the mainland
const PEN_B = new THREE.Vector2(MIRROR * WORLD.lighthouse.x, WORLD.lighthouse.z); // raw: the point

function coastZ(x) {
  // Wavy mainland shore, carved back by the cove around x = -5
  return 4.2 + 1.1 * Math.sin(x * 0.33) + 0.7 * Math.sin(x * 0.91 + 1.3)
    + 4.0 * Math.exp(-((x + 3.6) ** 2) / (2 * 3.4 ** 2));
}

/** Raw-frame centreline of the inlet that runs inland (south, +z) off the screen. */
export const INLET = { x0: -3.6, halfW: 2.95, mouthZ: 3.0 };
function inletX(z) { return INLET.x0 + 0.9 * Math.sin((z - INLET.mouthZ) * 0.12); }
/** World-frame centreline x of the inlet at depth z. */
export function inletCentreX(z) { return MIRROR * inletX(z); }

// Rock islets off the coast (raw frame): [x, z, radius]. Part of the land field,
// so boat routing steers round them like any other shore.
const ISLETS = [[-10.2, -13.5, 1.3], [16, -16, 1.2]];
/** The same rocks in world units, for the beam: the light stops at them. */
export const BEAM_ROCKS = ISLETS.map(([x, z, r]) => ({ x: MIRROR * x, z, r: r * 0.95 }));

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Where a raw point sits along Haar Head: t (0 neck .. 1 point), d from the axis, side (-1 = east). */
function penCoords(x, z) {
  const abx = PEN_B.x - PEN_A.x, abz = PEN_B.y - PEN_A.y, L2 = abx * abx + abz * abz;
  const t = Math.max(0, Math.min(1, ((x - PEN_A.x) * abx + (z - PEN_A.y) * abz) / L2));
  const px = PEN_A.x + abx * t, pz = PEN_A.y + abz * t;
  const side = Math.sign(abx * (z - PEN_A.y) - abz * (x - PEN_A.x)) || 1;
  return { t, d: Math.hypot(x - px, z - pz), side };
}
/** 0..1: the sand beach on the mainland's east coast, right of the harbour mouth (raw frame). */
const BEACH = { x0: -20, x1: -6.5 };   // raw x range (world x 6.5 .. 20)
function beachMask(x, z) {
  const band = THREE.MathUtils.smoothstep(x, BEACH.x0, BEACH.x0 + 3) * (1 - THREE.MathUtils.smoothstep(x, BEACH.x1 - 3, BEACH.x1));
  if (band <= 0) return 0;
  const dz = z - coastZ(x);
  return band * THREE.MathUtils.smoothstep(dz, -3.0, -1.5) * (1 - THREE.MathUtils.smoothstep(dz, 2.2, 4.2));
}

/** Peninsula: distance-from-axis field, positive inside. Ragged rocky edges, one beach. */
function peninsulaField(x, z) {
  const { t, d } = penCoords(x, z);
  // Narrow neck in the middle, a rounded head at the point
  const width = 2.3 - 0.9 * Math.sin(t * Math.PI) + 0.9 * Math.max(0, t - 0.75) * 4;
  // Two octaves of noise give coves, knuckles and spurs
  const rough = (vnoise(x * 1.3, z * 1.3) - 0.5) * 1.05 + (vnoise(x * 2.5 + 11, z * 2.5) - 0.5) * 0.55;
  return width - d + rough;
}

/** Positive = metres inland from the waterline (world coordinates). */
export function landField(x, z) { return landFieldRaw(MIRROR * x, z); }
function landFieldRaw(x, z) {
  const bch = beachMask(x, z);
  let main = z - coastZ(x) + (vnoise(x * 0.8, z * 0.8) - 0.5) * 1.2 * (1 - bch * 0.8) + bch * 0.6;
  // Carve the inlet: a channel that widens into a mouth at the coast
  if (z > INLET.mouthZ - 4) {
    const widen = Math.max(0, INLET.mouthZ + 2 - z) * 0.6;
    const ch = INLET.halfW + widen - Math.abs(x - inletX(z));
    main = Math.min(main, -ch);
  }
  let f = Math.max(main, peninsulaField(x, z));
  for (const [ix, iz, ir] of ISLETS) f = Math.max(f, ir - Math.hypot(x - ix, z - iz) + (vnoise(x * 2, z * 2) - 0.5) * 0.4);
  return f;
}

/** Terrain height at a world point (sea level 0). */
export function heightAt(x, z) { return heightRaw(MIRROR * x, z); }
function heightRaw(x, z) {
  const s = landFieldRaw(x, z);
  // Under water: the bed drops away steeply from the shore so the swell never bares it
  if (s < 0) return Math.max(-3.5, s * 1.3 - 0.9 * THREE.MathUtils.smoothstep(-s, 0, 0.5));
  // Cliffs on the open coast, low banks along the inlet where the town is
  const cove = Math.exp(-((x - inletX(z)) ** 2) / 40) * THREE.MathUtils.smoothstep(z, 0, 6);
  const cliff = 2.2 * (1 - 0.6 * cove);
  let h = cliff * THREE.MathUtils.smoothstep(s, 0, 0.9 + cove * 3);
  // Rolling hills further inland on the mainland
  const inland = Math.max(0, z - 13);
  h += Math.min(inland * 0.16, 2.6) + vnoise(x * 0.25, z * 0.25) * Math.min(inland, 14) * 0.12;
  h += (vnoise(x * 0.9, z * 0.9) - 0.5) * 0.35 * Math.min(1, s);
  // Raise the point a little for the tower
  const tip = Math.exp(-((x - PEN_B.x) ** 2 + (z - PEN_B.y) ** 2) / 6);
  h += tip * 0.7;
  // Haar Head: craggy and knuckled, except the beach, which shelves gently into the sea
  const pen = THREE.MathUtils.smoothstep(peninsulaField(x, z) - (z - coastZ(x)), -0.5, 0.5);
  if (pen > 0) {
    const crag = (vnoise(x * 2.3 + 5, z * 2.3) - 0.5) * 0.9 + Math.max(0, vnoise(x * 4.1, z * 4.1 + 3) - 0.6) * 1.6;
    h += crag * pen * (1 - tip);
  }
  // The beach shelves gently up from the water before the land rises behind it
  const beach = beachMask(x, z);
  if (beach > 0) h = THREE.MathUtils.lerp(h, Math.min(h, 0.1 + s * 0.2), beach);
  return h;
}

// ---------------------------------------------------------------------------
// Shared materials (flat-shaded, toy-diorama look)
// ---------------------------------------------------------------------------
const M = {
  white: new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.8, flatShading: true }),
  red: new THREE.MeshStandardMaterial({ color: 0x9c2f24, roughness: 0.75, flatShading: true }),
  iron: new THREE.MeshStandardMaterial({ color: 0x23272c, roughness: 0.5, metalness: 0.6, flatShading: true }),
  wood: new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.9, flatShading: true }),
  greyWood: new THREE.MeshStandardMaterial({ color: 0x6b6862, roughness: 0.95, flatShading: true }),
  roof: new THREE.MeshStandardMaterial({ color: 0x33363b, roughness: 0.85, flatShading: true }),
  window: new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa040, emissiveIntensity: 2.4 }),
  glass: new THREE.MeshStandardMaterial({ color: 0xfff1c8, emissive: 0xffc870, emissiveIntensity: 1.2, transparent: true, opacity: 0.7 }),
  stone: new THREE.MeshStandardMaterial({ color: 0x6f6d6a, roughness: 0.95, flatShading: true }),
};
// Saltbox house colours (red, ochre, white, slate blue, green)
const ROOF_COLORS = [0x5b5f66, 0x6b3a2c, 0x4f5a62, 0x7a6450];
let HOUSE_N = 0;

function box(w, h, d, mat) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.castShadow = true; m.receiveShadow = true; return m; }

// ---------------------------------------------------------------------------
export class DioramaBuilder {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;
    this.buildings = [];     // { group, minLevel }
    this.windowMats = [];
    this.houses = [];        // groups with a chimney (smoke) and windows
    this.props = [];         // { obj, test(levels), key } upgrade-driven buildings
    this.windowsLit = 1;     // how many houses have a lamp in the window
    this.wind = 0.5;
  }

  build() {
    this.buildSky();
    this.buildLights();
    this.buildTerrain();
    this.buildSea();
    this.buildLighthouse();
    this.buildTown();
    this.buildFogBanks();
    this.buildTrees();
    this.buildUpgradeProps();
    this.buildMist();
  }

  // ----- sky + fog -----------------------------------------------------------
  buildSky() {
    // Dusk: a low smear of rust-rose on the horizon under slate cloud.
    this.fogColor = new THREE.Color(0x6d7182);
    this.scene.fog = new THREE.Fog(this.fogColor, 30, 90);
    this.scene.background = this.fogColor.clone();

    const skyGeo = new THREE.SphereGeometry(300, 32, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x2a3146) },
        uMid: { value: new THREE.Color(0x6d7182) },
        uGlow: { value: new THREE.Color(0xc98466) },
        uTime: { value: 0 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 uTop, uMid, uGlow; uniform float uTime; varying vec3 vDir;
        void main(){
          float h = vDir.y;
          vec3 col = mix(uMid, uTop, smoothstep(0.02, 0.55, h));
          // sunset glow toward the west-north-west, low on the horizon
          float west = pow(max(0.0, dot(normalize(vDir.xz), normalize(vec2(-0.8, -0.6)))), 3.0);
          col = mix(col, uGlow, west * smoothstep(0.32, 0.0, abs(h - 0.04)) * 0.75);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.sky);
  }

  /** Bake the dusk sky into an environment map so water and wet rock pick it up. */
  buildEnvironment(renderer) {
    const pm = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(this.sky.geometry, this.skyMat));
    this.scene.environment = pm.fromScene(envScene, 0.02).texture;
    this.scene.environmentIntensity = 0.55;
    pm.dispose();
  }

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xa3abc2, 0x3a3532, 1.9);
    this.scene.add(this.hemi);
    // Last of the sun, low in the west, warm and weak
    this.sun = new THREE.DirectionalLight(0xffb48a, 1.5);
    this.sun.position.set(-30, 16, 8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.0015;
    this.scene.add(this.sun);
  }

  // ----- land ----------------------------------------------------------------
  buildTerrain() {
    const W = 110, D = 90, SX = 220, SZ = 180;
    const geo = new THREE.PlaneGeometry(W, D, SX, SZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, 14);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const grass = new THREE.Color(0x5a6b40), heath = new THREE.Color(0x6a4f63);
    const rock = new THREE.Color(0x5d5c5a), sand = new THREE.Color(0x8c7f68), bed = new THREE.Color(0x2a3a40);
    const beachSand = new THREE.Color(0xc4b28c);
    const onHead = (x, z) => { const r = MIRROR * x; return peninsulaField(r, z) > z - coastZ(r) + 0.3; };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      // slope estimate
      const hx = heightAt(x + 0.4, z) - h, hz = heightAt(x, z + 0.4) - h;
      const slope = Math.hypot(hx, hz) / 0.4;
      const bm = beachMask(MIRROR * x, z);
      if (h < -0.15) c.copy(bed);
      else if (h < 0.35 || (bm > 0.4 && h < 0.75)) c.copy(bm > 0.4 ? beachSand : sand);
      else if (slope > (onHead(x, z) ? 0.75 : 1.1)) c.copy(rock);
      else {
        c.copy(grass);
        const n = vnoise(x * 0.35 + 7, z * 0.35);
        if (n > 0.58) c.lerp(heath, (n - 0.58) * 2.4);
      }
      const j = 0.92 + hash2(x, z) * 0.16;
      colors[i * 3] = c.r * j; colors[i * 3 + 1] = c.g * j; colors[i * 3 + 2] = c.b * j;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    // Smooth shading: soft light across the hills, so the cliffs catch the beam gently
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0 });
    const land = new THREE.Mesh(geo, mat);
    land.receiveShadow = true; land.castShadow = true;
    this.scene.add(land);
    this.land = land;

    // One sea stack off the point, for depth in the fog
    const stackMat = new THREE.MeshStandardMaterial({ color: 0x4e4d4c, roughness: 0.95, flatShading: true });
    [[16, -16, 0.7, 1.8]].forEach(([x, z, r, h]) => {
      const g = new THREE.DodecahedronGeometry(1, 0);
      const m = new THREE.Mesh(g, stackMat);
      m.scale.set(r, h, r * 0.9); m.position.set(MIRROR * x, h * 0.15, z); m.rotation.y = x;
      m.castShadow = true; this.scene.add(m);
    });

    // Boulders and knuckles of rock along Haar Head's shore
    const bould = new THREE.MeshStandardMaterial({ color: 0x55534f, roughness: 0.95, flatShading: true });
    const bg = new THREE.DodecahedronGeometry(1, 0);
    let placed = 0;
    for (let i = 0; i < 900 && placed < 42; i++) {
      const t = hash2(i, 41), side = hash2(i, 43) < 0.5 ? -1 : 1;
      const rx = PEN_A.x + (PEN_B.x - PEN_A.x) * t, rz = PEN_A.y + (PEN_B.y - PEN_A.y) * t;
      const nx = 16.2 / 16.26, nz = 1.4 / 16.26; // unit normal to the axis
      const dd = 0.6 + hash2(i, 47) * 3.2;
      const x = rx + side * nx * dd, z = rz + side * nz * dd;
      const f = landFieldRaw(x, z);
      if (f < -0.35 || f > 0.9) continue;
      if (Math.hypot(x - PEN_B.x, z - PEN_B.y) < 2.2) continue;
      const r = 0.18 + hash2(i, 53) * 0.32;
      const m = new THREE.Mesh(bg, bould);
      const wx = MIRROR * x;
      m.scale.set(r * (1 + hash2(i, 59) * 0.6), r * (0.6 + hash2(i, 61) * 0.6), r);
      m.rotation.set(hash2(i, 67) * 3, hash2(i, 71) * 6, hash2(i, 73) * 3);
      m.position.set(wx, Math.max(-0.1, heightAt(wx, z)) + r * 0.1, z);
      m.castShadow = true; m.receiveShadow = true;
      this.scene.add(m);
      placed++;
    }
  }

  // ----- sea -----------------------------------------------------------------
  buildSea() {
    const geo = new THREE.PlaneGeometry(220, 160, 90, 70);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -30);
    this.seaBase = Float32Array.from(geo.attributes.position.array);
    // Sheltered water: the swell dies down near the shore and inside the inlet
    const sb = this.seaBase;
    this.seaCalm = new Float32Array(sb.length / 3);
    for (let i = 0; i < sb.length; i += 3) {
      const x = sb[i], z = sb[i + 2]; // base positions are already in world space
      const lf = landField(x, z);
      let k = 0.3 + 0.7 * (1 - THREE.MathUtils.smoothstep(lf, -4, -0.8));
      k *= 1 - 0.75 * THREE.MathUtils.smoothstep(z, INLET.mouthZ - 2, INLET.mouthZ + 3);
      this.seaCalm[i / 3] = k;
    }
    this.seaMat = new THREE.MeshStandardMaterial({
      color: 0x2f4650, roughness: 0.3, metalness: 0.55, flatShading: true, envMapIntensity: 0.9,
    });
    this.sea = new THREE.Mesh(geo, this.seaMat);
    this.sea.receiveShadow = true;
    this.scene.add(this.sea);

    // Foam line where sea meets land: thin bright strip sampled from the field
    const pts = [];
    for (let x = -40; x <= 40; x += 0.35) {
      for (let z = -16; z <= 22; z += 0.35) {
        const s = landField(x, z);
        if (s > -0.25 && s < 0.05 && hash2(x * 3, z * 3) > 0.35) pts.push(x, 0.06, z);
      }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.foamMat = new THREE.PointsMaterial({ color: 0xc9d2d4, size: 0.22, transparent: true, opacity: 0.55, depthWrite: false });
    this.scene.add(new THREE.Points(fg, this.foamMat));
  }

  updateSea(t) {
    const pos = this.sea.geometry.attributes.position;
    const a = pos.array, b = this.seaBase;
    for (let i = 0; i < a.length; i += 3) {
      const x = b[i], z = b[i + 2];
      // Swell rolling in from the north-east, plus chop
      a[i + 1] = (Math.sin(x * 0.3 + z * 0.22 + t * 1.1) * 0.16 + Math.sin(z * 0.42 - t * 0.8) * 0.12
        + Math.sin((x - z) * 0.9 + t * 1.9) * 0.05 + Math.sin(x * 1.7 + t * 2.6) * 0.025) * this.seaCalm[i / 3];
    }
    pos.needsUpdate = true;
    this.sea.geometry.computeVertexNormals();
    this.foamMat.opacity = 0.42 + Math.sin(t * 1.3) * 0.12;
  }

  // ----- lighthouse ----------------------------------------------------------
  buildLighthouse() {
    const { x, z } = WORLD.lighthouse;
    const g = new THREE.Group();
    const base = heightAt(x, z);
    g.position.set(x, base - 0.1, z);
    this.scene.add(g);
    this.towerBase = base;

    // Tapered tower in white with two red bands (period day-mark)
    const H = WORLD.lanternHeight - 1.4;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.95, H, 12), M.white);
    shaft.position.y = H / 2; shaft.castShadow = true; g.add(shaft);
    [0.33, 0.66].forEach((f) => {
      const r = 0.95 - (0.95 - 0.62) * f;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(r - 0.06, r + 0.02, H * 0.13, 12), M.red);
      band.position.y = H * f; band.scale.setScalar(1.02); g.add(band);
    });
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.82, 0.16, 14), M.iron);
    gallery.position.y = H + 0.08; g.add(gallery);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.025, 5, 20), M.iron);
    rail.rotation.x = Math.PI / 2; rail.position.y = H + 0.45; g.add(rail);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.85, 10, 1, true), M.glass);
    lantern.position.y = H + 0.6; g.add(lantern);
    this.lanternMat = M.glass;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.66, 0.6, 10), M.red);
    cap.position.y = H + 1.32; g.add(cap);
    const vent = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), M.iron);
    vent.position.y = H + 1.66; g.add(vent);
    // The lamp itself: bright core the beam springs from
    this.lampCore = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
    this.lampCore.position.y = H + 0.6; g.add(this.lampCore);
    this.lampWorld = new THREE.Vector3(x, base - 0.1 + H + 0.6, z);

    // Door at the foot, facing the path, under a little stone porch
    const dA = 2.1; // radians round the tower (0 = +x, pi/2 = +z toward the camera)
    const rAt = (y) => 0.95 - (0.95 - 0.62) * (y / H);
    const onTower = (obj, ang, y, out = 0.01) => {
      const r = rAt(y) + out;
      obj.position.set(Math.cos(ang) * r, y, Math.sin(ang) * r);
      obj.rotation.y = Math.PI / 2 - ang;
      g.add(obj);
      return obj;
    };
    const porch = box(0.5, 0.62, 0.3, M.stone); onTower(porch, dA, 0.31 + 0.1, 0.06);
    const pRoof = this.gableRoof(0.6, 0.22, 0.36, M.red); onTower(pRoof, dA, 0.72 + 0.1, 0.06);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.46), new THREE.MeshStandardMaterial({ color: 0x5a2a20, roughness: 0.8 }));
    onTower(door, dA, 0.33 + 0.1, 0.22);
    const step = box(0.42, 0.08, 0.2, M.stone); onTower(step, dA, 0.04 + 0.1, 0.3);
    { const nA = dA, r = rAt(0.5) + 0.33; this.doorWorld = new THREE.Vector3(x + Math.cos(nA) * r, base - 0.1 + 0.5, z + Math.sin(nA) * r); this.doorWorld.angle = nA; }
    // Small windows climbing the tower in a spiral, as the stair inside turns
    const winMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, emissive: 0xffa040, emissiveIntensity: 0.35, roughness: 0.6 });
    this.towerWinMat = winMat;
    [[1.55, 0.2], [2.6, 0.32], [1.15, 0.47], [2.25, 0.62], [1.7, 0.8]].forEach(([ang, f]) => {
      const y = H * f;
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.24), winMat); onTower(w, ang, y, 0.012);
      const sill = box(0.2, 0.03, 0.05, M.stone); onTower(sill, ang, y - 0.14, 0.03);
    });
    // Brackets under the gallery
    for (let i = 0; i < 10; i++) {
      const br = box(0.06, 0.22, 0.14, M.iron); onTower(br, (i / 10) * Math.PI * 2, H - 0.1, 0.04);
    }

    // Keeper's dwelling, built against the tower with a short covered passage
    const hAng = 0.75, hDist = 1.75;
    const hx = x + Math.cos(hAng) * hDist, hz = z + Math.sin(hAng) * hDist;
    const house = new THREE.Group();
    house.position.set(hx, Math.min(heightAt(hx, hz), base) - 0.05, hz);
    house.rotation.y = Math.PI / 2 - hAng; // gable end toward the tower
    const body = box(1.2, 1.0, 1.5, M.white); body.position.y = 0.5; house.add(body);
    const roof = this.gableRoof(1.35, 0.7, 1.65, M.red); roof.position.y = 1.0; house.add(roof);
    const chim = box(0.18, 0.5, 0.18, M.stone); chim.position.set(0.3, 1.45, 0.45); house.add(chim);
    for (const zz of [-0.35, 0.35]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.3), M.window);
      win.position.set(0.61, 0.55, zz); win.rotation.y = Math.PI / 2; house.add(win);
      const w2 = win.clone(); w2.position.x = -0.61; w2.rotation.y = -Math.PI / 2; house.add(w2);
    }
    const hDoor = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.5), door.material);
    hDoor.position.set(0, 0.27, 0.76); house.add(hDoor);
    // passage from the tower to the gable end
    const pass = box(0.55, 0.7, 0.6, M.white); pass.position.set(0, 0.35, -0.95); house.add(pass);
    const passRoof = this.gableRoof(0.65, 0.22, 0.6, M.red); passRoof.rotation.y = Math.PI / 2; passRoof.position.set(0, 0.7, -0.95); house.add(passRoof);
    this.scene.add(house);
    this.keeperHouse = house;

    // Fog bell frame, hidden until the bell is hung
    this.bellFrame = new THREE.Group();
    const bx = x - 1.3, bz = z + 0.9;
    this.bellFrame.position.set(bx, heightAt(bx, bz), bz);
    const post1 = box(0.08, 1.1, 0.08, M.wood); post1.position.set(-0.3, 0.55, 0); this.bellFrame.add(post1);
    const post2 = post1.clone(); post2.position.x = 0.3; this.bellFrame.add(post2);
    const beam = box(0.75, 0.08, 0.1, M.wood); beam.position.y = 1.1; this.bellFrame.add(beam);
    this.bell = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 0.3, 10, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x8a6a2e, metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide }));
    this.bell.position.y = 0.88; this.bellFrame.add(this.bell);
    this.bellFrame.visible = false;
    this.scene.add(this.bellFrame);

    // Wooden fence along the neck path
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const px = MIRROR * (PEN_A.x + (PEN_B.x - PEN_A.x) * t - 0.9);
      const pz = PEN_A.y + (PEN_B.y - PEN_A.y) * t + 0.4;
      const post = box(0.06, 0.32, 0.06, M.greyWood);
      post.position.set(px, heightAt(px, pz) + 0.16, pz);
      this.scene.add(post);
    }
  }

  gableRoof(w, h, d, mat) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.lineTo(-w / 2, 0);
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    const m = new THREE.Mesh(geo, mat); m.castShadow = true;
    return m;
  }

  /** A saltbox-ish house with lit windows. */
  makeHouse(color, scale = 1.25, roofColor) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
    const body = box(1.2, 0.95, 0.95, mat); body.position.y = 0.47; g.add(body);
    const roofMat = new THREE.MeshStandardMaterial({ color: roofColor ?? ROOF_COLORS[(HOUSE_N++) % ROOF_COLORS.length], roughness: 0.9, flatShading: true });
    const roof = this.gableRoof(1.32, 0.62, 1.08, roofMat); roof.rotation.y = Math.PI / 2; roof.position.y = 0.95;
    roof.scale.set(1, 1, 1); g.add(roof);
    // Roof gable runs along z, so swap: rotate so ridge is along x
    roof.rotation.y = 0;
    const chimney = box(0.14, 0.35, 0.14, M.stone); chimney.position.set(0.35, 1.35, 0); g.add(chimney);
    const wm = M.window.clone();
    wm.userData.house = g;
    wm.userData.lit = 0;
    this.windowMats.push(wm);
    g.userData.chimney = new THREE.Vector3(0.35, 1.6, 0);
    this.houses.push(g);
    [[-0.3, 0.5, 0.48], [0.3, 0.5, 0.48]].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.24), wm);
      w.position.set(wx, wy, wz); g.add(w);
    });
    g.scale.setScalar(scale);
    g.userData.baseScale = scale;
    return g;
  }

  /** Town layout is authored in the raw frame; mirror it into the world. */
  placeTown(obj, x, z, rotY = 0) { return this.placeOnLand(obj, MIRROR * x, z, MIRROR * rotY); }

  placeOnLand(obj, x, z, rotY = 0) {
    obj.position.set(x, heightAt(x, z) - 0.05, z);
    obj.rotation.y = rotY;
    this.scene.add(obj);
    return obj;
  }

  // ----- the town (grows with harbour level) ---------------------------------
  buildTown() {
    // The town sits on both banks of the inlet, which runs off the bottom of
    // the screen. Boats sail up it out of view. Positions here are world x/z.
    const add = (minLevel, obj) => { this.buildings.push({ obj, minLevel }); obj.visible = minLevel <= 0; return obj; };
    const at = (obj, x, z, rot = 0) => this.placeOnLand(obj, x, z, rot);

    const lamp = (x, z) => {
      const g = new THREE.Group();
      const lp = box(0.06, 1.0, 0.06, M.iron); lp.position.y = 0.5; g.add(lp);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), M.window); bulb.position.y = 1.02; g.add(bulb);
      return at(g, x, z);
    };

    // The church with its steeple, on the west bank, from the start
    const church = new THREE.Group();
    const nave = box(1.3, 1.2, 2.2, M.white); nave.position.y = 0.6; church.add(nave);
    const cr = this.gableRoof(1.45, 0.8, 2.35, M.roof); cr.position.y = 1.2; church.add(cr);
    const tower = box(0.62, 2.0, 0.62, M.white); tower.position.set(0, 1.0, 1.25); church.add(tower);
    const belfry = box(0.5, 0.4, 0.5, M.roof); belfry.position.set(0, 2.2, 1.25); church.add(belfry);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.6, 4), M.roof); spire.position.set(0, 3.2, 1.25); spire.rotation.y = Math.PI / 4; church.add(spire);
    const cw = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.4), M.window); cw.position.set(0.66, 0.7, 0); cw.rotation.y = Math.PI / 2; church.add(cw);
    const cw2 = cw.clone(); cw2.position.z = -0.6; church.add(cw2);
    church.scale.setScalar(1.25); church.userData.baseScale = 1.25;
    add(0, at(church, -5.0, 10.6, 0.15));
    this.church = church;

    // Level 0: Maud's store, a house, the warehouse and the square (parcels land there)
    add(0, at(this.makeHouse(0xb88a3c, 1.5, 0x5b2a22), 8.0, 8.6, -0.3));
    add(0, at(this.makeHouse(0x8e2f25, 1.15), -2.9, 9.0, 0.2));
    const wh = new THREE.Group();
    const whb = box(2.4, 1.2, 1.5, M.greyWood); whb.position.y = 0.6; wh.add(whb);
    const whr = this.gableRoof(2.6, 0.6, 1.65, M.roof); whr.rotation.y = Math.PI / 2; whr.position.y = 1.2; whr.scale.set(0.63, 1, 1.58); wh.add(whr);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), new THREE.MeshStandardMaterial({ color: 0x2b211a })); door.position.set(0, 0.35, 0.76); wh.add(door);
    add(0, at(wh, 11.6, 12.4, 0));
    this.square = new THREE.Vector3(10.2, 0, 10.4);   // parcels are left here
    const sq = new THREE.Mesh(new THREE.CircleGeometry(1.7, 14), new THREE.MeshStandardMaterial({ color: 0x75685a, roughness: 1, flatShading: true }));
    sq.rotation.x = -Math.PI / 2; sq.receiveShadow = true;
    sq.position.set(this.square.x, heightAt(this.square.x, this.square.z) + 0.04, this.square.z);
    this.scene.add(sq);
    add(0, lamp(8.7, 10.2));
    this.pierLight = new THREE.PointLight(0xffa850, 6, 8, 1.5);
    this.pierLight.position.set(8.7, heightAt(8.7, 10.2) + 1.4, 10.2);
    this.scene.add(this.pierLight);

    // Level 1: a fish stage on stilts at the water, flakes, another house
    const stage = new THREE.Group();
    const st = box(1.8, 0.9, 1.2, M.greyWood); st.position.y = 1.0; stage.add(st);
    const sr = this.gableRoof(1.95, 0.5, 1.3, M.roof); sr.position.y = 1.45; stage.add(sr);
    [[-0.8, -0.5], [0.8, -0.5], [-0.8, 0.5], [0.8, 0.5]].forEach(([sx, sz]) => {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 5), M.wood); p.position.set(sx, 0.2, sz); stage.add(p);
    });
    stage.position.set(6.7, 0, 7.0); stage.rotation.y = -0.3; this.scene.add(stage); add(1, stage);
    for (let i = 0; i < 3; i++) {
      const flake = new THREE.Group();
      const top = box(1.6, 0.05, 0.7, M.greyWood); top.position.y = 0.55; flake.add(top);
      add(1, at(flake, 12.6 + i * 0.3, 7.8 + i * 0.95, 0.15));
    }
    add(1, at(this.makeHouse(0xd9d3c4), -5.6, 13.6, 0.1));

    // Level 2: houses up both banks
    add(2, at(this.makeHouse(0x4d6273), 9.0, 15.0, -0.15));
    add(2, at(this.makeHouse(0x8e2f25, 1.15), -2.6, 13.2, 0.25));
    add(2, at(this.makeHouse(0x51603f, 1.25), 14.0, 10.4, 0.6));

    // Level 3: the town proper. Lamps along the banks
    add(3, at(this.makeHouse(0xb88a3c), 15.0, 14.0, -0.2));
    add(3, at(this.makeHouse(0x7a3b2e, 1.3), -8.4, 12.2, 0.1));
    [[6.8, 10.5], [6.6, 13.5], [0.6, 9.5], [0.4, 12.6]].forEach(([x, z]) => add(3, lamp(x, z)));

    // Level 4: the customs house (Mr. Gosse) and a second stage on the west bank
    add(4, at(this.makeHouse(0xd9d3c4, 1.6, 0x3d4a57), 7.4, 16.0, 0));
    const stage2 = stage.clone(); stage2.position.set(0.3, 0, 10.8); stage2.rotation.y = 0.4;
    this.scene.add(stage2); add(4, stage2);

    // Level 5-6: the town fills in
    add(5, at(this.makeHouse(0x4d6273), -9.4, 9.0, 0.3));
    add(5, at(this.makeHouse(0x8e2f25), 12.8, 17.0, 0.5));
    add(6, at(this.makeHouse(0x51603f, 1.3), -6.8, 16.6, -0.2));
    add(6, at(this.makeHouse(0xb88a3c), 16.6, 8.6, 0.1));
  }

  /** Show buildings for the current harbour level; returns newly shown objects. */
  setTownLevel(level) {
    const shown = [];
    for (const b of this.buildings) {
      const vis = b.minLevel <= level;
      if (vis && !b.obj.visible) shown.push(b.obj);
      b.obj.visible = vis;
    }
    return shown;
  }

  // ----- buildings and fittings that come with upgrades -----------------------
  buildUpgradeProps() {
    const at = (obj, x, z, rot = 0) => this.placeOnLand(obj, x, z, rot);
    const prop = (key, test, obj) => { obj.visible = false; this.props.push({ key, test, obj }); return obj; };
    const tar = new THREE.MeshStandardMaterial({ color: 0x2e2a26, roughness: 0.9, flatShading: true });

    // Lighthouse: a steam vent from the keeper's house (gear)
    const { x: lx, z: lz } = WORLD.lighthouse;
    const ly = heightAt(lx, lz) - 0.1;
    const vent = new THREE.Group();
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 6), M.iron); pipe.position.y = 0.45; vent.add(pipe);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.12, 6), M.iron); cap.position.y = 0.92; vent.add(cap);
    const kh = this.keeperHouse;
    vent.position.set(kh.position.x - 0.35, kh.position.y + 1.05, kh.position.z + 0.1);
    this.scene.add(vent);
    prop('vent', (l) => l.gear >= 1, vent);
    this.steamAt = new THREE.Vector3(vent.position.x, vent.position.y + 1.0, vent.position.z);


    // Church: a lookout gallery under the spire (long glass)
    const look = new THREE.Group();
    const deck = box(0.9, 0.06, 0.9, M.wood); look.add(deck);
    for (const [px, pz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) {
      const post = box(0.04, 0.3, 0.04, M.wood); post.position.set(px, 0.15, pz); look.add(post);
    }
    const railA = box(0.9, 0.03, 0.03, M.wood); railA.position.set(0, 0.3, 0.42); look.add(railA);
    const railB = railA.clone(); railB.position.z = -0.42; look.add(railB);
    look.position.set(0, 2.42, 1.25);
    this.church.add(look);
    prop('lookout', (l) => l.glass >= 1, look);

    // East bank: the chandlery (wick 3), an oil shed (wick 6), the cooperage (harbour 2)
    const chand = this.makeHouse(0x3f5560, 1.35, 0x2f2b28);
    const sign = box(0.5, 0.18, 0.04, M.wood); sign.position.set(0, 0.85, 0.5); chand.add(sign);
    for (let i = 0; i < 3; i++) { const coil = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.04, 5, 10), tar); coil.rotation.x = Math.PI / 2; coil.position.set(-0.75, 0.05 + i * 0.08, 0.35); chand.add(coil); }
    prop('chandlery', (l) => l.chandlery >= 1, at(chand, 8.3, 12.7, -0.2));

    const shed = new THREE.Group();
    const sb = box(1.1, 0.7, 0.8, M.greyWood); sb.position.y = 0.35; shed.add(sb);
    const sr = this.gableRoof(1.2, 0.35, 0.9, M.roof); sr.position.y = 0.7; shed.add(sr);
    for (let i = 0; i < 3; i++) { const b = this.barrel(); b.position.set(-0.75 + (i % 2) * 0.05, 0.16, -0.2 + i * 0.28); shed.add(b); }
    shed.scale.setScalar(1.25); shed.userData.baseScale = 1.25;
    prop('oilshed', (l) => l.wick >= 6, at(shed, 16.8, 12.0, 0.4));

    const coop = new THREE.Group();
    const cb = box(1.3, 0.8, 1.0, M.wood); cb.position.y = 0.4; coop.add(cb);
    const cr = this.gableRoof(1.42, 0.45, 1.1, M.roof); cr.position.y = 0.8; coop.add(cr);
    for (let i = 0; i < 4; i++) { const b = this.barrel(); b.position.set(0.85, 0.16 + (i > 2 ? 0.3 : 0), -0.35 + (i % 3) * 0.32); coop.add(b); }
    coop.scale.setScalar(1.3); coop.userData.baseScale = 1.3;
    prop('cooperage', (l) => l.cooper >= 1, at(coop, 11.4, 15.4, -0.25));

    // West bank: the net loft (harbour 1), the schoolhouse (harbour 3)
    const loft = new THREE.Group();
    const lb = box(2.0, 0.75, 0.9, M.greyWood); lb.position.y = 0.38; loft.add(lb);
    const lr = this.gableRoof(2.1, 0.4, 1.0, M.roof); lr.rotation.y = 0; lr.position.y = 0.75; lr.scale.set(1, 1, 1); loft.add(lr);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.5), new THREE.MeshStandardMaterial({ color: 0x4a5a52, roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }));
    net.position.set(0, 0.5, 0.47); loft.add(net);
    loft.scale.setScalar(1.2); loft.userData.baseScale = 1.2;
    prop('netloft', (l) => l.netloft >= 1, at(loft, -1.0, 15.6, 0.15));

    const school = this.makeHouse(0xc9c1ae, 1.45, 0x6b3a2c);
    const cup = box(0.22, 0.25, 0.22, M.white); cup.position.set(-0.2, 1.65, 0); school.add(cup);
    const cupRoof = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.25, 4), M.roof); cupRoof.position.set(-0.2, 1.9, 0); cupRoof.rotation.y = Math.PI / 4; school.add(cupRoof);
    prop('school', (l) => l.school >= 1, at(school, -8.8, 15.4, 0.1));

    // The pilot's house: on the west bank looking out at the mouth, a flagstaff and a boat drawn up
    const pilot = this.makeHouse(0x5d6d5a, 1.1, 0x2f2b28);
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.9, 5), M.wood); staff.position.set(0.85, 0.95, 0.2); pilot.add(staff);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.22), new THREE.MeshStandardMaterial({ color: 0xb03a2e, side: THREE.DoubleSide, roughness: 1 }));
    flag.position.set(1.04, 1.75, 0.2); pilot.add(flag);
    const pboat = box(0.3, 0.12, 0.9, M.wood); pboat.position.set(-0.8, 0.06, 0.5); pboat.rotation.y = 0.3; pilot.add(pboat);
    prop('pilot', (l) => l.pilot >= 1, at(pilot, -1.6, 7.6, 0.2));
    // more pilots: a second boat drawn up by the house
    const pboat2 = box(0.3, 0.12, 0.9, M.wood); pboat2.position.set(-1.25, 0.06, 0.2); pboat2.rotation.y = 0.15; pilot.add(pboat2);
    prop('pilot2', (l) => l.pilot >= 2, pboat2);
  }

  barrel() {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.3, 8), M.wood);
    b.castShadow = true;
    return b;
  }

  /** Show fittings for the current upgrade levels. Returns { shown: [obj], keys: [key] } newly shown. */
  setUpgrades(levels) {
    const shown = [], keys = [];
    for (const p of this.props) {
      const vis = p.test(levels);
      if (vis && !p.obj.visible) { shown.push(p.obj); keys.push(p.key); }
      p.obj.visible = vis;
    }
    return { shown, keys };
  }

  /** Houses that are built and showing (for smoke). */
  visibleHouses() {
    return this.houses.filter((h) => { for (let o = h; o; o = o.parent) if (!o.visible) return false; return true; });
  }

  buildTrees() {
    const trunk = new THREE.MeshStandardMaterial({ color: 0x3d2f24, flatShading: true });
    const needles = new THREE.MeshStandardMaterial({ color: 0x2c3b2c, roughness: 0.9, flatShading: true });
    const spots = [];
    for (let i = 0; i < 900 && spots.length < 150; i++) {
      const x = -34 + hash2(i, 3) * 68, z = -8 + hash2(i, 9) * 42;
      if (landField(x, z) < 1.4) continue;
      // keep the town and the lighthouse clear
      if (x > -11 && x < 18 && z > 5.5 && z < 18.5) continue;
      if (Math.hypot(x - WORLD.lighthouse.x, z - WORLD.lighthouse.z) < 3.2) continue;
      spots.push([x, z]);
    }
    this.trees = [];
    for (const [x, z] of spots) {
      const g = new THREE.Group();
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.4, 5), trunk); t.position.y = 0.2; g.add(t);
      const s = 0.7 + hash2(x, z) * 0.6;
      for (let k = 0; k < 3; k++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.45 - k * 0.1, 0.7, 6), needles);
        cone.position.y = 0.5 + k * 0.38; cone.castShadow = true; g.add(cone);
      }
      g.scale.setScalar(s);
      this.placeOnLand(g, x, z, hash2(z, x) * 6);
      this.trees.push(g);
    }
  }

  // ----- drifting haar banks -------------------------------------------------
  buildFogBanks() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const cx = cv.getContext('2d');
    const grd = cx.createRadialGradient(64, 64, 4, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,0.7)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.4)'); grd.addColorStop(0.7, 'rgba(255,255,255,0.12)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    cx.fillStyle = grd; cx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    this.fogBanks = [];
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, color: 0xc9ced8, transparent: true, opacity: 0.16, depthWrite: false, fog: true });
      const s = new THREE.Sprite(mat);
      const w = 14 + hash2(i, 1) * 16;
      s.scale.set(w, w * 0.28, 1);
      const overLand = i >= 13; // the last few roll in over the head and the town, in haar
      s.position.set(-40 + hash2(i, 2) * 80, overLand ? 3.2 + hash2(i, 4) * 1.4 : 0.9 + hash2(i, 4) * 1.6, overLand ? 2 + hash2(i, 5) * 16 : -42 + hash2(i, 5) * 44);
      s.userData.overLand = overLand; s.userData.baseOp = 0.16;
      s.userData.speed = 0.25 + hash2(i, 6) * 0.35;
      this.scene.add(s);
      this.fogBanks.push(s);
    }
  }

  /**
   * Low, slow ground mist over the water: a soft painterly layer of drifting
   * noise. It veils boats a little, never hides them, and thickens in haar.
   * A second, higher layer rolls over the land in thick haar, veiling Haar
   * Head and the town. The beam parts both: the mist thins inside the cone
   * and closes again slowly behind it.
   */
  buildMist() {
    const N = 8;
    // Shared beam uniforms (the same objects in both materials)
    this.beamU = {
      uBeamO: { value: new THREE.Vector2(WORLD.lighthouse.x, WORLD.lighthouse.z) },
      uBeamHW: { value: 0.2 }, uBeamReach: { value: 14 },
      uClearA: { value: new Array(N).fill(0) }, uClearS: { value: new Array(N).fill(0) },
    };
    this.clearings = []; this.clearT = 0;
    // Where the land is, baked once (soft), so the high layer sits mostly over land
    const TW = 128, TH = 128, X0 = -55, X1 = 55, Z0 = -30, Z1 = 50;
    const data = new Uint8Array(TW * TH * 4);
    for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
      const x = X0 + (i + 0.5) / TW * (X1 - X0), z = Z0 + (j + 0.5) / TH * (Z1 - Z0);
      const v = THREE.MathUtils.smoothstep(landField(x, z), -2.5, 1.0);
      data[(j * TW + i) * 4] = v * 255; data[(j * TW + i) * 4 + 3] = 255;
    }
    const landTex = new THREE.DataTexture(data, TW, TH); landTex.magFilter = landTex.minFilter = THREE.LinearFilter; landTex.needsUpdate = true;

    const make = (high) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: Object.assign(THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uTime: { value: 0 }, uDensity: { value: high ? 0 : 1 }, uColor: { value: new THREE.Color(high ? 0xbfc5cf : 0xc6ccd6) },
        uLand: { value: landTex }, uLandBox: { value: new THREE.Vector4(X0, Z0, X1 - X0, Z1 - Z0) },
      }]), this.beamU),
      vertexShader: `
        varying vec2 vW;
        #include <fog_pars_vertex>
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vW = wp.xz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float uTime; uniform float uDensity; uniform vec3 uColor;
        uniform sampler2D uLand; uniform vec4 uLandBox;
        uniform vec2 uBeamO; uniform float uBeamHW; uniform float uBeamReach;
        uniform float uClearA[${N}]; uniform float uClearS[${N}];
        varying vec2 vW;
        #include <fog_pars_fragment>
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int k = 0; k < 4; k++) { s += a * n(p); p *= 2.03; a *= 0.5; } return s; }
        void main() {
          vec2 p = vW * ${high ? '0.05' : '0.07'} + vec2(uTime * 0.012, uTime * 0.004);
          float m = fbm(p + fbm(p * 1.7 - uTime * 0.01));
          ${high
            ? `float land = texture2D(uLand, (vW - uLandBox.xy) / uLandBox.zw).r;
               float a = smoothstep(0.3, 0.8, m) * 0.72 * uDensity * (0.25 + 0.75 * land);`
            : `float a = smoothstep(0.42, 0.85, m) * 0.2 * uDensity;`}
          // The beam parts the haar: clear inside the cone, closing up again behind it
          vec2 r = vW - uBeamO; float d = length(r); float ang = atan(r.y, r.x);
          float reachM = 1.0 - smoothstep(uBeamReach * 0.85, uBeamReach * 1.2, d);
          float clear = 0.0;
          for (int i = 0; i < ${N}; i++) {
            float da = abs(mod(ang - uClearA[i] + 3.14159265, 6.2831853) - 3.14159265);
            clear = max(clear, (1.0 - smoothstep(uBeamHW * 0.7, uBeamHW * 1.9, da)) * uClearS[i]);
          }
          a *= 1.0 - 0.85 * clear * reachM * smoothstep(0.6, 2.5, d);
          gl_FragColor = vec4(uColor, a);
          #include <fog_fragment>
        }`,
    });
    const mist = new THREE.Mesh(new THREE.PlaneGeometry(150, 110), make(false));
    mist.rotation.x = -Math.PI / 2;
    mist.position.set(0, 0.55, -16);
    mist.renderOrder = 2;
    this.scene.add(mist);
    this.mist = mist;
    const haar = new THREE.Mesh(new THREE.PlaneGeometry(130, 90), make(true));
    haar.rotation.x = -Math.PI / 2;
    haar.position.set(0, 3.1, 8);
    haar.renderOrder = 3;
    this.scene.add(haar);
    this.haarVeil = haar;
  }

  /** How clear the beam has made the haar at a world point (0..1). */
  clearAt(x, z) {
    const u = this.beamU, o = u.uBeamO.value;
    const dx = x - o.x, dz = z - o.y, d = Math.hypot(dx, dz);
    if (d > u.uBeamReach.value * 1.2 || d < 0.6) return 0;
    const ang = Math.atan2(dz, dx), hw = u.uBeamHW.value;
    let c = 0;
    for (let i = 0; i < u.uClearA.value.length; i++) {
      let da = Math.abs(ang - u.uClearA.value[i]); da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
      c = Math.max(c, (1 - THREE.MathUtils.smoothstep(da, hw * 0.7, hw * 1.9)) * u.uClearS.value[i]);
    }
    return c * (1 - THREE.MathUtils.smoothstep(d, u.uBeamReach.value * 0.85, u.uBeamReach.value * 1.2));
  }

  /** Feed the beam in each frame; the haar opens where it points and closes behind. */
  setBeam(origin, angle, halfW, reach, dt) {
    const u = this.beamU;
    u.uBeamO.value.set(origin.x, origin.z); u.uBeamHW.value = halfW; u.uBeamReach.value = reach;
    const C = this.clearings;
    for (const c of C) c.s -= dt / 2.4;
    this.clearT -= dt;
    if (this.clearT <= 0 || !C.length) { this.clearT = 0.3; C.push({ a: angle, s: 1 }); }
    else { C[C.length - 1].a = angle; C[C.length - 1].s = 1; } // newest follows the beam
    while (C.length > u.uClearA.value.length || (C.length && C[0].s <= 0)) C.shift();
    for (let i = 0; i < u.uClearA.value.length; i++) {
      const c = C[i]; u.uClearA.value[i] = c ? c.a : 0; u.uClearS.value[i] = c ? Math.max(0, c.s) : 0;
    }
  }

  /** Thicken the haar as the mystery deepens (0..1). */
  setFogThickness(f) {
    this.scene.fog.near = 34 - f * 12;
    this.scene.fog.far = 96 - f * 26;
    for (const s of this.fogBanks) s.material.opacity = 0.16 + f * 0.2;
  }

  update(dt, t) {
    this.time = t;
    this.updateSea(t);
    if (this.mist) this.mist.material.uniforms.uTime.value = t;
    for (const s of this.fogBanks) {
      s.position.x += s.userData.speed * dt;
      if (s.position.x > 45) s.position.x = -45;
      // parted by the beam, closing again as it moves on
      const c = this.clearAt(s.position.x, s.position.z);
      s.userData.clear = (s.userData.clear || 0) + (c - (s.userData.clear || 0)) * Math.min(1, dt * 3);
      s.material.opacity = (s.userData.overLand ? this.haarBank || 0 : s.userData.baseOp) * (1 - 0.8 * s.userData.clear);
    }
    // Oil lamps in the windows: more houses light up as boats come in tonight
    let litN = 0;
    for (let i = 0; i < this.windowMats.length; i++) {
      const m = this.windowMats[i];
      const target = m.userData.house.visible && litN++ < this.windowsLit ? 1 : 0;
      m.userData.lit += (target - m.userData.lit) * Math.min(1, dt * 0.8);
      const flick = 2.1 + Math.sin(t * 3.1 + i * 1.7) * 0.15 + Math.sin(t * 7.3 + i) * 0.08;
      m.emissiveIntensity = 0.04 + flick * m.userData.lit;
      m.color.setScalar(0.18 + 0.82 * m.userData.lit);
    }
    // Trees lean with the wind
    const w = this.wind;
    for (let i = 0; i < this.trees.length; i++) {
      const tr = this.trees[i];
      tr.rotation.z = (Math.sin(t * (0.7 + w * 0.6) + i * 0.37) * 0.025 + 0.01) * (0.4 + w * 1.6);
    }
    this.pierLight.intensity = 6 + Math.sin(t * 5.3) * 0.5;
    if (this.bellFrame.visible) this.bell.rotation.z = Math.sin(t * 1.2) * 0.12;
  }
}
