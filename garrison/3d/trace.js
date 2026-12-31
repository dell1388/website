/** What is left behind and what hangs in the air: tracks and scorch marks, the trail of a shell, snow and ash on the wind. */
import { BufferGeometry, BufferAttribute, Mesh, Points, CylinderGeometry, MeshLambertMaterial, ShaderMaterial, CanvasTexture, SRGBColorSpace, DynamicDrawUsage, AdditiveBlending, NormalBlending, DoubleSide, Vector3, Color } from './vendor/three.js';

/** Flat pictures laid on the ground and on walls, the oldest making room for the newest. */
export class Marks {
  constructor(scene, ground, n = 1100) {
    this.ground = ground; this.n = n; this.next = 0; this.used = 0; this.run = { l: null, r: null };
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
    // left: a length of track. right: soot
    for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(48,40,30,0.62)'; g.fillRect(10, i * 16 + 2, 108, 8); g.fillStyle = 'rgba(48,40,30,0.3)'; g.fillRect(16, i * 16 + 10, 96, 6); }
    for (let i = 0; i < 60; i++) { const a = Math.random() * 6.28, d = Math.random() ** 1.4 * 46, r = 6 + Math.random() * 15, x = 192 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(22,18,14,0.4)'); q.addColorStop(1, 'rgba(22,18,14,0)'); g.fillStyle = q; g.fillRect(128, 0, 128, 128); }
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
    const b = this.geo = new BufferGeometry(), at = (k, s) => { const a = new BufferAttribute(new Float32Array(n * 4 * s), s); a.setUsage(DynamicDrawUsage); b.setAttribute(k, a); return a; };
    this.pos = at('position', 3); this.nor = at('normal', 3); this.uv = at('uv', 2);
    const idx = new Uint16Array(n * 6); for (let i = 0; i < n; i++) { idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6); } b.setIndex(new BufferAttribute(idx, 1)); b.setDrawRange(0, 0);
    const o = new Mesh(b, new MeshLambertMaterial({ map, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); o.frustumCulled = false; o.receiveShadow = true; o.renderOrder = 2; scene.add(o);
  }

  _quad(pts, n, u0, u1) {
    const i = this.next * 4; this.next = (this.next + 1) % this.n; this.used = Math.min(this.n, this.used + 1);
    pts.forEach((p, k) => { this.pos.setXYZ(i + k, ...p); this.nor.setXYZ(i + k, ...n); this.uv.setXY(i + k, k === 0 || k === 3 ? u0 : u1, k < 2 ? 0 : 1); });
    for (const a of [this.pos, this.nor, this.uv]) { a.needsUpdate = true; } this.geo.setDrawRange(0, this.used * 6);
  }

  /** The two tracks of a tank, a stretch at a time. */
  tread(x, z, a, d) {
    const c = Math.cos(a), s = Math.sin(a), w = d.track.w / 2, h = (px, pz) => [px, this.ground.height(px, pz) + 0.03, pz];
    for (const [k, side] of [['l', -1], ['r', 1]]) {
      const zz = d.track.z * side, mx = x - s * zz, mz = z + c * zz, was = this.run[k], far = was ? Math.hypot(mx - was.x, mz - was.z) : 0;
      if (was && far < 0.9) { continue; }
      const now = { x: mx, z: mz, a: h(mx + s * w, mz - c * w), b: h(mx - s * w, mz + c * w) };
      if (was && far < 2.4) { this._quad([was.a, was.b, now.b, now.a], [0, 1, 0], 0.02, 0.48); }
      this.run[k] = now;
    }
  }

  lift() { this.run = { l: null, r: null }; }

  /** On other ground from now on (steppe.js): what was left on the last stays behind. */
  on(ground) { this.ground = ground; this.next = this.used = 0; this.geo.setDrawRange(0, 0); this.lift(); }

  /** Soot where a shell went in: at p, facing n, r across. */
  scorch(p, n, r) {
    const N = new Vector3(...n).normalize(), u = Math.abs(N.y) < 0.9 ? new Vector3(0, 1, 0).cross(N).normalize() : new Vector3(1, 0, 0), v = N.clone().cross(u), a = Math.random() * 6.28, o = p.clone().addScaledVector(N, 0.035);
    this._quad([0, 1, 2, 3].map((i) => { const q = a + (i * Math.PI) / 2; return o.clone().addScaledVector(u, Math.cos(q) * r).addScaledVector(v, Math.sin(q) * r).toArray(); }), n, 0.52, 0.98);
  }
}

/** The streak a shell leaves for half a second. */
export class Trails {
  constructor(scene, n = 14) {
    const g = new CylinderGeometry(1, 1, 1, 5, 1, true); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5);
    this.pool = Array.from({ length: n }, () => {
      const m = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { k: { value: 0 }, c: { value: new Color() } },
        vertexShader: 'varying float u; void main(){ u = position.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float u; uniform float k; uniform vec3 c; void main(){ gl_FragColor = vec4(c, k * u * u); }' }));
      m.visible = false; m.frustumCulled = false; scene.add(m); return { m, live: null, t: 0 };
    });
  }

  _start(b) { const q = this.pool.find((o) => !o.live && o.t <= 0) || this.pool.reduce((a, o) => (o.t < a.t ? o : a)); q.live = b; q.from = b.tip.clone(); q.head = b.p.clone(); q.t = 0.45; q.r = 0.035 + b.gun / 2600; q.m.material.uniforms.c.value.set(b.team === 'player' ? (this.snow ? '#ff9a2e' : '#ffd9a0') : this.snow ? '#e8481c' : '#ff9a6a'); b.trail = q; }

  /** Over snow light adds nothing to white: there they are painted on, and stronger. */
  white(on) { this.snow = on; for (const q of this.pool) { q.m.material.blending = on ? NormalBlending : AdditiveBlending; } }

  /** A shell struck something at b.p: its trail ends there, even if nobody ever saw it in the air. */
  end(b) {
    if (!b.trail && b.v.dot(b.p.clone().sub(b.tip)) > 0) { this._start(b); }
    const q = b.trail; if (q && q.live === b) { q.head.copy(b.p); q.live = null; }
  }

  /** `list`: the shells in the air. A trail outlives its shell. */
  step(dt, list) {
    for (const b of list) { if (!b.trail && !b.spent && b.inside <= 0) { this._start(b); } }
    for (const q of this.pool) {
      if (q.live) { q.head.copy(q.live.at || q.live.p); if (q.live.spent || !list.includes(q.live)) { q.live = null; } } else if (q.t > 0) { q.t -= dt; }
      q.m.visible = q.t > 0; if (!q.m.visible) { continue; }
      const len = Math.min(q.from.distanceTo(q.head), 90); if (len < 0.5) { q.m.visible = false; continue; }
      const d = q.head.clone().sub(q.from).normalize(); q.m.position.copy(q.head).addScaledVector(d, -len); q.m.lookAt(q.head); q.m.scale.set(q.r, q.r, len); q.m.material.uniforms.k.value = 0.5 * Math.min(1, q.t / 0.45);
    }
  }
}

/** Flakes in a box round the camera: one that drifts out on one side comes in on the other. */
export class Snow {
  constructor(scene, n) {
    const p = new Float32Array(n * 3), k = new Float32Array(n * 2); for (let i = 0; i < n; i++) { p.set([Math.random() * 56, Math.random() * 24, Math.random() * 56], i * 3); k.set([Math.random(), Math.random() < 0.35 ? 1 : 0], i * 2); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('k', new BufferAttribute(k, 2));
    this.u = { t: { value: 0 }, eye: { value: new Vector3() }, scale: { value: 800 } };
    const o = new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: `attribute vec2 k; uniform float t, scale; uniform vec3 eye; varying vec4 c;
        void main(){ vec3 b = vec3(56.0, 24.0, 56.0), w = vec3(t * (1.6 + k.x) + sin(t * 0.7 + k.x * 40.0) * 0.8, -t * (0.7 + 0.8 * k.x), t * (0.5 + 0.5 * k.x) + cos(t * 0.5 + k.x * 60.0) * 0.8);
          vec3 p = mod(position + w - eye + b * 0.5, b) - b * 0.5 + eye; vec4 q = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q;
          float d = -q.z; gl_PointSize = clamp((0.035 + 0.035 * k.x) * scale / max(0.5, d), 1.0, 7.0); c = vec4(k.y > 0.5 ? vec3(0.16, 0.15, 0.13) : vec3(0.95, 0.96, 0.97), (k.y > 0.5 ? 0.5 : 0.75) * smoothstep(1.0, 4.0, d) * (1.0 - smoothstep(18.0, 28.0, d))); }`,
      fragmentShader: 'varying vec4 c; void main(){ vec2 u = gl_PointCoord - 0.5; float r = dot(u, u); if (r > 0.25) discard; gl_FragColor = vec4(c.rgb, c.a * (1.0 - r * 3.0));\n#include <colorspace_fragment>\n}' }));
    o.frustumCulled = false; o.renderOrder = 7; this.o = o; scene.add(o);
  }

  step(dt, cam, h) { this.u.t.value += dt; this.u.eye.value.copy(cam.position); this.u.scale.value = h / (2 * Math.tan((cam.fov * Math.PI) / 360)); }
}
