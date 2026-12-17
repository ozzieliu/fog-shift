/**
 * VisitorManager.js
 * Townsfolk come down to the water with a lantern when they have something to
 * say. A speech mark floats over them; tap it (or them) to hear the line. If
 * left alone they wait a while, go home, and the keeper writes down what they
 * came to say. At most one visit at a time, spaced out so it stays a moment.
 */
import * as THREE from 'three';
import { VISITS, TOWNSFOLK, TOWN_NAMES } from './config.js';
import { heightAt } from './DioramaBuilder.js';

// Where each person lives and where they stand to talk (world x, z)
const PLACES = {
  maud:   { home: [8.0, 9.6],  spot: [9.3, 9.2] },
  ezra:   { home: [7.4, 7.9],  spot: [8.6, 9.5] },
  kit:    { home: [-2.9, 9.9], spot: [-1.6, 8.6] },
  hollis: { home: [7.4, 15.0], spot: [9.2, 11.6] },
};
const COATS = { maud: 0x6b2f3a, ezra: 0x2f4a5c, kit: 0x8a6a2e, hollis: 0x1f2328 };

export class VisitorManager {
  constructor(scene, state, camera, layer, onHear) {
    this.scene = scene;
    this.state = state;
    this.camera = camera;
    this.onHear = onHear;              // (line, heard:boolean) => void
    this.queue = [];
    this.gap = 25;                     // seconds before the first visit may start
    this.active = null;
    this._v = new THREE.Vector3();
    this.figures = {};
    for (const who of Object.keys(PLACES)) this.figures[who] = this.makeFigure(who);
    // The speech mark is a real button, so it is easy to hit with a thumb
    this.mark = document.createElement('button');
    this.mark.className = 'visit-mark';
    this.mark.type = 'button';
    this.mark.textContent = '…';
    this.mark.setAttribute('aria-label', 'Hear what they came to say');
    this.mark.addEventListener('click', (e) => { e.stopPropagation(); this.hear(); });
    layer.appendChild(this.mark);
  }

  makeFigure(who) {
    const g = new THREE.Group();
    const coat = new THREE.MeshStandardMaterial({ color: COATS[who], roughness: 0.9, flatShading: true });
    const small = who === 'kit' ? 0.78 : 1;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.2, 0.55, 7), coat); body.position.y = 0.28; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd8b49a, roughness: 0.8 })); head.position.y = 0.64; g.add(head);
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.07, 8), new THREE.MeshStandardMaterial({ color: 0x24221f })); hat.position.y = 0.73; g.add(hat);
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffd08a }));
    lantern.position.set(0.22, 0.34, 0.05); g.add(lantern);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffc070, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }));
    halo.scale.setScalar(1.3); halo.position.copy(lantern.position); g.add(halo);
    g.scale.setScalar(1.5 * small);
    g.visible = false;
    this.scene.add(g);
    return { g, halo };
  }

  /** Ask for a visit. line = { who, text, key }. */
  request(line) {
    if (!line) return;
    this.queue.push(line);
    if (this.queue.length > VISITS.queueMax) {
      const dropped = this.queue.shift();
      this.onHear(dropped, false);     // goes straight into the Logbook
    }
  }

  start(line) {
    const p = PLACES[line.who];
    const f = this.figures[line.who];
    const [hx, hz] = p.home, [sx, sz] = p.spot;
    this.active = { line, f, from: new THREE.Vector3(hx, 0, hz), to: new THREE.Vector3(sx, 0, sz), t: 0, phase: 'in', wait: VISITS.waitSecs };
    f.g.visible = true;
    f.g.position.set(hx, heightAt(hx, hz), hz);
  }

  /** The keeper hears them out. */
  hear() {
    const a = this.active;
    if (!a || a.phase === 'out' || a.heard) return;
    a.heard = true;
    a.phase = 'out'; a.t = 0;
    this.onHear(a.line, true);
  }

  /** Screen-space pick on the figure. Returns true if hit. */
  pick(clientX, clientY, rect) {
    const a = this.active;
    if (!a || a.phase === 'out') return false;
    this._v.copy(a.f.g.position); this._v.y += 0.8;
    this._v.project(this.camera);
    const x = rect.left + (this._v.x * 0.5 + 0.5) * rect.width;
    const y = rect.top + (-this._v.y * 0.5 + 0.5) * rect.height;
    return Math.hypot(x - clientX, y - clientY) < 36;
  }

  update(dt, t, playing) {
    const a = this.active;
    if (!a) {
      this.mark.classList.remove('on');
      if (!playing) return;
      this.gap -= dt;
      if (this.gap <= 0 && this.queue.length) { this.start(this.queue.shift()); }
      return;
    }
    const g = a.f.g;
    const walk = (from, to) => {
      const d = from.distanceTo(to);
      a.t = Math.min(1, a.t + dt * 0.9 / Math.max(0.5, d));
      const x = from.x + (to.x - from.x) * a.t, z = from.z + (to.z - from.z) * a.t;
      g.position.set(x, heightAt(x, z) + Math.abs(Math.sin(a.t * d * 7)) * 0.04, z);
      g.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      return a.t >= 1;
    };
    if (a.phase === 'in') { if (walk(a.from, a.to)) { a.phase = 'wait'; g.rotation.y = 0; } }
    else if (a.phase === 'wait') {
      a.wait -= dt;
      if (a.wait <= 0) { a.phase = 'out'; a.t = 0; this.onHear(a.line, false); }
    } else if (a.phase === 'out') {
      if (walk(a.to, a.from)) {
        g.visible = false;
        this.active = null;
        this.gap = VISITS.gapSecs * (this.state?.levels?.school ? 0.6 : 1);
      }
    }
    a.f.halo.material.opacity = 0.65 + Math.sin(t * 5.1) * 0.08 + Math.sin(t * 11.7) * 0.05;

    // Speech mark over their head while they have something to say
    const showMark = a.phase !== 'out';
    this.mark.classList.toggle('on', showMark);
    if (showMark) {
      this._v.copy(g.position); this._v.y += 1.55;
      this._v.project(this.camera);
      const x = (this._v.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-this._v.y * 0.5 + 0.5) * window.innerHeight - Math.abs(Math.sin(t * 2.2)) * 5;
      this.mark.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      this.mark.dataset.who = a.line.who;
    }
  }

  /** Name for the Logbook. */
  static logName(who) { return TOWN_NAMES[who] || TOWNSFOLK[who]?.name || who; }
}

let _glow = null;
function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,225,170,0.95)'); g.addColorStop(0.35, 'rgba(255,190,110,0.35)'); g.addColorStop(1, 'rgba(255,170,90,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  _glow = new THREE.CanvasTexture(c);
  return _glow;
}
