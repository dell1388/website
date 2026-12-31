/*
 * THE TANKS
 * =========
 * Shapes in metres, read off drawings: x forward, y up, z to the right, the hull's middle at 0. They are
 * written down in axis.js, east.js, west.js, allies.js and others.js, from the parts in parts.js.
 * `armor` holds the same shapes as closed boxes for the shells: hull and turret, each face known by the way
 * it looks (front, side, rear, roof). plates.js gives each its name and its thickness.
 */
import { Mesher, shade, mix } from './mesh.js';
import {
  Group, Mesh, LineSegments, BufferGeometry, Float32BufferAttribute, MeshLambertMaterial, MeshBasicMaterial, BoxGeometry, LineBasicMaterial,
  ShaderMaterial, BackSide, Matrix4, Color, Vector2, Vector3, Quaternion, NotEqualStencilFunc, AlwaysStencilFunc, ReplaceStencilOp,
} from './vendor/three.js';
import { gear, gears, shift, tipped, tippedDesign, trackZones, KEYS } from './parts.js';
import * as axis from './axis.js';
import * as east from './east.js';
import * as west from './west.js';
import * as allies from './allies.js';
import * as others from './others.js';
import { armored } from './plates.js';

const DESIGNS = { ...axis, ...east, ...west, ...allies, ...others };

/** Where a line enters a closed shape: { t, f: the face }, or null. */
export function enter(faces, o, d) {
  let near = -Infinity, far = Infinity, hit = null;
  for (const f of faces) {
    const dist = f.n[0] * o.x + f.n[1] * o.y + f.n[2] * o.z - f.d, rate = f.n[0] * d.x + f.n[1] * d.y + f.n[2] * d.z;
    if (Math.abs(rate) < 1e-9) { if (dist > 0) { return null; } continue; }
    const t = -dist / rate;
    if (rate < 0) { if (t > near) { near = t; hit = f; } } else if (t < far) { far = t; }
  }
  return near > far || far < 0 || !hit ? null : { t: near, f: hit };
}

/** Normals shared by every face that meets at a corner: what the outline is pushed out along. */
function smooth(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, sum = new Map(), out = new Float32Array(p.count * 3);
  const key = (i) => `${Math.round(p.getX(i) * 200)},${Math.round(p.getY(i) * 200)},${Math.round(p.getZ(i) * 200)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), s = sum.get(k) || [0, 0, 0]; s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); sum.set(k, s); }
  for (let i = 0; i < p.count; i++) { const s = sum.get(key(i)), l = Math.hypot(...s) || 1; out.set([s[0] / l, s[1] / l, s[2] / l], i * 3); }
  const g = new BufferGeometry();
  g.setAttribute('position', p); g.setAttribute('normal', new Float32BufferAttribute(out, 3));
  return g;
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** How far the hull and tracks reach at the height of a wall's foot: ahead, behind and to a side of the middle, m. Hooks and aerials don't count. */
function footprint(d) {
  const x = [], z = [];
  for (const p of [d.hull.pos, d.far.g.attributes.position.array]) {
    for (let i = 0; i < p.length; i += 9) {
      const y = (p[i + 1] + p[i + 4] + p[i + 7]) / 3; if (y < 0.1 || y > 1.7) { continue; }
      const [ux, uy, uz, vx, vy, vz] = [3, 4, 5, 6, 7, 8].map((k) => p[i + k] - p[i + (k % 3)]), area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      for (const k of [0, 3, 6]) { x.push([p[i + k], area]); z.push([Math.abs(p[i + k + 2]), area]); }
    }
  }
  // the last few thousandths of it are hooks
  const end = (l, s) => { l.sort((a, b) => (a[0] - b[0]) * s); const all = l.reduce((q, e) => q + e[1], 0); let sum = 0; for (const [v, a] of l) { sum += a; if (sum > all * 0.004) { return v; } } return 0; };
  return { f: end(x, -1), b: -end(x, 1), hw: end(z, -1) };
}

/** What every tank of a kind shares: shapes are worked out once. Turret and gun go from where they were drawn to their pivots. */
const built = new Map();
function design(id) {
  if (!built.has(id)) {
    const d = DESIGNS[id](), r = d.ring, p = d.trunnion;
    shift(d.turret, r); shift(d.gun, p); if (d.rock) { shift(d.rock, p); }
    for (const faces of d.armor.turret) { for (const f of faces) { f.d -= f.n[0] * r[0] + f.n[1] * r[1] + f.n[2] * r[2]; } }
    d.plates = armored(id, d);
    d.muzzle -= p[0]; d.trunnion = p.map((v, i) => v - r[i]);
    d.shapes = [d.hull, d.turret, d.gun, ...(d.rock ? [d.rock] : [])].map((m) => { const g = m.geometry(); return { g, edge: m.edges(28), rim: smooth(g) }; });
    if (d.tips) { d.near = gears(d); d.far = gears(d, true); d.trackPlates = KEYS.map((q) => armored(id, { ...d, armor: { ...d.armor, hull: [...d.armor.hull.slice(0, -2), ...trackZones(tippedDesign(d, q).track, d.wheels)] } }).filter((s) => s.track)); } else { d.near = gear(d); d.far = gear(d, true); } d.foot = footprint(d);
    built.set(id, d);
  }
  return built.get(id);
}

/** A tank you can put in a scene and pose. */
/** The same tank burnt out, for the streets: [corner, corner, corner, normal, colour]... about the middle of its hull, on the ground. */
const hulks = new Map();
export function hulk(id) {
  if (!hulks.has(id)) {
    const d = design(id), out = [], mid = (d.foot.f - d.foot.b) / 2, a = 0.5, c = Math.cos(a), s = Math.sin(a), g = -0.13, cg = Math.cos(g), sg = Math.sin(g), [rx, ry, rz] = d.ring, [tx, ty, tz] = d.trunnion;
    const none = (v) => v, turret = ([x, y, z]) => [x * c - z * s + rx, y + ry, x * s + z * c + rz], gun = ([x, y, z]) => turret([x * cg - y * sg + tx, x * sg + y * cg + ty, z + tz]);
    const add = (p, col, put) => { for (let i = 0; i < p.length; i += 9) { const [A, B, C] = [0, 3, 6].map((k) => put([p[i + k], p[i + k + 1], p[i + k + 2]])).map(([x, y, z]) => [x - mid, y, z]), u = B.map((v, k) => v - A[k]), w = C.map((v, k) => v - A[k]), l = col[i] * 0.3 + col[i + 1] * 0.6 + col[i + 2] * 0.1; out.push([A, B, C, [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], [0.028 + l * 0.12, 0.02 + l * 0.085, 0.015 + l * 0.06]]); } };
    add(d.hull.pos, d.hull.col, none); const f = d.far.g.attributes; add(f.position.array, f.color.array, none);
    if (d.turret.pos.length) { add(d.turret.pos, d.turret.col, turret); }
    add(d.gun.pos, d.gun.col, gun);
    hulks.set(id, out);
  }
  return hulks.get(id);
}

export class Model {
  constructor(id) {
    const d = this.d = design(id);
    this.root = new Group();                                  // sits on the ground and tips with it
    this.body = new Group(); this.root.add(this.body);           // rocks on its springs
    this.turret = new Group(); this.turret.position.set(...d.ring); this.body.add(this.turret);
    this.gun = new Group(); this.gun.position.set(...d.trunnion); this.turret.add(this.gun);

    // the outline goes only round the outside: the tank marks its own pixels, and the rim keeps off them
    const ref = this.ref = (Model.made++ % 250) + 1;
    this.look = { char: { value: 0 }, flash: { value: 0 } };
    this.paint = this._paint(d.camo, true); this.clean = this._paint(d.camo, false);
    this.rim = new ShaderMaterial({
      side: BackSide, stencilWrite: true, stencilRef: ref, stencilFunc: NotEqualStencilFunc, uniforms: { color: { value: new Color('#262a1d') }, px: { value: 1.6 }, size: { value: new Vector2(1280, 720) } },
      vertexShader: `uniform float px; uniform vec2 size; void main(){ vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(projectionMatrix * modelViewMatrix) * normal); vec2 o = normalize(n.xy + 1e-5) * px * 2.0 / size; p.xy += o * p.w; gl_Position = p; }`,
      toneMapped: false, fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0);\n#include <colorspace_fragment>\n}',
    });
    this.ink = new LineBasicMaterial({ color: '#262a1d', transparent: true, opacity: 0.55 });
    this.mass = []; this.rims = []; this.solids = [];
    if (d.rock) { this.rocker = new Group(); this.rocker.position.copy(this.gun.position); this.turret.add(this.rocker); }           // the upper half of a turret that nods with its gun
    [this.body, this.turret, this.gun, ...(d.rock ? [this.rocker] : [])].forEach((to, i) => {
      const s = d.shapes[i], mesh = new Mesh(s.g, i ? this.clean : this.paint), edge = new LineSegments(s.edge, this.ink), rim = new Mesh(s.rim, this.rim);
      mesh.castShadow = mesh.receiveShadow = true;
      rim.renderOrder = 5; to.add(mesh, edge, rim); this.mass.push(edge); this.rims.push(rim); this.solids.push(mesh);
    });
    this.gear = new Mesh(d.near.g, this._gearPaint()); this.gear.receiveShadow = true; this.root.add(this.gear);
    this.cast = new Mesh(d.far.g, NOTHING); this.cast.castShadow = true; this.root.add(this.cast);       // its shadow needs no links or bolts
    // `whole`: what marks those pixels. `clear`: the same rim, drawn over whatever stands in front
    this.whole = []; this.through = false; this.clear = Object.assign(this.rim.clone(), { uniforms: this.rim.uniforms, depthTest: false, transparent: true });
    this.root.traverse((o) => { if (o.isMesh && o.material !== this.rim && o !== this.cast) { this.whole.push(o); Object.assign(o.material, { stencilWrite: true, stencilRef: ref, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp }); } });
    this.due = [0, 0];
    this.marks = [];
    this.inv = { hull: new Matrix4(), turret: new Matrix4(), gear: new Matrix4() };
    if (d.tips) { this.tilt(0, 0); }
    this.rest = { ring: this.turret.position.clone() };
  }

  /** The Strv 103 lays its gun with its suspension: the hull tips and leans, the wheels stay down, the tracks go round both. */
  tilt(pitch, roll) {
    const q = clamp(pitch, KEYS[0] + 1e-4, KEYS[KEYS.length - 1] - 1e-4), [x, y] = tipped(q)([0, 0]), u = (q - KEYS[0]) / (KEYS[1] - KEYS[0]);
    this.body.rotation.set(roll, 0, q, 'YZX'); this.body.position.set(x, y, 0);
    this.key = Math.floor(u); this.ran.uKey.value = u - this.key; this.near = Math.round(u); this._gear();
  }

  _gear() { const g = this.fine === false ? this.d.far : this.d.near; this.gear.geometry = this.d.tips ? g.pairs[this.key] : g.g; if (this.d.tips) { this.cast.geometry = this.d.far.at[this.near]; } }

  /** Camouflage, wear, mud to the knees, and what is left after a fire: all worked out in the shader. */
  _paint(camo, mud) {
    const m = new MeshLambertMaterial({ vertexColors: true }), look = this.look;
    m.customProgramCacheKey = () => `tank ${camo} ${mud}`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uChar: look.char, uFlash: look.flash });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp = position;');
      const col = (c) => { const k = new Color(c); return `vec3(${k.r.toFixed(4)}, ${k.g.toFixed(4)}, ${k.b.toFixed(4)})`; };
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vOp; uniform float uChar, uFlash;
        float h31(vec3 p){ p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float v3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
          ${camo ? `if (lum > 0.13 && diffuseColor.r > diffuseColor.b * 1.35) {
            float a = v3(vOp * vec3(0.95, 1.1, 0.95) + 3.7), b = v3(vOp * vec3(0.9, 1.0, 1.05) + 21.3);
            if (a > 0.60) diffuseColor.rgb = ${col(camo[0])} * (0.72 + lum * 0.8); else if (b > 0.62) diffuseColor.rgb = ${col(camo[1])} * (0.72 + lum * 0.8); }` : ''}
          diffuseColor.rgb *= 0.86 + 0.24 * v3(vOp * 2.3) + 0.10 * (v3(vOp * 17.0) - 0.5);
          ${mud ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.26, 0.20), 0.45 * (1.0 - smoothstep(0.35, 1.3, vOp.y + 0.35 * v3(vOp * 3.0))));' : ''}
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.038, 0.032) * (0.7 + v3(vOp * 5.0)), uChar);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.93, 0.8), uFlash);`);
    };
    return m;
  }

  /** Wheels turn about their axles and links slide on by one, by how far each track has run. */
  _gearPaint() {
    const m = new MeshLambertMaterial({ vertexColors: true }), look = this.look; this.ran = { uRoll: { value: new Vector2() }, uRun: { value: new Vector2() }, uOff: { value: new Vector2() }, uKey: { value: 0 } }; const tips = this.d.tips;
    m.customProgramCacheKey = () => `tank gear ${!!tips}`;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.ran, { uChar: look.char });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          ${tips ? 'attribute vec3 positionB; attribute vec4 hubB; attribute vec2 goB; uniform float uKey;' : ''}
          attribute vec4 hub; attribute vec2 go; uniform vec2 uRoll, uRun, uOff; varying float vLow, vGone;
          mat2 spin(){ float a = -(hub.w < 0.0 ? uRoll.x : uRoll.y) * hub.z, c = cos(a), s = sin(a); return mat2(c, s, -s, c); }`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (hub.z > 0.0) { objectNormal.xy = spin() * objectNormal.xy; }')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${tips ? 'vec2 hubAt = mix(hub.xy, hubB.xy, uKey), goAt = mix(go, goB, uKey); transformed = mix(position, positionB, uKey);' : 'vec2 hubAt = hub.xy, goAt = go;'}
          if (hub.z > 0.0) { transformed.xy = hubAt + spin() * (transformed.xy - hubAt); } else { transformed.xy += goAt * (hub.w < 0.0 ? uRun.x : uRun.y); } vLow = transformed.y; vGone = hub.z > 0.0 ? 0.0 : (hub.w < 0.0 ? uOff.x : uOff.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLow, vGone; uniform float uChar;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vGone > 0.5 && vLow > 0.16) discard;                                                     // a thrown track lies on the ground
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.235, 0.18), 0.4 * (1.0 - smoothstep(0.05, 1.0, vLow)));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.038, 0.032), uChar * 0.9);`);
    };
    return m;
  }

  /** Metres each track has run since the last call. Shown by wind(). */
  run(left, right) { const o = this.ran.uOff.value; this.due[0] += o.x ? 0 : left; this.due[1] += o.y ? 0 : right; }

  /** Which tracks are off their wheels. */
  thrown(left, right) { this.ran.uOff.value.set(left ? 1 : 0, right ? 1 : 0); }

  /**
   * Once a picture: turn the wheels and move the links on. Forward, the links run down the front and back along the
   * ground. A link or a spoke that moved half its spacing between two pictures would look as if it ran backward,
   * so neither is let go that far in one.
   */
  wind() {
    const [l, r] = this.due; if (Math.abs(l) + Math.abs(r) < 1e-5) { return; }
    this.due = [0, 0];
    const p = this.d.near.pitch, run = this.ran.uRun.value, roll = this.ran.uRoll.value, on = (v, d) => (((v + clamp(d / p, -0.36, 0.36)) % 1) + 1) % 1;
    run.set(on(run.x, l), on(run.y, r)); roll.set(roll.x + clamp(l, -0.13, 0.13), roll.y + clamp(r, -0.13, 0.13));
  }

  /*
   * The sums are done sixty times a second whatever the screen does, and a picture falls somewhere between two of them. So each
   * part is shown on its way from where it was (keep) to where it is (blend), and put back before the next sum (back).
   */
  get _parts() { return this.parts ||= [this.root, this.body, this.turret, this.gun, ...(this.rocker ? [this.rocker] : [])].map((o) => ({ o, p: new Vector3(), q: new Quaternion(), P: new Vector3(), Q: new Quaternion(), E: o.rotation.clone() })); }
  keep() { for (const s of this._parts) { s.p.copy(s.o.position); s.q.copy(s.o.quaternion); } this.kept = true; }
  blend(k) {
    if (!this.kept) { return; } if (this.mixed) { this._undo(); }
    const r = this._parts[0]; if (r.p.distanceToSquared(r.o.position) > 4) { this.root.updateMatrixWorld(true); return; }                       // set down somewhere else: there is no way between
    for (const s of this._parts) { s.P.copy(s.o.position); s.Q.copy(s.o.quaternion); s.E.copy(s.o.rotation); s.o.position.lerpVectors(s.p, s.P, k); s.o.quaternion.slerpQuaternions(s.q, s.Q, k); }
    this.mixed = true; this.root.updateMatrixWorld(true);
  }
  _undo() { this.mixed = false; for (const s of this._parts) { s.o.position.copy(s.P); s.o.rotation.copy(s.E); } }
  back() { if (this.mixed) { this._undo(); this.root.updateMatrixWorld(true); } }

  /** Call once posed: where everything now is, and the way back from it for the shells. */
  settle() {
    this.root.updateMatrixWorld(true);
    this.inv.hull.copy(this.body.matrixWorld).invert(); if (this.d.tips) { this.inv.gear.copy(this.root.matrixWorld).invert(); } this.inv.turret.copy(this.turret.matrixWorld).invert();
  }

  point(part, [x, y, z]) { return new Vector3(x, y, z).applyMatrix4(this[part].matrixWorld); }

  /**
   * What a straight line meets on this tank: { t, part, name, face, mm, off (angle from square on), n (world), thin, track }
   * or null. `thin` lists the tracks and skirts it goes through first: { name, mm, off }. `t` and `n` are where it
   * strikes, so on the skirt if there is one; `mm` and `off` are the armor's behind it. A line that meets only a track
   * or a skirt has mm 0. (plates.js says what each plate is.)
   */
  plateAt(o, d) {
    let best = null; const thin = [];
    for (const where of this.d.tips ? ['hull', 'gear'] : ['hull', 'turret']) {
      const part = where === 'gear' ? 'hull' : where;                                  // tracks that stay down while the hull tips
      const inv = this.inv[where], p = new Vector3(o.x, o.y, o.z).applyMatrix4(inv), v = new Vector3(d.x, d.y, d.z).transformDirection(inv);
      for (const s of where === 'gear' ? this.d.trackPlates[this.near] : this.d.plates) {
        if (s.part !== part || (this.d.tips && !!s.track !== (where === 'gear'))) { continue; }
        const e = enter(s.faces, p, v); if (!e || e.t < 0) { continue; }
        const hit = { t: e.t, part, face: e.f.face, name: e.f.plate.name, mm: e.f.plate.mm, off: Math.acos(Math.min(1, Math.abs(e.f.n[0] * v.x + e.f.n[1] * v.y + e.f.n[2] * v.z))), at: e.f.n, track: s.track };
        if (s.thin) { thin.push(hit); } else if (!best || e.t < best.t) { best = hit; }
      }
    }
    const before = thin.filter((q) => !best || q.t < best.t).sort((a, b) => a.t - b.t), first = before[0] || best;
    if (!first) { return null; }
    const main = best || { ...first, mm: 0 };
    const out = (q) => new Vector3(...q.at).transformDirection(q.part === 'hull' ? this.body.matrixWorld : this.turret.matrixWorld);
    // where it first touches, and the armor behind that: how much further in it is and which way that faces
    return { ...main, t: first.t, thin: before, track: first.track, n: out(first), skin: first.part, deep: main.t - first.t, back: first === main ? null : out(main) };
  }

  /** A scar where a shell struck. */
  mark(part, at, n, through) {
    const to = part === 'hull' ? this.body : this.turret, inv = this.inv[part], p = at.clone().applyMatrix4(inv), v = n.clone().transformDirection(inv);
    const m = new Mesher(), u = Math.abs(v.y) < 0.9 ? new Vector3(0, 1, 0).cross(v).normalize() : new Vector3(1, 0, 0), w = v.clone().cross(u);
    const ring = (r, o) => Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * 6.2832, k = r * (0.75 + Math.random() * 0.45), q = p.clone().addScaledVector(u, Math.cos(a) * k).addScaledVector(w, Math.sin(a) * k).addScaledVector(v, o); return [q.x, q.y, q.z]; });
    m.fan(ring(through ? 0.26 : 0.2, 0.02), [v.x, v.y, v.z], through ? '#2b2620' : '#8c867a'); m.fan(ring(through ? 0.11 : 0.09, 0.035), [v.x, v.y, v.z], through ? '#060504' : '#c9c2b2');
    const mesh = new Mesh(m.geometry(), MARKS); to.add(mesh);
    this.marks.push(mesh);
    if (this.marks.length > 14) { const old = this.marks.shift(); old.parent.remove(old); old.geometry.dispose(); }
  }

  /** As it left the factory. */
  renew() {
    this.mixed = this.kept = false;                                 // or back() would put the last one's thrown turret onto it
    if (this.d.tips) { this.tilt(0, 0); }
    for (const m of this.marks) { m.parent.remove(m); m.geometry.dispose(); }
    this.marks = []; this.look.char.value = 0; this.look.flash.value = 0;
    this.turret.position.copy(this.rest.ring); this.turret.rotation.set(0, 0, 0); this.gun.position.set(...this.d.trunnion); this.gun.rotation.set(0, 0, 0); this.rocker?.rotation.set(0, 0, 0);
  }

  /** Thin ink lines and single links only close to: far off the lines would turn a tank black. */
  fineLines(on, links = on) { for (const e of this.mass) { e.visible = on; } this.fine = links; this._gear(); }

  /** Far off: without what only its shadow needs, and without the rim (`bare`) if nothing hangs on it. */
  plain(far, bare) { this.cast.visible = !far; this.ring(!(far && bare)); }
  /** The line round it, on or off. */
  ring(on) { if (this.rimmed !== on) { this.rimmed = on; for (const r of this.rims) { r.visible = on; } } }

  /** `through`: all the way round, over anything in front of it. Then the tank marks its pixels where it is hidden too, after every other tank has, or the line would fill it. */
  outline(color, px, through = false) {
    this.rim.uniforms.color.value.set(color); this.rim.uniforms.px.value = px; if (this.through === through) { return; } this.through = through;
    for (const o of this.whole) { o.renderOrder = through ? 4 : 0; o.material.stencilZFail = through ? ReplaceStencilOp : KEEP; }
    for (const r of this.rims) { r.material = through ? this.clear : this.rim; r.renderOrder = through ? 9 : 5; }
    if (through && !this.under) { this._under(); } if (this.under) { this.under.visible = through; if (through) { this.under.children[0].geometry = smoothed(this.cast.geometry); } }
  }

  /** What the line needs besides to close at the bottom: a rim round the running gear, and the gaps between the wheels marked as tank. */
  _under() {
    const { f, b, hw } = this.d.foot, rim = new Mesh(smoothed(this.cast.geometry), this.clear), fill = new Mesh(new BoxGeometry(Math.max(1, f + b - 2.2), 0.95, hw * 2 - 0.1), new MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilRef: this.ref, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp }));
    fill.position.set((f - b) / 2, 0.6, 0); rim.renderOrder = 9; fill.renderOrder = 4; this.under = new Group(); this.under.add(rim, fill); this.root.add(this.under);
  }
}

Model.made = 0;
const kept = new WeakMap(), smoothed = (g) => { if (!kept.has(g)) { kept.set(g, smooth(g)); } return kept.get(g); };
/** WebGL's own number for leaving a pixel's mark as it is. */
const KEEP = 7680;

const NOTHING = new MeshLambertMaterial({ colorWrite: false, depthWrite: false });
const MARKS = new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
