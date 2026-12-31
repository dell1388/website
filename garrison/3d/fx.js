/** Smoke, fire, sparks, flying masonry and tracers. Two clouds of points and a few pools: nothing is made while you play. */
import {
  Points, BufferGeometry, BufferAttribute, ShaderMaterial, InstancedMesh, Mesh, BoxGeometry, CylinderGeometry, MeshLambertMaterial, MeshBasicMaterial, PointLight,
  AdditiveBlending, NormalBlending, DynamicDrawUsage, CanvasTexture, Color, Vector2, Vector3, Matrix4, Quaternion, Euler,
} from './vendor/three.js';

const R = (a, b) => a + Math.random() * (b - a);

function puffPicture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * 6.28, d = Math.random() * 26, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 18 + Math.random() * 18, q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, 'rgba(255,255,255,0.20)'); q.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = q; g.fillRect(0, 0, 128, 128);
  }
  return new CanvasTexture(c);
}

class Cloud {
  constructor(n, picture, blending, fog) {
    this.n = n; this.next = 0; this.list = Array.from({ length: n }, () => null);
    const g = this.g = new BufferGeometry(), at = (k, s) => { const b = new BufferAttribute(new Float32Array(n * s), s); b.setUsage(DynamicDrawUsage); g.setAttribute(k, b); return b; };
    this.pos = at('position', 3); this.col = at('tint', 4); this.dim = at('dim', 2);
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending, uniforms: { map: { value: picture }, scale: { value: 800 }, clear: { value: 3 }, fogC: { value: new Color(fog) }, fogR: { value: new Vector2(60, 380) } },
      vertexShader: `attribute vec4 tint; attribute vec2 dim; varying vec4 vC; varying float vR, vD; uniform float scale, clear;
        void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vD = -p.z; gl_Position = projectionMatrix * p; gl_PointSize = min(900.0, dim.x * scale / max(0.3, -p.z)); vC = tint; vR = dim.y;
        vC.a *= smoothstep(clear * 0.5 - 0.9, clear, vD); if (vC.a < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); } }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 fogC; uniform vec2 fogR; varying vec4 vC; varying float vR, vD;
        void main(){ vec2 u = gl_PointCoord - 0.5; float c = cos(vR), s = sin(vR); u = mat2(c, -s, s, c) * u + 0.5; float a = texture2D(map, u).a * vC.a;
        if (a < 0.004) discard; gl_FragColor = vec4(mix(vC.rgb, fogC, ${blending === NormalBlending ? 'clamp((vD - fogR.x) / (fogR.y - fogR.x), 0.0, 0.8)' : '0.0'}), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Points(g, this.mat); this.mesh.frustumCulled = false;
  }

  add(q) { this.list[this.next] = { t: 0, spin: R(-0.6, 0.6), rot: Math.random() * 6.28, drag: 1.2, rise: 0, grow: 0, ...q }; this.next = (this.next + 1) % this.n; }

  step(dt) {
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const q = this.list[i];
      if (!q) { continue; }
      q.t += dt;
      if (q.t >= q.life) { this.list[i] = null; continue; }
      const f = Math.exp(-q.drag * dt);
      q.vx *= f; q.vy = q.vy * f + q.rise * dt; q.vz *= f;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < q.floor) { q.y = q.floor; q.vy *= -0.35; q.vx *= 0.6; q.vz *= 0.6; }
      const u = q.t / q.life, a = q.a * Math.min(1, u * (q.quick ? 30 : 7)) * (1 - u) ** (q.fade || 1);
      this.pos.setXYZ(k, q.x, q.y, q.z); this.dim.setXY(k, q.size + q.grow * Math.sqrt(q.t), q.rot + q.spin * q.t);
      const c = q.to ? [0, 1, 2].map((j) => q.c[j] + (q.to[j] - q.c[j]) * Math.min(1, u * 2.2)) : q.c;
      this.col.setXYZW(k, c[0], c[1], c[2], a); k++;
    }
    this.g.setDrawRange(0, k);
    for (const b of [this.pos, this.dim, this.col]) { b.needsUpdate = true; }
  }
}

export class Fx {
  constructor(scene, block, fog) {
    this.block = block; this.scene = scene;
    const pic = puffPicture();
    this.smoke = new Cloud(1100, pic, NormalBlending, fog); this.glow = new Cloud(900, pic, AdditiveBlending, fog);
    this.bits = Array.from({ length: 150 }, () => null); this.nextBit = 0;
    this.bitMesh = new InstancedMesh(new BoxGeometry(1, 0.7, 0.8), new MeshLambertMaterial(), 150);
    this.bitMesh.castShadow = false; this.bitMesh.frustumCulled = false; this.bitMesh.setColorAt(0, new Color('#fff'));
    this.flash = new PointLight('#ffb25a', 0, 60, 1.6);
    this.streaks = Array.from({ length: 10 }, () => { const g = new CylinderGeometry(0.05, 0.02, 1, 6); g.rotateX(Math.PI / 2); const m = new Mesh(g, new MeshBasicMaterial({ color: '#fff0c8', fog: false, toneMapped: false })); m.visible = false; scene.add(m); return m; });
    scene.add(this.smoke.mesh, this.glow.mesh, this.bitMesh, this.flash);
    this.none = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < 150; i++) { this.bitMesh.setMatrixAt(i, this.none); }
    this.fires = block.fires.map((f) => ({ ...f, t: Math.random(), forever: true }));
  }

  /** Height of the picture in pixels and the field of view: points are sized by them. */
  /** `clear`: m before the eye that smoke and flame keep out of, more through a strong sight or your own gun's would fill it. */
  lens(h, fov, clear, fog) { this.far = fog.far; this.smoke.mat.uniforms.fogR.value.set(fog.near, fog.far); const k = h / (2 * Math.tan((fov * Math.PI) / 360)); for (const q of [this.smoke, this.glow]) { q.mat.uniforms.clear.value = Math.max(3, clear); } this.smoke.mat.uniforms.scale.value = k; this.glow.mat.uniforms.scale.value = k; }

  /** Air of another color; and dust that is snow. */
  air(c) { for (const q of [this.smoke, this.glow]) { q.mat.uniforms.fogC.value.copy(c); } }
  white(on) { this.snow = on; this.soil = on ? [0.86, 0.89, 0.92] : [0.62, 0.57, 0.49]; for (const m of this.streaks) { m.material.color.set(on ? '#ff8a24' : '#fff0c8'); } }
  soil = [0.62, 0.57, 0.49];

  light(p, k, color = '#ffb25a') { this.flash.position.copy(p); this.flash.color.set(color); this.flash.intensity = k; }

  bit(p, v, size, color) {
    const i = this.nextBit; this.nextBit = (i + 1) % this.bits.length;
    this.bits[i] = { p: p.clone(), v, size, r: new Euler(R(0, 6), R(0, 6), R(0, 6)), w: [R(-9, 9), R(-9, 9), R(-9, 9)], t: 0, life: R(2, 4) };
    this.bitMesh.setColorAt(i, new Color(color)); this.bitMesh.instanceColor.needsUpdate = true;
  }

  sparks(p, d, n, speed, c = [1, 0.72, 0.3]) {
    const floor = this.block.ground.height(p.x, p.z) + 0.05;
    for (let i = 0; i < n; i++) { this.glow.add({ x: p.x, y: p.y, z: p.z, vx: (d.x + R(-0.6, 0.6)) * speed * R(0.3, 1), vy: (d.y + R(-0.4, 0.8)) * speed * R(0.3, 1), vz: (d.z + R(-0.6, 0.6)) * speed * R(0.3, 1), rise: -11, drag: 0.7, size: R(0.1, 0.24), life: R(0.25, 0.8), c, to: [0.9, 0.2, 0.03], a: 1, quick: true, floor }); }
  }

  puff(p, n, { v = [0, 1, 0], spread = 2, size = 1, grow = 2, life = 1.5, c = [0.55, 0.52, 0.47], a = 0.5, rise = 0.3, drag = 1.8 } = {}) {
    for (let i = 0; i < n; i++) { this.smoke.add({ x: p.x + R(-0.2, 0.2), y: p.y + R(-0.1, 0.2), z: p.z + R(-0.2, 0.2), vx: v[0] + R(-spread, spread), vy: v[1] + R(-spread * 0.3, spread * 0.8), vz: v[2] + R(-spread, spread), rise, drag, size: size * R(0.7, 1.3), grow: grow * R(0.7, 1.3), life: life * R(0.7, 1.3), c: c.map((q) => q * R(0.85, 1.1)), a }); }
  }

  /** A gun goes off. */
  muzzle(p, d, gun) {
    const k = gun / 105;
    this.light(p, 420 * k);
    for (let i = 0; i < 9; i++) { const s = i / 9; this.glow.add({ x: p.x + d.x * s * 1.6 * k, y: p.y + d.y * s * 1.6 * k, z: p.z + d.z * s * 1.6 * k, vx: d.x * 14 * s, vy: d.y * 14 * s, vz: d.z * 14 * s, drag: 7, size: (1.5 - s * 0.7) * k, grow: 2.2, life: R(0.06, 0.14), c: [1, 0.82, 0.5], to: [1, 0.4, 0.1], a: 0.95, quick: true }); }
    for (let i = 0; i < 12; i++) { const s = R(2, 16); this.smoke.add({ x: p.x, y: p.y, z: p.z, vx: d.x * s + R(-1.4, 1.4), vy: d.y * s + R(-0.5, 1.2), vz: d.z * s + R(-1.4, 1.4), drag: 3.2, rise: 0.5, size: 0.5 * k, grow: 2.1 * k, life: R(0.7, 1.7), c: [0.74, 0.71, 0.66], a: 0.34 }); }
    // the blast lifts the dust under it
    const g = this.block.ground.height(p.x, p.z);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283, s = R(3, 7) * k; this.smoke.add({ x: p.x + Math.cos(a) * 0.8, y: g + 0.2, z: p.z + Math.sin(a) * 0.8, vx: Math.cos(a) * s + d.x * 2, vy: R(0.2, 1), vz: Math.sin(a) * s + d.z * 2, drag: 2.6, size: 0.7, grow: 2 * k, life: R(0.8, 1.8), c: this.soil, a: 0.3 }); }
  }

  /** A shell meets a house, or the street. */
  wall(h, d, gun, color) {
    const k = gun / 105, p = new Vector3(h.x + h.nx * 0.2, h.y + h.ny * 0.2, h.z + h.nz * 0.2), n = [h.nx, h.ny, h.nz];
    this.light(p, 150 * k);
    this.glow.add({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, size: 1.5 * k, grow: 5, life: 0.13, c: [1, 0.8, 0.5], a: 0.9, quick: true });
    this.puff(p, 12, { v: n.map((q) => q * 3.6), spread: 2.2, size: 0.9, grow: 2.6, life: 2, c: color, a: 0.55, rise: -0.1 });
    this.puff(p, 5, { v: n.map((q) => q * 1.5 + 0.2), spread: 0.9, size: 1.2, grow: 2.4, life: 3.4, c: color.map((q) => q * 0.8), a: 0.35 });
    for (let i = 0; i < 12 * k; i++) { this.bit(p, new Vector3(n[0] * R(1, 9) + R(-3.5, 3.5), n[1] * R(3, 9) + R(1, 6.5), n[2] * R(1, 9) + R(-3.5, 3.5)), R(0.08, 0.34), new Color(...color).multiplyScalar(R(0.7, 1.2))); }
  }

  /** A shell on plate. */
  plate(p, n, d, result, gun) {
    const k = gun / 105, off = d.clone().addScaledVector(n, -2 * d.dot(n));
    if (result === 'through') {
      this.light(p, 260 * k, '#ff9a3c'); this.sparks(p, n, 34, 17);
      this.glow.add({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, size: 1.6 * k, grow: 5, life: 0.18, c: [1, 0.75, 0.35], a: 1, quick: true });
      this.puff(p, 8, { v: [n.x * 3, n.y * 3 + 1, n.z * 3], spread: 1.2, size: 0.6, grow: 1.9, life: 1.8, c: [0.16, 0.14, 0.12], a: 0.6, rise: 1 });
    } else {
      this.light(p, 120 * k, '#fff0d0'); this.sparks(p, result === 'ricochet' ? off : n, result === 'ricochet' ? 26 : 18, result === 'ricochet' ? 26 : 11, [1, 0.92, 0.7]);
      this.puff(p, 4, { v: [n.x * 2, n.y * 2, n.z * 2], spread: 1, size: 0.4, grow: 1.3, life: 0.8, c: [0.7, 0.68, 0.64], a: 0.4 });
    }
  }

  /** A few sparks off a shell on its way. */
  shed(b, dt) {
    const v = b.v.length(), n = Math.ceil(v * dt * 0.35 * Math.max(0.6, b.gun / 105)), d = b.v;
    for (let i = 0; i < n; i++) { const s = Math.random() * dt; this.glow.add({ x: b.p.x + d.x * s, y: b.p.y + d.y * s, z: b.p.z + d.z * s, vx: d.x * 0.03 + R(-2, 2), vy: d.y * 0.03 + R(-1, 2), vz: d.z * 0.03 + R(-2, 2), rise: -4, drag: 1, size: R(0.06, 0.14), life: R(0.15, 0.45), c: [1, 0.75, 0.35], to: [0.85, 0.2, 0.05], a: 0.9, quick: true }); }
  }

  blow(p) {
    this.light(p, 1500, '#ff8a30');
    for (let i = 0; i < 26; i++) { this.glow.add({ x: p.x + R(-1, 1), y: p.y + R(0, 1), z: p.z + R(-1, 1), vx: R(-7, 7), vy: R(1, 12), vz: R(-7, 7), drag: 2.4, size: R(1.4, 3), grow: 3, life: R(0.25, 0.75), c: [1, 0.72, 0.3], to: [0.8, 0.18, 0.03], a: 0.85, quick: true }); }
    this.puff(p, 26, { v: [0, 5, 0], spread: 5, size: 2, grow: 3.8, life: 4, c: [0.11, 0.1, 0.09], a: 0.7, rise: 0.9, drag: 1.2 });
    this.sparks(p, new Vector3(0, 1, 0), 60, 22);
    for (let i = 0; i < 26; i++) { this.bit(p, new Vector3(R(-9, 9), R(4, 14), R(-9, 9)), R(0.1, 0.4), i % 2 ? '#2b2620' : '#6b5c40'); }
  }

  /** Dust off the tracks. */
  dust(x, y, z, k) { this.smoke.add({ x: x + R(-0.3, 0.3), y: y + 0.15, z: z + R(-0.3, 0.3), vx: R(-0.6, 0.6), vy: R(0.2, 0.9), vz: R(-0.6, 0.6), drag: 1.1, size: 0.5, grow: 1.4, life: R(0.9, 1.9), c: this.soil, a: 0.26 * k }); }

  /** Water thrown up by the tracks of whoever wades. */
  spray(x, y, z, k) { for (let i = 0; i < 3; i++) { this.smoke.add({ x: x + R(-0.5, 0.5), y: y + 0.1, z: z + R(-0.5, 0.5), vx: R(-1, 1), vy: R(1.2, 2.8) * k, vz: R(-1, 1), drag: 1.5, rise: -5, size: 0.28, grow: 0.8, life: R(0.4, 0.8), c: [0.8, 0.86, 0.88], a: 0.32 * k }); } }

  exhaust(p, k) { this.smoke.add({ x: p.x, y: p.y, z: p.z, vx: R(-0.3, 0.3), vy: R(0.6, 1.4), vz: R(-0.3, 0.3), drag: 0.8, rise: 0.4, size: 0.25, grow: 0.9, life: R(0.6, 1.2), c: [0.22, 0.21, 0.2], a: 0.12 + 0.24 * k }); }

  burn(at, secs, k = 1, every = 0.14) { const f = { at, t: 0, k, left: secs, every }; this.fires.push(f); return f; }

  /** Every fire out, but those that belong to the city. */
  douse() { this.fires = this.fires.filter((f) => f.forever); }

  tracer(i, p, v) {
    const m = this.streaks[i]; m.visible = !!p;
    if (p) { m.position.copy(p); m.lookAt(p.x - v.x, p.y - v.y, p.z - v.z); m.scale.set(1.3, 1.3, 7); }
  }

  step(dt, eye) {
    this.flash.intensity *= Math.exp(-15 * dt);
    this.fires = this.fires.filter((f) => f.forever || (f.left -= dt) > 0);
    for (const f of this.fires) {
      const p = f.at ? f.at() : f, d = Math.hypot(p.x - eye.x, p.z - eye.z);
      f.t -= dt;
      if (f.t > 0) { continue; }
      if (d > this.far) { f.t = 1; continue; }
      f.t = d > 300 ? 0.8 : d > 90 ? 0.34 : f.every;                    // from far off fewer puffs, and bigger ones
      const k = f.k, far = d > 300 ? 2.2 : d > 90 ? 1.5 : 1;
      this.smoke.add({ x: p.x + R(-0.5, 0.5) * k, y: p.y + 0.8, z: p.z + R(-0.5, 0.5) * k, vx: 0.9 + R(-0.4, 0.4), vy: R(2, 3.4), vz: 0.4 + R(-0.4, 0.4), drag: 0.12, rise: 0.12, size: 1.1 * k * far, grow: 1.5 * k * far, life: R(3.5, 6), c: [0.13, 0.12, 0.11], to: [0.36, 0.34, 0.32], a: 0.42 });
      if (d < 120) { this.glow.add({ x: p.x + R(-0.7, 0.7) * k, y: p.y + R(0.1, 0.5), z: p.z + R(-0.7, 0.7) * k, vx: 0.2, vy: R(1.5, 3), vz: 0.1, drag: 0.6, size: R(1.3, 2.4) * k, grow: -0.7, life: R(0.4, 0.9), c: [1, 0.62, 0.2], to: [0.9, 0.2, 0.02], a: 1, quick: true }); }
    }
    this.smoke.step(dt); this.glow.step(dt);
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3();
    let any = false;
    this.bits.forEach((b, i) => {
      if (!b) { return; }
      any = true; b.t += dt;
      if (b.t > b.life) { this.bits[i] = null; this.bitMesh.setMatrixAt(i, this.none); return; }
      const g = this.block.ground.height(b.p.x, b.p.z) + b.size * 0.3;
      if (b.p.y > g || b.v.y > 0) { b.v.y -= 14 * dt; b.p.addScaledVector(b.v, dt); b.r.x += b.w[0] * dt; b.r.y += b.w[1] * dt; b.r.z += b.w[2] * dt; }
      if (b.p.y <= g) { b.p.y = g; b.v.multiplyScalar(0.4); b.v.y = Math.abs(b.v.y) > 0.8 ? Math.abs(b.v.y) * 0.6 : 0; b.w = b.w.map((u) => u * 0.4); }
      m.compose(b.p, q.setFromEuler(b.r), s.setScalar(b.size * Math.min(1, (b.life - b.t) * 3))); this.bitMesh.setMatrixAt(i, m);
    });
    if (any) { this.bitMesh.instanceMatrix.needsUpdate = true; }
  }
}
