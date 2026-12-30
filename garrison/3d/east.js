/*
 * THE SOVIETS
 * ===========
 * Every measure is read off a scale drawing, in metres: x from the hull's middle forward, y from the
 * ground up, z from the middle to the right. Turrets and guns are written down where they stand on the
 * tank; tanks.js moves them onto their pivots.
 */
import { Mesher, shade } from './mesh.js';
import { BLACK, GLASS, STEEL, WOOD, two, at, cut, chest, hatch, lid, scope, blocks, grille, fan, lamp, hook, bolts, rail, tool, roll, aerial, mg, gunTube, baffles, slotted, star, plate, zones, whole, slabRings, trackZones, casting, sweep } from './parts.js';

const PINE = ['#48563a', '#526143', '#5e6e4d', '#6d7e5a', '#37422c'];

/** Mudguards along a side: a strip z0 to z1 bent along [x, y]..., and a lip hanging from its outer edge down to `drop` or as far as each point says. */
const wing = (h, k, z0, z1, pts, c, lip = 0.06) => h.soft(40, () => { for (let i = 0; i < pts.length - 1; i++) { const [a, b, p = b - lip] = pts[i], [x, y, q = y - lip] = pts[i + 1]; plate(h, [[a, b, z0 * k], [x, y, z0 * k], [x, y, z1 * k], [a, b, z1 * k]], [0, -0.02, 0], c); plate(h, [[a, b, z1 * k], [x, y, z1 * k], [x, q, z1 * k], [a, p, z1 * k]], [0, 0, -0.015 * k], shade(c, 0.95)); } });
/** Grab rails where the infantry holds on: [x0, x1, y, z, how far z falls to x1]... */
const rails = (t, k, list, c) => { for (const [a, b, y, z, dz = 0] of list) { rail(t, [a, y, z * k], [b, y, (z + dz) * k], [0, 0.03, 0.06 * k], c, 0.016); } };
const drumTank = (h, x0, x1, y, z, r, c) => { h.lathe([[x0, r * 0.93], [x0 + 0.03, r], [x1 - 0.03, r], [x1, r * 0.93]], y, z, c, 14); h.quiet(() => { for (const f of [0.25, 0.72]) { const x = x0 + (x1 - x0) * f; h.lathe([[x, r * 1.05], [x + 0.045, r * 1.05]], y, z, shade(c, 0.7), 14); } }); };
const cable = (m, pts, c = STEEL) => { m.pipe(pts, 0.018, c, 5); for (const e of [0, pts.length - 1]) { const [x, y, z] = pts[e]; m.quiet(() => m.box(x - 0.07, x + 0.07, y - 0.025, y + 0.025, z - 0.045, z + 0.045, shade(c, 0.8))); } };
const gunAt = (g, y, z, f) => { const q = new Mesher(); f(q); for (let i = 0; i < q.pos.length; i += 3) { g.pos.push(q.pos[i], q.pos[i + 1] + y, q.pos[i + 2] + z); } g.nor.push(...q.nor); g.col.push(...q.col); g.grp.push(...q.grp); };
/** Built facing forward at the origin, set down at (x, z) facing back. */
const backward = (m, x, z, f) => { const q = new Mesher(); f(q); for (let i = 0; i < q.pos.length; i += 3) { m.pos.push(x - q.pos[i], q.pos[i + 1], z - q.pos[i + 2]); m.nor.push(-q.nor[i], q.nor[i + 1], -q.nor[i + 2]); } m.col.push(...q.col); m.grp.push(...q.grp); };
/** Suspension arms and bump stops behind small wheels. */
const arms = (h, k, xs, y, z, c) => h.quiet(() => { for (const x of xs) { h.pipe([[x + 0.36, y + 0.2, z * k], [x + 0.36, y + 0.2, (z + 0.14) * k]], 0.1, c, 8); h.pipe([[x + 0.36, y + 0.2, (z + 0.1) * k], [x, y, (z + 0.1) * k]], 0.06, c, 6); h.box(x - 0.07, x + 0.07, y + 0.32, y + 0.52, z * k - 0.07, z * k + 0.1 * (k > 0 ? 1 : 0.7), c); } });
const WHEEL = (c) => [c, '#2e2f28'];

/* ------------------------------------------------------------------ IS-4 */

export function is4() {
  const [base, deck, top, pale, dark] = PINE, h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[3.24, 0.92], [2.78, 1.17], [-3.06, 1.17], [-3.16, 0.9], [-2.8, 0.42], [2.86, 0.42]];
  h.slab(side, -0.82, 0.82, base, base);
  const up = [at(1.16, [[2.8, 0.74], [2.48, 0.78], [1.32, 1.52], [-3.04, 1.52]]), [[2.16, 1.5, 0.6], [2.05, 1.5, 0.66], [0.98, 1.5, 1.24], [-2.05, 1.5, 1.24]]]; h.body(up, base);
  h.box(2.0, 2.18, 1.34, 1.52, -0.36, 0.36, deck, { at: [0.1, -0.08, 0] }); scope(h, 2.12, 1.48, 0, deck, { w: 0.4, h: 0.06 });
  two((k) => {
    wing(h, k, 0.76, 1.6, [[3.47, 0.8, 0.78], [3.3, 0.98, 0.84], [3.12, 1.12, 0.86], [2.96, 1.18, 0.86], [-2.96, 1.18, 0.86], [-3.14, 1.08, 0.82], [-3.32, 0.92, 0.74], [-3.47, 0.72, 0.7]], base);
    h.quiet(() => { for (const x of [2.3, 0.82, -0.66, -2.18]) { h.box(x - 0.012, x + 0.012, 0.86, 1.16, 1.6 * k - 0.008, 1.6 * k + 0.008, dark); } h.box(2.92, 3.02, 1.16, 1.2, 1.4 * k - 0.24, 1.4 * k + 0.12, dark); h.pipe([[3.08, 1.15, 0.86 * k], [3.06, 1.22, 1.15 * k], [3.06, 1.22, 1.45 * k]], 0.03, dark, 6); });
    drumTank(h, -3.05, -2.03, 1.39, 1.15 * k, 0.19, base); h.box(-3.03, -2.05, 1.18, 1.3, 1.15 * k - 0.3, 1.15 * k + 0.3, dark);
    fan(h, -1.02, 0.78 * k, 0.33, 1.5, deck, { spokes: 10 }); grille(h, -1.9, -1.4, 0.36 * k, 1.12 * k, 1.5, deck, { along: true });
    lid(h, [[-0.45, 1.12 * k], [-0.45, 1.24 * k], [-1.9, 1.24 * k], [-1.9, 1.12 * k]], 1.5, 0.02, dark);
    hook(h, 2.94, 1.08, 0.46 * k, STEEL, 1.1); hook(h, -3.12, 0.92, 0.46 * k, STEEL, 1.1); for (const z of [0.3, 0.42]) { h.drum(-1.74, z * k, 0.07, 1.49, 1.55, dark, 8); }
    arms(h, k, [2.17, 1.5, 0.83, 0.15, -0.57, -1.32, -2.02], 0.36, 0.82, dark); bolts(h, [2.4, 1.6, 0.4, -1.1, -2.4].map((x) => [x, 1.1, 1.605 * k]), 0.014, dark);
  });
  h.solid([[[-2.04, 1.5, -0.7], [-2.04, 1.5, 0.7], [-2.84, 1.32, 0.7], [-2.84, 1.32, -0.7]], [[-2.04, 1.53, -0.68], [-2.04, 1.53, 0.68], [-2.82, 1.35, 0.68], [-2.82, 1.35, -0.68]], ...[-0.7, 0.7].map((z) => [[-2.04, 1.5, z], [-2.84, 1.32, z], [-2.82, 1.35, z * 0.97], [-2.04, 1.53, z * 0.97]]), [[-2.84, 1.32, -0.7], [-2.84, 1.32, 0.7], [-2.82, 1.35, 0.68], [-2.82, 1.35, -0.68]]], deck);
  h.box(-1.46, -0.92, 1.49, 1.53, -0.2, 0.22, deck); grille(h, -1.18, -0.95, -0.12, 0.14, 1.53, deck); h.drum(-1.62, 0, 0.11, 1.49, 1.57, deck, 12);
  // left: slatted boxes; right: the long tube
  for (const [a, b] of [[1.6, 0.76], [-0.62, -1.95]]) { h.box(b, a, 1.19, 1.45, -1.59, -1.35, deck); h.quiet(() => { for (const y of [1.24, 1.31, 1.38]) { h.box(b + 0.06, a - 0.06, y, y + 0.03, -1.6, -1.58, BLACK); } }); } h.box(-0.5, 0.65, 1.2, 1.32, -1.59, -1.35, dark); h.box(1.85, 2.34, 1.18, 1.32, -1.58, -1.24, deck);
  h.lathe([[1.26, 0.1], [1.2, 0.13], [-1.72, 0.13], [-1.78, 0.1]], 1.34, 1.46, deck, 12); h.quiet(() => { for (const x of [0.7, -1.22]) { h.box(x - 0.03, x + 0.03, 1.18, 1.48, 1.3, 1.6, dark); } });
  lamp(h, 2.5, 1.33, -0.62, dark, 0.11); h.box(2.42, 2.5, 1.14, 1.26, -0.65, -0.59, dark); cable(h, [[2.2, 1.39, 0.76], [1.95, 1.44, 0.9], [1.7, 1.41, 1.08]], STEEL);
  // turret: a long low casting, rounded at both ends, its widest line low down and tucked in under that
  const o = [[2.28, 0], [2.26, 0.28], [2.12, 0.5], [1.55, 0.86], [0.92, 1.17], [0.4, 1.2], [-0.4, 1.09], [-0.72, 0.84], [-0.86, 0.42], [-0.88, 0]], roofs = [[1.8, 0, 2.13], [1.78, 0.3, 2.13], [1.68, 0.38, 2.14], [1.2, 0.6, 2.2], [0.72, 0.8, 2.26], [0.42, 0.82, 2.28], [-0.05, 0.76, 2.28], [-0.24, 0.62, 2.27], [-0.4, 0.32, 2.25], [-0.42, 0, 2.25]].map(([x, z, y]) => [x, y, z]);
  const O = sweep(o, 3), R = sweep(roofs, 3), n = O.length, T = [[0, 0.93, 0.7], [0.06, 1.01, 0.82], [0.14, 1.03, 0.95], [0.32, 0.94, 1.03], [0.52, 0.7, 0.95], [0.7, 0.46, 0.7], [0.84, 0.25, 0.42], [0.94, 0.08, 0.18], [1, 0, 0]].map(([v, ws, we]) => O.map(([x, z], q) => { const r = R[q], e = Math.min(1, Math.abs(q / (n - 1) - 0.52) * 2.1) ** 1.6, w = ws * (1 - e) + we * e; return [r[0] + (x - r[0]) * w, 1.5 + (r[1] - 1.5) * v, Math.max(0, r[2] + (z - r[2]) * w)]; })); t.soft(48, () => t.body(T, base));
  t.drum(0.3, 0, 1.06, 1.46, 1.54, dark, 22);
  lid(t, [[0.62, -0.62], [0.62, 0.66], [0.1, 0.6], [0.04, 0.3], [0.04, -0.4], [0.12, -0.6]], 2.27, 0.05, deck); t.box(0.02, 0.62, 2.315, 2.325, 0.03, 0.05, BLACK); t.drum(0.2, 0.48, 0.11, 2.3, 2.38, dark, 12); t.drum(0.32, -0.42, 0.22, 2.3, 2.37, deck, 16); scope(t, 0.4, 2.36, -0.42, dark, { w: 0.12, h: 0.1 });
  t.drum(-0.38, 0.3, 0.27, 2.2, 2.33, deck, 18); t.drum(-0.38, 0.3, 0.2, 2.33, 2.35, dark, 14); t.drum(1.02, 0.55, 0.15, 2.12, 2.24, deck, 14); t.drum(0.98, -0.48, 0.11, 2.14, 2.24, deck, 12); t.box(-0.2, -0.04, 2.28, 2.42, -0.68, -0.56, dark); aerial(t, -0.12, 2.27, -0.66, 0.9);
  bolts(t, [0.8, 1.0, 1.2, 1.4, 1.6].flatMap((x) => [[x, 2.27 - (x - 0.72) * 0.125, 0.29], [x, 2.27 - (x - 0.72) * 0.125, -0.29]]), 0.018, dark);
  two((k) => { const out = (x, y) => { const q = O.map(([u], e) => [Math.abs(u - x), e]).filter(([, e]) => e > 2 && e < n - 3).sort((a, b) => a[0] - b[0])[0][1]; for (let e = 0; e < T.length - 1; e++) { const [A, B] = [T[e][q], T[e + 1][q]]; if (B[1] >= y) { return A[2] + ((B[2] - A[2]) * (y - A[1])) / (B[1] - A[1]); } } return 0.8; }; for (const [a, b, y] of [[1.58, 1.1, 2.04], [0.95, 0.48, 2.07], [0.08, -0.4, 2.07], [0.8, 0.28, 1.75], [0.08, -0.38, 1.79]]) { const [p, q] = [[a, y, out(a, y) * k], [b, y, out(b, y) * k]]; rail(t, p, q, [0, 0.035, 0.075 * k], dark, 0.017); } for (const y of [1.82, 2.07]) { const x = y > 2 ? -0.6 : -0.82; rail(t, [x, y, 0.62 * k], [x - 0.05, y, 0.22 * k], [-0.07, 0.03, 0], dark, 0.017); } star(t, [0.55, 1.93, (out(0.55, 1.93) + 0.012) * k], [0, 0.62, k], 0.15); t.quiet(() => t.pipe([[1.72, 1.96, (out(1.72, 1.96) - 0.03) * k], [1.8, 1.97, (out(1.72, 1.96) + 0.03) * k]], 0.045, BLACK, 8)); });
  // the shield: a broad cast block with rounded corners, holes for the sight and the second gun
  const plug = (x, z, a, b) => Array.from({ length: 28 }, (_, i) => { const w = ((i + 0.5) / 28) * 6.2832, C = Math.cos(w), S = Math.sin(w); return [x, (a + b) / 2 + Math.sign(S) * Math.abs(S) ** 0.5 * (b - a) / 2, Math.sign(C) * Math.abs(C) ** 0.5 * z]; });
  t.soft(40, () => t.skin([plug(1.9, 0.52, 1.56, 2.13), plug(2.17, 0.5, 1.56, 2.11), plug(2.18, 0.46, 1.59, 2.08)], dark)); g.soft(42, () => g.skin([plug(2.0, 0.44, 1.59, 2.08), plug(2.26, 0.45, 1.58, 2.09), plug(2.34, 0.43, 1.6, 2.07), plug(2.42, 0.36, 1.64, 2.03), plug(2.47, 0.25, 1.69, 1.98), plug(2.48, 0.18, 1.7, 1.97)], deck));
  g.quiet(() => { g.pipe([[2.3, 1.84, 0.32], [2.44, 1.84, 0.32]], 0.05, dark, 12); g.pipe([[2.42, 1.84, 0.32], [2.448, 1.84, 0.32]], 0.036, BLACK, 12); g.pipe([[2.26, 1.98, -0.3], [2.42, 1.98, -0.3]], 0.05, dark, 12); g.pipe([[2.4, 1.98, -0.3], [2.43, 1.98, -0.3]], 0.036, GLASS, 12); }); g.box(2.28, 2.45, 1.565, 1.64, -0.26, 0.26, base); bolts(g, [[2.475, 1.72, 0.16], [2.475, 1.72, -0.16], [2.47, 1.96, 0.17], [2.47, 1.96, -0.17]], 0.022, dark);
  gunAt(g, 1.83, 0, (q) => { gunTube(q, [[2.46, 0.165], [2.54, 0.165], [2.56, 0.135], [2.85, 0.118], [5.62, 0.078]], 0.05, top); baffles(q, 5.58, 0.64, 0.155, pale, 0.061); });
  const track = { z: 1.25, w: 0.65, front: [2.88, 0.7, 0.25], back: [-2.64, 0.64, 0.32], drive: 'back', pitch: 0.16, style: 'steel', horns: [0], sag: 0.02, rest: [[1.14, 0.83, 0.15], [-0.24, 0.83, 0.15], [-1.64, 0.83, 0.15]], rollers: [[1.14, 0.83, 0.15], [-0.24, 0.83, 0.15], [-1.64, 0.83, 0.15]], sprocket: { teeth: 14, holes: 0, bolts: 12, dish: 0.2 }, idler: { spokes: 8, holes: 0 } };
  const wheels = { x: [2.17, 1.5, 0.83, 0.15, -0.57, -1.32, -2.02], y: 0.361, r: 0.275, w: 0.44, tyre: 0, hub: 0.1, dish: 0.3, bolts: 8, boltR: 0.13, spokes: 16, spokeW: 0.022, n: 18 };
  return { hull: h, turret: t, gun: g, ring: [0.3, 1.5, 0], trunnion: [1.95, 1.83, 0], muzzle: 6.22, roof: 2.3, track, wheels, wheel: WHEEL(base),
    armor: { hull: [zones(slabRings(side, -0.82, 0.82), 'hull'), zones(whole(up), 'hull'), ...trackZones(track, wheels)], turret: [zones(whole(T.filter((_, i) => i % 2 === 0).map((q) => q.filter((_, i) => i % 3 === 0))), 'turret', { roof: 0.88 }), zones(slabRings([[2.52, 1.7], [2.5, 1.98], [2.0, 2.08], [2.0, 1.56]], -0.38, 0.38), 'turret', { all: 'front' })] } };
}

/* ------------------------------------------------------------------ ISU-152 with the long BL-10 */

export function isu152() {
  const [base, deck, top, pale, dark] = PINE, h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[3.02, 1.0], [2.64, 1.2], [-2.96, 1.2], [-3.22, 0.98], [-2.86, 0.44], [2.8, 0.44]];
  h.slab(side, -0.8, 0.8, base, base);
  const eng = [at(1.18, [[-0.42, 1.12], [-2.96, 1.12]]), at(1.6, [[-0.42, 0.98], [-2.56, 0.98]])]; h.body(eng, base); h.box(-2.4, -0.45, 1.59, 1.62, -0.9, 0.9, deck);
  two((k) => {
    wing(h, k, 0.78, 1.45, [[3.4, 0.9, 0.82], [3.2, 1.08, 0.98], [3.0, 1.2, 1.04], [-2.98, 1.2, 1.04], [-3.2, 1.0, 0.86], [-3.42, 0.8, 0.7]], base);
    for (const x of [-2.57, -1.45]) { drumTank(h, x, x + 0.98, 1.51, 1.27 * k, 0.18, base); h.quiet(() => { for (const f of [0.26, 0.74]) { h.box(x + f - 0.03, x + f + 0.03, 1.2, 1.4, 1.27 * k - 0.16, 1.27 * k + 0.16, dark); } }); }
    h.box(-0.42, -0.06, 1.21, 1.53, k > 0 ? 1.3 : -1.44, k > 0 ? 1.44 : -1.3, deck); hook(h, 2.92, 0.78, 0.66 * k, STEEL, 1.2); hook(h, -3.04, 0.76, 0.62 * k, STEEL, 1.1);
    h.pipe([[-2.5, 1.44, 0.6 * k], [-2.9, 1.42, 0.62 * k], [-3.02, 1.36, 0.62 * k]], 0.09, '#54443a', 8); grille(h, -2.42, -1.98, 0.16 * k, 0.86 * k, 1.62, deck); grille(h, -0.86, -0.56, 0.2 * k, 0.86 * k, 1.62, deck); arms(h, k, [2.23, 1.38, 0.53, -0.32, -1.25, -1.97], 0.35, 0.8, dark);
  });
  h.drum(-1.42, 0, 0.4, 1.6, 1.66, deck, 20); h.drum(-1.42, 0, 0.28, 1.66, 1.69, dark, 16); for (const z of [-0.6, 0.6]) { h.drum(-1.42, z, 0.13, 1.6, 1.68, deck, 12); }
  // spare links across the nose
  h.quiet(() => { for (const y of [0.52, 0.68, 0.84]) { h.box(2.86 + (y - 0.52) * 0.38, 2.93 + (y - 0.52) * 0.38, y, y + 0.13, -0.32, 0.3, STEEL); } }); lamp(h, 2.62, 1.68, -0.8, dark, 0.1); h.box(2.42, 2.6, 1.55, 1.6, -0.83, -0.77, dark);
  // casemate, its front plate leaning back; the gun looks out right of the middle
  const T = [at(1.2, [[2.58, 1.02], [1.42, 1.41], [-0.44, 1.38]]), at(2.19, [[2.0, 0.86], [1.42, 1.17], [-0.44, 1.15]])]; t.body(T, base); two((k) => { for (const [x, z0, z1] of [[1.42, 1.41, 1.17]]) { t.quiet(() => t.pipe([[x, 1.24, z0 * k], [x, 2.17, z1 * k]], 0.022, dark, 4)); } t.pipe([[2.58, 1.22, 1.02 * k], [2.0, 2.18, 0.86 * k]], 0.024, dark, 4); });
  t.box(-0.4, 1.95, 2.18, 2.205, -0.82, 0.82, deck);
  hatch(t, 1.42, 2.2, 0.62, 0.27, deck, { turn: 1 }); hatch(t, 1.45, 2.2, -0.55, 0.27, deck, { turn: 2 }); blocks(t, 1.45, 2.2, -0.55, 0.3, 3, dark, { from: 0, h: 0.08 }); lid(t, [[0.1, -0.5], [0.1, 0.14], [-0.38, 0.14], [-0.38, -0.5]], 2.2, 0.04, deck); t.box(-0.15, -0.1, 2.24, 2.27, -0.4, 0.04, BLACK); t.drum(0.62, 0.05, 0.16, 2.2, 2.3, dark, 14); scope(t, 1.02, 2.2, 0.1, deck, { w: 0.16 }); scope(t, 1.05, 2.2, -0.24, deck, { w: 0.16 }); t.lathe([[-0.1, 0.03], [-0.2, 0.03]], 2.3, 0.7, dark, 6);
  mg(t, 'dshk', 1.72, 2.52, 0.62, { post: 0.3 }); t.drum(1.42, 0.62, 0.33, 2.2, 2.24, dark, 18);
  t.box(-0.56, -0.43, 1.35, 2.05, -0.42, 0.42, dark); t.box(-0.5, -0.43, 2.0, 2.1, -0.9, 0.9, STEEL);
  two((k) => { const Z = (y) => 1.395 - (y - 1.2) * 0.24; rails(t, k, [[0.42, -0.08, 2.08, Z(2.08) - 0.02], [1.14, 0.62, 2.08, Z(2.08)]], dark); star(t, [0.78, 1.74, Z(1.74) * k], [0, 0.24, k], 0.25); t.quiet(() => { t.pipe([[1.2, 1.5, (Z(1.5) + 0.02) * k], [0.32, 1.27, (Z(1.27) + 0.02) * k]], 0.024, WOOD, 5); t.box(1.18, 1.3, 1.44, 1.56, Z(1.5) * k - 0.02, Z(1.5) * k + 0.03, STEEL); t.pipe([[1.76, 1.32, 1.27 * k], [1.76, 1.6, 1.23 * k]], 0.02, dark, 4); }); });
  // the gun's housing: rounded cheeks bolted to the plate, the shield riding in them
  const M = [[1.98, 2.17], [2.6, 2.17], [2.8, 2.08], [2.94, 1.84], [3.0, 1.62], [2.96, 1.42], [2.82, 1.28], [2.6, 1.23], [2.5, 1.22]], z = 0.2; t.soft(30, () => { t.slab(M, z - 0.44, z - 0.36, base); t.slab(M, z + 0.36, z + 0.44, base); }); g.soft(30, () => g.slab([[2.02, 2.12], [2.62, 2.13], [2.86, 2.02], [2.98, 1.82], [3.0, 1.62], [2.9, 1.4], [2.5, 1.32]], z - 0.36, z + 0.36, deck)); g.box(2.8, 3.13, 1.26, 1.56, z - 0.26, z + 0.26, pale); g.box(2.86, 3.02, 1.82, 1.98, z - 0.3, z - 0.18, dark);
  bolts(g, [[3.13, 1.32, z - 0.2], [3.13, 1.32, z + 0.2], [3.13, 1.5, z - 0.2], [3.13, 1.5, z + 0.2]], 0.026, dark);
  gunAt(g, 1.72, 0.24, (q) => { gunTube(q, [[2.9, 0.24], [3.04, 0.22], [3.08, 0.15], [7.96, 0.112], [7.97, 0.17], [8.06, 0.17], [8.08, 0.105], [8.42, 0.105]], 0.07, top); slotted(q, 8.36, 0.84, 0.18, pale, 0.076, 6); });
  const track = { z: 1.14, w: 0.6, front: [2.88, 0.68, 0.28], back: [-2.76, 0.68, 0.32], drive: 'back', pitch: 0.155, style: 'steel', horns: [0], sag: 0.035, rest: [[1.8, 0.82, 0.15], [0.07, 0.82, 0.15], [-1.63, 0.82, 0.15]], rollers: [[1.8, 0.82, 0.15], [0.07, 0.82, 0.15], [-1.63, 0.82, 0.15]], sprocket: { teeth: 14, bolts: 12, dish: 0.2 }, idler: { spokes: 8, holes: 0 } };
  const wheels = { x: [2.23, 1.38, 0.53, -0.32, -1.25, -1.97], y: 0.351, r: 0.265, w: 0.42, tyre: 0, hub: 0.085, dish: 0.3, bolts: 0, spokes: 12, spokeW: 0.03, n: 16 };
  return { hull: h, turret: t, gun: g, ring: [0, 1.2, 0], trunnion: [2.5, 1.72, 0.24], muzzle: 9.2, roof: 2.2, fixed: true, track, wheels, wheel: WHEEL(base),
    armor: { hull: [zones(slabRings(side, -0.8, 0.8), 'hull'), zones(whole(eng), 'hull'), ...trackZones(track, wheels)], turret: [zones(whole(T), 'turret'), zones(slabRings(M, z - 0.44, z + 0.44), 'turret', { all: 'front' })] } };
}

/* ------------------------------------------------------------------ Object 268 */

export function obj268() {
  const [base, deck, top, pale, dark] = ['#4d5a3b', '#586644', '#65744f', '#76865f', '#3b4530'], h = new Mesher(), t = new Mesher(), g = new Mesher();
  const lowr = [[3.46, 1.02], [3.0, 1.18], [-3.3, 1.18], [-3.38, 0.92], [-2.95, 0.44], [2.9, 0.44]];
  h.slab(lowr, -0.9, 0.9, base, base);
  // the pike: two plates that meet on the middle line, and cheeks behind them
  const up = [[[3.5, 1.06, 0], [3.26, 1.14, 0.82], [1.84, 1.16, 1.7], [-3.1, 1.16, 1.68]], [[2.36, 1.56, 0], [2.14, 1.56, 0.5], [1.42, 1.56, 1.46], [-2.95, 1.56, 1.46]]]; h.body(up, base);
  two((k) => {
    wing(h, k, 0.86, 1.73, [[3.55, 0.86, 0.84], [3.44, 1.02, 0.9], [3.24, 1.13, 1.0], [2.96, 1.2, 1.06], [-3.02, 1.2, 1.06], [-3.28, 1.12, 0.98], [-3.46, 0.98, 0.86], [-3.55, 0.84, 0.8]], base); h.quiet(() => { h.pipe([[2.88, 1.19, 0.94 * k], [2.88, 1.24, 1.1 * k], [2.88, 1.24, 1.56 * k]], 0.035, dark, 6); for (const z of [1.0, 1.15, 1.3, 1.45, 1.6]) { h.box(2.2, 3.2, 1.195, 1.215, z * k - 0.012, z * k + 0.012, shade(base, 0.85)); } });
    for (const x of [-1.9, -1.07, -0.25, 0.58]) { h.box(x, x + 0.6, 1.22, 1.46, 1.6 * k - 0.09, 1.6 * k + 0.09, deck); h.quiet(() => { for (const u of [0.12, 0.48]) { h.box(x + u - 0.02, x + u + 0.02, 1.38, 1.44, 1.69 * k - 0.01, 1.69 * k + 0.015, BLACK); } }); }
    // rear tanks with their rounded ends, the drums behind
    h.soft(40, () => h.skin([[-2.05, 0], [-3.26, 0], [-3.36, 0.05], [-3.4, 0.12]].map(([x, e]) => [[x, 1.2 + e, (1.02 + e) * k], [x, 1.58 - e, (1.02 + e) * k], [x, 1.58 - e, (1.52 - e) * k], [x, 1.46 - e, (1.66 - e) * k], [x, 1.2 + e, (1.7 - e) * k]]), base));
    h.soft(40, () => h.pipe([[-3.24, 1.38, 0.1 * k], [-3.24, 1.38, 0.56 * k]], 0.19, deck, 14)); h.quiet(() => { for (const z of [0.18, 0.46]) { h.box(-3.45, -3.03, 1.36, 1.4, z * k - 0.02, z * k + 0.02, dark); } });
    grille(h, -1.93, -0.86, 0.46 * k, 0.95 * k, 1.56, deck, { along: true, n: 7 }); grille(h, -1.75, -0.68, 1.14 * k, 1.4 * k, 1.56, deck, { along: true, n: 4 }); for (const x of [-2.12, -2.34]) { h.drum(x, 0.74 * k, 0.1, 1.55, 1.61, deck, 12); }
    cable(h, [[3.08, 1.27, 0.7 * k], [2.7, 1.3, 0.82 * k], [2.1, 1.38, 1.2 * k], [1.5, 1.54, 1.5 * k], [0.4, 1.58, 1.5 * k], [-0.62, 1.6, 1.48 * k]]); hook(h, 3.2, 0.98, 0.84 * k, STEEL, 1.1); arms(h, k, [2.32, 1.6, 0.83, 0.09, -0.7, -1.5, -2.25], 0.355, 0.9, dark); scope(h, 2.3, 1.55, 0.42 * k, deck, { w: 0.14, h: 0.08, turn: 0.5 * k });
  });
  h.box(-1.96, -0.88, 1.55, 1.58, -0.4, 0.4, deck); h.drum(-1.3, -0.05, 0.1, 1.57, 1.62, dark, 10); grille(h, -2.42, -2.2, -0.42, 0.28, 1.56, deck); lamp(h, 2.42, 1.62, -0.84, dark, 0.09); h.box(2.34, 2.42, 1.42, 1.56, -0.87, -0.81, dark);
  roll(h, [-2.57, 1.93, -1.66], [-2.57, 1.93, 1.66], 0.125, '#8a5a2c', 2); h.quiet(() => { for (const z of [-0.92, 0.92]) { for (const x of [-2.34, -2.72]) { h.pipe([[x, 1.56, z], [-2.57 + (x + 2.53) * 0.4, 1.84, z]], 0.02, dark, 4); } } });
  // casemate
  const T = [at(1.54, [[2.24, 0.3], [1.44, 1.44], [-0.24, 1.44], [-0.76, 0.92]]), [[2.02, 2.27, 0.34], [1.0, 2.42, 1.07], [-0.24, 2.43, 1.07], [-0.56, 2.43, 0.74]]]; t.body(T, base);
  t.drum(0.2, 0.5, 0.33, 2.41, 2.48, dark, 20); const domed = (x, z, r, hgt) => t.soft(60, () => t.skin([[r, 0], [r * 0.9, hgt * 0.55], [r * 0.6, hgt * 0.9], [r * 0.2, hgt]].map(([q, v]) => Array.from({ length: 16 }, (_, i) => [x + Math.cos((i / 16) * 6.2832) * q, 2.45 + v, z + Math.sin((i / 16) * 6.2832) * q])), deck)); domed(0.18, 0.5, 0.24, 0.13); domed(0.24, -0.66, 0.3, 0.16); t.drum(0.24, -0.66, 0.38, 2.41, 2.47, dark, 22);
  t.quiet(() => t.pipe([[0.46, 2.6, -1.14], [0.46, 2.6, -0.18]], 0.055, pale, 10)); for (const z of [-1.1, -0.22]) { t.box(0.4, 0.53, 2.54, 2.66, z - 0.06, z + 0.06, deck); t.quiet(() => t.box(0.53, 0.54, 2.57, 2.63, z - 0.04, z + 0.04, GLASS)); }
  hatch(t, 0.96, 2.41, -0.33, 0.25, deck, { turn: 0.6 }); t.drum(0.86, -0.98, 0.07, 2.4, 2.47, dark, 10); scope(t, 0.62, 2.43, 0.12, deck, { w: 0.14 }); t.quiet(() => { t.pipe([[0.8, 2.46, 0.05], [0.55, 2.55, -0.12]], 0.03, dark, 5); }); t.drum(1.86, 0, 0.12, 2.28, 2.32, deck, 12);
  mg(t, 'kpv', 0.72, 2.8, 0.5, { tilt: 0.25, post: 0.3 }); t.quiet(() => { t.box(0.6, 0.86, 2.62, 2.78, 0.62, 0.9, '#474a36'); }); t.box(-0.62, -0.5, 1.7, 2.3, -0.3, 0.3, dark, { tilt: 0 });
  two((k) => { const Z = (y) => 1.44 - (y - 1.54) * 0.42; star(t, [0.32, 2.02, Z(2.02) * k], [0, 0.42, k], 0.26); t.quiet(() => { t.pipe([[1.16, 1.62, Z(1.6) * k], [-0.1, 1.62, Z(1.6) * k]], 0.024, dark, 5); t.drum(0.98, 1.1 * k, 0.03, 2.24, 2.34, dark, 6); }); });
  // tools on the right shoulder
  h.quiet(() => { h.pipe([[0.92, 1.6, 1.42], [0.1, 1.6, 1.42]], 0.024, WOOD, 5); h.pipe([[0.9, 1.6, 1.34], [-0.1, 1.6, 1.34]], 0.024, WOOD, 5); h.box(0.7, 0.92, 1.58, 1.64, 1.36, 1.48, STEEL); });
  g.lathe([[1.96, 0.34], [2.08, 0.37], [2.16, 0.375], [2.24, 0.35], [2.44, 0.22], [2.58, 0.17]], 1.98, 0, deck, 22);
  gunAt(g, 1.98, 0, (q) => { gunTube(q, [[2.56, 0.165], [2.98, 0.145], [3.02, 0.15], [3.05, 0.112], [4.62, 0.1], [4.64, 0.125], [5.28, 0.125], [5.32, 0.095], [5.58, 0.095]], 0.07, top); baffles(q, 5.5, 0.52, 0.155, pale, 0.076); });
  const track = { z: 1.34, w: 0.7, front: [3.02, 0.7, 0.27], back: [-2.95, 0.64, 0.33], drive: 'back', pitch: 0.16, style: 'steel', horns: [0], sag: 0.02, rest: [[1.12, 0.8, 0.15], [-0.4, 0.8, 0.15], [-1.92, 0.8, 0.15]], rollers: [[1.12, 0.8, 0.15], [-0.4, 0.8, 0.15], [-1.92, 0.8, 0.15]], roller: { spokes: 6 }, sprocket: { teeth: 14, bolts: 12, dish: 0.15 }, idler: { spokes: 9, holes: 0 } };
  const wheels = { x: [2.32, 1.6, 0.83, 0.09, -0.7, -1.5, -2.25], y: 0.361, r: 0.275, w: 0.46, tyre: 0, hub: 0.09, dish: 0.3, bolts: 0, spokes: 12, spokeW: 0.03, n: 16 };
  return { hull: h, turret: t, gun: g, ring: [0, 1.54, 0], trunnion: [2.05, 1.98, 0], muzzle: 6.02, roof: 2.45, fixed: true, track, wheels, wheel: WHEEL(base),
    armor: { hull: [zones(slabRings(lowr, -0.9, 0.9), 'hull'), zones(whole(up), 'hull'), ...trackZones(track, wheels)], turret: [zones(whole(T), 'turret'), zones(slabRings([[2.5, 1.84], [2.5, 2.12], [2.2, 2.34], [1.9, 2.34], [1.9, 1.62], [2.2, 1.62]], -0.35, 0.35), 'turret', { all: 'front' })] } };
}

/* ------------------------------------------------------------------ IS-7, the tank of 1948 */

export function is7() {
  const [base, deck, top, pale, dark] = ['#4d5935', '#586539', '#657446', '#75845b', '#3d472b'], h = new Mesher(), t = new Mesher(), g = new Mesher();
  const under = [[[3.64, 1.1, 0], [3.44, 1.12, 0.63], [2.9, 1.12, 0.96], [-3.45, 1.12, 0.96]], [[3.1, 0.62, 0], [3.0, 0.55, 0.6], [2.8, 0.45, 0.92], [-3.1, 0.45, 0.92]]]; h.body(under, base);
  // the pike and the flanks: widest halfway up, where the lockers hang
  const up = [[[3.68, 1.11, 0], [3.47, 1.15, 0.63], [2.21, 1.19, 1.69], [-3.0, 1.15, 1.6], [-3.68, 1.02, 0.79]], [[2.93, 1.44, 0], [2.79, 1.45, 0.5], [1.72, 1.45, 1.69], [-2.33, 1.45, 1.69], [-3.16, 1.4, 0.79]], [[2.45, 1.638, 0], [2.35, 1.638, 0.42], [1.5, 1.638, 1.5], [-2.3, 1.638, 1.5], [-2.83, 1.6, 0.79]]]; h.body(up, base);
  // height of the glacis at x, z, and a point standing `o` off it
  const [A, B, C] = [[3.47, 1.15, 0.63], [2.21, 1.19, 1.69], [2.35, 1.638, 0.42]], N = (() => { const u = B.map((v, i) => v - A[i]), w = C.map((v, i) => v - A[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) * Math.sign(n[1]); return n.map((v) => v / l); })();
  const G = (x, z, k = 1, o = 0) => { const Z = Math.abs(z), y = A[1] - (N[0] * (x - A[0]) + N[2] * (Z - A[2])) / N[1]; return [x + N[0] * o, y + N[1] * o, (Z + N[2] * o) * k]; };
  const sheet = (m, pts, k, o, c) => { const a = pts.map(([x, z]) => G(x, z, k)), b = pts.map(([x, z]) => G(x, z, k, o)); m.solid([a, b, ...a.map((p, i) => { const j = (i + 1) % a.length; return [p, a[j], b[j], b[i]]; })], c); };
  two((k) => {
    wing(h, k, 0.9, 1.7, [[3.2, 1.17, 1.1], [2.9, 1.2, 1.12], [-2.6, 1.19, 1.05], [-3.2, 1.16, 1.02], [-3.7, 1.0, 0.92]], base);
    // the front guard: one stiff sheet, folded down in front of the track
    { const E = [[3.24, 1.2], [3.32, 1.17], [3.72, 0.8]]; h.soft(20, () => { for (let i = 0; i < 2; i++) { const [a, b] = E[i], [x, y] = E[i + 1]; plate(h, [[a, b, 0.8 * k], [x, y, 0.8 * k], [x, y, 1.71 * k], [a, b, 1.71 * k]], [0.012, 0.02, 0], shade(base, 1.1)); plate(h, [[a, b, 1.71 * k], [x, y, 1.71 * k], [x - 0.07, y - 0.07, 1.71 * k], [a, b - 0.1, 1.71 * k]], [0, 0, -0.014 * k], base); } }); h.box(3.16, 3.24, 1.18, 1.25, k > 0 ? 0.84 : -1.68, k > 0 ? 1.68 : -0.84, deck); h.quiet(() => { for (const z of [0.9, 1.3, 1.62]) { h.box(3.17, 3.23, 1.25, 1.262, z * k - 0.012, z * k + 0.012, dark); } }); }
    // lockers along the flank: four doors, their hinges on top
    for (const [a, b] of [[1.7, 0.37], [0.355, -0.965], [-0.98, -2.32]]) { h.solid([[[a, 1.44, 1.69 * k], [b, 1.44, 1.69 * k], [b, 1.44, 1.715 * k], [a, 1.44, 1.715 * k]], [[a, 1.17, 1.69 * k], [b, 1.17, 1.69 * k], [b, 1.17, 1.715 * k], [a, 1.17, 1.715 * k]], [[a, 1.17, 1.715 * k], [b, 1.17, 1.715 * k], [b, 1.44, 1.715 * k], [a, 1.44, 1.715 * k]]], shade(base, 1.03)); h.quiet(() => { for (const f of [0.14, 0.5, 0.86]) { const x = a + (b - a) * f; h.box(x - 0.07, x + 0.07, 1.435, 1.462, 1.66 * k - 0.03, 1.66 * k + 0.03, dark); } for (const f of [0.3, 0.7]) { const x = a + (b - a) * f; h.box(x - 0.02, x + 0.02, 1.2, 1.25, 1.715 * k - 0.012, 1.715 * k + 0.012, STEEL); } }); }
    plate(h, [[1.72, 1.45, 1.69 * k], [2.21, 1.19, 1.69 * k], [1.72, 1.19, 1.69 * k]], [0, 0, 0.022 * k], shade(base, 1.03));
    // on the slope over them: spade, saw and rammer, then the machine gun's box looking forward
    const Y = (z) => 1.638 - (z - 1.5), at2 = (x, z, o = 0.025) => [x, Y(z) + o, (z + o) * k];
    h.quiet(() => { h.pipe([at2(1.2, 1.6), at2(-0.2, 1.6)], 0.022, WOOD, 6); h.pipe([at2(1.32, 1.6), at2(1.18, 1.6)], 0.035, STEEL, 6); h.pipe([at2(0.95, 1.54), at2(0.0, 1.54)], 0.018, WOOD, 6); for (const x of [0.9, 0.1, 1.38]) { rail(h, at2(x, 1.56, 0), at2(x - 0.12, 1.56, 0), [0, 0.04, 0.04 * k], STEEL, 0.012); } h.pipe([at2(-1.62, 1.58), at2(-2.1, 1.58)], 0.026, STEEL, 6); });
    { const [z0, z1] = [1.45, 1.71]; h.solid([[[-0.82, 1.46, z0 * k], [-0.82, 1.46, z1 * k], [-0.82, 1.6, z1 * k], [-0.82, 1.68, (z1 - 0.06) * k], [-0.82, 1.68, z0 * k]], [[-1.42, 1.46, z0 * k], [-1.42, 1.46, z1 * k], [-1.42, 1.6, z1 * k], [-1.42, 1.68, (z1 - 0.06) * k], [-1.42, 1.68, z0 * k]], [[-0.82, 1.46, z1 * k], [-1.42, 1.46, z1 * k], [-1.42, 1.6, z1 * k], [-0.82, 1.6, z1 * k]], [[-0.82, 1.6, z1 * k], [-1.42, 1.6, z1 * k], [-1.42, 1.68, (z1 - 0.06) * k], [-0.82, 1.68, (z1 - 0.06) * k]], [[-0.82, 1.68, (z1 - 0.06) * k], [-1.42, 1.68, (z1 - 0.06) * k], [-1.42, 1.68, z0 * k], [-0.82, 1.68, z0 * k]]], deck); h.box(-0.82, -0.62, 1.52, 1.63, 1.6 * k - 0.05, 1.6 * k + 0.05, deck); h.quiet(() => { h.pipe([[-0.62, 1.575, 1.6 * k], [-0.44, 1.575, 1.6 * k]], 0.022, dark, 6); h.box(-1.05, -1.0, 1.63, 1.66, 1.68 * k - 0.02, 1.68 * k + 0.02, BLACK); }); }
    // glacis: caged lamp, towing eye, the cable that hangs across the nose
    { const [x, , z] = G(2.42, 0.92, k); lamp(h, x + 0.06, G(2.42, 0.92)[1] + 0.1, z, dark, 0.115); h.quiet(() => { const arc = (Z, r = 1) => Array.from({ length: 7 }, (_, i) => { const u = i / 6; return G(2.68 - 0.5 * u, Z, k, 0.005 + Math.sin(u * Math.PI) ** 0.6 * 0.25 * r); }); for (let i = 0; i < 6; i++) { h.pipe(arc(0.73 + i * 0.076, i === 0 || i === 5 ? 0.88 : 1), 0.01, pale, 4); } for (const u of [1, 3, 5]) { h.pipe([0.73, 0.806, 1.034, 1.11].map((Z, i) => arc(Z, i % 3 ? 1 : 0.88)[u]), 0.01, pale, 4); } }); }
    { const e = G(3.2, 0.52, k, 0.06); h.quiet(() => { h.box(-0.05, 0.09, -0.07, 0.07, -0.04, 0.04, shade(STEEL, 0.9), { at: e, tilt: 0.5 }); h.pipe([G(3.17, 0.44, k, 0.09), G(3.32, 0.45, k, 0.1), G(3.38, 0.52, k, 0.1), G(3.32, 0.59, k, 0.1), G(3.17, 0.6, k, 0.09)], 0.03, STEEL, 6); }); }
    h.quiet(() => { h.pipe([G(1.62, 1.42, k, 0.05), G(1.85, 1.38, k, 0.05)], 0.036, STEEL, 6); h.pipe(sweep([G(1.85, 1.38, k, 0.05), G(2.25, 1.24, k, 0.03), G(2.7, 1.0, k, 0.03), G(3.06, 0.74, k, 0.03), [3.4, 1.2, 0.46 * k], [3.62, 1.02, 0.2 * k], [3.63, 0.9, -0.06 * k], [3.52, 0.97, -0.3 * k], [3.42, 1.12, -0.46 * k], G(3.34, 0.52, -k, 0.1)], 5), 0.022, shade(STEEL, 1.15), 6); });
    sheet(h, [[2.8, 0.36], [2.68, 0.52], [2.3, 0.3], [2.42, 0.14]], k, 0.04, deck); sheet(h, [[2.74, 0.37], [2.66, 0.46], [2.38, 0.3], [2.45, 0.2]], k, 0.065, base);
    // rear deck: wire-mesh over the radiators, the exhaust hoods outside them
    const D = (x) => (x > -2.3 ? 1.638 : 1.638 - (-2.3 - x) * 0.072);
    for (const [x0, x1, z0, z1] of [[-2.12, -1.62, 0.47, 0.88], [-2.6, -2.14, 0.47, 0.88]]) { h.quiet(() => { h.solid([[[x0, D(x0) + 0.02, z0 * k], [x1, D(x1) + 0.02, z0 * k], [x1, D(x1) + 0.02, z1 * k], [x0, D(x0) + 0.02, z1 * k]], [[x0, D(x0) - 0.02, z0 * k], [x1, D(x1) - 0.02, z0 * k], [x1, D(x1) - 0.02, z1 * k], [x0, D(x0) - 0.02, z1 * k]]], shade(dark, 0.7)); for (let i = 1; i < 9; i++) { const x = x0 + ((x1 - x0) * i) / 9; h.pipe([[x, D(x) + 0.03, z0 * k], [x, D(x) + 0.03, z1 * k]], 0.007, pale, 3); } for (let i = 1; i < 7; i++) { const z = (z0 + ((z1 - z0) * i) / 7) * k; h.pipe([[x0, D(x0) + 0.034, z], [x1, D(x1) + 0.034, z]], 0.007, pale, 3); } }); for (const z of [z0 - 0.03, z1]) { h.box(x0 - 0.02, x1 + 0.02, D(x0) - 0.01, D(x1) + 0.045, k > 0 ? z : -z - 0.03, k > 0 ? z + 0.03 : -z, deck); } for (const x of [x0 - 0.03, x1]) { h.box(x, x + 0.03, D(x) - 0.01, D(x) + 0.045, k > 0 ? z0 : -z1, k > 0 ? z1 : -z0, deck); } }
    h.box(-2.26, -1.0, 1.63, 1.75, k > 0 ? 1.08 : -1.38, k > 0 ? 1.38 : -1.08, deck); h.quiet(() => { h.box(-2.22, -1.04, 1.75, 1.758, 1.23 * k - 0.12, 1.23 * k + 0.12, shade(dark, 0.75)); for (let i = 1; i < 16; i++) { const x = -2.22 + (1.18 * i) / 16; h.box(x - 0.008, x + 0.008, 1.758, 1.768, 1.23 * k - 0.12, 1.23 * k + 0.12, pale); } });
    // the stern: smoke drums, eyes, small covers
    { const S = (x) => 1.6 - (-2.83 - x) * 0.69; for (const [x, r, w0, w1] of [[-3.5, 0.17, 0.25, 0.71], [-3.13, 0.14, 0.44, 0.7]]) { const y = S(x) + r + 0.03; h.soft(40, () => h.skin([w0, w0 + 0.02, w1 - 0.02, w1].map((z, i) => Array.from({ length: 14 }, (_, j) => { const a = (j / 14) * 6.2832, q = i % 3 ? r : r * 0.9; return [x + Math.cos(a) * q, y + Math.sin(a) * q, z * k]; })), deck)); h.quiet(() => { for (let z = w0 + 0.08; z < w1 - 0.04; z += 0.1) { h.skin([z, z + 0.03].map((v) => Array.from({ length: 14 }, (_, j) => { const a = (j / 14) * 6.2832; return [x + Math.cos(a) * r * 1.05, y + Math.sin(a) * r * 1.05, v * k]; })), shade(deck, 0.8), { tone: false }); } h.box(x - 0.04, x + 0.04, S(x) - 0.02, y - r * 0.8, k > 0 ? w0 : -w1, k > 0 ? w1 : -w0, dark); }); }
      hook(h, -3.2, 1.36, 0.92 * k, STEEL, 1.4); bolts(h, [-2.9, -3.1, -3.3, -3.5].map((x) => [x, S(x) + 0.01, 0.75 * k]), 0.018, dark); h.box(-3.76, -3.68, 0.9, 1.06, k > 0 ? 0.3 : -0.7, k > 0 ? 0.7 : -0.3, dark); }
    for (const [x, z] of [[-2.56, 0.17], [-2.42, 0.17]].slice(0, 1)) { h.drum(x, z * k, 0.085, D(x) - 0.02, D(x) + 0.05, deck, 14); }
    bolts(h, [-1.7, -1.95, -2.2, -2.45, -2.7].map((x) => [x, D(x) + 0.01, 0.41 * k]), 0.016, dark); bolts(h, [[3.18, 0.9], [2.95, 1.1], [2.7, 1.32], [2.45, 1.52]].map(([x, z]) => G(x, z, k, 0.01)), 0.018, dark);
    { const P = [[1.72, 1.44], [2.36, 0.46]]; h.quiet(() => h.pipe(P.map(([x, z]) => G(x, z, k, 0.012)), 0.02, shade(base, 0.8), 4)); } hook(h, 1.2, 1.7, 1.47 * k, STEEL, 0.8); arms(h, k, [2.42, 1.6, 0.8, 0, -0.8, -1.62, -2.42], 0.43, 0.88, dark);
  });
  h.quiet(() => { h.pipe([[2.5, 1.63, 0], [3.67, 1.125, 0]], 0.014, dark, 4); }); h.pipe([G(2.95, 0.22, 1, 0.02), G(2.95, 0.22, 1, 0.16)], 0.014, pale, 5);
  // the driver's roof, stacked plates with a block of glass between them
  lid(h, [[2.62, 0.18], [2.62, -0.18], [2.3, -0.44], [2.1, -0.44], [2.1, 0.44], [2.3, 0.44]], 1.62, 0.055, deck); h.quiet(() => h.box(2.5, 2.6, 1.675, 1.705, -0.1, 0.1, GLASS)); lid(h, [[2.57, 0.2], [2.57, -0.2], [2.28, -0.4], [2.1, -0.4], [2.1, 0.4], [2.28, 0.4]], 1.7, 0.03, top);
  h.solid([[[-1.7, 1.64, 0.3], [-1.7, 1.64, -0.3], [-2.2, 1.64, -0.3], [-2.2, 1.64, 0.3]], [[-1.76, 1.74, 0.22], [-1.76, 1.74, -0.22], [-2.12, 1.74, -0.22], [-2.12, 1.74, 0.22]], [[-1.7, 1.64, 0.3], [-1.7, 1.64, -0.3], [-1.76, 1.74, -0.22], [-1.76, 1.74, 0.22]], [[-2.2, 1.64, 0.3], [-2.2, 1.64, -0.3], [-2.12, 1.74, -0.22], [-2.12, 1.74, 0.22]], ...[1, -1].map((k) => [[-1.7, 1.64, 0.3 * k], [-2.2, 1.64, 0.3 * k], [-2.12, 1.74, 0.22 * k], [-1.76, 1.74, 0.22 * k]])], deck); h.drum(-1.86, 0, 0.09, 1.73, 1.755, dark, 12);
  // gun crutch on the stern
  h.quiet(() => { h.pipe([[-2.86, 1.6, 0.18], [-3.1, 1.6, 0.09], [-3.36, 1.5, 0.08]], 0.03, STEEL, 6); h.pipe([[-2.86, 1.6, -0.18], [-3.1, 1.6, -0.09], [-3.36, 1.5, -0.08]], 0.03, STEEL, 6); }); h.quiet(() => h.pipe(Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * 6.2832; return [-3.45 + Math.cos(a) * 0.14, 1.47 + Math.cos(a) * 0.05, Math.sin(a) * 0.14]; }), 0.03, STEEL, 6)); h.box(-3.6, -2.9, 1.1, 1.32, -0.2, 0.2, base);
  // turret: one casting, high and blunt in front, falling away behind
  const cast = casting({ y0: 1.655, fine: 2,
    out: [[2.3, 0.4], [2.237, 0.51], [2.1, 0.7], [1.956, 0.863], [1.7, 1.118], [1.447, 1.27], [1.141, 1.383], [0.734, 1.434], [0.123, 1.424], [-0.489, 1.383], [-0.896, 1.347], [-1.15, 1.3], [-1.304, 1.235], [-1.45, 1.13], [-1.54, 1.0], [-1.59, 0.85], [-1.625, 0.62], [-1.64, 0.35]],
    spine: [[2.3, 1.76], [2.2, 1.86], [2.05, 2.05], [1.93, 2.18], [1.83, 2.28], [1.7, 2.385], [1.45, 2.44], [1.14, 2.475], [0.7, 2.49], [0.2, 2.47], [-0.49, 2.42], [-0.97, 2.34], [-1.3, 2.2], [-1.53, 2.04], [-1.6, 1.96], [-1.64, 1.88]],
    sect: [[0.965, 0], [1, 0.035], [0.98, 0.12], [0.918, 0.26], [0.85, 0.4], [0.785, 0.52], [0.715, 0.635], [0.64, 0.74], [0.555, 0.835], [0.45, 0.91], [0.33, 0.96], [0.18, 0.99], [0, 1]] });
  cast.put(t, base); t.drum(0.4, 0, 1.3, 1.62, 1.68, dark, 24); const T = cast.rings([1.665, 1.82, 1.98, 2.14, 2.3, 2.42, 2.47]), on = (x, z, o = 0) => [x, cast.top(x, z) + o, z];
  // the hatches stand in swellings of the casting, tipped outwards
  two((k) => {
    const X = 0.74, Zc = 0.53, r = 0.42, Yp = (z) => 2.505 - 0.14 * ((z - 0.11) / 0.84), n = 28, ring = (q, o = 0, dy = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832, x = X + Math.cos(a) * q, z = Zc + Math.sin(a) * q; return [x, Yp(z) + o + dy, (z + o * 0.16) * k]; });
    const foot = Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.2832, s = Math.max(0, Math.sin(a)), q = r + 0.03 + 0.24 * s ** 2.2 + 0.05 * Math.max(0, Math.cos(a)), x = X + Math.cos(a) * q, z = Math.max(0.02, Zc + Math.sin(a) * q); return [x, cast.top(x, z) - 0.02, z * k]; }), blend = (u, v, o) => foot.map((p, i) => { const q = ring(r + 0.015)[i]; return p.map((w, j) => w + (q[j] - w) * (j === 1 ? v : u) + (j === 1 ? o : 0)); });
    t.soft(34, () => t.skin([foot, blend(0.4, 0.5, 0), blend(0.85, 0.9, 0), ring(r + 0.015, 0)], base)); t.soft(30, () => t.skin([ring(r - 0.005, 0), ring(r - 0.005, 0.03), ring(r - 0.07, 0.03), ring(r - 0.09, 0.015), ring(0.02, 0.022)], deck, { caps: [false, true] }));
    bolts(t, ring(r - 0.035, 0.034).filter((_, i) => i % 2 === 0), 0.012, dark); t.quiet(() => { t.box(X - 0.012, X + 0.012, Yp(Zc) + 0.0, Yp(Zc) + 0.045, k > 0 ? Zc - 0.3 : -Zc - 0.3, k > 0 ? Zc + 0.3 : -Zc + 0.3, dark); });
    const eye = [[1.06, 0.62], [0.98, 0.86], [0.46, 0.84]]; for (const [x, z] of eye) { const [a, b, c] = on(x, z, 0.03); t.quiet(() => t.pipe([[a - 0.04, b, c * k], [a + 0.07, b + 0.01, (c + 0.05) * k]], 0.045, dark, 8)); }
    { const [a, b, c] = on(1.37, 0.88, 0); t.quiet(() => rail(t, [a + 0.06, b - 0.02, c * k], [a - 0.06, b + 0.01, (c + 0.03) * k], [0.03, 0.08, 0.06 * k], STEEL, 0.02)); } rail(t, [0.06, cast.top(0.06, 0.62), 0.62 * k], [-0.44, cast.top(-0.44, 0.62), 0.62 * k], [0, 0.05, 0.03 * k], dark, 0.014);
    // machine guns that look back, each in a box behind an oval shield
    { const x = -0.62, [, y] = on(x, 0.98), Q = (xx, yy, zz) => [xx, yy, zz * k]; const oval = (xx, s) => Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * 6.2832, u = Math.sin(a) * 0.3 * s, v = Math.cos(a) * 0.19 * s; return Q(xx, 2.02 + u, 1.29 + v - u * 0.42); }); t.soft(30, () => t.skin([oval(x + 0.05, 0.95), oval(x + 0.04, 1), oval(x, 1), oval(x - 0.01, 0.95)], deck)); t.quiet(() => { for (const o of [-0.09, 0, 0.09]) { t.pipe([Q(x + 0.055, 2.2, 1.22 + o), Q(x + 0.055, 1.84, 1.36 + o)], 0.014, shade(deck, 1.12), 4); } });
      const b0 = [Q(x, y - 0.16, 0.9), Q(x, y - 0.16, 1.2), Q(x, y + 0.13, 1.14), Q(x, y + 0.13, 0.9)], b1 = b0.map(([, b, c]) => [x - 0.46, b - 0.03, c * 0.985]); t.solid([b0, b1, ...b0.map((p, i) => { const j = (i + 1) % 4; return [p, b0[j], b1[j], b1[i]]; })], base); t.box(x - 0.58, x - 0.46, y - 0.09, y + 0.06, 1.02 * k - 0.07, 1.02 * k + 0.07, deck); t.quiet(() => t.pipe([Q(x - 0.58, y - 0.01, 1.02), Q(x - 0.84, y - 0.01, 1.02)], 0.024, BLACK, 6)); }
    t.quiet(() => t.pipe([0.16, 0.4, 0.62, 0.86].map((z) => on(-0.8, z, 0.03)).map(([x, y, z]) => [x, y, z * k]), 0.026, deck, 6)); { const [x, y, z] = on(-1.38, 0.52); t.quiet(() => t.box(x - 0.04, x + 0.05, y - 0.02, y + 0.07, z * k - 0.03, z * k + 0.03, dark)); }
    star(t, [0.1, 1.98, 1.292 * k], [0, 0.62, k], 0.17);
  });
  // loaders' hatch in two leaves, sights, the vent, the heavy gun on its mast
  { const q = (x, z, o) => on(x, z, o), leaf = (z0, z1) => { const p = [[0.16, z0], [0.16, z1], [-0.5, z1], [-0.5, z0]]; plate(t, p.map(([x, z]) => q(x, z, 0.004)), [0, 0.035, 0], deck); }; leaf(0.02, 0.46); leaf(-0.46, -0.02); for (const z of [-0.26, 0.26]) { t.box(0.14, 0.32, 2.45, 2.53, z - 0.1, z + 0.1, dark); } }
  scope(t, 1.08, 2.47, 0.5, deck, { w: 0.17, h: 0.17, d: 0.14 }); scope(t, 1.06, 2.46, -0.55, deck, { w: 0.15, h: 0.1 }); t.drum(0.42, 0, 0.13, 2.45, 2.54, deck, 16); t.quiet(() => { for (let i = 0; i < 8; i++) { t.box(0.03, 0.12, 2.54, 2.548, -0.01, 0.01, dark, { turn: (i / 8) * 6.2832, at: [0.42, 0, 0] }); } }); { const [x, y, z] = on(0.2, 0.95); t.drum(x, z, 0.075, y - 0.05, y + 0.05, dark, 12); }
  t.solid([[[-0.62, 2.4, 0.13], [-0.62, 2.4, -0.13], [-0.86, 2.36, -0.13], [-0.86, 2.36, 0.13]], [[-0.68, 2.52, 0.1], [-0.68, 2.52, -0.1], [-0.82, 2.52, -0.1], [-0.82, 2.52, 0.1]], [[-0.62, 2.4, 0.13], [-0.62, 2.4, -0.13], [-0.68, 2.52, -0.1], [-0.68, 2.52, 0.1]], [[-0.86, 2.36, 0.13], [-0.86, 2.36, -0.13], [-0.82, 2.52, -0.1], [-0.82, 2.52, 0.1]], ...[1, -1].map((k) => [[-0.62, 2.4, 0.13 * k], [-0.86, 2.36, 0.13 * k], [-0.82, 2.52, 0.1 * k], [-0.68, 2.52, 0.1 * k]])], deck);
  t.quiet(() => { t.pipe([[-0.74, 2.5, 0], [-0.74, 3.05, 0]], 0.062, base, 10); t.pipe([[-0.74, 3.05, 0], [-0.74, 3.26, 0]], 0.045, deck, 8); }); t.quiet(() => { const y = 3.36, c = '#34332c'; t.box(-0.95, -0.3, y - 0.055, y + 0.05, -0.05, 0.05, c); t.box(-0.62, -0.42, y + 0.05, y + 0.085, -0.04, 0.04, c); t.pipe([[-0.3, y, 0], [0.42, y, 0]], 0.034, c, 8); t.pipe([[0.42, y, 0], [0.72, y, 0]], 0.02, c, 6); t.pipe([[0.72, y, 0], [0.84, y, 0]], [0.028, 0.045], c, 8); t.pipe([[-0.35, y - 0.06, 0], [0.2, y - 0.06, 0]], 0.014, c, 5); for (const k of [1, -1]) { t.box(-0.72, -0.42, y - 0.1, y + 0.05, k > 0 ? 0.08 : -0.3, k > 0 ? 0.3 : -0.08, '#474a36'); for (const v of [-0.06, -0.02, 0.02]) { t.box(-0.7, -0.44, y + v, y + v + 0.008, k > 0 ? 0.3 : -0.306, k > 0 ? 0.306 : -0.3, dark); } } t.pipe([[-0.95, y, 0.05], [-1.08, y - 0.06, 0.05]], 0.012, c, 4); t.pipe([[-0.95, y, -0.05], [-1.08, y - 0.06, -0.05]], 0.012, c, 4); t.box(-0.9, -0.84, y + 0.05, y + 0.12, -0.02, 0.02, c); t.box(-0.86, -0.62, y - 0.13, y - 0.055, -0.07, 0.07, deck); }); aerial(t, 0.2, 2.42, 0.78, 1.15);
  // kit at the tail: a strapped bag and the rail under it
  t.soft(45, () => t.skin([-0.25, -0.22, 0.22, 0.25].map((z, i) => { const s = i % 3 ? 1 : 0.86, c = [-1.42, 2.27]; return [[-1.2, 2.24], [-1.26, 2.37], [-1.4, 2.41], [-1.58, 2.3], [-1.68, 2.14], [-1.62, 2.02], [-1.5, 2.06]].map(([x, y]) => [c[0] + (x - c[0]) * s, c[1] + (y - c[1]) * s, z]); }), '#5b5a3c')); t.quiet(() => { for (const z of [-0.13, 0.13]) { t.pipe([[-1.2, 2.27, z], [-1.27, 2.385, z], [-1.4, 2.425, z], [-1.59, 2.31, z], [-1.695, 2.14, z], [-1.63, 2.0, z]], 0.012, BLACK, 4); } t.pipe([[-1.42, 1.84, 1.2], [-1.6, 1.84, 0.94], [-1.7, 1.84, 0.5], [-1.7, 1.84, -0.5], [-1.6, 1.84, -0.94], [-1.42, 1.84, -1.2]], 0.028, deck, 6); }); for (const z of [-0.66, 0.66]) { t.quiet(() => rail(t, [-1.62, 1.96, z - 0.04], [-1.62, 1.96, z + 0.04], [-0.08, -0.12, 0], dark, 0.012)); }
  // the shield: a hood of cast steel in a grooved collar, which moves with the gun
  const arch = (r, dx) => { const f = [[2.27, 1.67, 0.37], [2.2, 1.76, 0.4], [2.06, 1.91, 0.41], [1.94, 2.06, 0.385], [1.84, 2.2, 0.33], [1.765, 2.32, 0.22], [1.725, 2.385, 0.1]], p = f.map(([x, y, z]) => [x + dx, 1.95 + (y - 1.95) * r, z * r * 1.1]); return [...p, [1.715 + dx, 1.95 + 0.45 * r, 0], ...[...p].reverse().map(([x, y, z]) => [x, y, -z])]; };
  const face = [[2.36, 1.7, 0.3], [2.375, 1.755, 0.335], [2.36, 1.87, 0.31], [2.345, 1.99, 0.285], [2.33, 2.09, 0.24], [2.32, 2.16, 0.15], [2.315, 2.185, 0.07]], ringF = (s, dx) => { const p = face.map(([x, y, z]) => [x + dx, 1.95 + (y - 1.95) * s, z * s]); return [...p, [2.312 + dx, 1.95 + 0.24 * s, 0], ...[...p].reverse().map(([x, y, z]) => [x, y, -z])]; };
  const between = (a, b, u, puff) => a.map((p, i) => p.map((v, j) => { const m = v + (b[i][j] - v) * u; return j === 0 ? m : j === 1 ? 1.95 + (m - 1.95) * puff : m * puff; }));
  t.quiet(() => { t.pipe(arch(1.05, -0.02), 0.036, BLACK, 6); t.pipe(arch(1.17, -0.075), 0.05, shade(base, 1.06), 8); });
  g.soft(46, () => g.skin([arch(0.95, -0.12), arch(1.0, 0.0), arch(1.02, 0.04), between(arch(1, 0), ringF(1, 0), 0.45, 1.05), between(arch(1, 0), ringF(1, 0), 0.8, 1.05), ringF(1.02, 0), ringF(0.95, 0.025)], base)); g.solid([[[2.36, 1.69, 0.27], [2.36, 1.69, -0.27], [2.36, 1.775, -0.3], [2.36, 1.775, 0.3]], [[2.46, 1.7, 0.22], [2.46, 1.7, -0.22], [2.45, 1.75, -0.23], [2.45, 1.75, 0.23]], [[2.36, 1.69, 0.27], [2.36, 1.69, -0.27], [2.46, 1.7, -0.22], [2.46, 1.7, 0.22]], [[2.36, 1.775, 0.3], [2.36, 1.775, -0.3], [2.45, 1.75, -0.23], [2.45, 1.75, 0.23]], ...[1, -1].map((k) => [[2.36, 1.69, 0.27 * k], [2.46, 1.7, 0.22 * k], [2.45, 1.75, 0.23 * k], [2.36, 1.775, 0.3 * k]])], base); g.box(2.34, 2.41, 1.79, 2.12, -0.18, 0.18, deck); bolts(g, [[2.4, 1.8, 0.16], [2.4, 1.8, -0.16], [2.4, 2.1, 0.16], [2.4, 2.1, -0.16]], 0.022, dark); g.quiet(() => { for (const z of [-0.2, 0.2]) { g.pipe([[2.2, 2.17, z], [2.345, 2.15, z * 1.05]], 0.03, BLACK, 8); } g.pipe([[2.02, 2.27, 0], [2.24, 2.3, 0]], 0.05, dark, 8); g.pipe([[2.24, 2.3, 0], [2.82, 2.31, 0]], 0.024, dark, 7); g.pipe([[2.7, 2.31, 0], [2.86, 2.31, 0]], [0.026, 0.042], dark, 8); });
  gunAt(g, 1.95, 0, (q) => { gunTube(q, [[2.38, 0.142], [2.9, 0.138], [2.905, 0.132], [6.9, 0.094]], 0.068, top); q.lathe([[6.86, 0.1], [6.9, 0.118], [7.1, 0.118], [7.16, 0.158], [7.62, 0.158], [7.66, 0.146]], 0, 0, pale, 18); q.quiet(() => { q.lathe([[7.661, 0.075], [7.666, 0.075]], 0, 0, BLACK, 12); for (let i = 0; i < 5; i++) { for (let j = 0; j < 12; j++) { const a = ((j + 0.5) / 12) * 6.2832, x = 7.21 + i * 0.09, C = Math.cos(a), S = Math.sin(a); q.fan(Array.from({ length: 6 }, (_, e) => { const b = (e / 6) * 6.2832, u = Math.cos(b) * 0.024, v = Math.sin(b) * 0.024; return [x + u, C * 0.161 - S * v, S * 0.161 + C * v]; }), [0, C, S], BLACK); } } }); });
  const track = { z: 1.36, w: 0.68, front: [3.27, 0.7, 0.29], back: [-3.22, 0.67, 0.31], drive: 'back', pitch: 0.16, style: 'steel', horns: [-0.09, 0.09], sag: 0.004, rest: [[2.42, 0.45, 0.36], [0.8, 0.45, 0.36], [-0.8, 0.45, 0.36], [-2.42, 0.45, 0.36]], sprocket: { teeth: 15, bolts: 12, holes: 6 }, idler: { spokes: 20, spokeW: 0.022, holes: 0, dish: 0.35 } };
  const wheels = { x: [2.42, 1.6, 0.8, 0, -0.8, -1.62, -2.42], y: 0.436, r: 0.35, w: 0.44, tyre: 0.055, hub: 0.085, dish: 0.32, bolts: 12, boltR: 0.225, spokes: 12, spokeW: 0.022, n: 20 };
  return { hull: h, turret: t, gun: g, ring: [0.4, 1.655, 0], trunnion: [1.85, 1.95, 0], muzzle: 7.67, roof: 2.5, track, wheels, wheel: WHEEL(base),
    armor: { hull: [zones(whole(under), 'hull'), zones(whole(up), 'hull'), ...trackZones(track, wheels)], turret: [zones(whole(T), 'turret', { roof: 0.9 }), zones(whole([[[2.38, 1.7, 0], [2.38, 1.76, 0.34], [2.2, 1.76, 0.41], [1.9, 1.76, 0.41]], [[2.35, 1.98, 0], [2.35, 1.98, 0.29], [2.0, 2.0, 0.41], [1.85, 2.0, 0.4]], [[2.32, 2.19, 0], [2.32, 2.17, 0.15], [2.0, 2.31, 0.25], [1.75, 2.39, 0.15]]]), 'turret', { all: 'front' })] } };
}

/* ------------------------------------------------------------------ T-34-57, the 1941 tank with the long ZIS-4 */

export function t3457() {
  const [base, deck, top, pale, dark] = PINE, h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[2.9, 0.86], [2.36, 1.13], [-2.76, 1.13], [-2.98, 0.94], [-2.56, 0.42], [2.36, 0.42]];
  h.slab(side, -0.88, 0.88, base, base);
  // all four sides lean in; the engine stands in a hump of its own behind the turret
  const up = [at(1.13, [[2.38, 0.86], [2.28, 1.25], [-2.74, 1.25]]), at(1.55, [[1.54, 0.84], [1.52, 0.9], [-2.3, 0.9]])], hump = [at(1.53, [[-0.1, 0.8], [-2.34, 0.88]]), at(1.67, [[-0.34, 0.7], [-2.14, 0.74]])];
  h.body(up, base); h.body(hump, base);
  h.box(2.8, 2.93, 0.8, 0.92, -0.88, 0.88, dark); bolts(h, [-0.8, -0.55, -0.27, 0, 0.27, 0.55, 0.8].map((z) => [2.93, 0.86, z]), 0.016, STEEL);
  two((k) => {
    wing(h, k, 0.9, 1.48, [[3.12, 0.78, 0.74], [3.08, 0.96, 0.86], [2.96, 1.08, 0.96], [2.78, 1.15, 1.04], [2.28, 1.16, 1.08], [-2.72, 1.16, 1.08], [-3.04, 0.98, 0.9]], base, 0.05);
    h.quiet(() => { for (const x of [0.56, -1.08]) { h.box(x - 0.015, x + 0.015, 1.06, 1.18, 1.48 * k - 0.012, 1.48 * k + 0.012, dark); } });
    const [lx, ly, lz] = [2.32, 1.3, 0.8 * k]; lamp(h, lx, ly, lz, dark, 0.095); h.box(lx - 0.12, lx - 0.04, 1.16, 1.24, lz - 0.04, lz + 0.04, dark);
    hook(h, 2.62, 1.04, 0.5 * k, STEEL, 1.2); hook(h, -2.9, 0.98, 0.72 * k, STEEL, 1);
    // slits for the cooling air, along the hump and beside the lid
    grille(h, -1.5, -0.42, 0.77 * k, 0.88 * k, 1.555, deck, { along: false }); grille(h, -1.48, -0.5, 0.31 * k, 0.47 * k, 1.67, deck, {});
    // exhausts in their cast hoods on the slope behind
    h.soft(45, () => h.skin([[-2.36, 1.52, 0.09], [-2.5, 1.5, 0.13], [-2.72, 1.36, 0.13], [-2.84, 1.22, 0.1]].map(([x, y, r]) => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * 6.2832; return [x - Math.sin(a) * r * 0.7, y + Math.sin(a) * r * 0.7, 0.48 * k + Math.cos(a) * r]; })), deck)); h.pipe([[-2.84, 1.22, 0.48 * k], [-2.98, 1.14, 0.48 * k]], 0.075, '#54443a', 10);
    arms(h, k, [1.88, 0.92, -0.14, -1.0, -1.91], 0.48, 0.86, dark); bolts(h, [-2.5, -2.62, -2.74].map((x, i) => [x, 1.42 - i * 0.12, 0.86 * k]), 0.018, dark);
    rail(h, [1.2, 1.4, 1.03 * k], [0.8, 1.4, 1.03 * k], [0, 0.05, 0.05 * k], dark, 0.016); rail(h, [-0.6, 1.4, 1.03 * k], [-1.0, 1.4, 1.03 * k], [0, 0.05, 0.05 * k], dark, 0.016);
    h.quiet(() => { h.pipe([[0.4, 1.26, 1.18 * k], [-0.9, 1.26, 1.18 * k]], 0.022, k > 0 ? WOOD : STEEL, 6); }); chest(h, -0.2, 0.5, 1.17, 1.32, k > 0 ? 1.28 : -1.46, k > 0 ? 1.46 : -1.28, deck, k);
  });
  // the glacis: the driver's hatch on the left, the ball mount in its helmet on the right
  { const G = (x, o = 0) => [x + o * 0.44, 1.55 - (x - 1.53) * 0.5 + o * 0.88], P = (x, z, o) => { const [a, b] = G(x, o); return [a, b, z]; }, sheet = (pts, o, c) => { const a = pts.map(([x, z]) => P(x, z, 0)), b = pts.map(([x, z]) => P(x, z, o)); h.solid([a, b, ...a.map((p, i) => { const j = (i + 1) % a.length; return [p, a[j], b[j], b[i]]; })], c); };
    sheet([[1.6, 0.03], [2.26, 0.03], [2.3, -0.02], [2.3, -0.55], [2.26, -0.6], [1.6, -0.6]], 0.075, deck); sheet([[1.66, -0.08], [1.86, -0.08], [1.86, -0.5], [1.66, -0.5]], 0.17, base); h.quiet(() => { h.box(1.82, 1.9, 1.52, 1.57, -0.44, -0.14, BLACK); });
    h.soft(45, () => h.skin([[1.62, 0.0, 0.1], [1.7, 0.05, 0.2], [1.95, 0.1, 0.25], [2.14, 0.13, 0.23], [2.2, 0.14, 0.17]].map(([x, o, r]) => Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * 6.2832, [X, Y] = G(x, o * 0.6); return [X + Math.sin(a) * r * 0.25, Y + Math.sin(a) * r * 0.85, 0.5 + Math.cos(a) * r]; })), base)); h.quiet(() => { h.pipe([[2.12, 1.28, 0.5], [2.32, 1.28, 0.5]], 0.07, dark, 10); h.pipe([[2.3, 1.28, 0.5], [2.62, 1.27, 0.5]], 0.018, BLACK, 6); }); }
  // hump: the long lid, the wire over the radiator, the round plate at the tail
  h.box(-1.52, -0.52, 1.66, 1.7, -0.25, 0.25, deck); h.quiet(() => { for (const z of [-0.18, 0.13]) { h.box(-1.42, -1.36, 1.7, 1.73, z, z + 0.05, dark); } });
  h.quiet(() => { h.box(-2.12, -1.64, 1.66, 1.69, -0.68, 0.68, shade(dark, 0.6)); for (let i = 0; i <= 5; i++) { const z = -0.68 + (1.36 * i) / 5; h.box(-2.14, -1.62, 1.69, 1.705, z - 0.018, z + 0.018, deck); } for (let i = 1; i < 9; i++) { const x = -2.12 + (0.48 * i) / 9; h.box(x - 0.005, x + 0.005, 1.69, 1.7, -0.68, 0.68, pale); } });
  { const S = (x) => 1.55 - (-2.3 - x) * 0.96; h.solid([[[-2.36, S(-2.36), 0.28], [-2.36, S(-2.36), -0.28], [-2.68, S(-2.68), -0.28], [-2.68, S(-2.68), 0.28]], [[-2.38, S(-2.36) + 0.03, 0.26], [-2.38, S(-2.36) + 0.03, -0.26], [-2.71, S(-2.68) + 0.03, -0.26], [-2.71, S(-2.68) + 0.03, 0.26]]].concat([1, -1].map((k) => [[-2.36, S(-2.36), 0.28 * k], [-2.68, S(-2.68), 0.28 * k], [-2.71, S(-2.68) + 0.03, 0.26 * k], [-2.38, S(-2.36) + 0.03, 0.26 * k]])), deck); }
  aerial(h, 1.6, 1.2, 1.2, 1.3); cable(h, [[2.55, 1.06, 0.5], [2.35, 1.2, 0.66], [2.0, 1.36, 0.72], [1.62, 1.52, 0.62]]);
  // turret: cast, a six-sided drop seen from above, its cheeks drawn back round the gun
  const lo = [[1.5, 0.3], [1.42, 0.52], [0.98, 0.76], [0.35, 0.86], [-0.05, 0.79], [-0.45, 0.55], [-0.66, 0.24]], mid = [[1.46, 0.3], [1.34, 0.5], [0.94, 0.71], [0.33, 0.8], [-0.04, 0.73], [-0.38, 0.5], [-0.58, 0.22]], hi = [[1.12, 0.36], [1.04, 0.43], [0.72, 0.52], [0.28, 0.55], [-0.02, 0.51], [-0.28, 0.36], [-0.42, 0.18]], T = [at(1.59, lo), at(1.78, mid), hi.map(([x, z]) => [x, x < -0.2 ? 2.17 : x > 1 ? 2.17 : 2.22, z])];
  t.soft(24, () => t.body(T, base)); t.drum(0.35, 0, 0.78, 1.53, 1.6, dark, 22);
  lid(t, [[0.68, 0.46], [0.68, -0.46], [0.1, -0.5], [-0.06, -0.38], [-0.06, 0.38], [0.1, 0.5]], 2.215, 0.045, deck); t.box(0.02, 0.6, 2.255, 2.275, -0.16, 0.13, top); t.drum(0.46, 0.34, 0.085, 2.25, 2.29, dark, 12); t.drum(0.88, -0.34, 0.11, 2.19, 2.31, dark, 12); scope(t, 0.9, 2.28, -0.34, dark, { w: 0.12, h: 0.09 }); t.drum(0.9, 0, 0.14, 2.19, 2.25, deck, 14); t.drum(0.64, 0.36, 0.05, 2.25, 2.33, dark, 10);
  two((k) => {
    // the bulge over each trunnion, the peep hole, the pistol port, hand rails
    t.soft(45, () => t.skin([[1.52, 0.0], [1.5, 0.05], [1.3, 0.1], [1.05, 0.05]].map(([x, o]) => [[1.7, 0.34], [1.84, 0.38], [2.0, 0.38], [2.14, 0.35], [2.14, 0.26], [1.7, 0.26]].map(([y, z]) => [x - (y - 1.7) * 0.28, y, (z + o + (1.52 - x) * 0.2) * k])), base));
    t.box(0.36, 0.64, 1.88, 2.06, k > 0 ? 0.66 : -0.8, k > 0 ? 0.8 : -0.66, deck); t.quiet(() => { t.box(0.42, 0.58, 1.97, 2.0, k > 0 ? 0.8 : -0.808, k > 0 ? 0.808 : -0.8, BLACK); t.pipe([[0.52, 1.79, 0.78 * k], [0.52, 1.79, 0.84 * k]], 0.035, dark, 8); });
    t.box(0.6, 0.9, 1.6, 1.74, k > 0 ? 0.74 : -0.86, k > 0 ? 0.86 : -0.74, dark, { turn: -0.32 * k, at: [0.06, 0, 0.2 * k] }); for (const [x, y, z] of [[1.06, 2.2, 0.3], [-0.28, 2.2, 0.26]]) { t.quiet(() => rail(t, [x + 0.05, y - 0.02, z * k], [x - 0.05, y - 0.02, z * k], [0, 0.07, 0], dark, 0.016)); }
    star(t, [-0.12, 1.92, 0.71 * k], [-0.38, 0.45, k], 0.13);
  });
  // the shield: a rolled plate, its lower half cut back under the barrel
  g.solid([[[1.42, 1.74, -0.27], [1.42, 1.74, 0.27], [1.84, 1.74, 0.21], [1.84, 1.74, -0.21]], [[1.42, 2.13, -0.27], [1.42, 2.13, 0.27], [1.72, 2.13, 0.2], [1.72, 2.13, -0.2]], [[1.84, 1.74, -0.21], [1.84, 1.74, 0.21], [1.86, 1.95, 0.2], [1.72, 2.13, 0.2], [1.72, 2.13, -0.2], [1.86, 1.95, -0.2]], ...[1, -1].map((k) => [[1.42, 1.74, 0.27 * k], [1.84, 1.74, 0.21 * k], [1.86, 1.95, 0.2 * k], [1.72, 2.13, 0.2 * k], [1.42, 2.13, 0.27 * k]])], base);
  bolts(g, [[1.8, 1.78], [1.6, 1.78], [1.5, 2.08], [1.66, 2.08]].flatMap(([x, y]) => [[x, y, 0.24], [x, y, -0.24]]), 0.017, dark); g.quiet(() => { g.pipe([[1.8, 1.86, 0.13], [1.9, 1.86, 0.13]], 0.025, BLACK, 8); });
  gunAt(g, 2.02, 0.02, (q) => gunTube(q, [[1.7, 0.075], [1.86, 0.075], [1.88, 0.062], [3.4, 0.05], [5.25, 0.04], [5.26, 0.036]], 0.029, top, 0, 14));
  const track = { z: 1.22, w: 0.5, front: [2.6, 0.72, 0.25], back: [-2.68, 0.66, 0.3], drive: 'back', pitch: 0.17, style: 'steel', horns: [0], sag: 0.012, rest: [[1.88, 0.5, 0.41], [0.92, 0.5, 0.41], [-0.14, 0.5, 0.41], [-1.0, 0.5, 0.41], [-1.91, 0.5, 0.41]], sprocket: { teeth: 12, holes: 6, holeR: 0.16, dish: 0.2 }, idler: { tyre: 0.05, holes: 8, holeR: 0.035, bolts: 8, dish: 0.3 } };
  const wheels = { x: [1.88, 0.92, -0.14, -1.0, -1.91], y: 0.475, r: 0.415, w: 0.36, tyre: 0.11, hub: 0.085, dish: 0.35, bolts: 8, boltR: 0.13, holes: 12, holeR: 0.018, holeAt: 0.23, n: 20 };
  return { hull: h, turret: t, gun: g, ring: [0.35, 1.58, 0], trunnion: [1.4, 1.98, 0.02], muzzle: 5.26, roof: 2.26, track, wheels, wheel: WHEEL(base),
    armor: { hull: [zones(slabRings(side, -0.88, 0.88), 'hull'), zones(whole(up), 'hull'), zones(whole(hump), 'hull'), ...trackZones(track, wheels)], turret: [zones(whole(T), 'turret'), zones(slabRings([[1.86, 1.74], [1.86, 1.95], [1.72, 2.13], [1.4, 2.13], [1.4, 1.74]], -0.24, 0.24), 'turret', { all: 'front' })] } };
}

/* ------------------------------------------------------------------ IS-3 */

export function is3() {
  const [base, deck, top, pale, dark] = PINE, h = new Mesher(), t = new Mesher(), g = new Mesher();
  const under = [[[3.4, 0.95, 0], [3.1, 0.84, 0.86], [-3.36, 0.9, 0.86]], [[2.72, 0.42, 0], [2.66, 0.42, 0.82], [-2.98, 0.42, 0.82]]]; h.body(under, base);
  // the pike: two plates that meet on the middle line; the flanks lean in over the tracks
  const up = [[[3.43, 0.97, 0], [3.12, 0.86, 0.84], [2.1, 1.2, 1.5], [-2.96, 1.2, 1.5], [-3.4, 0.92, 1.2]], [[1.84, 1.58, 0], [1.8, 1.57, 0.3], [1.7, 1.52, 1.33], [-2.62, 1.52, 1.33], [-2.72, 1.52, 1.05]]]; h.body(up, base);
  const A = [3.12, 0.86, 0.84], B = [2.1, 1.2, 1.5], C = [1.84, 1.58, 0], N = (() => { const u = B.map((v, i) => v - A[i]), w = C.map((v, i) => v - A[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) * Math.sign(n[1]); return n.map((v) => v / l); })();
  const G = (x, z, k = 1, o = 0) => { const Z = Math.abs(z), y = A[1] - (N[0] * (x - A[0]) + N[2] * (Z - A[2])) / N[1]; return [x + N[0] * o, y + N[1] * o, (Z + N[2] * o) * k]; };
  h.pipe([[3.43, 0.975, 0], [1.86, 1.585, 0]], 0.018, dark, 5);
  two((k) => {
    wing(h, k, 0.86, 1.57, [[3.38, 0.88, 0.8], [3.0, 1.18, 1.06], [2.1, 1.22, 1.1], [-2.94, 1.2, 1.08], [-3.36, 0.96, 0.84]], base); h.solid([[[2.12, 1.22, 1.56 * k], [2.58, 1.2, 0.86 * k], [3.0, 1.19, 0.86 * k], [3.0, 1.19, 1.56 * k]], [[2.12, 1.26, 1.56 * k], [2.58, 1.25, 0.86 * k], [3.0, 1.21, 0.86 * k], [3.0, 1.21, 1.56 * k]]], base);
    // long flat boxes along the flank
    h.solid([[[1.55, 1.5, 1.34 * k], [-2.5, 1.5, 1.34 * k], [-2.5, 1.22, 1.5 * k], [1.55, 1.22, 1.5 * k]], [[1.55, 1.46, 1.42 * k], [-2.5, 1.46, 1.42 * k], [-2.5, 1.22, 1.56 * k], [1.55, 1.22, 1.56 * k]], [[1.55, 1.5, 1.34 * k], [-2.5, 1.5, 1.34 * k], [-2.5, 1.46, 1.42 * k], [1.55, 1.46, 1.42 * k]]], shade(base, 1.04)); h.quiet(() => { for (const x of [0.88, 0.27, -0.4, -1.0, -1.62, -2.15]) { h.box(x - 0.03, x + 0.03, 1.38, 1.46, 1.46 * k - 0.02, 1.46 * k + 0.02, dark); } });
    // the outer fuel tanks in pairs, set over the tail
    for (const [a, b] of [[-0.4, -1.36], [-1.44, -2.4]]) { h.soft(40, () => h.skin([a, a - 0.04, b + 0.04, b].map((x, j) => Array.from({ length: 12 }, (_, i) => { const w = (i / 12) * 6.2832, r = j % 3 ? 1 : 0.9; return [x, 1.68 + Math.sin(w) * 0.17 * r, (1.4 + Math.cos(w) * 0.15 * r) * k]; })), deck)); h.quiet(() => { for (const f of [0.25, 0.75]) { const x = a + (b - a) * f; h.box(x - 0.025, x + 0.025, 1.46, 1.86, 1.4 * k - 0.16, 1.4 * k + 0.16, dark); } }); }
    hook(h, 2.98, G(2.98, 0.54)[1] + 0.03, 0.56 * k, STEEL, 1.4); hook(h, -3.2, 1.2, 0.66 * k, STEEL, 1.2); arms(h, k, [2.12, 1.23, 0.35, -0.5, -1.43, -2.17], 0.34, 0.86, dark);
    grille(h, -2.4, -1.78, 0.28 * k, 0.94 * k, 1.53, deck, {}); grille(h, -1.62, -0.98, 0.3 * k, 0.62 * k, 1.53, deck, { along: true }); h.drum(-1.48, 0.76 * k, 0.09, 1.52, 1.58, dark, 12); h.drum(-0.98, 0.84 * k, 0.09, 1.52, 1.58, dark, 12);
    for (const y of [0, 1]) { h.quiet(() => { const x = -3.2 + y * 0.24, r = 0.13, Y = 1.36 + y * 0.12; h.soft(40, () => h.skin([0.72, 0.74, 1.13, 1.15].map((z, i) => Array.from({ length: 12 }, (_, j) => { const a = (j / 12) * 6.2832, q = i % 3 ? r : r * 0.9; return [x + Math.cos(a) * q, Y + Math.sin(a) * q, z * k]; })), deck)); }); }
    h.quiet(() => { h.box(-3.42, -3.34, 0.74, 0.96, k > 0 ? 0.12 : -0.42, k > 0 ? 0.42 : -0.12, dark); });
  });
  lamp(h, 2.4, 1.5, -0.74, dark, 0.12); h.box(2.26, 2.34, 1.28, 1.42, -0.78, -0.7, dark); lid(h, [[2.24, 0.0], [2.02, 0.26], [1.8, 0.26], [1.8, -0.26], [2.02, -0.26]], 1.52, 0.07, deck); h.box(-1.02, -0.86, 1.52, 1.56, -0.5, 0.5, dark);
  h.lathe([[-3.0, 0.03], [-3.04, 0.05]], 1.55, 0, dark, 8); for (let i = 0; i < 4; i++) { h.quiet(() => { const [x, y, z] = [2.62 + i * 0.09, 1.23, -(1.06 + i * 0.12)]; h.box(x - 0.09, x + 0.09, y, y + 0.05, z - 0.05, z + 0.05, STEEL); }); }
  cable(h, [G(2.98, 0.56, 1, 0.06), G(2.6, 0.7, 1, 0.03), G(2.2, 0.94, 1, 0.03), [1.72, 1.55, 1.28], [1.2, 1.55, 1.3]]);
  // turret: the upturned bowl
  const cast = casting({ y0: 1.6, fine: 2, out: [[2.38, 0.3], [2.3, 0.44], [2.12, 0.66], [1.8, 0.95], [1.4, 1.22], [1.0, 1.38], [0.55, 1.47], [0.1, 1.42], [-0.3, 1.2], [-0.58, 0.9], [-0.74, 0.56], [-0.8, 0.26]],
    spine: [[2.38, 1.86], [2.24, 2.05], [2.0, 2.15], [1.6, 2.2], [1.0, 2.26], [0.5, 2.31], [-0.1, 2.31], [-0.26, 2.24], [-0.5, 2.04], [-0.7, 1.86], [-0.8, 1.72]],
    sect: [[0.95, 0], [1, 0.05], [0.985, 0.14], [0.92, 0.32], [0.82, 0.5], [0.7, 0.66], [0.56, 0.8], [0.4, 0.91], [0.22, 0.98], [0, 1]] });
  cast.put(t, base); t.drum(0.55, 0, 1.1, 1.54, 1.62, dark, 24); const T = cast.rings([1.62, 1.76, 1.9, 2.04, 2.16, 2.26]), on = (x, z, o = 0) => [x, cast.top(x, z) + o, z];
  // the big two-leaved lid with the commander's turning hatch in it
  lid(t, [[0.6, 0.62], [0.6, -0.74], [0.1, -0.76], [-0.12, -0.44], [-0.12, 0.4], [0.16, 0.76], [0.4, 0.74]], 2.29, 0.06, deck); t.box(-0.1, 0.6, 2.35, 2.36, -0.01, 0.01, BLACK); t.quiet(() => { for (const z of [-0.6, -0.36, -0.12, 0.12, 0.36, 0.56]) { t.box(0.58, 0.65, 2.3, 2.38, z - 0.05, z + 0.05, dark); } }); t.drum(0.3, -0.45, 0.27, 2.34, 2.39, deck, 18); scope(t, 0.4, 2.38, -0.42, dark, { w: 0.16, h: 0.1 }); scope(t, 0.16, 2.35, 0.48, dark, { w: 0.16, h: 0.08 });
  t.drum(0.95, -0.62, 0.2, 2.1, 2.26, deck, 16); scope(t, 1.0, 2.24, -0.62, dark, { w: 0.12, h: 0.08 }); { const [x, y, z] = on(0.62, -0.94); t.drum(x, z, 0.12, y - 0.06, y + 0.06, dark, 14); } plate(t, [[0.98, 2.262, 0.34], [1.74, 2.17, 0.34], [1.74, 2.17, -0.36], [0.98, 2.262, -0.36]], [0, 0.025, 0], deck); bolts(t, [1.02, 1.26, 1.5, 1.7].flatMap((x) => [[x, 2.29 - (x - 0.98) * 0.12, 0.3], [x, 2.29 - (x - 0.98) * 0.12, -0.32]]), 0.016, dark);
  two((k) => { for (const [a, b, z] of [[1.24, 0.86, 1.0]]) { const p = on(a, z - 0.05), q = on(b, z + 0.06); rail(t, [p[0], p[1], p[2] * k], [q[0], q[1], q[2] * k], [0, 0.05, 0.05 * k], dark, 0.017); } for (const [x, z0, z1] of [[0.53, 1.04, 1.36], [-0.02, 0.98, 1.3], [-0.5, 0.66, 0.9]]) { const p = on(x, z0), q = on(x - 0.06, z1); rail(t, [p[0], p[1], p[2] * k], [q[0], q[1], q[2] * k], [-0.02, 0.05, 0.04 * k], dark, 0.017); } { const [x, y, z] = on(1.46, 0.92); t.quiet(() => t.pipe([[x, y - 0.02, z * k], [x + 0.03, y + 0.07, (z + 0.05) * k]], 0.045, dark, 8)); } star(t, [0.95, 1.9, 1.2 * k], [0.1, 0.62, k], 0.16); });
  aerial(t, 0.62, on(0.62, 0.95)[1], -0.95, 0.75);
  // the DShK on its ring, looking back
  t.pipe([[-0.32, 2.36, 0.24], [-0.32, 2.4, 0.24]], 0.32, dark, 20); t.quiet(() => t.pipe([[-0.62, 2.4, 0.24], [-0.88, 2.5, 0.24], [-0.88, 2.66, 0.24]], 0.03, dark, 6)); backward(t, -0.86, 0.24, (q) => mg(q, 'dshk', 0, 2.73, 0, { post: 0.12 }));
  // mantlet: a flat-faced block low in the bow of the bowl
  g.soft(35, () => g.skin([[1.9, 0.44, 1.62, 2.12], [2.2, 0.42, 1.62, 2.13], [2.38, 0.34, 1.64, 2.1], [2.46, 0.27, 1.68, 2.06]].map(([x, z, a, b]) => Array.from({ length: 20 }, (_, i) => { const w = ((i + 0.5) / 20) * 6.2832, C1 = Math.cos(w), S = Math.sin(w); return [x, (a + b) / 2 + Math.sign(S) * Math.abs(S) ** 0.35 * (b - a) / 2, Math.sign(C1) * Math.abs(C1) ** 0.35 * z]; })), deck)); bolts(g, [[2.47, 1.72, 0.2], [2.47, 1.72, -0.2], [2.47, 2.02, 0.2], [2.47, 2.02, -0.2]], 0.022, dark); g.quiet(() => { g.pipe([[2.36, 1.9, -0.3], [2.46, 1.9, -0.3]], 0.03, BLACK, 8); });
  gunAt(g, 1.87, 0, (q) => { gunTube(q, [[2.44, 0.135], [2.94, 0.115], [2.96, 0.1], [5.6, 0.08], [5.62, 0.1], [5.74, 0.1]], 0.061, top); baffles(q, 5.72, 0.54, 0.145, pale, 0.061); });
  const track = { z: 1.26, w: 0.63, front: [2.86, 0.7, 0.3], back: [-2.86, 0.62, 0.32], drive: 'back', pitch: 0.16, style: 'steel', horns: [0], sag: 0.012, rest: [[1.68, 0.82, 0.18], [-0.08, 0.82, 0.18], [-1.75, 0.82, 0.18]], rollers: [[1.68, 0.82, 0.18], [-0.08, 0.82, 0.18], [-1.75, 0.82, 0.18]], sprocket: { teeth: 14, bolts: 12, holes: 0 }, idler: { spokes: 16, spokeW: 0.022, holes: 0 } };
  const wheels = { x: [2.12, 1.23, 0.35, -0.5, -1.43, -2.17], y: 0.35, r: 0.275, w: 0.44, tyre: 0, hub: 0.09, dish: 0.3, bolts: 0, spokes: 16, spokeW: 0.022, n: 18 };
  return { hull: h, turret: t, gun: g, ring: [0.55, 1.58, 0], trunnion: [1.9, 1.87, 0], muzzle: 6.26, roof: 2.35, track, wheels, wheel: WHEEL(base),
    armor: { hull: [zones(whole(under), 'hull'), zones(whole(up), 'hull'), ...trackZones(track, wheels)], turret: [zones(whole(T), 'turret', { roof: 0.9 }), zones(whole([cut(2.0, [[0, 1.62], [0.43, 1.62], [0.43, 2.12], [0, 2.12]]), cut(2.46, [[0, 1.67], [0.3, 1.68], [0.3, 2.06], [0, 2.07]])]), 'turret', { all: 'front' })] } };
}
