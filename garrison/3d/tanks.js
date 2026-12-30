/*
 * THE TANKS
 * =========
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

/** The hull the OF-40 was built on, which was the Leopard's. */
function of40Hull([base, deck, top, , dark]) {
  const h = new Mesher(), black = '#2c2b25', glass = '#7fa3a8';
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

  return { hull: h, armor: { hull: [slabFaces(side, -1.7, 1.7)] }, track: { z: 1.36, w: 0.56, top: 0.98, front: 2.86, back: -2.98, r: 0.34, y: 0.62 }, wheels: { n: 7, r: 0.33, from: 2.2, to: -2.35, y: 0.36 } };
}

function of40() {
  const colors = ['#a48e60', '#b39c6c', '#c0aa7a', '#cfbb8e', '#7f6b46'], [base, deck, top, pale, dark] = colors, black = '#2c2b25', glass = '#7fa3a8';
  const d = of40Hull(colors), t = new Mesher(), g = new Mesher();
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
    ...d, turret: t, gun: g, ring: [0.1, 1.6, 0], trunnion: [1.2, 0.42, 0], muzzle: 4.6, sight: [0.95, 0.62, 0.42], roof: 2.36,
    armor: { hull: d.armor.hull, turret: [loftFaces(low, 0, high, 0.76)] }, wheel: ['#8d784f', '#3a3932'],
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
    armor: { hull: [leaningFaces(wide, 1.34, 1.8, 1.42)], turret: [loftFaces(low, 0, high, 0.84)] },
    track: { z: 1.44, w: 0.76, top: 1.1, front: 3.05, back: -3.1, r: 0.36, y: 0.68 }, wheels: { n: 9, r: 0.4, from: 2.3, to: -2.5, y: 0.43, lap: 0.13 }, wheel: ['#a08a58', '#35322b'],
    camo: ['#5f6b40', '#74492f'],
  };
}

/* ------------------------------------------------------------------ the rest of the opposition, from shared parts */

const SAND = ['#b59b63', '#bda46c', '#c6ae78', '#d0bb8a', '#7d6a42'], NATO = ['#5f6b4a', '#697655', '#758362', '#84926f', '#475038'], PINE = ['#48563a', '#526143', '#5e6e4d', '#6d7e5a', '#37422c'];
const GERMAN = ['#5f6b40', '#74492f'], BLACK = '#28251f', EYE = '#8fb0b2';

/** Upper hull over one track, side k: from `yb` to `yt`, `z1` inside, leaning in from `z2` to `z3`. */
function shoulder(h, k, { yb, yt, f0, f1, r0, r1, z1, z2, z3 }, c, top, dark) {
  const A = [f0, yb], B = [f1, yt], C = [r1, yt], D = [r0, yb], i = z1 * k, o = z2 * k, t = z3 * k;
  h.solid([[[...A, i], [...B, i], [...C, i], [...D, i]], [[...A, o], [...B, t], [...C, t], [...D, o]], [[...B, i], [...B, t], [...C, t], [...C, i]], [[...A, i], [...B, i], [...B, t], [...A, o]], [[...D, i], [...C, i], [...C, t], [...D, o]], [[...A, i], [...D, i], [...D, o], [...A, o]]], [c, c, top, c, c, dark]);
}
const grille = (h, x0, x1, z0, z1, y, n = 5) => { h.box(x0, x1, y, y + 0.04, z0, z1, '#4c463a'); for (let i = 0; i < n; i++) { const a = x0 + ((x1 - x0) * (i + 0.25)) / n; h.box(a, a + (x1 - x0) / n / 2, y + 0.04, y + 0.08, z0, z1, BLACK); } };
const cupola = (t, x, z, r, y, c, lid) => { t.drum(x, z, r, y, y + 0.22, c, 12, r * 0.92); t.drum(x, z, r * 0.7, y + 0.22, y + 0.27, lid, 10); for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283; t.box(-0.04, 0.05, y + 0.1, y + 0.19, -0.08, 0.08, BLACK, { turn: a, at: [x + Math.cos(a) * r * 0.95, 0, z + Math.sin(a) * r * 0.95] }); } };
const mg = (t, x, y, z) => { t.tube(x - 0.4, x + 0.62, 0.03, 0.024, y, z, BLACK, 6); t.box(x - 0.66, x - 0.3, y - 0.07, y + 0.06, z - 0.05, z + 0.05, '#3b3a32'); };
/** A barrel in steps: [from, to, r0, r1, colour]... */
const barrel = (g, z, ...parts) => { for (const [a, b, r0, r1, c] of parts) { g.tube(a, b, r0, r1, 0, z, c, 10); } };
const brake = (g, x, c, dark, k = 1, z = 0) => { g.tube(x, x + 0.13 * k, 0.12 * k, 0.17 * k, 0, z, dark); g.tube(x + 0.13 * k, x + 0.24 * k, 0.1 * k, 0.1 * k, 0, z, BLACK); g.tube(x + 0.24 * k, x + 0.42 * k, 0.17 * k, 0.17 * k, 0, z, c); g.tube(x + 0.42 * k, x + 0.43 * k, 0.07, 0.07, 0, z, BLACK); };
const lampsAt = (h, x, y, z, dark) => two((k) => { h.box(x - 0.12, x + 0.1, y, y + 0.22, z * k - 0.11, z * k + 0.11, dark); h.box(x + 0.1, x + 0.12, y + 0.03, y + 0.19, z * k - 0.08, z * k + 0.08, '#e9e2c0'); });
const star = (m, [x, y, z], n, r) => { const p = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.2832 + Math.PI / 2, q = i % 2 ? r * 0.4 : r; p.push([Math.cos(a) * q, Math.sin(a) * q]); } const ty = n[1] ? -n[1] / n[2] : 0; for (let i = 0; i < 10; i++) { const a = p[i], b = p[(i + 1) % 10], P = ([u, v]) => [x + u, y + v, z + v * ty + Math.sign(n[2]) * 0.015]; m.tri(P([0, 0]), P(a), P(b), n, '#c8322d'); } };
const upright = (x0, x1, y0, y1, z) => slabFaces([[x1, y0], [x1, y1], [x0, y1], [x0, y0]], -z, z);
const casting = (p, k) => p.map(([x, z]) => [x * k, z * k]);

function pz4() {
  const [base, deck, top, pale, dark] = SAND, h = new Mesher(), t = new Mesher(), g = new Mesher();
  h.slab([[2.9, 0.92], [2.62, 1.28], [-2.7, 1.28], [-2.92, 0.72], [-2.6, 0.42], [2.62, 0.42]], -0.92, 0.92, base);
  h.solid([[[1.86, 1.24, -1.42], [1.74, 1.9, -1.4], [-2.5, 1.9, -1.4], [-2.62, 1.24, -1.42]], [[1.86, 1.24, 1.42], [1.74, 1.9, 1.4], [-2.5, 1.9, 1.4], [-2.62, 1.24, 1.42]], [[1.74, 1.9, -1.4], [1.74, 1.9, 1.4], [-2.5, 1.9, 1.4], [-2.5, 1.9, -1.4]], [[1.86, 1.24, -1.42], [1.86, 1.24, 1.42], [1.74, 1.9, 1.4], [1.74, 1.9, -1.4]], [[-2.62, 1.24, -1.42], [-2.62, 1.24, 1.42], [-2.5, 1.9, 1.4], [-2.5, 1.9, -1.4]]], [base, base, deck, base, base]);
  two((k) => {
    h.box(1.86, 2.95, 1.06, 1.12, 0.94 * k - 0.0, 1.46 * k, dark); h.box(-2.9, 1.86, 1.14, 1.2, 0.94 * k, 1.46 * k, dark);
    for (let i = 0; i < 5; i++) { h.box(2.45 - i * 1.0 - 0.96, 2.45 - i, 0.72, 1.62, 1.62 * k - 0.02, 1.62 * k + 0.02, i % 2 ? pale : shade(pale, 0.93)); h.box(2.0 - i, 2.05 - i, 1.4, 1.46, 1.4 * k, 1.62 * k, BLACK); }
    grille(h, -2.2, -1.5, 0.36 * k - (k < 0 ? 0.5 : 0), 0.86 * k + (k < 0 ? 0.5 : 0), 1.9); h.box(1.1, 1.6, 1.9, 1.95, 0.67 * k - 0.25, 0.67 * k + 0.25, top); h.box(2.05, 2.5, 1.27, 1.33, 0.6 * k - 0.2, 0.6 * k + 0.2, top);
  });
  h.drum(1.82, 0.62, 0.15, 1.45, 1.75, top, 8); h.tube(1.8, 2.25, 0.03, 0.025, 1.6, 0.62, BLACK, 6); h.box(1.8, 1.87, 1.5, 1.68, -0.8, -0.35, BLACK); h.tube(-2.95, -2.7, 0.2, 0.2, 0.95, 0, '#4a3b30', 8);
  lampsAt(h, 2.7, 1.12, 1.24, dark);
  const low = sym([[1.02, 0.62], [0.62, 0.98], [-0.62, 0.98], [-1.02, 0.62]]), high = sym([[0.9, 0.5], [0.54, 0.76], [-0.58, 0.76], [-0.9, 0.5]]);
  t.loft(low, 0.03, high, 0.56, base, top); t.box(-1.45, -1.0, 0.08, 0.46, -0.52, 0.52, dark); cupola(t, -0.5, 0, 0.38, 0.55, deck, pale); t.box(0.0, 0.42, 0.56, 0.6, 0.38, 0.76, deck);
  const ring = [[1.24, 0.72], [0.78, 1.24], [-0.4, 1.34], [-1.25, 1.06], [-1.62, 0.55], [-1.62, 0]];
  two((k) => { for (let i = 0; i < ring.length - 1; i++) { const [a, b] = [ring[i], ring[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); t.box(0, l, 0.02, 0.5, -0.018, 0.018, i % 2 ? pale : shade(pale, 0.93), { turn: Math.atan2((b[1] - a[1]) * k, b[0] - a[0]), at: [a[0], 0, a[1] * k] }); } cross(t, [-0.05, 0.26, 1.345 * k], k); });
  g.box(-0.05, 0.42, -0.26, 0.26, -0.4, 0.4, pale); g.tube(0.4, 0.75, 0.2, 0.17, 0, 0, top); barrel(g, 0, [0.7, 1.5, 0.11, 0.105, top], [1.5, 2.86, 0.085, 0.072, top]); brake(g, 2.84, pale, dark, 0.8);
  return { hull: h, turret: t, gun: g, ring: [-0.38, 1.94, 0], trunnion: [0.95, 0.28, 0], muzzle: 3.2, roof: 2.5, armor: { hull: [upright(-2.8, 2.72, 0.42, 1.27, 0.95), upright(-2.55, 1.8, 1.2, 1.9, 1.44)], turret: [loftFaces(casting(low, 0.95), 0, casting(low, 0.95), 0.56)] },
    track: { z: 1.2, w: 0.42, top: 1.02, front: 2.72, back: -2.76, r: 0.33, y: 0.68 }, wheels: { n: 8, r: 0.25, from: 1.85, to: -1.9, y: 0.28 }, wheel: ['#a08a58', '#35322b'], camo: GERMAN };
}

function tiger1() {
  const [base, deck, top, pale, dark] = SAND, h = new Mesher(), t = new Mesher(), g = new Mesher();
  h.slab([[3.05, 0.95], [2.86, 1.3], [-2.95, 1.3], [-3.1, 0.7], [-2.8, 0.47], [2.72, 0.47]], -0.98, 0.98, base);
  h.box(-3.05, 2.3, 1.2, 1.85, -1.56, 1.56, base); h.box(-3.0, 2.2, 1.85, 1.87, -1.5, 1.5, deck);
  two((k) => {
    h.box(2.3, 3.12, 1.16, 1.22, k > 0 ? 0.98 : -1.79, k > 0 ? 1.79 : -0.98, dark); h.box(-3.1, 2.3, 1.1, 1.18, k > 0 ? 1.56 : -1.79, k > 0 ? 1.79 : -1.56, dark);
    h.drum(1.72, 0.98 * k, 0.3, 1.86, 1.92, top, 12); h.box(2.0, 2.1, 1.86, 1.98, 0.98 * k - 0.12, 0.98 * k + 0.12, EYE);
    grille(h, -1.92, -1.36, k > 0 ? 0.68 : -1.36, k > 0 ? 1.36 : -0.68, 1.87); grille(h, -2.86, -2.32, k > 0 ? 0.68 : -1.36, k > 0 ? 1.36 : -0.68, 1.87);
    h.drum(-3.2, 0.4 * k, 0.14, 1.0, 2.1, '#4a3b30', 8); h.box(-3.38, -3.3, 0.95, 1.95, 0.4 * k - 0.2, 0.4 * k + 0.2, dark);
    for (const x of [1.2, 0, -1.2, -2.2]) { h.box(x - 0.02, x + 0.02, 1.0, 1.2, 1.79 * k - 0.02, 1.79 * k + 0.01, BLACK); }
    h.box(-1.3, 1.6, 1.88, 1.92, 1.36 * k - 0.03, 1.36 * k + 0.03, '#54564c');
  });
  h.box(2.28, 2.36, 1.42, 1.66, -0.86, -0.34, BLACK); h.drum(2.34, 0.62, 0.16, 1.4, 1.7, deck, 8); h.tube(2.3, 2.8, 0.03, 0.025, 1.55, 0.62, BLACK, 6); lampsAt(h, 2.3, 1.88, 1.3, dark); h.box(-2.9, -1.3, 1.87, 1.92, -0.5, 0.5, top);
  const low = sym([[1.22, 0.98], [0.8, 1.18], [0.2, 1.28], [-0.5, 1.2], [-0.95, 0.92], [-1.18, 0.48]]);
  t.loft(low, 0.03, casting(low, 0.985), 0.8, base, top); t.box(-1.62, -1.1, 0.1, 0.6, -0.68, 0.68, dark); cupola(t, -0.46, -0.52, 0.42, 0.8, deck, pale); t.box(0.02, 0.44, 0.8, 0.86, 0.36, 0.82, deck); t.drum(-0.5, 0.2, 0.15, 0.8, 0.88, deck, 8);
  two((k) => { for (let i = 0; i < 3; i++) { t.box(-0.02, 0.26, -0.05, 0.05, -0.05, 0.05, dark, { turn: 0.6 * k, tilt: 0.6, at: [0.86 - i * 0.16, 0.6, 1.2 * k] }); } cross(t, [-0.12, 0.42, 1.29 * k], k); });
  g.box(-0.08, 0.3, -0.33, 0.33, -0.98, 0.98, pale); g.tube(0.28, 0.7, 0.32, 0.27, 0, 0, top, 12); barrel(g, 0, [0.68, 1.7, 0.155, 0.14, top], [1.7, 1.82, 0.16, 0.16, dark], [1.8, 3.66, 0.11, 0.09, top]); brake(g, 3.64, pale, dark, 1);
  return { hull: h, turret: t, gun: g, ring: [0, 1.9, 0], trunnion: [1.24, 0.42, 0], muzzle: 4.08, roof: 2.75, armor: { hull: [upright(-3.0, 2.85, 0.47, 1.3, 1.0), upright(-3.05, 2.3, 1.15, 1.86, 1.6)], turret: [loftFaces(low, 0, low, 0.8), upright(1.1, 1.52, 0.08, 0.76, 0.98)] },
    track: { z: 1.42, w: 0.7, top: 1.06, front: 2.95, back: -2.95, r: 0.36, y: 0.68 }, wheels: { n: 8, r: 0.4, from: 2.05, to: -2.15, y: 0.43, lap: 0.13 }, wheel: ['#a08a58', '#35322b'], camo: GERMAN };
}

/** Panther hull, for the Panther and the Jagdpanther. */
function pantherHull(h, side) {
  const [base, deck, , , dark] = SAND;
  h.slab(side, -1.0, 1.0, base);
  two((k) => {
    h.solid([[[3.42, 1.16, 0.96 * k], [3.42, 1.16, 1.7 * k], [2.7, 1.3, 1.7 * k], [2.7, 1.3, 0.96 * k]], [[3.42, 1.1, 0.96 * k], [3.42, 1.1, 1.7 * k], [2.7, 1.22, 1.7 * k], [2.7, 1.22, 0.96 * k]]], dark);
    for (let i = 0; i < 5; i++) { h.box(2.5 - i * 1.12 - 1.08, 2.5 - i * 1.12, 0.86, 1.22, 1.7 * k - 0.02, 1.7 * k + 0.02, i % 2 ? shade(base, 0.92) : base); }
    h.tube(-3.75, -3.35, 0.09, 0.11, 1.35, 0.35 * k, '#4a3b30', 8); h.box(-3.62, -3.25, 1.0, 1.55, 0.88 * k - 0.26, 0.88 * k + 0.26, dark);
    h.drum(-2.33, 0.8 * k, 0.34, 1.88, 1.94, dark, 12); grille(h, -1.86, -1.5, k > 0 ? 0.5 : -1.15, k > 0 ? 1.15 : -0.5, 1.88, 3); grille(h, -3.05, -2.76, k > 0 ? 0.5 : -1.1, k > 0 ? 1.1 : -0.5, 1.88, 3);
  });
  h.box(-2.6, -1.5, 1.88, 1.93, -0.36, 0.36, deck);
}
const PANTHER = { track: { z: 1.34, w: 0.64, top: 1.08, front: 3.1, back: -3.12, r: 0.36, y: 0.68 }, wheels: { n: 8, r: 0.43, from: 2.2, to: -2.3, y: 0.46, lap: 0.12 }, wheel: ['#a08a58', '#35322b'], camo: GERMAN };

function panther() {
  const [base, deck, top, pale, dark] = SAND, h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[3.34, 0.92], [1.97, 1.88], [-3.05, 1.88], [-3.38, 0.86], [-3.05, 0.5], [2.84, 0.5]];
  pantherHull(h, side);
  two((k) => { shoulder(h, k, { yb: 1.2, yt: 1.88, f0: 2.94, f1: 1.97, r0: -3.2, r1: -3.05, z1: 1.0, z2: 1.66, z3: 1.24 }, base, deck, dark); h.box(1.2, 1.56, 1.88, 1.94, 0.57 * k - 0.27, 0.57 * k + 0.27, top); });
  h.drum(2.34, 0.58, 0.2, 1.5, 1.8, deck, 10, 0.12); h.tube(2.3, 2.85, 0.03, 0.025, 1.72, 0.58, BLACK, 6);
  const low = sym([[1.06, 1.02], [-0.6, 1.17], [-1.28, 0.78]]), high = sym([[0.92, 0.7], [-0.6, 0.82], [-1.1, 0.6]]);
  t.loft(low, 0.03, high, 0.76, base, top); cupola(t, -0.48, -0.36, 0.42, 0.75, deck, pale); t.drum(-0.48, 0.5, 0.13, 0.76, 0.86, deck, 8); t.box(0.42, 0.62, 0.76, 0.84, -0.6, -0.36, dark); mg(t, 0.05, 1.12, -0.2);
  two((k) => { cross(t, [-0.5, 0.42, 1.0 * k], k); for (const x of [0.62, 0.2]) { t.box(-0.17, 0.17, 0.1, 0.5, -0.03, 0.04, '#4c463b', { at: [x, 0.02, (1.0 - x * 0.05) * k] }); } }); t.drum(-1.15, 0.24, 0.17, 0.2, 0.5, dark, 8);
  g.slab(Array.from({ length: 9 }, (_, i) => { const a = -1.35 + (i / 8) * 2.7; return [Math.cos(a) * 0.4 - 0.05, Math.sin(a) * 0.36]; }), -0.78, 0.78, pale); g.tube(0.32, 0.55, 0.2, 0.17, 0, 0, top); barrel(g, 0, [0.5, 2.3, 0.12, 0.1, top], [2.3, 3.95, 0.088, 0.075, top]); brake(g, 3.93, pale, dark, 0.95);
  return { hull: h, turret: t, gun: g, ring: [-0.24, 1.92, 0], trunnion: [1.08, 0.38, 0], muzzle: 4.35, roof: 2.72, armor: { hull: [slabFaces(side, -1.5, 1.5)], turret: [loftFaces(casting(low, 1), 0, casting(low, 0.99), 0.76), upright(0.95, 1.4, 0.05, 0.72, 0.78)] }, ...PANTHER };
}

function jagdpanther() {
  const [base, deck, top, pale, dark] = SAND, h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[3.34, 0.92], [1.97, 1.88], [-3.05, 1.88], [-3.38, 0.86], [-3.05, 0.5], [2.84, 0.5]];
  pantherHull(h, side);
  two((k) => shoulder(h, k, { yb: 1.2, yt: 1.88, f0: 2.94, f1: 1.97, r0: -3.2, r1: -3.05, z1: 1.0, z2: 1.66, z3: 1.24 }, base, deck, dark));
  // the casemate carries the glacis on up to the roof; its own 0 is the hull's deck
  const lo = sym([[2.0, 1.24], [-1.42, 1.24]]), hi = sym([[0.8, 0.96], [-1.1, 0.88]]);
  t.loft(lo, -0.02, hi, 0.82, base, top); cupola(t, 0.4, 0.6, 0.27, 0.8, deck, pale); t.drum(-0.7, -0.46, 0.27, 0.8, 0.88, deck, 10); t.drum(-0.26, 0.03, 0.18, 0.8, 0.9, dark, 8); t.box(0.25, 0.75, 0.81, 0.85, -0.6, -0.1, dark); t.box(0.42, 0.58, 0.84, 1.0, -0.45, -0.3, BLACK);
  t.box(-1.46, -1.2, 0.2, 0.6, -0.32, 0.32, dark); two((k) => cross(t, [-0.35, 0.4, 1.1 * k], k));
  t.solid([[[1.95, 0.02, -0.56], [1.95, 0.02, 0.56], [1.0, 0.7, 0.5], [1.0, 0.7, -0.5]], [[2.1, 0.12, -0.5], [2.1, 0.12, 0.5], [1.15, 0.8, 0.44], [1.15, 0.8, -0.44]]], deck); h.drum(2.12, 0.86, 0.19, 1.56, 1.88, deck, 10, 0.12); h.tube(2.1, 2.6, 0.03, 0.025, 1.8, 0.86, BLACK, 6);
  g.tube(-0.1, 0.35, 0.34, 0.31, 0, 0, pale, 12); g.tube(0.35, 0.85, 0.3, 0.17, 0, 0, pale, 12); barrel(g, 0, [0.8, 1.75, 0.135, 0.125, top], [1.7, 1.84, 0.15, 0.15, dark], [1.8, 4.5, 0.105, 0.085, top]); brake(g, 4.48, pale, dark, 1);
  return { hull: h, turret: t, gun: g, ring: [0, 1.88, 0], trunnion: [1.5, 0.38, 0], muzzle: 4.95, roof: 2.72, fixed: true, armor: { hull: [slabFaces(side, -1.5, 1.5)], turret: [slabFaces([[1.98, 0], [0.8, 0.82], [-1.1, 0.82], [-1.4, 0]], -1.1, 1.1)] }, ...PANTHER };
}

function leopard1() {
  const d = of40Hull(['#5f6b4a', '#697655', '#758362', '#84926f', '#475038']), [base, deck, top, pale, dark] = NATO, t = new Mesher(), g = new Mesher();
  const low = sym([[1.6, 0.62], [1.4, 1.0], [0.9, 1.3], [0.3, 1.4], [-0.4, 1.28], [-0.92, 0.94], [-1.04, 0.42]]), high = sym([[1.15, 0.44], [0.98, 0.72], [0.55, 0.94], [0.05, 0.98], [-0.45, 0.8], [-0.76, 0.6], [-0.84, 0.3]]), mid2 = low.map(([x, z], i) => [(x + high[i][0]) / 2 + x * 0.09, (z + high[i][1]) / 2 + z * 0.09]);
  t.drum(0, 0, 1.12, -0.08, 0.04, dark, 16); t.loft(low, 0.02, mid2, 0.42, base); t.loft(mid2, 0.42, high, 0.72, deck, top);
  t.box(-1.75, -0.95, 0.12, 0.18, -0.9, 0.9, BLACK); two((k) => { t.box(-1.75, -0.95, 0.42, 0.46, 0.9 * k - 0.02, 0.9 * k + 0.02, BLACK); }); t.box(-1.77, -1.73, 0.12, 0.46, -0.9, 0.9, BLACK); t.box(-1.6, -1.05, 0.18, 0.5, -0.7, -0.05, '#5a5c42'); t.box(-1.55, -1.05, 0.18, 0.44, 0.1, 0.7, '#66694a');
  cupola(t, 0.12, 0.5, 0.36, 0.7, deck, pale); t.drum(0.16, -0.5, 0.33, 0.7, 0.79, deck, 10); mg(t, 0.45, 1.05, -0.34); t.box(0.55, 0.78, 0.7, 0.96, 0.36, 0.64, dark); t.box(0.78, 0.8, 0.76, 0.92, 0.4, 0.6, EYE);
  two((k) => { t.box(0.7, 0.98, 0.3, 0.56, 1.12 * k - 0.1, 1.12 * k + 0.12, dark); for (let i = 0; i < 4; i++) { t.box(-0.02, 0.28, -0.055, 0.055, -0.05, 0.05, dark, { turn: 0.5 * k, tilt: 0.5, at: [0.2 - i * 0.22, 0.34, 1.3 * k] }); } t.tube(0.7, 1.9, 0.012, 0.005, -0.7, 0.62 * k, BLACK, 4, true); cross(t, [-0.35, 0.3, 1.22 * k], k); });
  g.solid([[[0.62, -0.2, -0.26], [0.62, 0.22, -0.26], [0.62, 0.22, 0.26], [0.62, -0.2, 0.26]], [[0, -0.27, -0.66], [0, 0.27, -0.66], [0, 0.27, 0.66], [0, -0.27, 0.66]], [[0.62, 0.22, -0.26], [0.62, 0.22, 0.26], [0, 0.27, 0.66], [0, 0.27, -0.66]], [[0.62, -0.2, -0.26], [0.62, -0.2, 0.26], [0, -0.27, 0.66], [0, -0.27, -0.66]], [[0.62, -0.2, 0.26], [0.62, 0.22, 0.26], [0, 0.27, 0.66], [0, -0.27, 0.66]], [[0.62, -0.2, -0.26], [0.62, 0.22, -0.26], [0, 0.27, -0.66], [0, -0.27, -0.66]]], pale);
  barrel(g, 0, [0.55, 1.75, 0.12, 0.115, top], [1.75, 2.55, 0.15, 0.15, pale], [2.5, 4.5, 0.1, 0.085, top], [4.42, 4.6, 0.11, 0.11, dark], [4.6, 4.61, 0.06, 0.06, BLACK]);
  return { ...d, turret: t, gun: g, ring: [0.2, 1.6, 0], trunnion: [1.5, 0.36, 0], muzzle: 4.62, roof: 2.32, armor: { hull: d.armor.hull, turret: [loftFaces(casting(low, 0.96), 0, casting(low, 0.94), 0.7)] }, wheel: ['#5d6848', '#2f302a'], camo: ['#5a4636', '#2c2d27'] };
}

function is4() {
  const [base, deck, top, pale, dark] = PINE, h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[3.2, 1.0], [2.35, 1.85], [-2.95, 1.85], [-3.25, 1.0], [-2.95, 0.46], [2.8, 0.46]];
  h.slab(side, -0.92, 0.92, base);
  two((k) => {
    shoulder(h, k, { yb: 1.16, yt: 1.85, f0: 2.75, f1: 1.5, r0: -3.1, r1: -2.95, z1: 0.92, z2: 1.5, z3: 1.34 }, base, deck, dark);
    h.box(-3.28, 3.28, 1.06, 1.13, k > 0 ? 0.92 : -1.63, k > 0 ? 1.63 : -0.92, dark); h.box(-2.95, -1.9, 1.85, 2.02, 1.1 * k - 0.28, 1.1 * k + 0.28, dark); h.tube(-1.8, 0.5, 0.17, 0.17, 1.4, 1.5 * k, k > 0 ? dark : base, 8);
    h.drum(-0.97, 0.78 * k, 0.32, 1.85, 1.91, dark, 12); grille(h, -1.8, -1.35, k > 0 ? 0.36 : -1.08, k > 0 ? 1.08 : -0.36, 1.85, 4); h.box(2.6, 2.75, 1.2, 1.35, 0.5 * k - 0.05, 0.5 * k + 0.05, BLACK);
  });
  h.box(2.3, 2.5, 1.55, 1.78, -0.72, -0.5, dark); h.box(-2.7, -2.0, 1.85, 1.9, -0.6, 0.6, top);
  const low = sym([[1.98, 0.36], [1.75, 0.66], [0.44, 1.2], [-0.4, 1.2], [-0.98, 1.02], [-1.24, 0.6]]), high = sym([[1.54, 0.3], [1.35, 0.5], [0.36, 0.92], [-0.36, 0.92], [-0.8, 0.78], [-1.0, 0.42]]);
  const face = sym([[1.94, 0.85], [0.44, 1.2], [-0.4, 1.2], [-0.98, 1.02], [-1.24, 0.6]]);                      // for a shell: the front as one plate, as in 2D
  t.loft(low, 0.03, high, 0.86, base, top); cupola(t, -0.55, 0.32, 0.3, 0.86, deck, pale); t.box(-0.32, 0.32, 0.86, 0.93, -0.66, -0.02, deck); t.drum(0.7, 0.5, 0.14, 0.86, 0.96, dark, 8); mg(t, -0.6, 1.3, -0.25); t.box(-0.7, -0.6, 0.86, 1.28, -0.28, -0.22, dark);
  two((k) => { star(t, [-0.1, 0.42, 1.07 * k], [0, 0.3, k], 0.27); for (const x of [0.75, 0.0, -0.75]) { t.box(x - 0.22, x + 0.22, 0.6, 0.64, 1.0 * k - (x > 0.5 ? 0.12 * k : 0) - 0.02, 1.0 * k - (x > 0.5 ? 0.12 * k : 0) + 0.02, BLACK); } });
  g.box(-0.25, 0.2, -0.3, 0.32, -0.44, 0.44, deck); g.tube(0.15, 0.6, 0.27, 0.2, 0, 0, pale, 10); barrel(g, 0, [0.55, 1.5, 0.15, 0.13, top], [1.5, 3.95, 0.115, 0.095, top], [3.9, 4.15, 0.12, 0.17, pale], [4.15, 4.25, 0.1, 0.1, BLACK], [4.25, 4.5, 0.17, 0.12, pale], [4.5, 4.51, 0.07, 0.07, BLACK]);
  return { hull: h, turret: t, gun: g, ring: [0.2, 1.88, 0], trunnion: [1.72, 0.42, 0], muzzle: 4.52, roof: 2.76, armor: { hull: [slabFaces(side, -1.45, 1.45)], turret: [loftFaces(face, 0, face.map(([x, z]) => [x > 1.5 ? x - 0.44 : x, z * 0.98]), 0.86)] },
    track: { z: 1.27, w: 0.68, top: 0.98, front: 2.98, back: -3.02, r: 0.34, y: 0.64 }, wheels: { n: 7, r: 0.29, from: 2.15, to: -2.2, y: 0.32 }, wheel: ['#48563a', '#2e2f28'] };
}

function isu152() {
  const [base, deck, top, pale, dark] = PINE, h = new Mesher(), t = new Mesher(), g = new Mesher();
  h.slab([[3.25, 0.98], [2.55, 1.5], [-2.7, 1.5], [-3.3, 0.95], [-2.95, 0.45], [2.8, 0.45]], -0.86, 0.86, base); h.box(-2.75, 2.45, 1.1, 1.5, -1.2, 1.2, base); h.box(-2.9, -0.42, 1.5, 1.56, -1.1, 1.1, deck);
  two((k) => {
    h.box(-3.35, 3.35, 1.02, 1.08, k > 0 ? 0.86 : -1.52, k > 0 ? 1.52 : -0.86, dark); for (const x of [-1.42, -2.6]) { h.tube(x, x + 1.0, 0.25, 0.25, 1.5, 1.34 * k, dark, 10); for (const u of [0.25, 0.75]) { h.tube(x + u - 0.03, x + u + 0.03, 0.27, 0.27, 1.5, 1.34 * k, BLACK, 10); } }
    h.tube(0.1, 1.1, 0.2, 0.2, 1.35, 1.38 * k, dark, 8); h.box(3.0, 3.2, 0.75, 0.95, 0.6 * k - 0.05, 0.6 * k + 0.05, BLACK);
  });
  grille(h, -2.35, -1.65, -0.85, 0.85, 1.56, 6); h.drum(-1.03, 0, 0.3, 1.56, 1.62, dark, 12); h.box(2.4, 2.6, 1.5, 1.72, -0.9, -0.7, dark);
  const lo = sym([[2.5, 0.98], [1.42, 1.3], [-0.42, 1.16]]), hi = sym([[2.12, 0.84], [1.38, 1.1], [-0.36, 0.98]]);
  t.loft(lo, -0.02, hi, 0.98, base, top); cupola(t, 1.2, 0.68, 0.3, 0.97, deck, pale); cupola(t, 1.32, -0.5, 0.31, 0.97, deck, pale); t.box(0.9, 1.25, 0.98, 1.1, 0.0, 0.24, dark); t.box(-0.4, 0.14, 0.98, 1.03, -0.64, -0.06, deck);
  two((k) => { star(t, [0.4, 0.5, 1.14 * k], [0, 0.15, k], 0.3); for (const x of [0.9, 0.0]) { t.box(x - 0.25, x + 0.25, 0.74, 0.78, 1.18 * k - 0.02, 1.18 * k + 0.02, BLACK); } }); t.box(-0.5, -0.4, 0.3, 0.8, -0.8, 0.8, dark);
  g.box(-0.25, 0.1, -0.38, 0.38, -0.5, 0.5, deck); g.tube(0.05, 0.65, 0.42, 0.24, 0, 0, pale, 10); barrel(g, 0, [0.6, 2.6, 0.18, 0.165, top], [2.6, 5.05, 0.135, 0.12, top], [5.0, 5.8, 0.185, 0.185, pale], [5.8, 5.81, 0.09, 0.09, BLACK]); for (let i = 0; i < 4; i++) { g.tube(5.1 + i * 0.17, 5.18 + i * 0.17, 0.192, 0.192, 0, 0, BLACK, 10); }
  return { hull: h, turret: t, gun: g, ring: [0, 1.5, 0], trunnion: [2.36, 0.5, 0.26], muzzle: 5.82, roof: 2.5, fixed: true, armor: { hull: [upright(-3.05, 2.95, 0.45, 1.5, 1.3)], turret: [upright(-0.4, 2.3, 0, 0.98, 1.15)] },
    track: { z: 1.2, w: 0.62, top: 0.94, front: 3.0, back: -3.1, r: 0.35, y: 0.62 }, wheels: { n: 6, r: 0.27, from: 2.1, to: -2.2, y: 0.3 }, wheel: ['#48563a', '#2e2f28'] };
}

function obj268() {
  const [base, deck, top, pale, dark] = ['#4d5a3b', '#586644', '#65744f', '#76865f', '#3b4530'], h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[3.4, 0.96], [2.4, 1.66], [-2.95, 1.66], [-3.35, 0.95], [-3.0, 0.45], [2.85, 0.45]];
  h.slab(side, -0.95, 0.95, base);
  two((k) => {
    shoulder(h, k, { yb: 1.08, yt: 1.66, f0: 2.75, f1: 1.7, r0: -3.2, r1: -2.95, z1: 0.95, z2: 1.52, z3: 1.42 }, base, deck, dark); h.box(-3.35, 3.4, 1.0, 1.06, k > 0 ? 0.95 : -1.7, k > 0 ? 1.7 : -0.95, dark);
    for (const x of [0.5, -0.5, -1.5]) { h.box(x, x + 0.9, 1.06, 1.42, 1.58 * k - 0.11, 1.58 * k + 0.11, k > 0 ? dark : base); } h.tube(-3.75, -3.4, 0.27, 0.27, 1.3, 0.48 * k, dark, 10);
    grille(h, -1.62, -1.16, k > 0 ? 0.48 : -1.28, k > 0 ? 1.28 : -0.48, 1.66); grille(h, -2.2, -1.72, k > 0 ? 0.48 : -1.28, k > 0 ? 1.28 : -0.48, 1.66); h.box(2.75, 2.95, 1.12, 1.34, 0.82 * k - 0.1, 0.82 * k + 0.1, dark);
  });
  const lo = sym([[2.36, 1.02], [1.5, 1.4], [-0.86, 1.36]]), hi = sym([[1.44, 0.78], [0.9, 1.06], [-0.78, 1.02]]);
  t.loft(lo, -0.02, hi, 0.95, base, top); cupola(t, 0.45, -0.62, 0.32, 0.94, deck, pale); t.drum(0.35, 0.6, 0.28, 0.94, 1.02, deck, 10); t.box(-0.5, 0.0, 0.95, 1.0, -0.3, 0.3, deck); mg(t, 0.25, 1.4, 0.6); t.box(0.0, 0.1, 1.0, 1.38, 0.56, 0.64, dark); t.box(0.75, 0.95, 0.95, 1.1, -0.2, 0.05, dark);
  two((k) => { star(t, [-0.2, 0.44, 1.23 * k], [0, 0.34, k], 0.28); t.box(-0.7, 0.8, 0.72, 0.76, 1.16 * k - 0.02, 1.16 * k + 0.02, BLACK); });
  g.box(-0.2, 0.25, -0.34, 0.34, -0.48, 0.48, deck); g.tube(0.2, 0.7, 0.36, 0.22, 0, 0, pale, 10); barrel(g, 0, [0.65, 2.45, 0.165, 0.15, top], [2.45, 3.05, 0.215, 0.215, pale], [3.0, 3.4, 0.14, 0.135, top], [3.35, 4.0, 0.19, 0.19, pale], [4.0, 4.01, 0.09, 0.09, BLACK]); for (let i = 0; i < 4; i++) { g.tube(3.45 + i * 0.13, 3.51 + i * 0.13, 0.197, 0.197, 0, 0, BLACK, 10); }
  return { hull: h, turret: t, gun: g, ring: [0, 1.66, 0], trunnion: [1.9, 0.42, 0], muzzle: 4.02, roof: 2.62, fixed: true, armor: { hull: [slabFaces(side, -1.52, 1.52)], turret: [slabFaces([[2.3, 0], [1.38, 0.95], [-0.8, 0.95], [-0.86, 0]], -1.3, 1.3)] },
    track: { z: 1.32, w: 0.7, top: 0.98, front: 3.05, back: -3.1, r: 0.35, y: 0.63 }, wheels: { n: 7, r: 0.28, from: 2.2, to: -2.25, y: 0.31 }, wheel: ['#4d5a3b', '#2e2f28'] };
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
const slabFaces = (p, z0, z1) => p.map(([x, y], i) => { const [u, v] = p[(i + 1) % p.length], mid = [0, 1].map((k) => p.reduce((s, q) => s + q[k], 0) / p.length); return plane([[x, y, z0], [u, v, z0], [u, v, z1]], [...mid, 0]); })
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

const DESIGNS = { of40, tiger2, pz4, leopard1, panther, tiger1, jagdpanther, is4, isu152, obj268 };

/** What every tank of a kind shares: shapes are worked out once. */
const built = new Map();
function design(id) {
  if (!built.has(id)) {
    const d = DESIGNS[id]();
    d.shapes = [d.hull, d.turret, d.gun].map((m) => { const g = m.geometry(); return { g, edge: new EdgesGeometry(g, 28), rim: smooth(g) }; });
    d.belts = [-1, 1].map((k) => belt(k, d.track));
    built.set(id, d);
  }
  return built.get(id);
}
let links = null;

/** A tank you can put in a scene and pose. */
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
    this.mass = [];
    [this.body, this.turret, this.gun].forEach((to, i) => {
      const s = d.shapes[i], mesh = new Mesh(s.g, i ? this.clean : this.paint), edge = new LineSegments(s.edge, this.ink), rim = new Mesh(s.rim, this.rim);
      mesh.castShadow = mesh.receiveShadow = true;
      rim.renderOrder = 5; to.add(mesh, edge, rim); this.mass.push(edge);
    });
    links ||= linkPicture();
    this.belts = [-1, 1].map((k) => {
      const map = links.clone(), m = new Mesh(d.belts[k < 0 ? 0 : 1], new MeshLambertMaterial({ map, side: DoubleSide }));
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
      for (const shape of this.d.armor[part]) {
        const e = enter(shape, p, v);
        if (!e || e.t < 0 || (best && best.t < e.t)) { continue; }
        const n = new Vector3(...e.n);
        best = { t: e.t, part, face: e.face, off: Math.acos(Math.min(1, Math.abs(n.dot(v)))), n: n.transformDirection(part === 'hull' ? this.body.matrixWorld : this.turret.matrixWorld) };
      }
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

  /** Thin ink lines only close to: far off they would turn a tank black. */
  fineLines(on) { for (const e of this.mass) { e.visible = on; } }

  outline(color, px) { this.rim.uniforms.color.value.set(color); this.rim.uniforms.px.value = px; }
}

Model.made = 0;

const MARKS = new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
