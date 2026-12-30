/*
 * THE WAY UP: AMERICA, FRANCE
 * ===========================
 * The first and second tanks of the tree. Read off scale drawings by Dr Dan Saranga (the-blueprints.com), in metres: x from
 * the hull's middle forward, y from the ground up, z from the middle to the right. There is no drawing of the Char 25t: it is
 * the second prototype, by photos of the one at Saumur, War Thunder's own pictures and its known length, width and height.
 * Turrets and guns are written down where they stand on the tank; tanks.js moves them onto their pivots.
 */
import { Mesher, shade } from './mesh.js';
import { BLACK, GLASS, STEEL, WOOD, RUBBER, CANVAS, two, at, cut, hatch, lid, scope, blocks, grille, fan, lamp, hook, bolts, rail, tool, chest, spares, roll, aerial, smokes, mg, gunTube, roundel, star, plate, zones, whole, slabRings, trackZones } from './parts.js';
import { cable } from './axis.js';

const OLIVE = ['#5a5c3a', '#656845', '#707351', '#7f8260', '#454730'], FRENCH = ['#5c5e39', '#696b43', '#7a7d53', '#8b8e66', '#4a4c2e'], STAR = '#e8e4d4';
const gunAt = (g, y, z, f) => { const q = new Mesher(); f(q); for (let i = 0; i < q.pos.length; i += 3) { g.pos.push(q.pos[i], q.pos[i + 1] + y, q.pos[i + 2] + z); } g.nor.push(...q.nor); g.col.push(...q.col); g.grp.push(...q.grp); };
const WHEEL = (c) => [c, '#2f302a'];
/** Suspension arms behind the wheels, each trailing back from its pivot. */
const arms = (h, k, xs, y, z, c, lead = 0.34) => h.quiet(() => { for (const x of xs) { h.pipe([[x + lead, y + 0.16, z * k], [x + lead, y + 0.16, (z + 0.12) * k]], 0.085, c, 8); h.pipe([[x + lead, y + 0.16, (z + 0.08) * k], [x, y, (z + 0.08) * k]], 0.05, c, 6); } });
/** A mudguard: a strip from z0 to z1 bent along [x, y]..., with a lip down its outer edge. */
const guard = (h, k, z0, z1, F, c, lip = 0.05) => h.soft(50, () => { for (let i = 0; i < F.length - 1; i++) { const [a, b] = F[i], [x, y] = F[i + 1]; plate(h, [[a, b, z0 * k], [x, y, z0 * k], [x, y, z1 * k], [a, b, z1 * k]], [0, -0.018, 0], c); if (lip) { plate(h, [[a, b, z1 * k], [x, y, z1 * k], [x, y - lip, z1 * k], [a, b - lip, z1 * k]], [0, 0, -0.012 * k], shade(c, 0.94)); } } });
/** The white star of the US Army, on a wall that faces k. */
const white = (m, p, n, r) => star(m, p, n, r, STAR);

/* ------------------------------------------------------------------ M22 Locust */

export function locust() {
  const [base, deck, top, pale, dark] = OLIVE, h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[1.93, 0.82], [0.9, 1.26], [-0.72, 1.27], [-1.96, 1.2], [-1.98, 0.94], [-1.72, 0.88], [-1.0, 0.34], [1.34, 0.32], [1.86, 0.62]];
  h.slab(side, -0.68, 0.68, base, base); two((k) => bolts(h, [1.9].flatMap((x) => [0.1, 0.3, 0.5, 0.62].map((z) => [x, 0.835, z * k])), 0.013, dark));
  // the crew's half is wider than the rest: angled boxes over the tracks
  const box = [at(0.98, [[1.1, 0.66], [0.62, 1.0], [-0.6, 1.0], [-0.68, 0.7]]), at(1.27, [[0.92, 0.6], [0.44, 0.92], [-0.5, 0.92], [-0.66, 0.66]])]; h.body(box, base);
  two((k) => {
    guard(h, k, 0.68, 1.11, [[1.96, 0.8], [1.9, 0.92], [1.76, 1.0], [1.5, 1.02], [-1.5, 1.02], [-1.72, 0.96], [-1.86, 0.8]], base, 0.045);
    hook(h, 1.9, 0.68, 0.4 * k, STEEL, 0.9); hook(h, -1.98, 1.02, 0.5 * k, STEEL, 0.8);
    // the two spring units, each a tall bracket between its pair of wheels, and the arms that tie them together
    for (const x of [-0.22, 0.95]) { h.box(x - 0.1, x + 0.1, 0.38, 0.7, k > 0 ? 0.86 : -1.06, k > 0 ? 1.06 : -0.86, deck); h.quiet(() => { h.box(x - 0.05, x + 0.05, 0.42, 0.62, 1.06 * k - 0.012, 1.06 * k + 0.012, dark); h.pipe([[x - 0.32, 0.28, 0.93 * k], [x + 0.32, 0.28, 0.93 * k]], 0.04, dark, 6); }); }
    h.quiet(() => { h.pipe([[-0.4, 0.28, 1.09 * k], [1.2, 0.28, 1.09 * k]], 0.018, dark, 5); h.pipe([[-0.86, 0.42, 1.08 * k], [-1.44, 0.44, 1.08 * k]], 0.035, dark, 6); h.box(-0.92, -0.78, 0.36, 0.7, k > 0 ? 0.9 : -1.04, k > 0 ? 1.04 : -0.9, deck); });
    // lifting lugs by which it hung under the aeroplane
    for (const x of [-0.42, 0.86]) { h.quiet(() => { h.box(x - 0.09, x + 0.09, 1.02, 1.14, k > 0 ? 0.94 : -1.06, k > 0 ? 1.06 : -0.94, dark); h.pipe([[x, 1.09, 1.02 * k], [x, 1.09, 1.12 * k]], 0.03, STEEL, 8); }); }
    { const [x, y] = [1.6, 1.12]; h.quiet(() => { for (const s of [-0.11, 0.11]) { rail(h, [x + 0.12, 0.98, (0.5 + s) * k], [x - 0.1, 1.07, (0.5 + s) * k], [0.04, 0.12, 0], dark, 0.012); } }); lamp(h, x + 0.06, y - 0.03, 0.5 * k, dark, 0.065); }
    white(h, [0.1, 1.13, 0.965 * k], [0, 0.27, k], 0.1);
  });
  // the glacis' panel, the driver's hood on the left, the machine gun that stands in the turret only
  { const G = (x) => 1.26 - (x - 0.9) * 0.427; h.solid([[[1.36, G(1.36), 0.38], [1.82, G(1.82), 0.38], [1.82, G(1.82), -0.1], [1.36, G(1.36), -0.1]], [[1.37, G(1.36) + 0.03, 0.36], [1.83, G(1.82) + 0.03, 0.36], [1.83, G(1.82) + 0.03, -0.08], [1.37, G(1.36) + 0.03, -0.08]], ...[[1.36, 1.37], [1.82, 1.83]].map(([a, b]) => [[a, G(a), 0.38], [a, G(a), -0.1], [b, G(a) + 0.03, -0.08], [b, G(a) + 0.03, 0.36]]), ...[[0.38, 0.36], [-0.1, -0.08]].map(([a, b]) => [[1.36, G(1.36), a], [1.82, G(1.82), a], [1.83, G(1.82) + 0.03, b], [1.37, G(1.36) + 0.03, b]])], deck); h.quiet(() => { for (const z of [0.0, 0.26]) { h.box(1.55, 1.61, G(1.55) - 0.0, G(1.55) + 0.05, z, z + 0.05, dark); } }); }
  h.solid([[[0.84, 1.24, -0.28], [1.32, 1.06, -0.28], [1.32, 1.06, -0.62], [0.84, 1.24, -0.62]], [[0.84, 1.38, -0.3], [1.1, 1.38, -0.3], [1.1, 1.38, -0.6], [0.84, 1.38, -0.6]], [[1.32, 1.06, -0.28], [1.32, 1.06, -0.62], [1.1, 1.38, -0.6], [1.1, 1.38, -0.3]], ...[[-0.28, -0.3], [-0.62, -0.6]].map(([a, b]) => [[0.84, 1.24, a], [1.32, 1.06, a], [1.1, 1.38, b], [0.84, 1.38, b]])], base); scope(h, 1.02, 1.37, -0.45, deck, { w: 0.18, h: 0.06 }); h.quiet(() => h.box(1.18, 1.21, 1.22, 1.28, -0.54, -0.36, BLACK, { at: [0.0, 0, 0] }));
  for (const [z, l] of [[0.9, 0]]) { h.box(1.5 + l, 1.66 + l, 1.02, 1.12, z - 0.07, z + 0.07, dark); } h.quiet(() => { h.box(1.72, 1.8, 1.02, 1.07, -1.02, -0.72, STEEL); });
  // behind: a grating the width of the hull, two lids, the silencer on the right mudguard under its cage
  grille(h, -1.18, -0.66, 0.02, 0.64, 1.262, deck, {}); grille(h, -1.18, -0.66, -0.64, -0.02, 1.262, deck, {}); h.box(-1.8, -1.32, 1.2, 1.235, -0.08, 0.6, deck); h.box(-1.64, -1.32, 1.2, 1.235, -0.6, -0.38, deck);
  h.lathe([[-1.56, 0.075], [-1.54, 0.09], [-1.06, 0.09], [-1.04, 0.075]], 1.12, 0.9, '#54443a', 10); h.pipe([[-1.56, 1.12, 0.9], [-1.74, 1.14, 0.86], [-1.84, 1.16, 0.76]], 0.035, '#54443a', 7); h.pipe([[-1.04, 1.12, 0.9], [-0.86, 1.1, 0.9], [-0.8, 1.16, 1.02]], 0.03, '#54443a', 7); h.quiet(() => { for (const x of [-1.52, -1.37, -1.22, -1.08]) { h.pipe(Array.from({ length: 7 }, (_, i) => { const a = (i / 6) * 3.1416; return [x, 1.03 + Math.sin(a) * 0.2, 0.9 + Math.cos(a) * 0.17]; }), 0.01, dark, 4); } });
  tool(h, 'shovel', -1.15, 1.03, -0.88, 0.75); tool(h, 'axe', -1.2, 1.03, -1.0, 0.6); tool(h, 'bar', -1.1, 1.03, -0.76, 0.5);
  // turret: a round drum drawn back to a point behind, its bow leaning
  const lo = [[0.8, 0.0], [0.76, 0.26], [0.6, 0.5], [0.34, 0.66], [0.06, 0.7], [-0.22, 0.65], [-0.48, 0.45], [-0.66, 0.26], [-0.7, 0]], hi = [[0.46, 0.0], [0.45, 0.24], [0.38, 0.44], [0.24, 0.58], [0.04, 0.64], [-0.22, 0.6], [-0.46, 0.42], [-0.62, 0.24], [-0.67, 0]], T = [at(1.28, lo), at(1.42, lo.map(([x, z]) => [x > 0.3 ? x - 0.05 : x, z])), at(1.76, hi.map(([x, z]) => [x + (x > 0.3 ? 0.06 : 0), z * 1.03])), at(1.82, hi.map(([x, z]) => [x * 0.94, z * 0.94]))]; t.soft(40, () => t.body(T, base)); t.drum(0.06, 0, 0.72, 1.24, 1.29, dark, 24);
  lid(t, [[-0.06, 0.6], [-0.06, 0.06], [-0.44, 0.06], [-0.5, 0.24], [-0.4, 0.44]], 1.82, 0.03, deck); lid(t, [[-0.06, -0.06], [-0.06, -0.6], [-0.4, -0.44], [-0.5, -0.24], [-0.44, -0.06]], 1.82, 0.03, deck); t.drum(-0.33, 0.27, 0.12, 1.84, 1.88, deck, 14); scope(t, -0.33, 1.87, 0.27, dark, { w: 0.14, h: 0.05 });
  t.drum(0.18, 0.42, 0.12, 1.8, 1.86, deck, 16); scope(t, 0.18, 1.85, 0.42, dark, { w: 0.14, h: 0.05 }); t.drum(0.3, 0.02, 0.1, 1.81, 1.86, deck, 14); t.drum(0.22, 0.2, 0.05, 1.81, 1.88, dark, 10); t.box(0.18, 0.32, 1.81, 1.87, -0.44, -0.18, deck); t.quiet(() => t.box(0.2, 0.3, 1.87, 1.875, -0.4, -0.22, BLACK)); aerial(t, -0.6, 1.82, -0.24, 0.6);
  two((k) => { rail(t, [-0.32, 1.72, 0.57 * k], [-0.42, 1.72, 0.49 * k], [-0.02, 0, 0.05 * k], dark, 0.012); white(t, [-0.06, 1.58, 0.688 * k], [-0.05, 0.06, k], 0.13); });
  // shield: a cast plate with the gun and its machine gun side by side
  g.solid([[[0.62, 1.38, -0.23], [0.62, 1.38, 0.23], [0.92, 1.36, 0.2], [0.92, 1.36, -0.2]], [[0.48, 1.76, -0.23], [0.48, 1.76, 0.23], [0.6, 1.78, 0.2], [0.6, 1.78, -0.2]], [[0.92, 1.36, -0.2], [0.92, 1.36, 0.2], [0.6, 1.78, 0.2], [0.6, 1.78, -0.2]], ...[1, -1].map((k) => [[0.62, 1.38, 0.23 * k], [0.92, 1.36, 0.2 * k], [0.6, 1.78, 0.2 * k], [0.48, 1.76, 0.23 * k]])], deck); g.box(0.74, 0.98, 1.4, 1.62, -0.07, 0.16, base); bolts(g, [0.0, 0.3, 0.6, 0.9].flatMap((f) => [[0.93 - f * 0.31, 1.4 + f * 0.36, 0.165], [0.93 - f * 0.31, 1.4 + f * 0.36, -0.165]]), 0.014, dark); g.quiet(() => { g.pipe([[0.9, 1.56, 0.12], [1.06, 1.56, 0.12]], 0.022, BLACK, 6); });
  gunAt(g, 1.555, 0.03, (q) => gunTube(q, [[0.9, 0.06], [1.12, 0.06], [1.13, 0.034], [2.06, 0.025], [2.08, 0.025]], 0.0185, top, 0, 12));
  const track = { z: 0.93, w: 0.29, front: [1.67, 0.57, 0.2], back: [-1.4, 0.45, 0.35], drive: 'front', pitch: 0.075, style: 'pad', horns: [0], sag: 0.01, rest: [[0.67, 0.72, 0.085], [-0.5, 0.72, 0.085]], rollers: [[0.67, 0.72, 0.085], [-0.5, 0.72, 0.085]], sprocket: { teeth: 22, holes: 0, bolts: 8, dish: 0.2 }, idler: { tyre: 0.03, spokes: 5, spokeW: 0.06, holes: 0, bolts: 0, dish: 0.5 } };
  const wheels = { x: [1.27, 0.61, 0.09, -0.57], y: 0.235, r: 0.185, w: 0.2, tyre: 0.045, hub: 0.04, dish: 0.4, bolts: 0, spokes: 5, spokeW: 0.04, n: 16 };
  return { hull: h, turret: t, gun: g, ring: [0.06, 1.27, 0], trunnion: [0.6, 1.555, 0.03], muzzle: 2.08, roof: 1.84, track, wheels, wheel: WHEEL(base),
    armor: { hull: [zones(slabRings(side, -0.68, 0.68), 'hull'), zones(whole(box), 'hull'), ...trackZones(track, wheels)], turret: [zones(whole(T), 'turret'), zones(slabRings([[0.92, 1.36], [0.6, 1.78], [0.45, 1.76], [0.6, 1.38]], -0.21, 0.21), 'turret', { all: 'front' })] } };
}

/* ------------------------------------------------------------------ M551 Sheridan as first built */

export function sheridan() {
  const [base, deck, top, pale, dark] = ['#566045', '#616b4f', '#6c765a', '#7c866a', '#414934'], h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[3.05, 1.02], [-3.06, 1.02], [-2.78, 0.62], [-2.3, 0.38], [2.3, 0.38], [2.86, 0.72]];
  h.slab(side, -0.94, 0.94, base, base);
  // an aluminum tub that swims: full width over the tracks, both ends drawn in
  const up = [at(1.02, [[3.07, 1.4], [-3.08, 1.4]]), at(1.2, [[2.98, 1.4], [-3.05, 1.4]]), at(1.46, [[1.94, 1.4], [-2.52, 1.4]]), at(1.61, [[1.36, 1.22], [-2.32, 1.28]])]; h.body(up, base);
  const top3 = 1.61, G = (x) => 1.61 - (x - 1.36) * 0.25;
  two((k) => {
    // the folded float screen runs right round the edge in its trough
    h.quiet(() => { h.pipe([[-3.02, 1.26, 1.4 * k], [-2.5, 1.5, 1.39 * k], [1.86, 1.5, 1.39 * k], [2.9, 1.24, 1.4 * k]], 0.03, dark, 5); for (const x of [-2.1, -1.35, -0.55, 0.65, 1.2]) { h.box(x - 0.025, x + 0.025, 1.42, 1.62, 1.38 * k - 0.045, 1.38 * k + 0.045, dark); } });
    bolts(h, Array.from({ length: 12 }, (_, i) => [2.0 - i * 0.4, 1.44, 1.405 * k]), 0.013, dark); h.box(-1.8, 1.48, 0.86, 1.02, k > 0 ? 1.36 : -1.4, k > 0 ? 1.4 : -1.36, shade(base, 0.92));
    hook(h, 2.98, 1.14, 0.75 * k, STEEL, 1.2); hook(h, -3.06, 0.9, 0.78 * k, STEEL, 1.2); arms(h, k, [2.03, 1.16, 0.29, -0.59, -1.47], 0.44, 0.92, dark, 0.32);
    // lamps in their guards, on the corners of the bow
    { const x = 1.98, y = 1.47; for (const [z, r] of [[1.08, 0.075], [1.24, 0.06]]) { lamp(h, x + 0.02, y + 0.12, z * k, dark, r); } h.quiet(() => { rail(h, [x + 0.12, y - 0.02, 0.96 * k], [x + 0.12, y - 0.02, 1.34 * k], [0.03, 0.24, 0], dark, 0.014); rail(h, [x + 0.12, y - 0.02, 1.15 * k], [x - 0.2, y + 0.05, 1.15 * k], [0.03, 0.24, 0], dark, 0.012); }); }
    { const x = -2.62, y = 1.45; lid(h, [[-2.56, 1.0 * k], [-2.56, 1.22 * k], [-2.8, 1.22 * k], [-2.8, 1.0 * k]], 1.38, 0.06, deck); lamp(h, x - 0.3, y - 0.12, 0.78 * k, dark, 0.05); }
    patchNo(h, k);
  });
  function patchNo(m, k) { m.quiet(() => m.pipe([[1.62, 1.2, 1.4 * k], [1.62, 1.2, 1.412 * k]], 0.075, dark, 14)); }
  // trim vane folded on the bow, with its window
  plate(h, [[2.94, 1.22, 1.24], [2.22, 1.402, 0.98], [2.22, 1.402, -0.98], [2.94, 1.22, -1.24]], [0.012, 0.035, 0], deck); h.quiet(() => { h.solid([[[2.68, 1.325, 0.36], [2.38, 1.4, 0.36], [2.38, 1.4, -0.36], [2.68, 1.325, -0.36]], [[2.685, 1.345, 0.36], [2.385, 1.42, 0.36], [2.385, 1.42, -0.36], [2.685, 1.345, -0.36]]], dark); h.box(2.5, 2.56, 1.38, 1.4, -0.24, 0.24, GLASS); });
  // the driver's place in the middle: a raised collar and a hatch that rolls round
  h.soft(45, () => h.skin([[0.56, 1.5], [0.52, 1.6], [0.44, 1.68], [0.3, 1.71]].map(([r, y]) => Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * 6.2832; return [1.78 + Math.cos(a) * r * 0.86, y - Math.cos(a) * r * 0.12, Math.sin(a) * r]; })), deck)); for (const [z, q] of [[0.3, 0.55], [0, 0], [-0.3, -0.55]]) { scope(h, 2.08 - Math.abs(z) * 0.35, 1.61, z, dark, { w: 0.22, h: 0.12, turn: q }); }
  // the tail: two radiators' louvres, filler caps
  grille(h, -2.42, -1.55, 0.03, 0.66, top3, dark, { along: true, n: 13 }); grille(h, -2.22, -1.55, -0.66, -0.05, top3, dark, { along: true, n: 13 }); h.drum(-2.38, -0.32, 0.11, 1.6, 1.67, deck, 12); h.drum(-1.44, 1.1, 0.07, 1.6, 1.65, dark, 10); h.box(-2.86, -2.72, 1.28, 1.42, -0.6, 0.6, dark); h.quiet(() => { h.pipe([[-2.7, 1.5, 0.3], [-2.86, 1.42, 0.34]], 0.05, '#54443a', 8); });
  // turret: a steel egg cut off flat behind, widest at half its height
  const lo = [[1.42, 0.26], [1.24, 0.56], [0.86, 0.84], [0.3, 1.0], [-0.25, 0.96], [-0.6, 0.72], [-0.74, 0.34]], mid = [[1.66, 0.26], [1.42, 0.62], [0.98, 0.94], [0.36, 1.14], [-0.3, 1.1], [-0.86, 0.82], [-1.1, 0.4]], hi = [[0.86, 0.14], [0.68, 0.34], [0.4, 0.56], [0.0, 0.68], [-0.4, 0.68], [-0.78, 0.5], [-0.92, 0.26]], T = [at(1.62, lo), mid.map(([x, z]) => [x, 1.86, z]), at(2.2, hi)]; t.soft(24, () => t.body(T, base)); t.drum(0.3, 0, 0.98, 1.56, 1.63, dark, 24);
  // the basket behind: bars and mesh
  t.quiet(() => { const B = [[-0.66, 1.06], [-1.14, 0.98], [-1.42, 0.5], [-1.44, -0.34]]; for (const [y, d] of [[1.76, 0], [1.94, 0.06], [2.12, 0.14]]) { t.pipe(B.map(([x, z]) => [x + d * 1.2, y, z]), 0.014, dark, 4); } for (const [x, z] of [...B, [-1.44, 0.1], [-1.3, 0.74]]) { t.pipe([[x, 1.74, z], [x + 0.18, 2.14, z]], 0.013, dark, 4); } });
  two((k) => {
    // stowage slung round the flanks, and the smoke tubes in fours
    for (const [x, z, r] of [[0.22, 1.13, 0.0], [-0.12, 1.14, -0.05], [-0.46, 1.06, -0.4]]) { if (k > 0 || x < 0.2) { t.box(-0.15, 0.15, 1.78, 2.0, -0.1, 0.1, CANVAS, { turn: r * k, at: [x, 0, z * k] }); t.quiet(() => t.box(-0.16, 0.16, 1.87, 1.9, -0.11, 0.11, dark, { turn: r * k, at: [x, 0, z * k] })); } }
    smokes(t, [0, 1, 2, 3].map((i) => [0.78 + i * 0.16, 1.74 + i * 0.015, (1.04 - i * 0.1) * k, 0.55 * k, 0.8]), deck, 0.055, 0.22); t.box(-0.32, 0.32, 1.68, 1.76, -0.05, 0.05, dark, { turn: -0.55 * k, at: [1.02, 0, 0.93 * k] });
  });
  // commander's cupola with its ring of blocks and the big machine gun behind steel wings
  t.soft(30, () => t.skin([[0.5, 2.16], [0.48, 2.3], [0.36, 2.4], [0.34, 2.42]].map(([r, y]) => Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * 6.2832; return [-0.3 + Math.cos(a) * r, y, 0.42 + Math.sin(a) * r]; })), base)); blocks(t, -0.3, 2.31, 0.42, 0.43, 10, dark, { from: 0.1, h: 0.1, w: 0.2 }); hatch(t, -0.36, 2.41, 0.42, 0.27, deck, { turn: 3.1 });
  mg(t, 'm2', 0.46, 2.82, 0.46, { post: 0.1 }); t.quiet(() => t.pipe([[0.46, 2.72, 0.46], [0.4, 2.54, 0.46], [0.06, 2.42, 0.46]], 0.035, dark, 6)); two((k) => plate(t, [[0.5, 2.62, (0.1 * k) + 0.46], [0.5, 2.92, (0.1 * k) + 0.46], [0.18, 2.96, (0.42 * k) + 0.46], [0.18, 2.6, (0.42 * k) + 0.46]], [0.014, 0, 0], deck));
  hatch(t, 0.0, 2.2, -0.36, 0.23, deck, { turn: 2.6 }); scope(t, 0.18, 2.2, -0.52, dark, { w: 0.16 }); scope(t, 0.62, 2.2, 0.3, deck, { w: 0.24, h: 0.13 }); aerial(t, -0.56, 2.14, -0.72, 0.9); aerial(t, 0.64, 2.05, -0.72, 0.9);
  t.box(1.34, 1.84, 2.03, 2.25, -0.6, -0.24, deck); t.quiet(() => t.box(1.84, 1.85, 2.07, 2.2, -0.56, -0.28, GLASS));
  // shield and the short fat gun in its sleeve
  g.soft(30, () => g.skin([[1.36, 0.52, 1.64, 2.1], [1.62, 0.5, 1.66, 2.08], [1.74, 0.34, 1.7, 2.04]].map(([x, z, a, b]) => Array.from({ length: 16 }, (_, i) => { const w = ((i + 0.5) / 16) * 6.2832, C = Math.cos(w), S = Math.sin(w); return [x, (a + b) / 2 + Math.sign(S) * Math.abs(S) ** 0.45 * (b - a) / 2, Math.sign(C) * Math.abs(C) ** 0.45 * z]; })), deck)); g.box(1.46, 1.88, 2.04, 2.14, -0.17, 0.17, deck); g.quiet(() => { g.pipe([[1.7, 1.93, 0.3], [1.76, 1.93, 0.3]], 0.045, BLACK, 10); g.pipe([[1.7, 1.86, -0.28], [1.82, 1.86, -0.28]], 0.025, BLACK, 8); });
  gunAt(g, 1.89, 0, (q) => gunTube(q, [[1.7, 0.145], [2.02, 0.145], [2.03, 0.16], [2.08, 0.16], [2.09, 0.135], [2.68, 0.125], [2.69, 0.1], [3.12, 0.095], [3.14, 0.095]], 0.076, top, 0, 20));
  const track = { z: 1.17, w: 0.44, front: [2.9, 0.78, 0.2], back: [-2.45, 0.7, 0.22], drive: 'back', pitch: 0.12, style: 'pad', horns: [0], sag: 0.01, rest: [[2.03, 0.44, 0.355], [1.16, 0.44, 0.355], [0.29, 0.44, 0.355], [-0.59, 0.44, 0.355], [-1.47, 0.44, 0.355]], sprocket: { teeth: 14, holes: 0, bolts: 10 }, idler: { tyre: 0.03, holes: 0, bolts: 8 } };
  const wheels = { x: [2.03, 1.16, 0.29, -0.59, -1.47], y: 0.44, r: 0.355, w: 0.36, tyre: 0.05, hub: 0.075, dish: 0.45, bolts: 10, boltR: 0.13, n: 20 };
  return { hull: h, turret: t, gun: g, ring: [0.3, 1.61, 0], trunnion: [1.3, 1.89, 0], muzzle: 3.14, roof: 2.42, track, wheels, wheel: WHEEL(base),
    armor: { hull: [zones(slabRings(side, -0.94, 0.94), 'hull'), zones(whole(up), 'hull'), ...trackZones(track, wheels)], turret: [zones(whole(T), 'turret'), zones(slabRings([[1.76, 1.68], [1.76, 2.06], [1.3, 2.1], [1.3, 1.64]], -0.46, 0.46), 'turret', { all: 'front' })] } };
}

/* ------------------------------------------------------------------ AMX-13 with the 75 */

export function amx13() {
  const [base, deck, top, pale, dark] = FRENCH, h = new Mesher(), t = new Mesher(), g = new Mesher(), u = new Mesher();
  const side = [[2.14, 0.98], [1.62, 1.16], [1.1, 1.32], [0.4, 1.34], [0.12, 1.27], [-1.98, 1.24], [-2.04, 0.62], [-1.76, 0.37], [1.72, 0.37], [2.08, 0.68]];
  h.slab(side, -0.84, 0.84, base, base);
  two((k) => {
    guard(h, k, 0.84, 1.25, [[2.42, 0.96], [2.24, 1.07], [2.0, 1.11], [1.5, 1.1], [0.2, 1.06], [-1.86, 1.0], [-2.16, 0.96], [-2.42, 0.78]], base, 0.05);
    // boxes along the mudguards, ribbed on top
    for (const [a, b] of [[1.32, 0.24], [-0.0, -0.82], [-0.86, -1.94]]) { if (k < 0 && b === -0.82) { continue; } chest(h, b, a, 1.04, 1.24, k > 0 ? 0.88 : -1.22, k > 0 ? 1.22 : -0.88, base, k); h.quiet(() => { for (const z of [0.96, 1.06, 1.16]) { h.box(b + 0.06, a - 0.06, 1.24, 1.252, z * k - 0.012, z * k + 0.012, dark); } }); }
    hook(h, 2.1, 0.72, 0.62 * k, STEEL, 1.5); hook(h, -2.06, 0.7, 0.6 * k, STEEL, 1.1); lamp(h, 1.78, 1.2, 0.66 * k, dark, 0.085); h.box(1.66, 1.74, 1.08, 1.16, 0.66 * k - 0.03, 0.66 * k + 0.03, dark); arms(h, k, [1.47, 0.78, 0.1, -0.59, -1.27], 0.37, 0.82, dark, 0.3);
    h.quiet(() => { h.pipe([[1.58, 0.74, 0.96 * k], [1.4, 0.76, 0.96 * k]], 0.045, dark, 8); h.pipe([[-1.1, 0.72, 0.96 * k], [-1.28, 0.7, 0.96 * k]], 0.045, dark, 8); h.box(-2.44, -2.2, 0.98, 1.08, 1.06 * k - 0.12, 1.06 * k + 0.12, dark); });
  });
  // the exhaust on the left mudguard lies in a slotted guard
  h.lathe([[0.2, 0.07], [0.18, 0.085], [-1.22, 0.085], [-1.24, 0.07]], 1.13, -1.04, '#54443a', 10); h.quiet(() => { for (const x of [0.12, -0.34, -0.8, -1.26]) { h.box(x - 0.03, x + 0.03, 1.02, 1.24, -1.2, -0.88, deck); } h.box(-1.26, 0.14, 1.22, 1.24, -1.2, -0.88, deck); });
  // driver's hatch at the left, the engine's round fan and louvres at the right, the brake access in front
  lid(h, [[1.1, -0.34], [1.1, -0.62], [0.96, -0.74], [0.56, -0.74], [0.56, -0.24], [0.96, -0.24]], 1.32, 0.055, deck); for (const [x, z, q] of [[1.08, -0.7, -0.5], [1.16, -0.5, 0], [1.08, -0.3, 0.5]]) { scope(h, x, 1.3, z, dark, { w: 0.17, h: 0.09, turn: q }); }
  fan(h, 0.84, 0.29, 0.3, 1.33, dark, { spokes: 12 }); grille(h, 0.58, 1.1, 0.64, 0.8, 1.325, deck, {}); grille(h, 0.58, 1.1, -0.18, -0.02, 1.325, deck, {});
  h.soft(40, () => h.skin([[0.32, 0], [0.31, 0.05], [0.24, 0.06]].map(([r, o]) => Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * 6.2832, x = 1.86 + Math.cos(a) * r, z = Math.sin(a) * r * 0.95; return [x + o * 0.33, 1.16 - (x - 1.62) * 0.346 + o, z]; })), deck)); h.quiet(() => { h.pipe([[2.16, 1.0, -0.78], [2.16, 1.0, 0.78]], 0.045, dark, 8); h.box(2.12, 2.2, 0.94, 1.1, -0.04, 0.04, dark); });
  spares(h, 1.62, 3, 1.14, 0.12, -0.52, 1, { w: 0.15 }); h.box(-2.4, -2.04, 0.92, 0.96, -0.74, 0.74, dark); h.quiet(() => { for (const z of [-0.7, -0.24, 0.24, 0.7]) { h.box(-2.4, -2.02, 0.96, 1.04, z - 0.02, z + 0.02, dark); } h.pipe([[-2.4, 1.02, -0.72], [-2.4, 1.02, 0.72]], 0.02, dark, 5); });
  // the cradle of the turret: low in front, two ears where the upper half hangs
  t.drum(-0.5, 0, 0.8, 1.22, 1.29, dark, 24);
  const lo = [[0.36, 0.0], [0.28, 0.34], [0.06, 0.62], [-0.3, 0.8], [-0.7, 0.8], [-1.1, 0.62], [-1.28, 0.3]], hi = [[0.2, 1.46, 0.0], [0.12, 1.47, 0.36], [-0.06, 1.55, 0.62], [-0.28, 1.68, 0.8], [-0.52, 1.6, 0.8], [-1.0, 1.42, 0.62], [-1.24, 1.38, 0.3]]; t.soft(38, () => t.body([at(1.28, lo), hi], base)); two((k) => { t.soft(40, () => t.pipe([[-0.36, 1.62, 0.76 * k], [-0.36, 1.62, 0.87 * k]], 0.09, deck, 12)); smokes(t, [[-0.62, 1.44, 0.85 * k, 0.3 * k, 0.9], [-0.5, 1.4, 0.88 * k, 0.3 * k, 0.9]], dark, 0.05, 0.27); });
  // the upper half, which nods with the gun, and the two drums of shells behind
  const ulo = [[0.16, 1.62, 0.12], [0.02, 1.62, 0.42], [-0.3, 1.56, 0.68], [-1.0, 1.5, 0.67], [-1.94, 1.57, 0.56], [-1.96, 1.57, 0.3]], uhi = [[-0.32, 2.0, 0.14], [-0.38, 2.01, 0.4], [-0.5, 2.02, 0.6], [-1.0, 2.03, 0.62], [-1.94, 2.02, 0.54], [-1.96, 2.02, 0.3]]; u.soft(34, () => u.body([ulo, uhi], deck));
  u.box(-1.0, -0.04, 1.42, 1.7, -0.6, 0.6, dark); u.drum(-0.62, -0.38, 0.33, 2.01, 2.06, deck, 20); blocks(u, -0.62, 2.06, -0.38, 0.28, 8, dark, { from: 0.2, h: 0.08, w: 0.16 }); u.soft(45, () => u.skin([[0.29, 2.13], [0.25, 2.2], [0.12, 2.25], [0.02, 2.26]].map(([r, y]) => Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * 6.2832; return [-0.62 + Math.cos(a) * r, y, -0.38 + Math.sin(a) * r]; })), deck)); u.drum(-0.62, -0.38, 0.29, 2.05, 2.13, dark, 18);
  hatch(u, -0.62, 2.03, 0.3, 0.25, deck, { turn: 2.5 }); scope(u, -0.3, 2.0, 0.34, dark, { w: 0.14, h: 0.08 }); hatch(u, -1.55, 2.02, 0, 0.21, deck, { h: 0.03, turn: 0 }); u.quiet(() => { for (const z of [-0.24, 0.24]) { u.box(-1.86, -1.18, 2.02, 2.05, z - 0.012, z + 0.012, dark); } }); two((k) => { u.box(-1.84, -1.18, 2.02, 2.04, 0.44 * k - 0.05, 0.44 * k + 0.05, top); chest(u, -1.12, -0.74, 1.62, 1.86, k > 0 ? 0.66 : -0.78, k > 0 ? 0.78 : -0.66, deck, k); aerial(u, -0.4, 2.0, 0.6 * k, 0.8); }); roundel(u, [-1.5, 1.8, 0.612], [-0.11, 0.05, 1], 0.13, ['#b8322a', '#f1ecdc', '#2d4d8a']); roundel(u, [-1.5, 1.8, -0.612], [-0.11, 0.05, -1], 0.13, ['#b8322a', '#f1ecdc', '#2d4d8a']); u.box(-2.02, -1.96, 1.62, 1.92, -0.14, 0.14, dark);
  g.soft(45, () => g.skin([[-0.2, 0.2, 1.6, 1.96], [0.1, 0.17, 1.62, 1.94], [0.6, 0.15, 1.63, 1.93], [0.62, 0.13, 1.65, 1.91]].map(([x, z, a, b]) => Array.from({ length: 16 }, (_, i) => { const w = (i / 16) * 6.2832, C = Math.cos(w), S = Math.sin(w); return [x, (a + b) / 2 + Math.sign(S) * Math.abs(S) ** 0.8 * (b - a) / 2, Math.sign(C) * Math.abs(C) ** 0.8 * z]; })), pale)); g.quiet(() => { g.pipe([[0.0, 1.76, 0.2], [0.3, 1.76, 0.2]], 0.045, dark, 8); g.pipe([[0.3, 1.76, 0.2], [0.4, 1.76, 0.2]], 0.02, BLACK, 6); g.box(0.46, 0.5, 1.92, 1.99, -0.01, 0.01, dark); });
  gunAt(g, 1.78, 0, (q) => { gunTube(q, [[0.6, 0.092], [0.66, 0.085], [3.62, 0.058], [3.64, 0.066], [3.7, 0.066]], 0.0375, top, 0, 16); q.box(3.7, 3.98, -0.06, 0.06, -0.075, 0.075, pale); q.solid([[[3.7, 0.055, -0.07], [3.7, 0.055, 0.07], [3.92, 0.065, 0.16], [4.0, 0.065, 0.1], [4.0, 0.065, -0.1], [3.92, 0.065, -0.16]], [[3.7, -0.055, -0.07], [3.7, -0.055, 0.07], [3.92, -0.065, 0.16], [4.0, -0.065, 0.1], [4.0, -0.065, -0.1], [3.92, -0.065, -0.16]], ...[1, -1].map((k) => [[3.7, 0.055, 0.07 * k], [3.92, 0.065, 0.16 * k], [3.92, -0.065, 0.16 * k], [3.7, -0.055, 0.07 * k]]), ...[1, -1].map((k) => [[4.0, 0.065, 0.1 * k], [3.92, 0.065, 0.16 * k], [3.92, -0.065, 0.16 * k], [4.0, -0.065, 0.1 * k]]), [[4.0, 0.065, -0.1], [4.0, 0.065, 0.1], [4.0, -0.065, 0.1], [4.0, -0.065, -0.1]]], pale); q.quiet(() => { q.lathe([[4.001, 0.038], [4.006, 0.038]], 0, 0, BLACK, 10); two((k) => q.box(3.76, 3.9, -0.035, 0.035, 0.115 * k - 0.025, 0.115 * k + 0.03, BLACK)); }); });
  const track = { z: 1.04, w: 0.35, front: [2.05, 0.72, 0.25], back: [-1.98, 0.55, 0.25], drive: 'front', pitch: 0.12, style: 'steel', horns: [0], sag: 0.01, rest: [[1.12, 0.84, 0.1], [0.22, 0.81, 0.1]], rollers: [[1.12, 0.84, 0.1], [0.22, 0.81, 0.1]], sprocket: { teeth: 15, holes: 10, holeR: 0.1, dish: 0.2 }, idler: { tyre: 0.02, holes: 6, holeR: 0.05, bolts: 6 } };
  const wheels = { x: [1.47, 0.78, 0.1, -0.59, -1.27], y: 0.365, r: 0.28, w: 0.2, tyre: 0.05, hub: 0.055, dish: 0.5, bolts: 0, n: 18 };
  const F = [at(1.6, [[0.12, 0.12], [-0.02, 0.42], [-0.32, 0.67], [-1.94, 0.58]]), at(2.02, [[-0.34, 0.14], [-0.4, 0.4], [-0.52, 0.6], [-1.94, 0.54]])];
  return { hull: h, turret: t, gun: g, rock: u, ring: [-0.5, 1.26, 0], trunnion: [-0.36, 1.78, 0], muzzle: 4.0, roof: 2.26, track, wheels, wheel: WHEEL(base),
    armor: { hull: [zones(slabRings(side, -0.84, 0.84), 'hull'), ...trackZones(track, wheels)], turret: [zones(whole(F), 'turret'), zones(whole([at(1.28, lo), hi]), 'turret', { nose: 0.5 }), zones(slabRings([[0.62, 1.65], [0.62, 1.91], [-0.2, 1.95], [-0.2, 1.61]], -0.15, 0.15), 'turret', { all: 'front' })] } };
}

/* ------------------------------------------------------------------ Bat-Chatillon 25 t, the second prototype */

export function char25() {
  const [base, deck, top, pale, dark] = ['#6b6d43', '#74774b', '#828559', '#92956a', '#4e5030'], h = new Mesher(), t = new Mesher(), g = new Mesher(), u = new Mesher();
  const side = [[2.5, 0.92], [0.98, 1.5], [-1.7, 1.46], [-2.62, 1.12], [-2.66, 0.84], [-2.3, 0.4], [2.02, 0.4], [2.42, 0.7]];
  h.slab(side, -0.98, 0.98, base, base);
  // the flanks are lockers of thin steel over the whole length of the tracks, bowed at both ends
  const X = [[2.36, 1.16, 1.0], [1.46, 1.46, 1.02], [-1.72, 1.46, 1.02], [-2.44, 1.3, 1.0], [-2.72, 1.12, 0.96]], lock = X.map(([x, y, b]) => cut(x, [[0, y], [1.42, y], [1.56, y - 0.1], [1.57, b], [0, b]])); h.body(lock, base);
  const G = (x) => 1.5 - (x - 0.98) * 0.3816;
  two((k) => {
    guard(h, k, 0.98, 1.57, [[2.82, 0.88], [2.66, 1.06], [2.36, 1.16]], base, 0.05); guard(h, k, 0.98, 1.57, [[-2.72, 1.12], [-2.9, 0.98], [-3.0, 0.78]], base, 0.05);
    h.quiet(() => { for (const x of [1.4, 0.55, -0.3, -1.12]) { h.box(x - 0.01, x + 0.01, 1.03, 1.37, 1.57 * k - 0.006, 1.57 * k + 0.008, dark); } }); bolts(h, Array.from({ length: 9 }, (_, i) => [1.2 - i * 0.36, 1.42, 1.5 * k]), 0.014, dark);
    lamp(h, 2.2, 1.24, 0.76 * k, dark, 0.09); h.box(2.06, 2.14, 1.06, 1.18, 0.76 * k - 0.03, 0.76 * k + 0.03, dark); h.quiet(() => { h.pipe([[2.3, 1.02, 0.7 * k], [2.36, 1.24, 0.72 * k], [2.36, 1.24, 0.82 * k], [2.3, 1.02, 0.84 * k]], 0.012, dark, 4); });
    rail(h, [1.62, G(1.62), 0.44 * k], [1.4, G(1.4), 0.44 * k], [0.02, 0.07, 0], dark, 0.014); hook(h, 2.44, 0.8, 0.72 * k, STEEL, 1.4); hook(h, -2.66, 0.9, 0.62 * k, STEEL, 1.3); arms(h, k, [1.78, 1.08, 0.4, -0.29, -0.98, -1.66], 0.34, 0.94, dark, 0.3);
    grille(h, -2.36, -1.8, 0.16 * k, 0.8 * k, 1.34, deck, {}); h.quiet(() => { h.box(-2.68, -2.62, 0.98, 1.1, 0.84 * k - 0.07, 0.84 * k + 0.07, dark); });
  });
  // two plates bolted across the bow, the driver's lid high on the left of it
  plate(h, [[2.38, G(2.38), 0.86], [1.18, G(1.18), 0.86], [1.18, G(1.18), -0.86], [2.38, G(2.38), -0.86]], [0.008, 0.022, 0], deck); bolts(h, [-0.8, -0.5, -0.2, 0.2, 0.5, 0.8].flatMap((z) => [[2.33, G(2.33) + 0.025, z], [1.23, G(1.23) + 0.025, z]]), 0.016, dark); { const P = (x, z, o) => [x + o * 0.35, G(x) + o * 0.93, z], a = [[1.02, -0.12], [1.36, -0.12], [1.42, -0.26], [1.42, -0.5], [1.36, -0.64], [1.02, -0.64]]; h.solid([a.map(([x, z]) => P(x, z, 0.02)), a.map(([x, z]) => P(x, z, 0.07)), ...a.map((p, i) => { const q = a[(i + 1) % a.length]; return [P(...p, 0.02), P(...q, 0.02), P(...q, 0.07), P(...p, 0.07)]; })], base); } for (const [z, q] of [[-0.62, -0.4], [-0.38, 0], [-0.14, 0.4]]) { scope(h, 0.96, 1.49, z, dark, { w: 0.18, h: 0.07, turn: q }); }
  h.box(-1.74, -1.06, 1.45, 1.49, -0.66, 0.66, deck); h.quiet(() => { for (let i = 0; i < 9; i++) { const x = -1.7 + i * 0.075; h.box(x, x + 0.02, 1.49, 1.5, -0.6, 0.6, dark); } h.box(-2.7, -2.6, 0.7, 1.1, -0.05, 0.05, STEEL); h.box(-2.74, -2.62, 0.84, 0.9, -0.1, 0.1, STEEL); });
  // turret: a shallow cup nearly as wide as the deck, its rim low at the gun and up to the roof at the sides, the gun's flat half sunk in it
  t.drum(-0.2, 0, 1.12, 1.44, 1.51, dark, 28);
  const lo = [[0.84, 0.0], [0.77, 0.46], [0.54, 0.86], [0.1, 1.15], [-0.5, 1.2], [-1.0, 0.94], [-1.16, 0.46]], hi = [[0.6, 1.72, 0.0], [0.54, 1.76, 0.42], [0.33, 1.9, 0.77], [-0.06, 2.03, 1.01], [-0.52, 2.0, 1.05], [-0.96, 1.72, 0.85], [-1.12, 1.64, 0.44]]; t.soft(38, () => t.body([at(1.5, lo), hi], base));
  two((k) => { t.soft(40, () => t.pipe([[-0.3, 1.88, 0.98 * k], [-0.3, 1.88, 1.13 * k]], 0.09, deck, 12)); smokes(t, [[-0.72, 1.72, 1.1 * k, 0.3 * k, 0.9], [-0.84, 1.92, 1.03 * k, 0.3 * k, 0.9]], dark, 0.05, 0.28); });
  const ulo = [[0.46, 1.84, 0.24], [0.3, 1.86, 0.62], [-0.02, 1.88, 0.9], [-0.86, 1.72, 0.96], [-1.74, 1.78, 0.84], [-1.78, 1.78, 0.42]], uhi = [[0.06, 2.14, 0.24], [0.0, 2.15, 0.58], [-0.18, 2.155, 0.8], [-0.88, 2.15, 0.88], [-1.74, 2.13, 0.79], [-1.78, 2.13, 0.42]]; u.soft(34, () => u.body([ulo, uhi], deck)); u.body([[[0.1, 1.72, 0.4], [-0.5, 1.68, 0.76], [-0.92, 1.72, 0.76]], [[0.1, 1.9, 0.52], [-0.5, 1.9, 0.86], [-0.92, 1.9, 0.86]]], dark);
  u.soft(35, () => u.skin([[0.46, 2.13], [0.39, 2.21], [0.32, 2.25], [0.3, 2.27]].map(([r, y]) => Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * 6.2832; return [-0.42 + Math.cos(a) * r, y, -0.46 + Math.sin(a) * r]; })), deck)); blocks(u, -0.42, 2.23, -0.46, 0.34, 8, dark, { from: 0.1, h: 0.08, w: 0.18 }); hatch(u, -0.42, 2.27, -0.46, 0.2, deck, { turn: 3 }); hatch(u, -0.46, 2.145, 0.44, 0.24, deck, { turn: 2.6 }); mg(u, 'mag', -0.3, 2.36, 0.5, { post: 0.18 }); scope(u, 0.0, 2.13, 0.42, dark, { w: 0.18, h: 0.1 });
  hatch(u, -1.34, 2.14, 0, 0.22, deck, { h: 0.03 }); u.quiet(() => { u.pipe([[-1.0, 2.21, 0.8], [-1.7, 2.21, 0.72], [-1.74, 2.21, -0.72], [-1.0, 2.21, -0.8]], 0.014, dark, 5); for (const [x, z] of [[-1.0, 0.8], [-1.7, 0.72], [-1.7, -0.72], [-1.0, -0.8]]) { u.pipe([[x, 2.12, z], [x, 2.21, z]], 0.012, dark, 4); } u.box(-1.84, -1.78, 1.86, 2.06, -0.4, 0.4, dark); }); two((k) => { aerial(u, -1.5, 2.13, 0.66 * k, 0.9); roundel(u, [-1.32, 1.96, 0.878 * k], [-0.11, 0.19, k], 0.13, ['#b8322a', '#f1ecdc', '#2d4d8a']); });
  g.soft(45, () => g.skin([[0.1, 0.34, 1.75, 2.13], [0.46, 0.27, 1.77, 2.11], [0.8, 0.17, 1.79, 2.05], [0.86, 0.14, 1.8, 2.03]].map(([x, z, a, b]) => Array.from({ length: 16 }, (_, i) => { const w = (i / 16) * 6.2832; return [x, (a + b) / 2 + Math.sin(w) * (b - a) / 2, Math.cos(w) * z]; })), pale)); g.quiet(() => { g.pipe([[0.36, 1.93, 0.28], [0.52, 1.93, 0.28]], 0.03, BLACK, 8); g.box(0.66, 0.7, 2.05, 2.14, -0.012, 0.012, dark); });
  gunAt(g, 1.915, 0, (q) => { gunTube(q, [[0.84, 0.11], [0.9, 0.1], [3.5, 0.072], [3.52, 0.086], [3.6, 0.086]], 0.045, top, 0, 16); q.box(3.6, 4.02, -0.09, 0.09, -0.13, 0.13, pale); q.quiet(() => { q.lathe([[4.021, 0.046], [4.026, 0.046]], 0, 0, BLACK, 10); two((k) => q.box(3.7, 3.9, -0.05, 0.05, 0.131 * k - 0.004, 0.131 * k + 0.004, BLACK)); }); });
  const track = { z: 1.24, w: 0.45, front: [2.38, 0.7, 0.3], back: [-2.42, 0.62, 0.3], drive: 'front', pitch: 0.13, style: 'pad', horns: [0], sag: 0.012, rest: [[1.44, 0.84, 0.1], [0.0, 0.84, 0.1], [-1.34, 0.84, 0.1]], rollers: [[1.44, 0.84, 0.1], [0.0, 0.84, 0.1], [-1.34, 0.84, 0.1]], sprocket: { teeth: 17, holes: 8, holeR: 0.1 }, idler: { tyre: 0.02, spokes: 8, holes: 0, bolts: 6 } };
  const wheels = { x: [1.78, 1.08, 0.4, -0.29, -0.98, -1.66], y: 0.345, r: 0.29, w: 0.36, tyre: 0.05, hub: 0.07, dish: 0.5, bolts: 6, boltR: 0.12, n: 18 };
  const F = [at(1.86, [[0.42, 0.24], [0.28, 0.62], [-0.04, 0.9], [-0.86, 0.93], [-1.74, 0.82]]), at(2.15, [[0.06, 0.24], [0.0, 0.58], [-0.18, 0.8], [-0.88, 0.88], [-1.74, 0.79]])];
  return { hull: h, turret: t, gun: g, rock: u, ring: [-0.2, 1.48, 0], trunnion: [-0.3, 1.915, 0], muzzle: 4.02, roof: 2.28, track, wheels, wheel: WHEEL(base), camo: ['#8d8055', '#4b3f2c'],
    armor: { hull: [zones(slabRings(side, -0.98, 0.98), 'hull'), zones(whole(lock), 'hull'), ...trackZones(track, wheels)], turret: [zones(whole(F), 'turret'), zones(whole([at(1.5, lo), hi]), 'turret', { nose: 0.5 }), zones(slabRings([[0.86, 1.8], [0.86, 2.03], [0.06, 2.13], [0.06, 1.76]], -0.2, 0.2), 'turret', { all: 'front' })] } };
}
