/**
 * ParcelManager.js
 * Now and then a boat leaves a parcel in the town square. Parcels pile up (up to a
 * few) until the keeper taps one open. They hold extras only: a coin bundle,
 * a letter from someone in the cove, or something odd. Main income stays
 * automatic, so idle play is never held up by an unopened parcel.
 */
import * as THREE from 'three';
import { PARCELS } from './config.js';
import { heightAt, landField } from './DioramaBuilder.js';

// Parcels are left in the town square by the warehouse
const SQUARE = [[9.5, 9.8], [10.8, 9.9], [9.6, 11.1], [10.9, 11.0]];
const SLOTS = SQUARE.map(([x, z]) => new THREE.Vector3(x, heightAt(x, z) + 0.28, z));

export class ParcelManager {
  constructor(scene, state, camera, doorPos = null) {
    this.scene = scene;
    this.state = state;
    this.camera = camera;
    this.items = SLOTS.map((p) => this.makeCrate(p));
    // One more: the crate that washes up on the beach with the first lens prism
    const bx = 11.5;
    let bz = 3;
    for (let z = 0; z < 12; z += 0.1) { if (landField(bx, z) > 0.9) { bz = z; break; } }
    const beach = this.makeCrate(new THREE.Vector3(bx, heightAt(bx, bz) + 0.22, bz));
    beach.special = 'prism';
    beach.g.rotation.set(0.15, 0.7, -0.1);
    this.items.push(beach);
    // Letters also come by bottle (washed up on the beach) and pinned to the lighthouse door
    const bz2 = bz + 0.9;
    const bottle = this.makeBottle(new THREE.Vector3(bx - 1.1, heightAt(bx - 1.1, bz2) + 0.12, bz2));
    bottle.special = 'bottle';
    this.items.push(bottle);
    if (doorPos) { const note = this.makeNote(doorPos); note.special = 'door'; this.items.push(note); }
    this._v = new THREE.Vector3();
    this.restore(state.parcels || 0);
    for (const k of ['bottle', 'door']) if (state.flags['out_' + k]) this.placeSpecial(k, false);
  }

  makeBottle(p) {
    const g = new THREE.Group();
    const glass = new THREE.MeshStandardMaterial({ color: 0x4f7a5a, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.85, flatShading: true });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.32, 8), glass);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.07, 0.12, 8), glass); neck.position.y = 0.22;
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 6), new THREE.MeshStandardMaterial({ color: 0x9a7448 })); cork.position.y = 0.3;
    const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6), new THREE.MeshStandardMaterial({ color: 0xe8dcc0 }));
    const b = new THREE.Group(); b.add(body, neck, cork, paper); b.rotation.z = Math.PI / 2 - 0.15; g.add(b);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: 0xcfe8d0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
    halo.scale.setScalar(1.1); g.add(halo);
    g.scale.setScalar(1.6); g.position.copy(p); g.rotation.y = 0.9; g.visible = false;
    this.scene.add(g);
    return { g, halo, active: false, t: 1, age: 0, baseY: p.y };
  }

  makeNote(p) {
    const g = new THREE.Group();
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.18), new THREE.MeshStandardMaterial({ color: 0xd9bf8a, emissive: 0x4a3410, side: THREE.DoubleSide }));
    paper.rotation.z = 0.12; paper.position.z = 0.01; g.add(paper);
    const seal = new THREE.Mesh(new THREE.CircleGeometry(0.025, 8), new THREE.MeshBasicMaterial({ color: 0x9a1f1a }));
    seal.position.set(0.01, -0.03, 0.015); g.add(seal);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: 0xffd08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
    halo.scale.setScalar(1.3); g.add(halo);
    g.scale.setScalar(3); g.position.copy(p); g.rotation.y = Math.PI / 2 - (p.angle ?? 2.1); g.visible = false; // flat on the tower wall by the door
    this.scene.add(g);
    return { g, halo, active: false, t: 1, age: 0, baseY: p.y };
  }

  /** A letter by bottle or on the door; fresh ones get a notice from main. */
  placeSpecial(kind, fresh = true) {
    const it = this.items.find((i) => i.special === kind);
    if (!it || (it.active && fresh)) return false;
    it.active = true; it.g.visible = true; it.t = 1; it.age = 0;
    this.state.flags['out_' + kind] = true;
    return true;
  }

  isOut(kind) { return !!this.items.find((i) => i.special === kind && i.active); }

  makeCrate(p) {
    {
      const g = new THREE.Group();
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.36),
        new THREE.MeshStandardMaterial({ color: 0x9a7448, roughness: 0.85, flatShading: true }));
      crate.castShadow = true; g.add(crate);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.38), new THREE.MeshStandardMaterial({ color: 0x3b2a1c }));
      g.add(strap);
      const strap2 = strap.clone(); strap2.rotation.y = Math.PI / 2; strap2.scale.set(0.82, 1, 1.17); g.add(strap2);
      // A soft lantern-coloured halo so it can be spotted in the fog
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 }));
      halo.scale.setScalar(1.6); g.add(halo);
      g.scale.setScalar(1.6);
      g.position.copy(p);
      g.rotation.y = Math.random() * 0.6 - 0.3;
      g.visible = false;
      this.scene.add(g);
      return { g, halo, active: false, t: 0, age: 0, baseY: p.y };
    }
  }

  /** The prism crate on the beach (once). */
  placeCrate() { const it = this.items.find((i) => i.special === 'prism'); if (it && !it.active) { it.active = true; it.g.visible = true; it.t = 0; it.age = 0; } }

  get count() { return this.items.filter((i) => i.active && !i.special).length; }

  restore(n) { for (let i = 0; i < Math.min(n, this.items.length); i++) this.place(i, false); }

  place(i, fresh = true) {
    const it = this.items[i];
    it.active = true; it.g.visible = true; it.t = fresh ? 0 : 1; it.age = 0;
    this.state.parcels = this.count;
  }

  /** Called when an ordinary boat docks. Returns true if a parcel was left. */
  maybeLeave(vesselPhase) {
    const st = this.state;
    if (st.totals.boats < PARCELS.notBeforeBoats) return false;
    const chance = (PARCELS.chance + (vesselPhase >= 2 ? PARCELS.phase2Bonus : 0)) * (1 + 0.5 * (st.levels.cooper || 0));
    if (Math.random() > chance) return false;
    const free = this.items.findIndex((i) => !i.active && !i.special);
    if (free < 0) return false;
    this.place(free);
    return true;
  }

  /** Screen-space pick (generous, finger-sized). Returns the index or -1. */
  pick(clientX, clientY, rect) {
    let best = -1, bestD = PARCELS.tapRadiusPx;
    this.items.forEach((it, i) => {
      if (!it.active) return;
      this._v.copy(it.g.position).project(this.camera);
      const x = rect.left + (this._v.x * 0.5 + 0.5) * rect.width;
      const y = rect.top + (-this._v.y * 0.5 + 0.5) * rect.height;
      const d = Math.hypot(x - clientX, y - clientY);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  /** Open parcel i; returns its position for popups. */
  open(i) {
    const it = this.items[i];
    it.active = false; it.g.visible = false;
    if (it.special) this.state.flags['out_' + it.special] = false;
    this.state.parcels = this.count;
    return it.g.position;
  }

  update(dt, t) {
    for (const it of this.items) {
      if (!it.active) continue;
      it.age += dt;
      // drop onto the pier with a small bounce when new
      if (it.special === 'bottle') { it.g.position.y = it.baseY + Math.sin(t * 1.3) * 0.03; it.g.rotation.z = Math.sin(t * 0.9) * 0.08; it.halo.material.opacity = 0.6 + Math.sin(t * 2.4) * 0.25; continue; }
      if (it.special === 'door') { it.g.rotation.z = Math.sin(t * 2.1) * 0.05; it.halo.material.opacity = 0.55 + Math.sin(t * 2.4) * 0.25; continue; }
      it.t = Math.min(1, it.t + dt * 1.6);
      const k = it.t;
      const drop = (1 - k) * 1.2 * Math.abs(Math.cos(k * Math.PI * 1.5));
      it.g.position.y = it.baseY + drop;
      it.halo.material.opacity = 0.75 + Math.sin(t * 2.4 + it.g.position.z) * 0.25;
    }
  }
}

let _halo = null;
function haloTex() {
  if (_halo) return _halo;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,230,180,0.9)'); g.addColorStop(0.4, 'rgba(255,200,130,0.3)'); g.addColorStop(1, 'rgba(255,180,100,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  _halo = new THREE.CanvasTexture(c);
  return _halo;
}
