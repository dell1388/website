/*
 * THE GERMANS OF THE WAR
 * ======================
 * Every measure is read off a scale drawing (side, top, front), in metres: x from the hull's middle
 * forward, y from the ground up, z from the middle to the right. Turrets and guns are written down
 * where they stand on the tank; tanks.js moves them onto their pivots.
 */
import { Mesher, shade } from './mesh.js';
import { BLACK, STEEL, WOOD, RUBBER, two, at, cut, patch, hatch, lid, scope, blocks, grille, fan, lamp, hook, bolts, rail, tool, chest, spares, aerial, mg, gunTube, baffles, balken, plate, skirts, zones, whole, slabRings, trackZones } from './parts.js';

const [base, deck, top, pale, dark] = ['#b59b63', '#bda46c', '#c6ae78', '#d0bb8a', '#7d6a42'];
const CAMO = ['#5f6b40', '#74492f'], WHEEL = ['#a08a58', '#35322b'], RUST = '#54443a', LIGHT = 0.02;

/** The round cupola with its ring of vision blocks, and the rail for a machine gun. */
function cupola(t, x, y, z, r, h, { n = 7, ring = true, from = 0.45 } = {}) {
  t.soft(35, () => t.skin([[r, 0], [r, h * 0.35], [r * 0.93, h * 0.72], [r * 0.8, h]].map(([q, v]) => Array.from({ length: 20 }, (_, i) => [x + Math.cos((i / 20) * 6.2832) * q, y + v, z + Math.sin((i / 20) * 6.2832) * q])), base));
  blocks(t, x, y + h * 0.4, z, r * 0.94, n, deck, { from, h: h * 0.42, w: r * 0.42 }); hatch(t, x, y + h, z, r * 0.6, deck, { h: 0.03, turn: 2.4 });
  if (ring) { t.quiet(() => { const R = r * 1.02; for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832, b = ((i + 1) / 24) * 6.2832; t.pipe([[x + Math.cos(a) * R, y + h + 0.045, z + Math.sin(a) * R], [x + Math.cos(b) * R, y + h + 0.045, z + Math.sin(b) * R]], 0.016, dark, 4); } }); }
}
const cable = (m, pts, c = STEEL) => { m.pipe(pts, 0.018, c, 5); for (const e of [0, pts.length - 1]) { const [x, y, z] = pts[e]; m.quiet(() => m.box(x - 0.07, x + 0.07, y - 0.025, y + 0.025, z - 0.045, z + 0.045, shade(c, 0.8))); } };
/** Exhaust pipes that curl up behind. */
const flue = (h, x, y, z, up, back) => { h.lathe([[x + 0.02, 0.1], [x - 0.02, 0.12]], y, z, dark, 10); h.pipe([[x, y, z], [x - back * 0.5, y + up * 0.15, z], [x - back * 0.85, y + up * 0.45, z], [x - back, y + up * 0.85, z], [x - back * 1.35, y + up, z]], [0.1, 0.1, 0.085, 0.075, 0.07], RUST, 8); };

/* ------------------------------------------------------------------ Tiger II, with Henschel's turret */

export function tiger2() {
  const h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[3.56, 1.06], [2.55, 1.9], [-3.24, 1.9], [-3.0, 0.98], [-2.95, 0.5], [2.95, 0.5]];
  h.slab(side, -0.96, 0.96, base, base);
  const up = [at(1.34, [[3.23, 1.5], [-3.1, 1.5]]), at(1.9, [[2.55, 1.22], [-3.24, 1.22]])];
  h.body(up, base);
  // the plates' tongues on the nose, the machine gun's ball, the driver's hood
  h.box(3.0, 3.58, 1.0, 1.05, -0.96, 0.96, dark, { at: [0, 0, 0] });
  h.soft(60, () => { for (const [r, d] of [[0.2, 0.02], [0.13, 0.1]]) { h.pipe([[2.78, 1.62, 0.55], [2.78 + d * 0.66 + 0.02, 1.62 + d * 0.75 + 0.02, 0.55]], r, deck, 14); } }); h.pipe([[2.82, 1.68, 0.55], [3.22, 1.68, 0.55]], 0.024, BLACK, 6);
  lamp(h, 2.86, 1.86, 0, dark, 0.085); h.box(2.72, 2.8, 1.72, 1.8, -0.02, 0.02, dark);
  two((k) => {
    // mudguards: a curve at the nose, a sloped shelf, sheets hanging from it
    const F = [[3.78, 1.06], [3.62, 1.28], [3.4, 1.45], [3.1, 1.53]]; h.soft(45, () => { for (let i = 0; i < 3; i++) { const [a, b] = F[i], [c, d] = F[i + 1]; plate(h, [[a, b, 0.98 * k], [c, d, 0.98 * k], [c, d - 0.02, 1.5 * k], [c, d - 0.14, 1.86 * k], [a, b - (i ? 0.12 : 0.03), 1.86 * k]], [0, -0.025, 0], base); } });
    for (const [a, b, ya, yb] of [[3.1, 1.86, 1.52, 1.45], [1.84, 0.64, 1.45, 1.39], [0.62, -0.6, 1.39, 1.33], [-0.62, -1.84, 1.33, 1.27], [-1.86, -3.06, 1.27, 1.21]]) {
      plate(h, [[a, ya, 1.46 * k], [b, yb, 1.46 * k], [b, yb - 0.1, 1.86 * k], [a, ya - 0.1, 1.86 * k]], [0, -0.02, 0], deck);
      plate(h, [[a, ya - 0.1, 1.86 * k], [b, yb - 0.1, 1.86 * k], [b, 1.0, 1.875 * k], [a, a > 3 ? 1.12 : 1.0, 1.875 * k]], [0, 0, -0.012 * k], base);
      h.box(b - 0.02, b + 0.03, yb - 0.09, yb + 0.03, k > 0 ? 1.44 : -1.87, k > 0 ? 1.87 : -1.44, dark);
    }
    h.box(-3.32, -3.0, 1.02, 1.22, k > 0 ? 1.0 : -1.78, k > 0 ? 1.78 : -1.0, base);
    // on the shoulders: a cable in a loop, tools
    const W = (y) => 1.5 - (y - 1.34) * 0.5; cable(h, [[2.25, 1.78, W(1.78) * k + LIGHT * k], [1.2, 1.7, W(1.68) * k], [-0.4, 1.68, W(1.66) * k], [-2.1, 1.72, W(1.7) * k], [-2.9, 1.8, W(1.8) * k], [-3.06, 1.66, W(1.64) * k], [-2.86, 1.5, W(1.48) * k], [-1.6, 1.5, W(1.48) * k]]);
    h.quiet(() => { h.pipe([[1.9, 1.56, W(1.54) * k], [0.2, 1.52, W(1.5) * k]], 0.02, WOOD, 5); h.pipe([[-0.2, 1.58, W(1.56) * k], [-1.8, 1.56, W(1.54) * k]], 0.024, WOOD, 5); });
    h.box(2.2, 2.42, 1.68, 1.86, 1.28 * k - 0.05, 1.28 * k + 0.05, dark);
    // hatches over driver and radioman, their periscopes
    lid(h, [[2.28, 0.3 * k], [2.3, 0.72 * k], [2.2, 0.84 * k], [1.86, 0.62 * k], [1.86, 0.3 * k]], 1.9, 0.045, deck); scope(h, 2.42, 1.9, 0.52 * k, deck, { w: 0.24 }); h.box(1.98, 2.12, 1.94, 1.965, 0.5 * k - 0.05, 0.5 * k + 0.05, BLACK);
    fan(h, -2.18, 0.84 * k, 0.32, 1.9, deck); grille(h, -3.02, -2.68, 0.55 * k, 1.16 * k, 1.9, deck, { along: true }); grille(h, -1.82, -1.52, 0.55 * k, 1.16 * k, 1.9, deck, { along: true });
    flue(h, -3.16, 1.42, 0.34 * k, 0.62, 0.34); h.box(-3.3, -3.12, 1.02, 1.45, 0.34 * k - 0.16, 0.34 * k + 0.16, dark); chest(h, -3.38, -3.14, 1.3, 1.62, 1.0 * k - 0.16, 1.0 * k + 0.16, base);
    hook(h, 3.38, 0.98, 0.9 * k, STEEL, 1.3); hook(h, -3.1, 0.8, 0.7 * k, STEEL, 1.2);
  });
  lid(h, [[-2.0, 0.42], [-2.0, -0.42], [-2.46, -0.34], [-2.46, 0.34]], 1.9, 0.05, deck); fan(h, -2.24, 0, 0.2, 1.95, top, { spokes: 4 }); for (const z of [-0.3, 0.3]) { h.drum(-2.84, z, 0.15, 1.88, 1.96, deck, 14); } h.drum(-2.66, 0, 0.14, 1.88, 1.93, deck, 12);
  bolts(h, [[-3.12, 1.92, 0.5], [-3.12, 1.92, -0.5], [-1.95, 1.92, 0.36], [-1.95, 1.92, -0.36]]); aerial(h, -1.72, 1.9, 1.05);
  // turret
  const lo = [[1.62, 0.42], [1.52, 0.72], [-0.08, 1.2], [-0.5, 1.2], [-1.98, 0.84]], hi = [[1.5, 0.36], [1.42, 0.5], [0.12, 0.9], [-0.5, 0.92], [-1.78, 0.6]];
  const T = [at(2.0, lo), hi.map(([x, z], i) => [x, [2.66, 2.68, 2.9, 2.9, 2.78][i], z])]; t.body(T, base);
  t.drum(-0.12, 0, 1.0, 1.9, 2.02, dark, 20);
  cupola(t, -0.06, 2.88, -0.42, 0.42, 0.18, {}); lid(t, [[-0.02, 0.24], [-0.02, 0.66], [-0.46, 0.66], [-0.46, 0.24]], 2.9, 0.045, deck); t.drum(0.1, 0.16, 0.17, 2.86, 2.93, dark, 14); t.drum(0.3, 0.6, 0.12, 2.82, 2.94, deck, 10); scope(t, 0.75, 2.79, 0.46, deck, { w: 0.2 }); t.drum(-0.76, 0, 0.13, 2.86, 2.95, deck, 10);
  t.solid([[[-1.96, 2.1, -0.32], [-1.96, 2.1, 0.32], [-1.8, 2.66, 0.3], [-1.8, 2.66, -0.3]], [[-2.05, 2.12, -0.32], [-2.05, 2.12, 0.32], [-1.89, 2.68, 0.3], [-1.89, 2.68, -0.3]]].concat([[[-1.96, 2.1, -0.32], [-2.05, 2.12, -0.32], [-1.89, 2.68, -0.3], [-1.8, 2.66, -0.3]], [[-1.96, 2.1, 0.32], [-2.05, 2.12, 0.32], [-1.89, 2.68, 0.3], [-1.8, 2.66, 0.3]], [[-1.8, 2.66, -0.3], [-1.8, 2.66, 0.3], [-1.89, 2.68, 0.3], [-1.89, 2.68, -0.3]], [[-1.96, 2.1, -0.32], [-1.96, 2.1, 0.32], [-2.05, 2.12, 0.32], [-2.05, 2.12, -0.32]]]), deck);
  two((k) => {
    for (const [y, l] of [[2.06, 0], [2.4, 0.13]]) { spares(t, 0.72, 5, y, 0.28, 0.96 - l, k, { w: 0.15, lean: 0.38, turn: -0.29 }); spares(t, -1.74, 5, y, 0.28, 0.91 - l, k, { w: 0.15, lean: 0.38, turn: 0.24 }); }
    balken(t, [-0.28, 2.4, 1.075 * k], [0, 0.42, k]); for (const x of [1.15, -1.55]) { t.quiet(() => t.drum(x, 0.38 * k, 0.04, x > 0 ? 2.7 : 2.78, x > 0 ? 2.82 : 2.9, dark, 8)); }
  });
  // the pig's head and the long 88
  g.lathe([[1.5, 0.36], [1.62, 0.37], [1.7, 0.35], [1.74, 0.31]], 2.31, 0, deck, 20); g.lathe([[1.7, 0.3], [1.95, 0.26], [2.2, 0.205], [2.42, 0.18], [2.46, 0.165]], 2.31, 0, pale, 20);
  gunAt(g, 2.31, 0, (q) => { gunTube(q, [[2.42, 0.125], [3.42, 0.115], [3.46, 0.085], [6.12, 0.068]], 0.04, top); baffles(q, 6.1, 0.5, 0.115, pale, 0.05); });
  const track = { z: 1.38, w: 0.8, front: [3.08, 0.84, 0.39], back: [-2.52, 0.7, 0.36], drive: 'front', pitch: 0.15, style: 'german', horns: [-0.2, 0.2], sag: 0.004, rest: [[2.41, 0.56, 0.4], [1.38, 0.56, 0.4], [0.35, 0.56, 0.4], [-0.68, 0.56, 0.4], [-1.71, 0.56, 0.4]], sprocket: { teeth: 18, holes: 9 } };
  const wheels = { x: [2.41, 1.895, 1.38, 0.865, 0.35, -0.165, -0.68, -1.195, -1.71], y: 0.49, r: 0.4, w: 0.12, tyre: 0.015, hub: 0.12, dish: 0.3, bolts: 12, boltR: 0.3, lay: [[0.3, -0.06], [0.12, -0.24]] };
  return { hull: h, turret: t, gun: g, ring: [-0.12, 1.93, 0], trunnion: [1.45, 2.31, 0], muzzle: 6.6, sight: [1.5, 2.5, -0.34], roof: 2.9, track, wheels, wheel: WHEEL, camo: CAMO,
    armor: { hull: [zones(slabRings(side, -0.96, 0.96), 'hull', 50), zones(whole(up), 'hull', 50), ...trackZones(track, wheels, 50)], turret: [zones(whole(T), 'turret'), zones(whole([cut(1.5, [[0, 1.95], [0.36, 2.05], [0.36, 2.56], [0, 2.68]]), cut(2.2, [[0, 2.1], [0.2, 2.15], [0.2, 2.46], [0, 2.52]])]), 'turret', 0, { all: 'front' })] } };
}

/** A machine gun in a ball on a plate that leans back by `lean` rad. */
const ball = (h, x, y, z, lean, r = 0.17) => { const n = [Math.cos(lean), Math.sin(lean)]; h.soft(60, () => h.pipe([[x - n[0] * 0.03, y - n[1] * 0.03, z], [x + n[0] * 0.05, y + n[1] * 0.05, z], [x + n[0] * 0.1, y + n[1] * 0.1, z]], [r, r, r * 0.66], deck, 16)); h.pipe([[x + n[0] * 0.05, y + n[1] * 0.05, z], [x + 0.42, y + n[1] * 0.08, z]], 0.026, BLACK, 6); };

/* ------------------------------------------------------------------ Tiger I, late */

export function tiger1() {
  const h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[2.36, 1.42], [3.04, 1.27], [3.1, 1.02], [2.74, 0.47], [-2.46, 0.47], [-2.62, 1.0], [-2.72, 1.42]];
  h.slab(side, -0.94, 0.94, base, base);
  const up = [at(1.18, [[2.4, 1.56], [-2.64, 1.56]]), at(1.85, [[2.24, 1.56], [-2.74, 1.56]])]; h.body(up, base);
  h.box(-2.72, 2.2, 1.845, 1.862, -1.5, 1.5, deck);
  ball(h, 2.3, 1.58, 0.56, 0.2); h.box(2.26, 2.42, 1.44, 1.66, -0.8, -0.24, deck); h.quiet(() => h.box(2.415, 2.428, 1.52, 1.59, -0.72, -0.32, BLACK)); lamp(h, 2.36, 1.93, 0, dark, 0.08); h.box(2.2, 2.32, 1.82, 1.87, -0.03, 0.03, dark);
  two((k) => {
    // front mudguards and their flaps, the strips along the sides
    plate(h, [[2.34, 1.4, 0.95 * k], [3.06, 1.29, 0.95 * k], [3.06, 1.29, 1.79 * k], [2.34, 1.4, 1.79 * k]], [0, -0.022, 0], base); plate(h, [[3.06, 1.29, 0.95 * k], [3.17, 0.94, 0.95 * k], [3.17, 0.94, 1.79 * k], [3.06, 1.29, 1.79 * k]], [-0.022, 0, 0], base); h.box(2.72, 2.8, 1.32, 1.4, 1.4 * k - 0.06, 1.4 * k + 0.06, dark);
    for (const [p, q] of [[2.34, 1.14], [1.12, -0.1], [-0.12, -1.38], [-1.4, -2.7]]) { const y = (x) => 1.3 + (x + 2.7) * 0.03; plate(h, [[p, y(p) + 0.08, 1.55 * k], [q, y(q) + 0.08, 1.55 * k], [q, y(q), 1.8 * k], [p, y(p), 1.8 * k]], [0, -0.016, 0], deck); plate(h, [[p, y(p), 1.79 * k], [q, y(q), 1.79 * k], [q, y(q) - 0.18, 1.8 * k], [p, y(p) - 0.12, 1.8 * k]], [0, 0, 0.012 * k], base); h.box(q - 0.02, q + 0.02, y(q) - 0.16, y(q) + 0.02, 1.8 * k - 0.02, 1.8 * k + 0.02, dark); }
    plate(h, [[-2.7, 1.3, 1.08 * k], [-3.02, 0.98, 1.08 * k], [-3.02, 0.98, 1.79 * k], [-2.7, 1.3, 1.79 * k]], [0, -0.022, 0], base);
    // the sides run on past the nose and carry the shackles
    plate(h, [[3.16, 1.05, 0.94 * k], [3.0, 0.42, 0.94 * k], [2.6, 0.42, 0.94 * k], [2.6, 1.1, 0.94 * k]], [0, 0, 0.1 * k], base); hook(h, 2.98, 0.82, 0.99 * k, STEEL, 1.2); hook(h, -2.62, 0.8, 0.99 * k, STEEL, 1.2);
    hatch(h, 1.72, 1.86, 0.84 * k, 0.27, top, { turn: 1.57 * k }); scope(h, 1.86, 1.93, 0.84 * k, deck, { w: 0.14, h: 0.07 });
    grille(h, -1.72, -1.06, 0.58 * k, 1.46 * k, 1.86, deck); grille(h, -2.66, -2.3, 0.58 * k, 1.46 * k, 1.86, deck); h.drum(-1.98, 0.98 * k, 0.24, 1.85, 1.9, deck, 14); h.drum(-1.98, 0.98 * k, 0.1, 1.9, 1.94, dark, 10);
    // the exhausts, upright in their shields
    h.pipe([[-2.98, 1.2, 0.37 * k], [-3.04, 1.62, 0.37 * k], [-3.05, 2.04, 0.37 * k]], [0.13, 0.13, 0.11], RUST, 10);
    h.soft(40, () => { const S = Array.from({ length: 8 }, (_, i) => { const w = 1.5708 + (i / 7) * 3.1416; return [Math.cos(w) * 0.23, Math.sin(w) * 0.23]; }); for (let i = 0; i < 7; i++) { const [p, q] = [S[i], S[i + 1]], P = ([u, v], y, x) => [x + u * 0.85, y, 0.37 * k + v]; h.quad(P(p, 0.98, -2.9), P(q, 0.98, -2.9), P(q, 1.98, -3.02), P(p, 1.98, -3.02), [p[0] + q[0], 0, p[1] + q[1]], base); h.quad(P(p, 0.98, -2.89), P(q, 0.98, -2.89), P(q, 1.98, -3.01), P(p, 1.98, -3.01), [-p[0] - q[0], 0, -p[1] - q[1]], dark); } }); h.box(-2.9, -2.68, 0.98, 1.24, 0.37 * k - 0.19, 0.37 * k + 0.19, dark);
    // the cable along the deck's edge, the blocks, the tools
    cable(h, [[1.55, 1.89, 1.42 * k], [0.72, 1.9, 1.38 * k], [-0.36, 1.9, 1.36 * k], [-0.96, 1.9, 1.18 * k], [-1.45, 1.94, 0.74 * k], [-1.92, 1.94, 0.6 * k], [-2.26, 1.94, 0.86 * k], [-2.24, 1.94, 1.26 * k], [-1.85, 1.94, 1.44 * k]]); h.box(-0.35, 0.65, 1.86, 1.93, 1.36 * k - 0.09, 1.36 * k + 0.09, dark); h.box(0.62, 0.66, 1.86, 1.96, 1.36 * k - 0.13, 1.36 * k + 0.13, STEEL); h.box(-0.36, -0.32, 1.86, 1.96, 1.36 * k - 0.13, 1.36 * k + 0.13, STEEL);
    h.quiet(() => { for (const [p, q, y] of [[2.0, -0.4, 1.73], [0.35, -2.5, 1.62]]) { h.pipe([[p, y, 1.575 * k], [q, y, 1.575 * k]], 0.02, k > 0 ? WOOD : STEEL, 5); for (const x of [p - 0.3, q + 0.3]) { h.box(x - 0.03, x + 0.03, y - 0.04, y + 0.04, 1.575 * k - 0.03, 1.575 * k + 0.03, dark); } } });
  });
  tool(h, 'shovel', 1.7, 1.865, 1.28, 0.9); h.box(-2.72, -2.3, 1.86, 1.89, -0.5, 0.5, top); h.drum(-1.86, 0, 0.26, 1.86, 1.91, deck, 16); h.drum(-1.86, 0, 0.06, 1.91, 1.95, dark, 8); h.drum(-2.52, -0.22, 0.17, 1.88, 1.95, deck, 12); h.box(-1.6, -1.05, 1.86, 1.89, -0.5, 0.5, top); h.box(-2.8, -2.7, 1.2, 1.5, -0.1, 0.1, dark); aerial(h, -0.88, 1.86, 1.42);
  // turret: one long plate bent round to a horseshoe, flat across the front
  const shoe = [[1.22, 0.8], [0.72, 0.99], [0.3, 1.08], [-0.05, 1.11], [-0.4, 1.05], [-0.7, 0.88], [-0.92, 0.6], [-1.03, 0.28], [-1.04, 0]], roofAt = (x) => (x > 0.35 ? 2.62 - (x - 0.35) * 0.09 : 2.62);
  const T = [at(1.94, shoe), shoe.map(([x, z]) => [x, roofAt(x), z])];
  t.soft(35, () => t.body(T, base, { caps: [true, false] })); t.body([shoe.map(([x, z]) => [x, roofAt(x) - 0.01, z * 0.995]), shoe.map(([x, z]) => [x * 0.99, roofAt(x) + 0.012, z * 0.98])], deck);
  t.drum(0.05, 0, 0.98, 1.84, 1.96, dark, 20);
  cupola(t, -0.4, 2.62, -0.48, 0.43, 0.2, {}); lid(t, [[0.18, 0.4], [0.18, 0.92], [-0.3, 0.92], [-0.3, 0.4]], 2.63, 0.05, deck); t.box(-0.2, -0.05, 2.68, 2.71, 0.6, 0.72, BLACK); t.drum(0.14, 0.08, 0.17, 2.62, 2.7, dark, 14); scope(t, 0.46, 2.61, 0.66, deck, { w: 0.24, h: 0.1 }); t.drum(-0.75, 0.5, 0.1, 2.62, 2.7, deck, 10); mg(t, 'mg34', 0.32, 3.0, -0.2, { tilt: 0.12, post: 0.24 });
  // the bin round its back
  { const o = [[-0.92, 0.72], [-1.36, 0.6], [-1.52, 0.28], [-1.53, 0]], i = [[-0.86, 0.66], [-0.97, 0.45], [-1.03, 0.2], [-1.03, 0]]; two((k) => { for (let j = 0; j < 3; j++) { t.solid([[...[o[j], o[j + 1], i[j + 1], i[j]].map(([x, z]) => [x, 1.97, z * k])], [...[o[j], o[j + 1], i[j + 1], i[j]].map(([x, z]) => [x, 2.58, z * k])], [[o[j][0], 1.97, o[j][1] * k], [o[j + 1][0], 1.97, o[j + 1][1] * k], [o[j + 1][0], 2.58, o[j + 1][1] * k], [o[j][0], 2.58, o[j][1] * k]], ...(j ? [] : [[[o[0][0], 1.97, o[0][1] * k], [i[0][0], 1.97, i[0][1] * k], [i[0][0], 2.58, i[0][1] * k], [o[0][0], 2.58, o[0][1] * k]]])], deck); } }); t.box(-1.56, -1.52, 2.44, 2.5, -0.05, 0.05, BLACK); }
  two((k) => {
    for (let i = 0; i < 4; i++) { const w = [0.32, 0.12, -0.08, -0.28][i]; spares(t, w - 0.09, 1, 2.1, 0.32, 1.1 - Math.abs(w + 0.02) * 0.1, k, { w: 0.18, turn: -0.1 + i * 0.05 }); }
    t.soft(40, () => t.pipe([[-0.62, 2.22, 0.92 * k], [-0.68, 2.22, 1.0 * k]], [0.17, 0.15], deck, 12)); t.quiet(() => t.pipe([[0.62, 2.28, 1.0 * k], [0.64, 2.28, 1.08 * k]], 0.1, dark, 10));
    balken(t, [0.86, 2.24, 0.945 * k], [0.36, 0, k], 0.72); for (const [x, z] of [[0.95, 0.88], [-0.55, 0.98]]) { t.quiet(() => t.drum(x, z * k, 0.045, 2.4, 2.56, dark, 8)); }
  });
  // mantlet: a slab as wide as the turret, a bulge, the gun in its steps
  t.box(1.1, 1.24, 1.97, 2.5, -0.8, 0.8, base); const M = [[1.24, 1.98], [1.34, 1.95], [1.44, 2.0], [1.46, 2.12], [1.46, 2.36], [1.44, 2.46], [1.34, 2.5], [1.24, 2.48]]; g.soft(30, () => g.slab(M, -0.78, 0.78, pale)); two((k) => g.quiet(() => { g.drum(1.3, 0.6 * k, 0.05, 2.48, 2.52, dark, 8); g.pipe([[1.44, 2.3, 0.44 * k], [1.475, 2.3, 0.44 * k]], 0.035, BLACK, 8); }));
  gunAt(g, 2.23, 0, (q) => { q.lathe([[1.42, 0.3], [1.56, 0.29], [1.6, 0.26], [1.66, 0.26], [1.68, 0.2]], 0, 0, deck, 20); gunTube(q, [[1.66, 0.165], [2.36, 0.165], [2.38, 0.12], [3.2, 0.115], [3.22, 0.085], [4.72, 0.068]], 0.04, top); baffles(q, 4.7, 0.58, 0.145, pale, 0.05); });
  const track = { z: 1.42, w: 0.72, front: [2.6, 0.79, 0.34], back: [-2.32, 0.58, 0.31], drive: 'front', pitch: 0.13, style: 'german', horns: [-0.18, 0.18], sag: 0.004, rest: [[1.92, 0.51, 0.4], [0.88, 0.51, 0.4], [-0.14, 0.51, 0.4], [-1.16, 0.51, 0.4], [-1.67, 0.51, 0.4]], sprocket: { teeth: 20, holes: 8, spokes: 8, bolts: 16 }, idler: { spokes: 8, holes: 8 } };
  const wheels = { x: [1.92, 1.4, 0.88, 0.37, -0.14, -0.65, -1.16, -1.67], y: 0.486, r: 0.4, w: 0.11, tyre: 0.015, hub: 0.12, dish: 0.35, bolts: 8, boltR: 0.2, holes: 8, holeR: 0.03, holeAt: 0.31, lay: [[0.02, -0.18], [0.24, -0.06]] };
  return { hull: h, turret: t, gun: g, ring: [0.05, 1.88, 0], trunnion: [1.24, 2.23, 0], muzzle: 5.28, sight: [1.3, 2.4, -0.44], roof: 2.63, track, wheels, wheel: WHEEL, camo: CAMO,
    armor: { hull: [zones(slabRings(side, -0.94, 0.94), 'hull'), zones(whole(up), 'hull'), ...trackZones(track, wheels, 0)], turret: [zones(whole(T), 'turret'), zones(slabRings(M, -0.78, 0.78), 'turret', 0, { all: 'front' })] } };
}

/* ------------------------------------------------------------------ Panther G, and the Jagdpanther on its hull */

/** What both have behind the fighting room, over the tracks and under the nose. `s` moves it forward. */
function pantherBack(h, s, y = 1.87) {
  h.box(-2.36 + s, -1.42 + s, y - 0.01, y + 0.035, -0.4, 0.34, deck); for (const z of [0.16, -0.16]) { h.drum(-1.98 + s, z, 0.15, y + 0.03, y + 0.13, deck, 14); }
  for (const z of [-0.32, 0.32]) { h.drum(-2.74 + s, z, 0.14, y - 0.01, y + 0.06, deck, 12); } h.drum(-2.5 + s, 0, 0.12, y - 0.01, y + 0.08, dark, 12);
  two((k) => {
    fan(h, -2.02 + s, 0.85 * k, 0.33, y, deck, { h: 0.1 }); grille(h, -2.82 + s, -2.56 + s, 0.56 * k, 1.2 * k, y, deck, { along: true }); grille(h, -1.5 + s, -1.24 + s, 0.56 * k, 1.2 * k, y, deck, { along: true });
    // the bins on the back plate lean with it
    h.solid([[[-3.0 + s, 1.85, 0.58 * k], [-3.0 + s, 1.85, 1.12 * k], [-2.78 + s, 1.42, 1.12 * k], [-2.78 + s, 1.42, 0.58 * k]], [[-3.26 + s, 1.74, 0.6 * k], [-3.26 + s, 1.74, 1.1 * k], [-3.04 + s, 1.34, 1.1 * k], [-3.04 + s, 1.34, 0.6 * k]], ...[[0, 1], [1, 2], [2, 3], [3, 0]].map(([i, j]) => { const A = [[-3.0 + s, 1.85, 0.58 * k], [-3.0 + s, 1.85, 1.12 * k], [-2.78 + s, 1.42, 1.12 * k], [-2.78 + s, 1.42, 0.58 * k]], B = [[-3.26 + s, 1.74, 0.6 * k], [-3.26 + s, 1.74, 1.1 * k], [-3.04 + s, 1.34, 1.1 * k], [-3.04 + s, 1.34, 0.6 * k]]; return [A[i], A[j], B[j], B[i]]; })], base);
    hook(h, -2.7 + s, 0.84, 0.78 * k, STEEL, 1);
  });
}
const PANTHER = (s) => {
  const x = [2.19, 1.64, 1.1, 0.55, 0.01, -0.54, -1.09, -1.64].map((v) => v + s), track = { z: 1.3, w: 0.66, front: [2.93 + s, 0.85, 0.35], back: [-2.25 + s, 0.8, 0.31], drive: 'front', pitch: 0.15, style: 'german', horns: [-0.14, 0.14], sag: 0.012, rest: [[x[0], 0.52, 0.43], [x[2], 0.52, 0.43], [x[4], 0.52, 0.43], [x[7], 0.52, 0.43]], sprocket: { teeth: 17, holes: 8, holeR: 0.13, bolts: 16 }, idler: { spokes: 7, spokeW: 0.05 } };
  return { track, wheels: { x, y: 0.516, r: 0.43, w: 0.1, tyre: 0.055, hub: 0.12, dish: 0.45, bolts: 16, boltR: 0.335, n: 20, lay: [[0.04, -0.19], [0.23, -0.02]] }, wheel: WHEEL, camo: CAMO };
};
/** Front mudguards: a curve down over the drive wheel. */
const nosing = (h, k, z0, z1, F) => h.soft(50, () => { for (let i = 0; i < F.length - 1; i++) { const [a, b] = F[i], [c, d] = F[i + 1]; plate(h, [[a, b, z0 * k], [c, d, z0 * k], [c, d, z1 * k], [a, b, z1 * k]], [0, -0.022, 0], base); } plate(h, [...F.map(([x, y]) => [x, y, z0 * k]), [F[F.length - 1][0], F[0][1], z0 * k]], [0, 0, 0.02 * k], base); });
/** Links hung along the slope over the tracks. */
const hung = (h, k, x0, n, y, z) => spares(h, x0, n, y, 0.24, z, k, { w: 0.165, lean: 0.64 });
/** The glacis' ball mount, and the plate's edge interlocked with the one below. */
const nose = (h, x, y, z0) => { h.quiet(() => { for (const z of [-0.5, 0.38]) { h.box(x - 0.1, x + 0.012, y - 0.08, y + 0.02, z - 0.13, z + 0.13, dark); } }); two((k) => { plate(h, [[x + 0.04, y + 0.06, z0 * k], [x - 0.42, y - 0.5, z0 * k], [x - 0.8, y - 0.5, z0 * k], [x - 0.6, y + 0.2, z0 * k]], [0, 0, 0.09 * k], base); hook(h, x - 0.17, y - 0.14, (z0 + 0.045) * k, STEEL, 1.2); }); };

export function panther() {
  const h = new Mesher(), t = new Mesher(), g = new Mesher();
  const side = [[3.33, 1.0], [2.0, 1.87], [-3.02, 1.87], [-2.72, 0.95], [-2.56, 0.52], [2.82, 0.52]];
  h.slab(side, -0.92, 0.92, base, base);
  const up = [at(1.42, [[2.69, 1.54], [-2.86, 1.54]]), at(1.87, [[2.0, 1.25], [-3.02, 1.25]])]; h.body(up, base); pantherBack(h, 0); nose(h, 3.3, 1.0, 0.86);
  ball(h, 2.42, 1.6, 0.5, 0.96, 0.2); aerial(h, -1.68, 1.88, -1.1);
  h.box(1.98, 2.06, 1.86, 1.93, -0.1, 0.1, dark); h.quiet(() => { h.pipe([[2.02, 1.88, 0.09], [2.02, 2.16, 0.11], [2.02, 2.34, 0.13]], 0.022, STEEL, 5); h.pipe([[2.02, 1.88, -0.09], [2.02, 2.16, -0.11], [2.02, 2.34, -0.13]], 0.022, STEEL, 5); });
  two((k) => {
    nosing(h, k, 0.9, 1.58, [[3.4, 1.18], [3.28, 1.32], [3.06, 1.42], [2.62, 1.45]]);
    h.box(-2.86, 2.62, 1.4, 1.43, k > 0 ? 1.0 : -1.58, k > 0 ? 1.58 : -1.0, dark); h.quiet(() => { for (const x of [1.8, 0.7, -0.5, -1.7, -2.3]) { h.box(x - 0.03, x + 0.03, 1.38, 1.5, 1.57 * k - 0.02, 1.57 * k + 0.02, dark); } });
    hung(h, k, -3.0, 6, 1.6, 1.44); hung(h, k, -1.98, 5, 1.6, 1.44);
    lid(h, [[1.68, 0.34 * k], [1.68, 0.72 * k], [1.58, 0.8 * k], [1.26, 0.8 * k], [1.24, 0.34 * k]], 1.88, 0.045, top); h.drum(1.5, 0.92 * k, 0.09, 1.86, 1.96, dark, 10); scope(h, 1.84, 1.87, 0.56 * k, deck, { w: 0.22 });
    h.pipe([[-2.98, 1.62, 0.33 * k], [-3.08, 1.82, 0.33 * k], [-3.2, 1.96, 0.33 * k], [-3.42, 2.02, 0.33 * k]], [0.075, 0.075, 0.065, 0.055], RUST, 8); h.box(-3.02, -2.86, 1.4, 1.66, 0.33 * k - 0.1, 0.33 * k + 0.1, dark);
  });
  // left: the tube with the cleaning rods; right: jack, box and tools
  h.lathe([[1.0, 0.09], [0.94, 0.105], [-0.86, 0.105], [-0.92, 0.09]], 1.74, -1.44, deck, 10); h.box(-0.05, 0.4, 1.58, 1.76, 1.38, 1.56, dark); h.quiet(() => { h.pipe([[1.95, 1.72, 1.44], [0.95, 1.72, 1.44]], 0.022, WOOD, 5); h.pipe([[-0.2, 1.72, 1.44], [-0.9, 1.72, 1.44]], 0.03, STEEL, 5); h.box(0.86, 1.1, 1.66, 1.78, 1.4, 1.52, STEEL); h.pipe([[1.95, 1.72, -1.44], [1.15, 1.72, -1.44]], 0.022, WOOD, 5); h.box(1.62, 1.95, 1.6, 1.76, -1.52, -1.38, STEEL); }); lamp(h, 2.78, 1.56, -1.24, dark, 0.09); h.box(2.74, 2.8, 1.42, 1.5, -1.26, -1.22, dark);
  const lo = [[0.88, 1.0], [-0.8, 1.16], [-1.42, 0.72]], hi = [[0.72, 0.7], [-0.72, 0.8], [-1.04, 0.62]];
  const T = [at(1.92, lo), hi.map(([x, z], i) => [x, [2.6, 2.65, 2.65][i], z])]; t.body(T, base); t.drum(-0.2, 0, 0.86, 1.86, 1.94, dark, 20);
  cupola(t, -0.6, 2.64, -0.36, 0.42, 0.22, { from: 0.4 }); hatch(t, 0.26, 2.63, 0.35, 0.24, deck, { turn: 0.4 }); t.drum(-0.68, 0.58, 0.12, 2.64, 2.74, deck, 12); scope(t, -0.2, 2.63, 0.55, deck, { w: 0.14, h: 0.08 }); mg(t, 'mg34', 0.0, 3.0, -0.1, { tilt: 0.1, post: 0.2 });
  { const y = 2.22, x = -1.25; t.soft(40, () => t.pipe([[x + 0.03, y - 0.02, 0.18], [x - 0.05, y + 0.02, 0.18]], [0.24, 0.22], deck, 16)); t.quiet(() => t.box(x - 0.1, x - 0.04, y - 0.02, y + 0.06, 0.1, 0.26, dark)); }
  two((k) => { balken(t, [-0.32, 2.28, 0.985 * k], [0, 0.47, k]); for (const [x, z] of [[0.56, 0.66], [-0.9, 0.62]]) { t.quiet(() => t.drum(x, z * k, 0.04, 2.6, 2.72, dark, 8)); } t.quiet(() => patch(t, [-1.2, 2.3, 0.72 * k], [-0.62, 0.45, k * 0.75], [-0.05, 0.05, -0.12, 0.12, BLACK])); });
  // mantlet: part of a drum, its chin squared off
  const M = [...Array.from({ length: 7 }, (_, i) => { const w = 1.9 - (i / 6) * 2.1; return [0.94 + Math.cos(w) * 0.34, 2.31 + Math.sin(w) * 0.29]; }), [1.3, 2.02], [0.82, 2.02]];
  t.box(0.66, 0.88, 1.98, 2.56, -0.72, 0.72, base); g.soft(32, () => g.slab(M, -0.74, 0.74, pale)); g.quiet(() => { g.pipe([[1.24, 2.33, 0.4], [1.31, 2.33, 0.4]], 0.03, BLACK, 8); g.pipe([[1.24, 2.33, -0.42], [1.31, 2.33, -0.42]], 0.045, BLACK, 8); });
  gunAt(g, 2.3, 0, (q) => { gunTube(q, [[1.24, 0.19], [1.44, 0.17], [1.46, 0.105], [2.12, 0.1], [2.14, 0.092], [4.92, 0.07]], 0.036, top); baffles(q, 4.9, 0.5, 0.115, pale, 0.044); });
  const G = PANTHER(0);
  return { hull: h, turret: t, gun: g, ring: [-0.2, 1.88, 0], trunnion: [0.94, 2.3, 0], muzzle: 5.4, sight: [1.1, 2.42, -0.42], roof: 2.65, ...G,
    armor: { hull: [zones(slabRings(side, -0.92, 0.92), 'hull', 55), zones(whole(up), 'hull', 55), ...trackZones(G.track, G.wheels, 55)], turret: [zones(whole(T), 'turret'), zones(slabRings([[1.29, 2.02], [1.27, 2.45], [1.1, 2.58], [0.8, 2.6], [0.8, 2.0]], -0.74, 0.74), 'turret', 0, { all: 'front' })] } };
}

export function jagdpanther() {
  const h = new Mesher(), t = new Mesher(), g = new Mesher(), s = 0.08;
  const side = [[3.46, 1.02], [2.8, 1.48], [2.2, 1.87], [-2.92, 1.87], [-2.66, 0.95], [-2.5, 0.52], [2.94, 0.52]];
  h.slab(side, -0.92, 0.92, base, base);
  const up = [at(1.46, [[2.82, 1.55], [-2.8, 1.55]]), at(1.87, [[2.24, 1.3], [-2.94, 1.27]])]; h.body(up, base); pantherBack(h, s); nose(h, 3.42, 1.02, 0.86);
  two((k) => {
    nosing(h, k, 0.86, 1.62, [[3.46, 1.2], [3.42, 1.32], [3.24, 1.42], [2.86, 1.5]]); h.box(-2.8, 2.86, 1.44, 1.475, k > 0 ? 1.0 : -1.63, k > 0 ? 1.63 : -1.0, dark);
    skirts(h, k, 1.64, [[3.06, 1.48, 0.92], [1.92, 1.5, 0.9], [0.74, 1.5, 0.9], [-0.45, 1.5, 0.9], [-1.64, 1.5, 0.9], [-2.7, 1.5, 0.9]], base); bolts(h, [2.9, 2.1, 1.75, 0.9, 0.56, -0.3, -0.62, -1.5, -1.8, -2.55].map((x) => [x, 1.44, 1.655 * k]), 0.016, dark);
    hung(h, k, -2.92, 5, 1.61, 1.47); hung(h, k, -2.06, 7, 1.61, 1.47);
    h.pipe([[-2.88, 1.5, 0.37 * k], [-3.05, 1.55, 0.37 * k], [-3.2, 1.66, 0.37 * k]], 0.07, RUST, 8); h.pipe([[-3.04, 1.4, 0.37 * k], [-3.34, 2.0, 0.37 * k]], [0.12, 0.12], base, 10); h.pipe([[-3.335, 1.99, 0.37 * k], [-3.345, 2.01, 0.37 * k]], 0.09, BLACK, 10);
  });
  // the fighting room: the glacis runs on up to its roof
  const lo = [[2.24, 1.32], [-1.17, 1.32]], hi = [[1.45, 0.96], [-0.64, 0.87]], T = [at(1.86, lo), hi.map(([x, z], i) => [x, i ? 2.61 : 2.42, z])]; t.body(T, base);
  const ry = (x) => 2.42 + (1.45 - x) * 0.0909, on = (x, z, f) => f(x, ry(x), z);
  on(1.14, 0.6, (x, y, z) => { t.drum(x, z, 0.28, y - 0.03, y + 0.04, deck, 18); scope(t, x + 0.02, y + 0.03, z, deck, { w: 0.26, h: 0.12, d: 0.2 }); }); on(0.56, 0.44, (x, y, z) => hatch(t, x, y, z, 0.27, deck, { turn: 1.2 })); on(-0.32, -0.46, (x, y, z) => hatch(t, x, y, z, 0.27, deck, { turn: 2.4 })); on(-0.38, 0.6, (x, y, z) => { t.drum(x, z, 0.19, y - 0.03, y + 0.04, deck, 14); scope(t, x, y + 0.03, z, deck, { turn: 3.1 }); }); on(0, 0.03, (x, y, z) => { t.drum(x, z, 0.2, y - 0.03, y + 0.07, dark, 16); t.drum(x, z, 0.07, y + 0.07, y + 0.1, deck, 8); }); on(0.54, -0.62, (x, y, z) => t.drum(x, z, 0.14, y - 0.03, y + 0.08, dark, 12));
  t.quiet(() => { const R = 0.62; for (let i = 0; i < 6; i++) { const w = 2.5 + i * 0.3, x = 1.32 + Math.cos(w) * R, z = -0.42 + Math.sin(w) * R * 0.75 - 0.05; t.box(-0.09, 0.09, 0, 0.03, -0.12, 0.12, shade(deck, 0.86), { turn: w, at: [Math.min(1.36, x), ry(Math.min(1.36, x)) - 0.005, z] }); } }); on(0.95, -0.5, (x, y, z) => t.box(x - 0.07, x + 0.07, y, y + 0.17, z - 0.06, z + 0.06, dark));
  t.solid([[[-1.0, 2.14, -0.3], [-1.0, 2.14, 0.3], [-0.72, 2.52, 0.3], [-0.72, 2.52, -0.3]], [[-1.05, 2.16, -0.3], [-1.05, 2.16, 0.3], [-0.77, 2.54, 0.3], [-0.77, 2.54, -0.3]], [[-0.72, 2.52, -0.3], [-0.72, 2.52, 0.3], [-0.77, 2.54, 0.3], [-0.77, 2.54, -0.3]], ...[-0.3, 0.3].map((z) => [[-1.0, 2.14, z], [-0.72, 2.52, z], [-0.77, 2.54, z], [-1.05, 2.16, z]]), [[-1.0, 2.14, -0.3], [-1.0, 2.14, 0.3], [-1.05, 2.16, 0.3], [-1.05, 2.16, -0.3]]], deck);
  two((k) => balken(t, [0.2, 2.18, 1.115 * k], [0, 0.55, k])); ball(h, 2.24, 1.9, 0.86, 0.96, 0.22);
  // the bolted frame the gun looks out of, and the pig's head in it
  { const n = [0.571, 0.821], P = (u, z, o) => [2.8 - u * 0.821 + n[0] * o, 1.48 + u * 0.571 + n[1] * o, z], u0 = 0.1, u1 = 1.6, z0 = -0.48, z1 = 0.62, q = 0.16, F = (o, e) => [[u0 + e, z0 + q], [u0 + q, z0 + e], [u1 - q, z0 + e], [u1 - e, z0 + q], [u1 - e, z1 - q], [u1 - q, z1 - e], [u0 + q, z1 - e], [u0 + e, z1 - q]].map(([u, z]) => P(u, z, o)); t.skin([F(-0.05, 0), F(0.06, 0), F(0.1, 0.05)], deck); bolts(t, [[0.17, -0.1], [0.17, 0.25], [1.53, -0.1], [1.53, 0.25]].map(([u, z]) => P(u, z, 0.11)), 0.035, dark); }
  g.soft(45, () => g.skin([[1.84, 0.34, 1.98, 2.46], [1.96, 0.3, 1.86, 2.36], [2.2, 0.22, 1.84, 2.27], [2.5, 0.15, 1.87, 2.18]].map(([x, z, a, b]) => Array.from({ length: 12 }, (_, i) => { const w = (i / 12) * 6.2832, C = Math.cos(w), S = Math.sin(w), p = 0.6; return [x, (a + b) / 2 + Math.sign(S) * Math.abs(S) ** p * (b - a) / 2, 0.07 + Math.sign(C) * Math.abs(C) ** p * z]; })), pale));
  gunAt(g, 2.02, 0.07, (q) => { gunTube(q, [[2.44, 0.155], [2.54, 0.15], [2.56, 0.112], [3.06, 0.112], [3.08, 0.12], [3.36, 0.12], [3.38, 0.09], [5.52, 0.068]], 0.04, top); baffles(q, 5.5, 0.5, 0.115, pale, 0.05); });
  // stowage along the slopes
  h.lathe([[1.16, 0.075], [1.1, 0.095], [-0.84, 0.095], [-0.9, 0.075]], 1.77, -1.45, deck, 10); h.box(0.62, 1.14, 1.6, 1.78, 1.4, 1.58, dark); h.quiet(() => { h.pipe([[2.3, 1.62, -1.5], [1.35, 1.64, -1.5]], 0.022, WOOD, 5); h.box(2.0, 2.3, 1.6, 1.76, -1.5, -1.4, STEEL); h.pipe([[2.2, 1.64, 1.5], [1.32, 1.64, 1.5]], 0.022, WOOD, 5); h.pipe([[0.0, 1.76, 1.44], [-0.8, 1.76, 1.44]], 0.03, STEEL, 5); }); lamp(h, 2.92, 1.66, -1.24, dark, 0.085); h.box(2.88, 2.94, 1.46, 1.6, -1.26, -1.22, dark); aerial(h, -1.28, 1.88, -1.12);
  const G = PANTHER(s);
  return { hull: h, turret: t, gun: g, ring: [0, 1.87, 0], trunnion: [1.75, 2.02, 0.07], muzzle: 6.0, sight: [0.95, 2.72, -0.5], roof: 2.62, fixed: true, ...G,
    armor: { hull: [zones(slabRings(side, -0.92, 0.92), 'hull', 55), zones(whole(up), 'hull', 55), ...trackZones(G.track, G.wheels, 55)], turret: [zones(whole(T), 'turret', 55), zones(slabRings([[2.5, 1.87], [2.5, 2.18], [1.84, 2.46], [1.8, 1.96]], -0.2, 0.34), 'turret', 55, { all: 'front' })] } };
}

/* ------------------------------------------------------------------ Panzer IV H, in all its skirts */

export function pz4() {
  const h = new Mesher(), t = new Mesher(), g = new Mesher(), thin = '#b8a06a';
  const side = [[2.62, 1.02], [1.72, 1.2], [-2.4, 1.2], [-2.46, 0.7], [-2.2, 0.41], [2.2, 0.41], [2.66, 0.74]];
  h.slab(side, -0.9, 0.9, base, base);
  const up = [at(1.18, [[1.76, 0.96], [1.0, 1.16], [-2.42, 1.16]]), at(1.62, [[1.7, 0.96], [0.96, 1.16], [-2.36, 1.16]])]; h.body(up, base);
  ball(h, 1.7, 1.4, 0.56, 0.14, 0.14); h.box(1.7, 1.8, 1.3, 1.46, -0.66, -0.16, deck); h.quiet(() => h.box(1.795, 1.806, 1.36, 1.4, -0.6, -0.22, BLACK));
  // spare links on the nose
  { const N = (y, n, z0) => { for (let i = 0; i < n; i++) { const z = z0 + i * 0.14; h.quiet(() => { h.box(2.62, 2.68, y, y + 0.2, z + 0.008, z + 0.132, STEEL); h.box(2.68, 2.71, y + 0.04, y + 0.16, z + 0.03, z + 0.11, shade(STEEL, 0.75)); }); } }; N(0.76, 9, -0.63); for (let i = 0; i < 6; i++) { h.quiet(() => h.box(0, 0.36, 0, 0.05, 0.006, 0.134, STEEL, { tilt: -0.197, at: [2.04, 1.155, -0.3 + i * 0.14] })); } }
  two((k) => {
    h.box(-2.44, 2.58, 1.155, 1.185, k > 0 ? 0.9 : -1.46, k > 0 ? 1.46 : -0.9, dark); plate(h, [[2.58, 1.18, 0.98 * k], [2.86, 0.88, 0.98 * k], [2.86, 0.88, 1.46 * k], [2.58, 1.18, 1.46 * k]], [-0.018, -0.01, 0], base); plate(h, [[-2.44, 1.18, 0.98 * k], [-2.92, 0.9, 0.98 * k], [-2.92, 0.9, 1.46 * k], [-2.44, 1.18, 1.46 * k]], [0, -0.022, 0], base);
    lid(h, [[2.44, 0.52 * k], [2.44, 0.82 * k], [2.1, 0.82 * k], [2.1, 0.52 * k]], 1.09, 0.06, deck); lid(h, [[1.44, 0.48 * k], [1.44, 0.96 * k], [1.0, 0.96 * k], [1.0, 0.48 * k]], 1.62, 0.04, deck); h.drum(1.22, 0.72 * k, 0.08, 1.65, 1.68, dark, 10); lamp(h, 2.42, 1.21, 0.68 * k, dark, 0.075); hook(h, 2.58, 0.6, 0.72 * k, STEEL, 1);
    h.quiet(() => { for (const x of [1.4, 0.5, -0.52, -1.48]) { h.pipe([[x, 0.87, 0.88 * k], [x, 0.87, 1.05 * k]], 0.05, dark, 8); } for (const x of [1.52, 0.54, -0.48, -1.46]) { h.box(x - 0.16, x + 0.16, 0.36, 0.56, 0.9 * k - 0.05, 0.9 * k + 0.12, dark); h.box(x - 0.09, x + 0.09, 0.54, 0.62, 0.9 * k - 0.05, 0.9 * k + 0.1, dark); } });
    // rail and skirts, hung a hand's breadth off the hull
    h.quiet(() => { h.pipe([[2.2, 1.5, 1.52 * k], [-2.34, 1.54, 1.52 * k]], 0.022, dark, 5); for (const x of [2.1, 1.44, 0.5, -0.85, -1.95]) { h.pipe([[x, 1.24, 1.14 * k], [x, 1.52, 1.52 * k]], 0.02, dark, 4); } });
    skirts(h, k, 1.545, [[2.5, 1.5, 0.98], [1.55, 1.58, 0.68], [0.55, 1.6, 0.66], [-0.45, 1.6, 0.66], [-1.45, 1.6, 0.66], [-2.44, 1.54, 0.86]], thin); h.quiet(() => { for (const x of [2.0, 1.05, 0.05, -0.95, -1.95]) { h.box(x - 0.05, x + 0.05, 1.5, 1.66, 1.555 * k - 0.02, 1.555 * k + 0.02, dark); } });
  });
  // engine deck, muffler, stowage under the skirts
  for (const [x0, x1, z0, z1] of [[-1.82, -1.18, 0.56, 1.0], [-2.1, -1.36, -0.96, -0.56]]) { grille(h, x0, x1, z0, z1, 1.62, deck, { along: true }); } h.box(-2.34, -0.95, 1.61, 1.635, -0.5, 0.5, top); h.quiet(() => { for (const x of [-2.1, -1.3]) { for (const z of [-0.42, 0.42]) { h.box(x - 0.08, x + 0.08, 1.63, 1.66, z - 0.04, z + 0.04, dark); } } });
  { const p = Array.from({ length: 12 }, (_, i) => { const w = (i / 12) * 6.2832; return [-2.62 + Math.cos(w) * 0.17, 0.98 + Math.sin(w) * 0.17]; }); h.soft(40, () => h.slab(p, -0.12, 0.9, RUST)); h.quiet(() => { for (const z of [0.06, 0.72]) { h.box(-2.8, -2.44, 0.8, 0.84, z - 0.02, z + 0.02, dark); } }); }
  chest(h, -0.56, 0.18, 1.2, 1.46, 1.18, 1.4, base, 1); for (const x of [-0.3, 0.22]) { h.soft(40, () => h.pipe([[x, 1.42, -1.2], [x, 1.42, -1.42]], 0.21, RUBBER, 14)); h.pipe([[x, 1.42, -1.42], [x, 1.42, -1.43]], 0.12, base, 10); } h.lathe([[-1.0, 0.07], [-2.2, 0.07]], 1.36, -1.28, WOOD, 8); tool(h, 'shovel', 1.3, 1.19, 1.3, 0.9); tool(h, 'axe', -1.5, 1.19, 1.3, 0.8); aerial(h, -2.2, 1.56, 1.2);
  // turret: six sides and a rounded back, with a bin on it, inside its own apron
  const lo = [[0.84, 0.62], [0.42, 0.98], [-0.72, 0.98], [-1.12, 0.6]], hi = [[0.74, 0.52], [0.36, 0.72], [-0.66, 0.74], [-1.02, 0.5]], T = [at(1.68, lo), hi.map(([x, z], i) => [x, [2.12, 2.2, 2.26, 2.24][i], z])]; t.body(T, base); t.drum(-0.2, 0, 0.8, 1.6, 1.7, dark, 18);
  t.loft([[-1.0, 0.56], [-1.55, 0.4], [-1.62, 0], [-1.55, -0.4], [-1.0, -0.56]], 1.78, [[-1.0, 0.56], [-1.55, 0.4], [-1.62, 0], [-1.55, -0.4], [-1.0, -0.56]], 2.14, deck, top);
  cupola(t, -0.66, 2.24, 0, 0.42, 0.24, { n: 5 }); t.drum(0.18, 0.32, 0.13, 2.18, 2.24, dark, 12); t.box(-0.2, 0.0, 2.2, 2.25, -0.56, -0.4, dark); mg(t, 'mg34', -0.2, 2.72, 0.2, { tilt: 0.08, post: 0.22 });
  const A = [[0.9, 0.94], [0.5, 1.12], [-0.12, 1.24], [-0.94, 1.12], [-1.5, 0.76], [-1.82, 0.28], [-1.84, 0]];
  two((k) => { for (let i = 0; i < A.length - 1; i++) { const [p, q] = [A[i], A[i + 1]], n = [p[1] - q[1], p[0] - q[0]], l = Math.hypot(...n); plate(t, [[p[0], 1.69, p[1] * k], [q[0], 1.69, q[1] * k], [q[0], 2.17, q[1] * k], [p[0], 2.13 + (i ? 0.04 : 0), p[1] * k]], [(n[0] / l) * -0.014, 0, (n[1] / l) * 0.014 * k], i % 2 ? thin : shade(thin, 0.94)); }
    t.quiet(() => { for (const [x, z, u, v] of [[0.5, 1.1, 0.4, 0.74], [-0.12, 1.22, -0.1, 0.76], [-0.94, 1.1, -0.68, 0.74]]) { t.pipe([[x, 2.13, z * k], [u, 2.17, v * k]], 0.018, dark, 4); } for (const x of [-0.24, -0.94]) { for (const y of [1.84, 2.06]) { t.box(x - 0.06, x + 0.06, y - 0.02, y + 0.02, 1.215 * k - 0.05, 1.215 * k + 0.05, dark, { at: [0, 0, (x < -0.5 ? -0.07 : 0) * k] }); } } });
    balken(t, [0.2, 1.93, 1.195 * k], [0.19, 0, k], 0.8); });
  // mantlet, sleeve, gun
  t.box(0.72, 0.88, 1.74, 2.08, -0.5, 0.5, base); g.box(0.82, 0.98, 1.74, 2.08, -0.38, 0.36, pale); g.box(0.96, 1.3, 1.82, 2.04, -0.17, 0.17, deck); g.quiet(() => { g.pipe([[0.96, 1.93, 0.26], [1.12, 1.93, 0.26]], 0.024, BLACK, 6); g.pipe([[0.97, 1.96, -0.28], [0.99, 1.96, -0.28]], 0.04, BLACK, 8); });
  gunAt(g, 1.93, 0, (q) => { gunTube(q, [[1.28, 0.11], [1.84, 0.105], [1.86, 0.078], [3.64, 0.06]], 0.036, top); baffles(q, 3.6, 0.45, 0.105, pale, 0.044); });
  const track = { z: 1.23, w: 0.4, front: [2.34, 0.7, 0.33], back: [-2.36, 0.6, 0.33], drive: 'front', pitch: 0.12, style: 'steel', horns: [0], sag: 0.03, rest: [[1.4, 0.87, 0.12], [0.5, 0.87, 0.12], [-0.52, 0.87, 0.12], [-1.48, 0.87, 0.12]], rollers: [[1.4, 0.87, 0.12], [0.5, 0.87, 0.12], [-0.52, 0.87, 0.12], [-1.48, 0.87, 0.12]], sprocket: { teeth: 20, spokes: 8, bolts: 10 }, idler: { spokes: 8, spokeW: 0.04 } };
  const wheels = { x: [1.77, 1.28, 0.79, 0.29, -0.22, -0.74, -1.22, -1.7], y: 0.301, r: 0.215, w: 0.24, tyre: 0.045, hub: 0.07, dish: 0.35, bolts: 6, boltR: 0.045, spokes: 6, spokeW: 0.03, n: 16 };
  return { hull: h, turret: t, gun: g, ring: [-0.2, 1.64, 0], trunnion: [0.84, 1.93, 0], muzzle: 4.05, sight: [0.98, 1.98, -0.28], roof: 2.26, track, wheels, wheel: WHEEL, camo: CAMO,
    armor: { hull: [zones(slabRings(side, -0.9, 0.9), 'hull'), zones(whole(up), 'hull'), ...trackZones(track, wheels, 0)], turret: [zones(whole(T), 'turret'), zones(slabRings([[1.3, 1.8], [1.3, 2.06], [0.8, 2.08], [0.8, 1.74]], -0.38, 0.38), 'turret', 0, { all: 'front' })] } };
}

/** Lathe work round a gun at height y, off by z, written as if it lay on the axis. */
function gunAt(g, y, z, f) { const q = new Mesher(); f(q); for (let i = 0; i < q.pos.length; i += 3) { g.pos.push(q.pos[i], q.pos[i + 1] + y, q.pos[i + 2] + z); } g.nor.push(...q.nor); g.col.push(...q.col); g.grp.push(...q.grp); }
