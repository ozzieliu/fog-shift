/**
 * Wonders.js
 * Life and omens on the water that are not traffic:
 *  - a whale that surfaces now and then (blow, back, flukes)
 *  - gannets wheeling and plunging, fulmars gliding low along the cliffs
 *  - dark vessels that pass far out with no lights and never come in
 *  - a red glow on the rock, which only the sea-glass beam can put out
 *  - lightning in the rain, which sometimes shows a wreck on the shoal
 * None of it costs the player anything. Some of it pays in curiosities.
 */
import * as THREE from 'three';
import { landField } from './DioramaBuilder.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export class Wonders {
  constructor(scene, state, beam, particles, hooks, rock) {
    this.scene = scene; this.state = state; this.beam = beam; this.particles = particles;
    this.h = hooks;   // { popup(pos, text, kind), remark(text, odd), curio(n, pos), audio, flash(k), hemi }
    this.rock = rock; // { x, z, r }
    this.t = 0;
    this.buildWhale();
    this.buildBirds();
    this.buildDark();
    this.buildGlow();
    this.buildWreck();
    this.nextWhale = rnd(240, 420);
    this.nextDark = rnd(120, 240);
    this.nextGlow = rnd(60, 120);
    this.nextBolt = rnd(25, 50);
    this._v = new THREE.Vector3();
  }

  // ----- whale ---------------------------------------------------------------
  buildWhale() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x1f2428, roughness: 0.7, metalness: 0.0, flatShading: true });
    const g = new THREE.Group();
    const back = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    back.scale.set(2.6, 0.55, 0.75); g.add(back);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 4), mat);
    fin.position.set(-1.0, 0.55, 0); fin.rotation.z = 0.5; g.add(fin);
    const flukes = new THREE.Group();
    const fl = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 1.7), mat);
    fl.position.y = 0.9; flukes.add(fl);
    const stock = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 0.9, 6), mat);
    stock.position.y = 0.45; flukes.add(stock);
    flukes.visible = false;
    this.scene.add(g); this.scene.add(flukes);
    g.visible = false;
    this.whale = { g, flukes, t: -1, x: 0, z: 0, dir: 0 };
  }

  startWhale() {
    // Somewhere out in open water, clear of the land and the rocks
    let x = 0, z = 0;
    for (let i = 0; i < 20; i++) { x = rnd(-6, 20); z = rnd(-30, -17); if (landField(x, z) < -4) break; }
    const w = this.whale;
    Object.assign(w, { t: 0, x, z, dir: Math.random() < 0.5 ? 0.15 : Math.PI - 0.15, seen: false });
    w.g.visible = true; w.g.rotation.y = -w.dir;
  }

  updateWhale(dt) {
    const w = this.whale;
    if (w.t < 0) return;
    w.t += dt;
    const t = w.t, fx = Math.cos(w.dir), fz = Math.sin(w.dir);
    const x = w.x + fx * t * 0.35, z = w.z + fz * t * 0.35;
    // the blow, then the long back rolling up and over, then the flukes
    const rise = t < 1.2 ? t / 1.2 : t < 4.2 ? 1 : Math.max(0, 1 - (t - 4.2) / 1.4);
    w.g.position.set(x, -0.62 + rise * 0.6, z);
    w.g.rotation.z = Math.sin(Math.min(1, t / 5.6) * Math.PI) * 0.12;
    if (t > 0.5 && t < 1.6) {
      for (let i = 0; i < 4; i++) this.particles.emit(x + fx * 1.6, 0.6, z + fz * 1.6, rnd(-0.15, 0.15), rnd(2.2, 3.4), rnd(-0.15, 0.15), 1.6, 0.35, 0.22, 0.85, 0.88, 0.92, 1.2, 1.2);
      if (!w.blew) { w.blew = true; this.h.audio?.whaleBlow?.(); }
    }
    if (t > 0.2 && t < 5.5 && Math.random() < dt * 6) this.particles.whitecap(x + rnd(-1.5, 1.5), z + rnd(-0.5, 0.5));
    // flukes lift and slide under
    const fk = t - 5.8;
    if (fk > 0 && fk < 2.6) {
      w.flukes.visible = true;
      const up = Math.sin(Math.min(1, fk / 2.6) * Math.PI);
      w.flukes.position.set(x - fx * 1.2, -1.0 + up * 0.95, z - fz * 1.2);
      w.flukes.rotation.set(0, -w.dir, -0.5 + fk * 0.5);
      if (fk > 2.0 && Math.random() < dt * 8) this.particles.whitecap(x - fx * 1.2, z - fz * 1.2);
    } else w.flukes.visible = false;
    // caught in the light: a plain-ink note, the first time each night
    if (!w.seen && t > 0.8 && t < 5 && this.beam.hits(x, z, 1.4)) {
      w.seen = true;
      this.h.popup(this._v.set(x, 2.2, z), 'A whale', 'note');
      this.h.remark('Whale off the point.');
    }
    if (t > 9) { w.t = -1; w.g.visible = false; w.flukes.visible = false; w.blew = false; }
  }

  // ----- seabirds --------------------------------------------------------------
  buildBirds() {
    const white = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.8, flatShading: true });
    const grey = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.8, flatShading: true });
    const tip = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.8, flatShading: true });
    this.birds = [];
    const make = (gannet) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 5), gannet ? white : grey);
      body.rotation.z = -Math.PI / 2; g.add(body);
      const wings = [];
      for (const s of [-1, 1]) {
        const piv = new THREE.Group(); g.add(piv);
        const wing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.012, 0.42), gannet ? white : grey);
        wing.position.z = s * 0.22; piv.add(wing);
        if (gannet) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.014, 0.1), tip); t.position.z = s * 0.4; piv.add(t); }
        wings.push({ piv, s });
      }
      g.scale.setScalar(gannet ? 1.5 : 1.25);
      this.scene.add(g);
      return { g, wings, gannet };
    };
    // Five gannets in all; how many are about depends on the weather (see wantBirds)
    for (let i = 0; i < 5; i++) {
      const b = make(true);
      Object.assign(b, { cx: rnd(-4, 16), cz: rnd(-30, -16), rx: rnd(5, 9), rz: rnd(3, 5), y: rnd(3.5, 5.5), ph: rnd(0, 6.28), sp: rnd(0.12, 0.2) * (Math.random() < 0.5 ? -1 : 1), dive: -1 });
      this.birds.push(b);
    }
    for (let i = 0; i < 2; i++) {
      const b = make(false);
      // fulmars: low and stiff-winged along the cliffs of the head and the coast
      Object.assign(b, { cx: rnd(-8, 8), cz: rnd(-10, -4), rx: rnd(4, 7), rz: rnd(2, 3), y: rnd(1.4, 2.2), ph: rnd(0, 6.28), sp: rnd(0.18, 0.26) * (Math.random() < 0.5 ? -1 : 1), dive: -1, fulmar: true });
      this.birds.push(b);
    }
    // Each bird comes and goes on its own: away 0 = about, 1 = gone off over the sea
    this.birds.forEach((b, i) => { b.idx = b.fulmar ? i - 5 : i; b.away = 1; b.goal = 1; b.stag = rnd(1, 10); b.wait = b.stag; b.dir = rnd(-0.9, 0.9) - Math.PI / 2; });
  }

  /**
   * How many of each are about. Gannets hunt by eye, so they want clear air and
   * leave in haar; nobody stays out in the rain; fulmars hug the cliffs in haar.
   */
  wantBirds(opts) {
    const wx = opts?.wx || 'clear', rain = opts?.rain || 0;
    if (rain > 0.35 || wx === 'drizzle') return { gannets: 0, fulmars: 0 };
    if (wx === 'haar') return { gannets: 0, fulmars: 1 };
    return { gannets: 3 + (Math.sin(this.tBirds * 0.01) > 0.3 ? 2 : 0), fulmars: 2 };
  }

  updateBirds(dt, t, opts) {
    this.tBirds = (this.tBirds || 0) + dt;
    const want = this.wantBirds(opts);
    const wind = opts?.wind ?? 0.5;
    for (const b of this.birds) {
      // Decide whether this one should be about; change of mind comes after a short, staggered wait
      const goal = b.idx < (b.fulmar ? want.fulmars : want.gannets) ? 0 : 1;
      if (goal !== b.goal) { b.wait -= dt; if (b.wait <= 0) { b.goal = goal; b.wait = b.stag; if (goal === 0) b.dir = rnd(-0.9, 0.9) - Math.PI / 2; } }
      else b.wait = b.stag;
      b.away += Math.sign(b.goal - b.away) * Math.min(Math.abs(b.goal - b.away), dt / 6);
      const a = b.away * b.away * (3 - 2 * b.away);
      b.g.visible = b.away < 0.999;
      if (!b.g.visible) { b.dive = -1; continue; }
      b.ph += b.sp * dt * (1 + wind * 0.5);
      let x = b.cx + Math.cos(b.ph) * b.rx, z = b.cz + Math.sin(b.ph) * b.rz, y = b.y + Math.sin(b.ph * 3) * 0.3 * (1 + wind);
      // coming or going: off along its line, out to sea and up into the murk
      if (a > 0) { x += Math.cos(b.dir) * 45 * a; z += Math.sin(b.dir) * 45 * a; y += 6 * a; }
      const vx = -Math.sin(b.ph) * b.rx * b.sp, vz = Math.cos(b.ph) * b.rz * b.sp;
      let flap = b.fulmar ? Math.sin(t * 9 + b.ph * 10) * 0.12 * (Math.sin(t * 0.7 + b.ph) > 0.6 ? 1 : 0.1) : Math.sin(t * 7 + b.ph * 10) * 0.45 * (1 - wind * 0.4);
      if (a > 0) flap = Math.sin(t * 8 + b.ph * 10) * 0.5; // working hard to get away or in
      // A gannet folds and plunges, vanishes under, and comes up again
      if (!b.fulmar) {
        if (b.dive < 0 && b.away === 0 && Math.random() < dt / (want.gannets >= 5 ? 25 : 40)) b.dive = 0;
        if (b.dive >= 0) {
          b.dive += dt;
          const d = b.dive;
          if (d < 0.7) { y = b.y * (1 - d / 0.7); flap = 0.9; }
          else if (d < 2.4) { y = -1; if (!b.splashed) { b.splashed = true; for (let i = 0; i < 8; i++) this.particles.emit(x, 0.1, z, rnd(-0.6, 0.6), rnd(1, 2), rnd(-0.6, 0.6), 0.9, 0.18, 0.5, 0.9, 0.93, 0.95, 0.6, 2.5); } }
          else if (d < 4) { y = (d - 2.4) / 1.6 * b.y; }
          else { b.dive = -1; b.splashed = false; }
        }
      }
      b.g.position.set(x, y, z);
      b.g.rotation.set(0, -Math.atan2(vz, vx), b.dive >= 0 && b.dive < 0.7 ? -1.2 : Math.sin(b.ph * 2) * 0.15);
      for (const w of b.wings) w.piv.rotation.x = w.s * (b.dive >= 0 && b.dive < 0.7 ? 1.1 : flap);
    }
  }

  // ----- dark vessels passing far out -------------------------------------------
  buildDark() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.9, flatShading: true });
    const sail = new THREE.MeshStandardMaterial({ color: 0x23252b, roughness: 0.95, side: THREE.DoubleSide, flatShading: true });
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.55, 0.8), mat); hull.position.y = 0.2; g.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.9, 4), mat); bow.rotation.z = -Math.PI / 2; bow.position.set(2.0, 0.22, 0); bow.scale.set(1, 1, 0.7); g.add(bow);
    for (const [mx, h] of [[0.7, 3.0], [-0.7, 2.6]]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, h, 5), mat); m.position.set(mx, h / 2 + 0.3, 0); g.add(m);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(1.2, h * 0.75), sail); s.position.set(mx - 0.62, h * 0.5 + 0.3, 0.02); g.add(s);
    }
    g.visible = false;
    this.scene.add(g);
    this.dark = { g, t: -1 };
  }

  startDark() {
    const d = this.dark;
    d.dir = Math.random() < 0.5 ? 1 : -1;
    d.x = -48 * d.dir; d.z = rnd(-30, -26); d.t = 0; d.lit = false;
    d.g.visible = true; d.g.rotation.y = d.dir > 0 ? 0 : Math.PI;
  }

  updateDark(dt, t) {
    const d = this.dark;
    if (d.t < 0) return;
    d.t += dt;
    d.x += d.dir * 1.15 * dt;
    d.g.position.set(d.x, Math.sin(t * 0.8) * 0.05, d.z);
    d.g.rotation.z = Math.sin(t * 0.6) * 0.03;
    if (!d.lit && this.beam.hits(d.x, d.z, 1.6)) {
      d.lit = true;
      this.h.popup(this._v.set(d.x, 3.5, d.z), 'No lights. Not stopping.', 'note');
      if (!this.state.watch.r.some((r) => r.t?.startsWith('Vessel, no lights'))) this.h.remark('Vessel, no lights, standing past. Did not answer.', true);
    }
    if (Math.abs(d.x) > 50) { d.t = -1; d.g.visible = false; }
  }

  // ----- the red glow on the rock -----------------------------------------------
  buildGlow() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,120,90,1)'); gr.addColorStop(0.3, 'rgba(220,40,30,0.55)'); gr.addColorStop(1, 'rgba(160,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    spr.scale.setScalar(3.6);
    const light = new THREE.PointLight(0xff3020, 0, 7, 1.6);
    const r = this.rock;
    // on the seaward shoulder of the rock, away from the lamp
    spr.position.set(r.x + 0.5, 1.5, r.z - 0.4);
    light.position.set(r.x + 0.4, 1.2, r.z - 0.6);
    this.scene.add(spr); this.scene.add(light);
    this.glow = { spr, light, t: -1, k: 0 };
  }

  updateGlow(dt, t) {
    const g = this.glow;
    const on = g.t >= 0;
    if (on) g.t += dt;
    const target = on && g.t < 30 ? 1 : 0;
    g.k += (target - g.k) * Math.min(1, dt * (target ? 0.8 : 3));
    const pulse = 0.7 + Math.sin(t * 2.1) * 0.2 + Math.sin(t * 5.3) * 0.1;
    g.spr.material.opacity = g.k * pulse;
    g.light.intensity = g.k * pulse * 14;
    if (on && g.t >= 30) g.t = -1;
    if (!on || g.k < 0.3) return;
    // The near face of the rock: what the beam can actually reach
    const r = this.rock, o = this.beam.origin;
    const dx = o.x - r.x, dz = o.z - r.z, dl = Math.hypot(dx, dz);
    const hit = this.beam.hits(r.x + dx / dl * r.r * 0.9, r.z + dz / dl * r.r * 0.9, 0.9, true);
    const glass = hit && (hit.includes('seaglass') || hit.includes('heather'));
    // Coloured glass has to be held on it: a passing sweep doesn't do it
    g.hold = glass ? (g.hold || 0) + dt : 0;
    g.spr.material.opacity = g.k * pulse * (1 + Math.min(1, (g.hold || 0) / 3) * 0.8);
    if (!hit) return;
    if (glass && g.hold < 3) return;
    if (glass) {
      g.t = -1; g.hold = 0;
      this.h.curio(1, this._v.set(r.x, 2.4, r.z));
      this.h.remark('Red light on the rock. Turned the green glass on it. Gone.', true);
      this.h.audio?.vanish?.();
    } else if (!g.told) {
      g.told = true;
      this.h.popup(this._v.set(r.x, 2.8, r.z), 'Amber shows nothing there', 'note');
      this.h.lensHint?.();
    }
  }

  // ----- lightning, and the wreck it shows ---------------------------------------
  buildWreck() {
    const mat = new THREE.MeshBasicMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const g = new THREE.Group();
    // keel and a few strakes of planking left; the rest is ribs
    const keel = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.08, 0.08), mat); keel.position.y = -0.05; g.add(keel);
    for (const [y, z, len] of [[0.25, 0.45, 2.4], [0.45, -0.5, 1.6], [0.1, -0.4, 2.8]]) {
      const pl = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.03), mat); pl.position.set(-0.2, y, z); g.add(pl);
    }
    // ribs showing where the planking has gone
    for (let i = 0; i < 6; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.03, 4, 10, Math.PI), mat);
      rib.position.set(-1.3 + i * 0.5, 0, 0); rib.rotation.set(0, Math.PI / 2, Math.PI); rib.scale.set(1, 0.9, 1); g.add(rib);
    }
    const m1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.6, 5), mat); m1.position.set(0.6, 1.4, 0); m1.rotation.z = -0.35; g.add(m1);
    const m2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.3, 5), mat); m2.position.set(-0.8, 0.9, 0); m2.rotation.z = 0.6; g.add(m2);
    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 4), mat); yard.position.set(0.9, 2.3, 0); yard.rotation.x = Math.PI / 2; yard.rotation.y = 0.4; g.add(yard);
    g.visible = false;
    this.scene.add(g);
    this.wreck = { g, mat, k: 0, held: 0, shown: 0, spots: [[-10, -24], [9, -23], [2, -27]] };
  }

  bolt() {
    const w = this.wreck;
    this.h.flash(1);
    const delay = rnd(0.8, 2.6);
    setTimeout(() => this.h.audio?.thunder?.(), delay * 1000);
    // Rare, and not at first: only once the harbour is well used, and one flash in four
    w.shown++;
    if (w.shown >= 3 && (this.boats || 0) >= 60 && Math.random() < 0.25) {
      const [x, z] = w.spots[Math.floor(Math.random() * w.spots.length)];
      w.g.position.set(x, -0.15, z); w.g.rotation.set(0.25, rnd(0, 6.28), 0.18);
      w.g.visible = true; w.k = 1; w.held = 0; w.paid = false;
      if (!this.state.watch.r.some((r) => r.t?.startsWith('Lightning.'))) this.h.remark('Lightning. A wreck on the shoal where no wreck is. Then dark.', true);
    }
  }

  updateWreck(dt) {
    const w = this.wreck;
    if (!w.g.visible) return;
    const p = w.g.position;
    const hit = w.k > 0.08 ? this.beam.hits(p.x, p.z, 1.6) : null;
    if (hit && hit.includes('heather')) {
      // The heather light holds her
      w.k = Math.min(0.85, w.k + dt * 2);
      w.held += dt;
      if (w.held > 2 && !w.paid) {
        w.paid = true;
        this.h.curio(3, this._v.set(p.x, 3, p.z));
        this.h.remark('Lightning showed a wreck. Held her in the heather light. Masts, no crew.', true);
        this.h.audio?.vanish?.();
      }
      if (w.held > 6) w.k = Math.min(w.k, 0.5);
    } else {
      w.k = Math.max(0, w.k - dt * (w.held > 0 ? 0.5 : 0.9));
      if (hit && !w.told) { w.told = true; this.h.popup(this._v.set(p.x, 3, p.z), 'Gone in the amber', 'note'); }
    }
    w.mat.opacity = w.k * (0.5 + Math.random() * 0.08);
    if (w.k <= 0) w.g.visible = false;
  }

  update(dt, t, opts) {
    this.t += dt;
    this.boats = opts.boats || 0;
    this.updateBirds(dt, t, opts);
    if (!opts.started) return;
    this.nextWhale -= dt;
    if (this.nextWhale <= 0 && this.whale.t < 0) { this.startWhale(); this.nextWhale = rnd(480, 720); }
    this.updateWhale(dt);
    // Dark vessels only once the keeper has kept a few watches; rare after that
    if ((opts.boats || 0) >= 40) this.nextDark -= dt;
    if (this.nextDark <= 0 && this.dark.t < 0) { this.startDark(); this.nextDark = rnd(360, 600); }
    this.updateDark(dt, t);
    // The glow comes only once the keeper has something to see it with, and been told of the glass
    if (opts.glowOK) {
      this.nextGlow -= dt;
      if (this.nextGlow <= 0 && this.glow.t < 0) { this.glow.t = 0; this.glow.told = false; this.nextGlow = rnd(240, 420); }
    }
    this.updateGlow(dt, t);
    if (opts.rain > 0.6) {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) { this.bolt(); this.nextBolt = rnd(50, 110); }
    }
    this.updateWreck(dt);
  }
}
