/*
 * THE TWO TANKS
 * =============
 * Built from flat plates in metres: x forward, y up, z to the right, the hull's middle at 0.
 * `armor` holds the same shapes as closed boxes for the shells: hull and turret, each face known
 * by the way it looks (front, side, rear, roof). How thick each is comes from content/tanks.js;
 * how much it leans comes from the shape itself, which is all the slope there is.
 */
import { Mesher, shade, mix } from './mesh.js';
import {
  Group, Mesh, InstancedMesh, LineSegments, EdgesGeometry, BufferGeometry, Float32BufferAttribute, MeshLambertMaterial, LineBasicMaterial,
  ShaderMaterial, BackSide, DoubleSide, CanvasTexture, RepeatWrapping, SRGBColorSpace, Matrix4, Color, Vector2, Vector3, Quaternion, NotEqualStencilFunc, AlwaysStencilFunc, ReplaceStencilOp,
} from './vendor/three.js';

const sym = (half) => [...half, ...[...half].reverse().filter(([, z]) => z !== 0).map(([x, z]) => [x, -z])];
const two = (f) => { f(1); f(-1); };

/* ------------------------------------------------------------------ OF-40 */

function of40() {
  const [base, deck, top, pale, dark] = ['#a48e60', '#b39c6c', '#c0aa7a', '#cfbb8e', '#7f6b46'], black = '#2c2b25', glass = '#7fa3a8';
  const h = new Mesher(), t = new Mesher(), g = new Mesher();
  // hull: tub, the body over the tracks, the raised engine deck
  const side = [[3.35, 0.78], [2.25, 1.56], [-3.3, 1.56], [-3.42, 1.1], [-3.2, 0.5], [2.72, 0.42]];
  h.slab(side, -1.06, 1.06, base);
  two((k) => {
    h.slab([[3.08, 0.97], [2.25, 1.56], [-3.3, 1.56], [-3.38, 1.06], [2.8, 1.02]], 1.06 * k, 1.66 * k, deck, base);
    h.slab([[3.3, 1.0], [2.86, 1.18], [2.6, 1.06], [2.86, 0.98]], 1.08 * k, 1.72 * k, dark);                 // mudguard
    for (let i = 0; i < 5; i++) { h.box(2.62 - i * 1.16 - 1.12, 2.62 - i * 1.16, 0.72, 1.2, 1.67 * k - 0.025, 1.67 * k + 0.045, i % 2 ? shade(base, 0.94) : base); }   // skirts
    h.box(-3.3, -2.4, 1.56, 1.66, 1.18 * k - 0.16, 1.18 * k + 0.16, dark); for (let i = 0; i < 6; i++) { h.box(-3.25 + i * 0.14, -3.2 + i * 0.14, 1.66, 1.71, 1.18 * k - 0.15, 1.18 * k + 0.15, black); }
    h.box(2.62, 2.84, 1.28, 1.5, 0.76 * k - 0.11, 0.76 * k + 0.11, dark); h.box(2.83, 2.86, 1.31, 1.47, 0.76 * k - 0.08, 0.76 * k + 0.08, '#e9e2c0');   // lamps
    h.box(3.12, 3.3, 0.78, 0.92, 0.62 * k - 0.05, 0.62 * k + 0.05, black);                                    // towing hooks
    h.box(-3.5, -3.36, 0.95, 1.3, 0.7 * k - 0.28, 0.7 * k + 0.28, dark);
    h.box(-1.2, 1.0, 1.56, 1.62, 1.42 * k - 0.05, 1.42 * k + 0.05, '#6b5636'); h.box(-1.4, -1.1, 1.56, 1.66, 1.42 * k - 0.09, 1.42 * k + 0.09, '#54564c');   // tools
  });
  h.box(-3.2, -1.85, 1.56, 1.68, -1.06, 1.06, top);
  for (let i = 0; i < 9; i++) { h.box(-3.1 + i * 0.13, -3.04 + i * 0.13, 1.68, 1.72, -0.62, 0.62, black); }
  h.drum(1.75, 0.8, 0.31, 1.56, 1.62, dark, 10); h.box(1.98, 2.06, 1.56, 1.66, 0.62, 0.98, glass);                 // driver
  h.box(-3.56, -3.42, 0.72, 0.86, -0.12, 0.12, black);

  // turret, from its ring at y 1.6
  const low = sym([[1.74, 0.72], [0.54, 1.26], [-1.32, 1.26]]), high = sym([[1.32, 0.6], [0.44, 1.02], [-1.3, 1.04]]);
  t.drum(0, 0, 1.12, -0.08, 0.04, dark, 16);
  t.loft(low, 0.03, high, 0.76, base, top);
  t.box(1.5, 1.86, 0.2, 0.66, -0.52, 0.52, '#5f5b41');                                                             // canvas over the mantlet
  t.box(-2.0, -1.32, 0.14, 0.2, -1.0, 1.0, black); two((k) => { t.box(-2.0, -1.32, 0.4, 0.44, 1.0 * k - 0.02, 1.0 * k + 0.02, black); }); t.box(-2.02, -1.98, 0.14, 0.44, -1.0, 1.0, black);
  t.box(-1.92, -1.4, 0.2, 0.52, -0.82, -0.1, '#6b6a4b'); t.box(-1.9, -1.4, 0.2, 0.46, 0.08, 0.72, '#7b6a49'); t.box(-1.8, -1.45, 0.46, 0.6, 0.2, 0.55, '#5c6048');
  t.drum(-0.3, 0.5, 0.42, 0.74, 0.92, deck, 12); t.drum(-0.3, 0.5, 0.33, 0.92, 1.0, pale, 10);                     // cupola and its ring of glass
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; t.box(-0.05, 0.05, 0.8, 0.9, -0.09, 0.09, glass, { turn: a, at: [-0.3 + Math.cos(a) * 0.41, 0, 0.5 + Math.sin(a) * 0.41] }); }
  t.drum(-0.5, -0.56, 0.34, 0.74, 0.84, pale, 10); t.box(-0.7, -0.3, 0.84, 0.88, -0.62, -0.5, dark);
  t.drum(0.28, 0.74, 0.12, 0.74, 1.12, dark, 8); t.box(0.2, 0.42, 1.06, 1.26, 0.62, 0.86, base); t.box(0.42, 0.44, 1.09, 1.23, 0.65, 0.83, glass);   // panoramic sight
  t.box(0.72, 1.0, 0.72, 0.94, 0.4, 0.68, dark); t.box(1.0, 1.02, 0.76, 0.91, 0.44, 0.64, glass);
  t.tube(-0.35, 0.72, 0.028, 0.022, 1.12, -0.32, black, 6); t.box(-0.55, -0.1, 1.05, 1.18, -0.37, -0.27, '#3b3a32');  // machine gun
  two((k) => {
    for (let i = 0; i < 4; i++) { t.box(-0.02, 0.3, -0.06, 0.06, -0.05, 0.05, dark, { turn: 0.5 * k, tilt: 0.5, at: [0.2 - i * 0.24, 0.44, 1.2 * k] }); }
    t.drum(-1.16, 0.84 * k, 0.05, 0.74, 0.86, black, 6); t.tube(0.86, 1.9, 0.012, 0.005, -1.16, 0.84 * k, black, 4, true);
    // the roundel
    for (const [r, c, y] of [[0.24, '#3f7d4a', 0], [0.16, '#f1ecdc', 0.006], [0.08, '#b8322a', 0.012]]) { disc(t, [-0.72, 0.42, (1.17 + y) * k], [0, 0.3, k], r, c); }
  });
  // gun, from its trunnion at (1.2, 0.42) in the turret
  g.solid([[[0.95, -0.2, -0.26], [0.95, 0.24, -0.26], [0.95, 0.24, 0.26], [0.95, -0.2, 0.26]], [[0.3, -0.3, -0.5], [0.3, 0.32, -0.5], [0.3, 0.32, 0.5], [0.3, -0.3, 0.5]],
    ...[[-0.2, -0.26, 0.24, -0.26, -0.3, -0.5, 0.32, -0.5], [0.24, 0.26, -0.2, 0.26, 0.32, 0.5, -0.3, 0.5], [0.24, -0.26, 0.24, 0.26, 0.32, -0.5, 0.32, 0.5], [-0.2, 0.26, -0.2, -0.26, -0.3, 0.5, -0.3, -0.5]].map(([a, b, c, d, e, f, i, j]) => [[0.95, a, b], [0.95, c, d], [0.3, i, j], [0.3, e, f]])], pale);
  g.box(0.5, 1.0, 0.05, 0.3, 0.3, 0.52, dark); g.box(1.0, 1.02, 0.1, 0.25, 0.33, 0.49, glass);
  g.tube(0.9, 1.75, 0.125, 0.12, 0, 0, top); g.tube(1.75, 2.4, 0.155, 0.155, 0, 0, pale); g.tube(2.4, 4.4, 0.105, 0.09, 0, 0, top);
  g.tube(3.15, 3.3, 0.115, 0.115, 0, 0, dark); g.tube(3.8, 3.9, 0.11, 0.11, 0, 0, dark); g.tube(4.34, 4.56, 0.125, 0.125, 0, 0, dark); g.tube(4.55, 4.57, 0.06, 0.06, 0, 0, black);

  return {
    hull: h, turret: t, gun: g, ring: [0.1, 1.6, 0], trunnion: [1.2, 0.42, 0], muzzle: 4.6, sight: [0.95, 0.62, 0.42], roof: 2.36,
    armor: { hull: slabFaces(side, -1.7, 1.7), turret: loftFaces(low, 0, high, 0.76) },
    track: { z: 1.36, w: 0.56, top: 0.98, front: 2.86, back: -2.98, r: 0.34, y: 0.62 }, wheels: { n: 7, r: 0.33, from: 2.2, to: -2.35, y: 0.36 }, wheel: ['#8d784f', '#3a3932'],
  };
}

/* ------------------------------------------------------------------ Tiger II */

function tiger2() {
  const [base, deck, top, pale, dark] = ['#b59b63', '#bda46c', '#c6ae78', '#d0bb8a', '#7d6a42'], black = '#28251f', glass = '#8fb0b2';
  const h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[3.45, 0.98], [2.36, 1.88], [-3.2, 1.88], [-3.62, 0.86], [-3.3, 0.5], [2.95, 0.5]];
  h.slab(side, -1.02, 1.02, base);
  // sides lean in over the tracks
  two((k) => {
    const z0 = 1.02 * k, z1 = 1.8 * k, z2 = 1.42 * k;
    h.solid([[[3.02, 1.33, z0], [2.36, 1.88, z0], [-3.2, 1.88, z0], [-3.42, 1.34, z0], [-3.42, 1.2, z0], [3.02, 1.2, z0]],
      [[3.02, 1.33, z1], [-3.42, 1.34, z1], [-3.42, 1.2, z1], [3.02, 1.2, z1]],
      [[3.02, 1.33, z1], [2.36, 1.88, z2], [-3.2, 1.88, z2], [-3.42, 1.34, z1]],
      [[2.36, 1.88, z0], [2.36, 1.88, z2], [-3.2, 1.88, z2], [-3.2, 1.88, z0]],
      [[3.02, 1.33, z0], [2.36, 1.88, z0], [2.36, 1.88, z2], [3.02, 1.33, z1]],
      [[3.02, 1.2, z0], [3.02, 1.33, z0], [3.02, 1.33, z1], [3.02, 1.2, z1]],
      [[-3.42, 1.34, z0], [-3.2, 1.88, z0], [-3.2, 1.88, z2], [-3.42, 1.34, z1]], [[-3.42, 1.2, z0], [-3.42, 1.34, z0], [-3.42, 1.34, z1], [-3.42, 1.2, z1]],
      [[3.02, 1.2, z0], [-3.42, 1.2, z0], [-3.42, 1.2, z1], [3.02, 1.2, z1]]], [base, base, base, deck, base, base, base, base, dark]);
    for (let i = 0; i < 5; i++) { h.box(2.7 - i * 1.22 - 1.18, 2.7 - i * 1.22, 0.98, 1.3, 1.85 * k - 0.02, 1.85 * k + 0.03, i % 2 ? shade(base, 0.92) : base); }
    h.solid([[[3.62, 1.2, 0.98 * k], [3.62, 1.2, 1.86 * k], [2.9, 1.38, 1.86 * k], [2.9, 1.38, 0.98 * k]], [[3.62, 1.14, 0.98 * k], [3.62, 1.14, 1.86 * k], [2.9, 1.3, 1.86 * k], [2.9, 1.3, 0.98 * k]]], dark);
    h.tube(-3.9, -3.5, 0.1, 0.12, 1.5, 0.4 * k, '#4a3b30', 8); h.box(-3.62, -3.4, 0.95, 1.3, 0.4 * k - 0.16, 0.4 * k + 0.16, dark);     // exhausts
    h.drum(1.9, 0.62 * k, 0.27, 1.88, 1.95, deck, 10); h.box(2.14, 2.22, 1.88, 1.98, 0.62 * k - 0.15, 0.62 * k + 0.15, glass);
    h.drum(-2.42, 0.84 * k, 0.36, 1.88, 1.94, dark, 12); h.box(-3.0, -2.8, 1.88, 1.93, 0.84 * k - 0.4, 0.84 * k + 0.4, black); h.box(-1.9, -1.7, 1.88, 1.93, 0.84 * k - 0.4, 0.84 * k + 0.4, black);
    h.box(3.2, 3.42, 0.72, 0.94, 0.86 * k - 0.06, 0.86 * k + 0.06, black);
    h.box(-2.6, 0.2, 1.62, 1.68, 1.62 * k - 0.03, 1.62 * k + 0.03, '#6b5636');
  });
  h.drum(2.72, 0.5, 0.2, 1.36, 1.66, deck, 10, 0.12); h.tube(2.7, 3.2, 0.03, 0.025, 1.6, 0.5, black, 6);                 // hull machine gun
  h.box(2.55, 2.7, 1.72, 1.9, -0.08, 0.08, dark); h.box(-3.1, -2.0, 1.88, 1.93, -0.45, 0.45, deck);

  const low = sym([[1.52, 0.74], [-0.1, 1.24], [-1.86, 0.98], [-2.2, 0.74]]), high = sym([[1.4, 0.52], [-0.14, 0.9], [-1.86, 0.66], [-2.14, 0.5]]);
  t.drum(0, 0, 1.0, -0.06, 0.05, dark, 16);
  t.loft(low, 0.04, high, 0.84, base, deck);
  t.drum(-0.36, -0.46, 0.4, 0.82, 1.06, deck, 12, 0.36); t.drum(-0.36, -0.46, 0.27, 1.06, 1.11, pale, 10);
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; t.box(-0.04, 0.05, 0.94, 1.04, -0.08, 0.08, black, { turn: a, at: [-0.36 + Math.cos(a) * 0.38, 0, -0.46 + Math.sin(a) * 0.38] }); }
  t.box(-0.56, -0.08, 0.84, 0.91, 0.28, 0.76, deck); t.drum(-1.1, 0.02, 0.16, 0.84, 0.94, dark, 8); t.box(0.55, 0.78, 0.84, 0.93, 0.1, 0.36, dark);
  t.tube(-0.2, 0.75, 0.03, 0.025, 1.2, -0.3, black, 6); t.box(-0.45, -0.1, 1.13, 1.26, -0.35, -0.25, '#3b3a32');
  t.box(-2.26, -2.1, 0.12, 0.72, -0.34, 0.34, shade(base, 0.9));
  two((k) => {
    for (const x of [0.95, 0.5, -1.1, -1.5]) { const w = x > 0 ? 1.24 - (x + 0.1) * 0.31 : 1.24 + (x + 0.1) * 0.15; t.box(-0.2, 0.2, 0.1, 0.5, -0.03, 0.05, '#4c463b', { at: [x, 0.05, (w - 0.09) * k], turn: x > 0 ? 0.3 * k : -0.15 * k }); }   // spare links
    cross(t, [-0.42, 0.44, 1.105 * k], k);
  });
  // the pig's-head mantlet, the long 88 and its brake; trunnion at (1.35, 0.42)
  g.tube(-0.1, 0.42, 0.4, 0.36, 0, 0, pale, 12); g.tube(0.42, 0.95, 0.35, 0.2, 0, 0, pale, 12);
  g.tube(0.9, 2.2, 0.15, 0.145, 0, 0, top); g.tube(2.2, 4.5, 0.115, 0.09, 0, 0, top); g.tube(2.14, 2.3, 0.165, 0.165, 0, 0, dark);
  g.tube(4.5, 4.62, 0.14, 0.17, 0, 0, dark); g.tube(4.62, 4.74, 0.1, 0.1, 0, 0, black); g.tube(4.74, 4.92, 0.18, 0.18, 0, 0, dark); g.tube(4.91, 4.93, 0.07, 0.07, 0, 0, black);

  const wide = [[3.45, 0.98], [2.36, 1.88], [-3.2, 1.88], [-3.62, 0.86], [-3.3, 0.5], [2.95, 0.5]];
  return {
    hull: h, turret: t, gun: g, ring: [-0.13, 1.94, 0], trunnion: [1.35, 0.42, 0], muzzle: 4.95, sight: [1, 0.6, -0.4], roof: 2.78,
    armor: { hull: leaningFaces(wide, 1.34, 1.8, 1.42), turret: loftFaces(low, 0, high, 0.84) },
    track: { z: 1.44, w: 0.76, top: 1.1, front: 3.05, back: -3.1, r: 0.36, y: 0.68 }, wheels: { n: 9, r: 0.4, from: 2.3, to: -2.5, y: 0.43, lap: 0.13 }, wheel: ['#a08a58', '#35322b'],
    camo: ['#5f6b40', '#74492f'],
  };
}

/* ------------------------------------------------------------------ parts */

function disc(m, [x, y, z], n, r, c) {
  const ty = n[1] ? -n[1] / n[2] : 0;
  m.fan(Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * 6.2832, v = Math.sin(a) * r; return [x + Math.cos(a) * r, y + v, z + v * ty + Math.sign(n[2]) * 0.012]; }), n, c);
}

function cross(m, [x, y, z], k) {
  const lean = -0.42 * k, P = (u, v, o) => [x + u, y + v, z + v * lean + o * k + u * 0.15 * k];
  for (const [s, c, o] of [[0.23, '#efe9d6', 0.01], [0.185, '#23211c', 0.018]]) {
    const w = s === 0.23 ? 0.1 : 0.055;
    m.quad(P(-s, -w, o), P(s, -w, o), P(s, w, o), P(-s, w, o), [0, 0.4, k], c); m.quad(P(-w, -s, o), P(w, -s, o), P(w, s, o), P(-w, s, o), [0, 0.4, k], c);
  }
}

/* closed shapes as planes: { n, d (n.p <= d is inside), face } */
const plane = (pts, o) => {
  const [a, b, c] = pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1; n = n.map((q) => q / l);
  let d = n[0] * a[0] + n[1] * a[1] + n[2] * a[2];
  if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] > d) { n = n.map((q) => -q); d = -d; }
  const flat = Math.hypot(n[0], n[2]);
  return { n, d, face: Math.abs(n[1]) > 0.93 ? 'roof' : Math.abs(n[0]) > flat * 0.72 ? (n[0] > 0 ? 'front' : 'rear') : 'side' };
};
const slabFaces = (p, z0, z1) => p.map(([x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return plane([[x, y, z0], [u, v, z0], [u, v, z1]], [0, 1, 0]); })
  .concat([{ n: [0, 0, 1], d: z1, face: 'side' }, { n: [0, 0, -1], d: -z0, face: 'side' }]);
const leaningFaces = (p, y, z0, z1) => [...slabFaces(p, -z0, z0), ...[1, -1].map((k) => plane([[0, y, z0 * k], [1, y, z0 * k], [0, 1.88, z1 * k]], [0, 1, 0]))];
const loftFaces = (lo, y0, hi, y1) => lo.map(([x, z], i) => { const j = (i + 1) % lo.length; return plane([[x, y0, z], [lo[j][0], y0, lo[j][1]], [(hi[i][0] + hi[j][0]) / 2, y1, (hi[i][1] + hi[j][1]) / 2]], [0, (y0 + y1) / 2, 0]); })
  .concat([{ n: [0, 1, 0], d: y1, face: 'roof' }, { n: [0, -1, 0], d: -y0, face: 'roof' }]);

/** Where a line enters a closed shape: { t, n, face }, or null. */
export function enter(faces, o, d) {
  let near = -Infinity, far = Infinity, hit = null;
  for (const f of faces) {
    const dist = f.n[0] * o.x + f.n[1] * o.y + f.n[2] * o.z - f.d, rate = f.n[0] * d.x + f.n[1] * d.y + f.n[2] * d.z;
    if (Math.abs(rate) < 1e-9) { if (dist > 0) { return null; } continue; }
    const t = -dist / rate;
    if (rate < 0) { if (t > near) { near = t; hit = f; } } else if (t < far) { far = t; }
  }
  return near > far || far < 0 || !hit ? null : { t: near, n: hit.n, face: hit.face };
}

function linkPicture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#3b3933'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 4; i++) { const y = i * 16; g.fillStyle = '#5a564c'; g.fillRect(3, y + 3, 58, 10); g.fillStyle = '#79746a'; g.fillRect(3, y + 3, 58, 2.5); g.fillStyle = '#24231f'; g.fillRect(0, y + 14, 64, 2); g.fillRect(20, y + 2, 5, 12); g.fillRect(39, y + 2, 5, 12); }
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** One track as a belt round its wheels; the picture on it slides along. */
function belt(k, spec) {
  const { front, back, r, y, top } = spec, pts = [], arc = (cx, a0, a1) => { for (let i = 0; i <= 7; i++) { const a = a0 + ((a1 - a0) * i) / 7; pts.push([cx + Math.cos(a) * r, y + Math.sin(a) * r]); } };
  arc(front - r, Math.PI / 2, -0.9); pts.push([front - r - 0.62, 0.02], [0, 0.02], [back + r + 0.62, 0.02]); arc(back + r, -Math.PI + 0.9, -Math.PI * 1.5);
  const n = 8; for (let i = 1; i < n; i++) { const f = i / n; pts.push([back + r + (front - back - 2 * r) * f, top - Math.sin(f * Math.PI * 3) ** 2 * 0.05]); }
  const pos = [], nor = [], uv = [], idx = [], z0 = spec.z * k - spec.w / 2, z1 = z0 + spec.w;
  let s = 0;
  for (let i = 0; i <= pts.length; i++) {
    const p = pts[i % pts.length], q = pts[(i + 1) % pts.length], o = pts[(i + pts.length - 1) % pts.length];
    if (i) { s += Math.hypot(p[0] - o[0], p[1] - o[1]); }
    const tx = q[0] - o[0], ty = q[1] - o[1], l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l, out = nx * (p[0]) * 0.2 + ny * (p[1] - y) < 0 ? -1 : 1;
    pos.push(p[0], p[1], z0, p[0], p[1], z1); nor.push(nx * out, ny * out, 0, nx * out, ny * out, 0); uv.push(0, s / 0.6, 1, s / 0.6);
    if (i < pts.length) { idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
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

const DESIGNS = { of40, tiger2 };

/** A tank you can put in a scene and pose. */
export class Model {
  constructor(id) {
    const d = this.d = DESIGNS[id]();
    this.root = new Group();                                  // sits on the ground and tips with it
    this.body = new Group(); this.root.add(this.body);           // rocks on its springs
    this.turret = new Group(); this.turret.position.set(...d.ring); this.body.add(this.turret);
    this.gun = new Group(); this.gun.position.set(...d.trunnion); this.turret.add(this.gun);

    // the outline goes only round the outside: the tank marks its own pixels, and the rim keeps off them
    const ref = this.ref = ++Model.made;
    this.look = { char: { value: 0 }, flash: { value: 0 } };
    this.paint = this._paint(d.camo, true); this.clean = this._paint(d.camo, false);
    this.rim = new ShaderMaterial({
      side: BackSide, stencilWrite: true, stencilRef: ref, stencilFunc: NotEqualStencilFunc, uniforms: { color: { value: new Color('#262a1d') }, px: { value: 1.6 }, size: { value: new Vector2(1280, 720) } },
      vertexShader: `uniform float px; uniform vec2 size; void main(){ vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(projectionMatrix * modelViewMatrix) * normal); vec2 o = normalize(n.xy + 1e-5) * px * 2.0 / size; p.xy += o * p.w; gl_Position = p; }`,
      toneMapped: false, fragmentShader: 'uniform vec3 color; void main(){ gl_FragColor = vec4(color, 1.0);\n#include <colorspace_fragment>\n}',
    });
    this.ink = new LineBasicMaterial({ color: '#262a1d', transparent: true, opacity: 0.55 });
    this.mass = [];
    for (const [m, to] of [[d.hull, this.body], [d.turret, this.turret], [d.gun, this.gun]]) {
      const g = m.geometry(), mesh = new Mesh(g, m === d.hull ? this.paint : this.clean), edge = new LineSegments(new EdgesGeometry(g, 28), this.ink), rim = new Mesh(smooth(g), this.rim);
      mesh.castShadow = mesh.receiveShadow = true;
      rim.renderOrder = 5; to.add(mesh, edge, rim); this.mass.push(edge);
    }
    const links = linkPicture();
    this.belts = [-1, 1].map((k) => {
      const map = links.clone(), m = new Mesh(belt(k, d.track), new MeshLambertMaterial({ map, side: DoubleSide }));
      m.castShadow = true; this.root.add(m);
      return map;
    });
    this._wheels(d);
    this.root.traverse((o) => { if (o.isMesh && o.material !== this.rim) { Object.assign(o.material, { stencilWrite: true, stencilRef: ref, stencilFunc: AlwaysStencilFunc, stencilZPass: ReplaceStencilOp }); } });
    this.roll = [0, 0];
    this.marks = [];
    this.inv = { hull: new Matrix4(), turret: new Matrix4() };
    this.rest = { ring: this.turret.position.clone() };
  }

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

  _wheels(d) {
    const w = d.wheels, m = new Mesher(), [c, tyre] = d.wheel;
    const along = (r, z0, z1, col, n = 14) => { const ring = (z) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r, z]); const a = ring(z0), b = ring(z1); m.solid([a, b, ...a.map((_, i) => { const j = (i + 1) % n; return [a[i], a[j], b[j], b[i]]; })], col); };
    along(1, -0.5, 0.5, tyre); along(0.78, -0.55, 0.55, c); along(0.3, -0.75, 0.75, shade(c, 0.8), 8);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832; m.box(0.36, 0.66, -0.07, 0.07, -0.58, 0.58, mix(c, '#1d1a16', 0.75), { at: [0, 0, 0], tilt: a }); }
    const list = [];
    for (const k of [-1, 1]) {
      for (let i = 0; i < w.n; i++) { list.push({ k, x: w.from + ((w.to - w.from) * i) / (w.n - 1), y: w.y, r: w.r, z: d.track.z * k + (w.lap ? (i % 2 ? 1 : -1) * w.lap : 0), w: d.track.w * (w.lap ? 0.34 : 0.72) }); }
      list.push({ k, x: d.track.front - d.track.r, y: d.track.y, r: d.track.r - 0.05, z: d.track.z * k, w: d.track.w * 0.7 }, { k, x: d.track.back + d.track.r, y: d.track.y, r: d.track.r - 0.05, z: d.track.z * k, w: d.track.w * 0.7 });
    }
    this.wheels = new InstancedMesh(m.geometry(), new MeshLambertMaterial({ vertexColors: true }), list.length);
    this.wheels.castShadow = true; this.wheels.frustumCulled = false; this.wheelList = list;
    this.root.add(this.wheels);
    this._turnWheels([0, 0]);
  }

  _turnWheels(roll) {
    const m = new Matrix4(), q = new Quaternion(), z = new Vector3(0, 0, 1);
    this.wheelList.forEach((w, i) => { q.setFromAxisAngle(z, -roll[w.k < 0 ? 0 : 1] / w.r); m.compose(new Vector3(w.x, w.y, w.z), q, new Vector3(w.r, w.r, w.w)); this.wheels.setMatrixAt(i, m); });
    this.wheels.instanceMatrix.needsUpdate = true;
  }

  /** Metres each track has run since the last call. */
  run(left, right) {
    if (Math.abs(left) + Math.abs(right) < 1e-5) { return; }
    this.roll[0] += left; this.roll[1] += right;
    this.belts[0].offset.y = (this.roll[0] / 0.6) % 1; this.belts[1].offset.y = (this.roll[1] / 0.6) % 1;
    this._turnWheels(this.roll);
  }

  /** Call once posed: where everything now is, and the way back from it for the shells. */
  settle() {
    this.root.updateMatrixWorld(true);
    this.inv.hull.copy(this.body.matrixWorld).invert(); this.inv.turret.copy(this.turret.matrixWorld).invert();
  }

  point(part, [x, y, z]) { return new Vector3(x, y, z).applyMatrix4(this[part].matrixWorld); }

  /** The first plate a straight line meets: { t, part, face, n (world), off (angle from square on) }, or null. */
  plateAt(o, d) {
    let best = null;
    for (const part of ['hull', 'turret']) {
      const inv = this.inv[part], p = new Vector3(o.x, o.y, o.z).applyMatrix4(inv), v = new Vector3(d.x, d.y, d.z).transformDirection(inv);
      const e = enter(this.d.armor[part], p, v);
      if (!e || e.t < 0 || (best && best.t < e.t)) { continue; }
      const n = new Vector3(...e.n);
      best = { t: e.t, part, face: e.face, off: Math.acos(Math.min(1, Math.abs(n.dot(v)))), n: n.transformDirection(part === 'hull' ? this.body.matrixWorld : this.turret.matrixWorld) };
    }
    return best;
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
    for (const m of this.marks) { m.parent.remove(m); m.geometry.dispose(); }
    this.marks = []; this.look.char.value = 0; this.look.flash.value = 0;
    this.turret.position.copy(this.rest.ring); this.turret.rotation.set(0, 0, 0); this.gun.position.set(...this.d.trunnion); this.gun.rotation.set(0, 0, 0);
  }

  outline(color, px) { this.rim.uniforms.color.value.set(color); this.rim.uniforms.px.value = px; }
}

Model.made = 0;

const MARKS = new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
