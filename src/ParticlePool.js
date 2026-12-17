/**
 * ParticlePool.js
 * Pre-allocated particle buffers (no per-frame allocation): foam wakes behind
 * boats, and pale wisps when something strange leaves. Also a pooled set of
 * DOM popups projected from world space.
 */
import * as THREE from 'three';

const vert = `
  attribute float aAlpha; attribute float aSize; attribute vec3 aColor;
  varying float vAlpha; varying vec3 vColor;
  uniform float uScale;
  void main(){
    vAlpha = aAlpha; vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;
const frag = `
  varying float vAlpha; varying vec3 vColor;
  void main(){
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.1, d) * vAlpha;
    gl_FragColor = vec4(vColor * a, a);
  }`;

export class ParticlePool {
  constructor(scene, count = 2400) {
    this.n = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.alpha = new Float32Array(count);
    this.size = new Float32Array(count);
    this.life = new Float32Array(count);
    this.maxLife = new Float32Array(count);
    this.baseAlpha = new Float32Array(count);
    this.grow = new Float32Array(count);
    this.drag = new Float32Array(count);   // per-second velocity damping
    this.cursor = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag,
      uniforms: { uScale: { value: 300 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.camPos = new THREE.Vector3();
    this.fogNear = 30; this.fogFar = 90;
  }

  emit(x, y, z, vx, vy, vz, life, size, alpha, r, g, b, grow = 0.6, drag = 1.8) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.life[i] = life; this.maxLife[i] = life;
    this.size[i] = size; this.baseAlpha[i] = alpha; this.grow[i] = grow; this.drag[i] = drag;
  }

  /**
   * Foam off a moving boat: one fleck each side of the stern, sliding outward
   * and slowing, so the trail opens into a V behind her and lingers on the water.
   * Lit boats (strength 1) throw a wider, brighter wake with a little wash between.
   */
  wake(x, z, heading, strength, size = 1) {
    const fx = Math.cos(heading), fz = Math.sin(heading);
    const px = -fz, pz = fx;
    const out = 0.22 + strength * 0.38;
    for (const side of [-1, 1]) {
      const j = 0.85 + Math.random() * 0.3;
      this.emit(x + px * side * 0.16 * size, 0.1, z + pz * side * 0.16 * size,
        (px * side * out - fx * 0.06) * j, 0, (pz * side * out - fz * 0.06) * j,
        3.6 + strength * 2.4, 0.16 + 0.08 * size, 0.16 + strength * 0.2, 0.8, 0.88, 0.87, 0.16 + strength * 0.1, 0.45);
    }
    if (strength > 0.3 && Math.random() < 0.6) {
      this.emit(x - fx * 0.1, 0.1, z - fz * 0.1, -fx * 0.05, 0, -fz * 0.05,
        2.2, 0.22 * size, 0.14 * strength, 0.82, 0.9, 0.88, 0.2, 1.2);
    }
  }

  /** A whitecap: a brief fleck of foam on the open water. */
  whitecap(x, z) {
    for (let k = 0; k < 3; k++) {
      this.emit(x + (Math.random() - 0.5) * 0.8, 0.14, z + (Math.random() - 0.5) * 0.3, 0.25, 0, 0.05,
        1.0 + Math.random() * 0.8, 0.35 + Math.random() * 0.3, 0.22, 0.8, 0.86, 0.88, 0.25);
    }
  }

  /** Pale rising wisps when a strange boat is gone. */
  wisps(x, z, n = 40, color = [0.7, 0.85, 0.9]) {
    for (let k = 0; k < n; k++) {
      this.emit(x + (Math.random() - 0.5) * 1.6, 0.2 + Math.random() * 1.2, z + (Math.random() - 0.5) * 1.6,
        (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 0.4,
        1.8 + Math.random() * 1.5, 0.6 + Math.random() * 0.5, 0.55, color[0], color[1], color[2], -0.1);
    }
  }

  update(dt, camera, fog) {
    this.camPos.copy(camera.position);
    const near = fog.near, far = fog.far;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const dr = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= dr; this.vel[k + 2] *= dr;
      this.size[i] += this.grow[i] * dt;
      const f = this.life[i] / this.maxLife[i];
      const dx = this.pos[k] - this.camPos.x, dy = this.pos[k + 1] - this.camPos.y, dz = this.pos[k + 2] - this.camPos.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const fogK = 1 - THREE.MathUtils.clamp((d - near) / (far - near), 0, 1);
      this.alpha[i] = this.baseAlpha[i] * Math.min(1, f * 2) * fogK;
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = true; a.aAlpha.needsUpdate = true; a.aSize.needsUpdate = true; a.aColor.needsUpdate = true;
  }
}

/** Pooled DOM popups that rise and fade above world positions. */
export class PopupPool {
  constructor(layer, size = 24) {
    this.layer = layer;
    this.nodes = [];
    for (let i = 0; i < size; i++) {
      const el = document.createElement('div');
      el.className = 'popup';
      el.style.display = 'none';
      layer.appendChild(el);
      this.nodes.push({ el, t: 0, life: 0, world: new THREE.Vector3() });
    }
    this.cursor = 0;
    this.v = new THREE.Vector3();
  }

  show(world, text, kind = 'coin') {
    const n = this.nodes[this.cursor]; this.cursor = (this.cursor + 1) % this.nodes.length;
    n.world.copy(world); n.t = 0; n.life = 2.2;
    n.el.textContent = text;
    n.el.dataset.kind = kind;
    n.el.style.display = 'block';
    n.w = n.el.offsetWidth || 120;   // kept on screen: a call near the edge is not cut off
  }

  update(dt, camera, w, h) {
    for (const n of this.nodes) {
      if (n.life <= 0) continue;
      n.t += dt;
      if (n.t >= n.life) { n.life = 0; n.el.style.display = 'none'; continue; }
      this.v.copy(n.world).project(camera);
      const half = (n.w || 120) / 2 + 8;
      const x = Math.min(Math.max((this.v.x * 0.5 + 0.5) * w, half), w - half);
      const y = (-this.v.y * 0.5 + 0.5) * h - n.t * 26;
      const p = n.t / n.life;
      const o = p < 0.12 ? p / 0.12 : p > 0.75 ? (1 - p) / 0.25 : 1;
      n.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      n.el.style.opacity = o.toFixed(2);
    }
  }
}
