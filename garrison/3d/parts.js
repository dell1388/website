/*
 * WHAT TANKS HAVE IN COMMON: hatches, guns, tools, markings, and the running gear.
 * Metres; x forward, y up, z to the right. The shapes they sit on are in axis.js, east.js and west.js.
 */
import { Mesher, shade, mix } from './mesh.js';
import { BufferGeometry, Float32BufferAttribute } from './vendor/three.js';

export const BLACK = '#26241e', GLASS = '#7fa0a4', STEEL = '#56534a', WOOD = '#6e5636', RUBBER = '#2d2c28', CANVAS = '#5f5b41';
export const two = (f) => { f(1); f(-1); };
/** The right half of an outline [[x, z]...], front to back, made whole. */
export const sym = (half) => [...half, ...[...half].reverse().filter(([, z]) => z !== 0).map(([x, z]) => [x, -z])];
/** Ring of a turret: its half outline at one height. */
export const at = (y, half) => half.map(([x, z]) => [x, y, z]);
/** Ring of a hull: its half section [[z, y]...] at one x. */
export const cut = (x, half) => half.map(([z, y]) => [x, y, z]);
/** An outline through its corners with the corners rounded off, for castings. */
export const round = (pts, k = 0.25) => pts.flatMap((p, i) => (i === 0 || i === pts.length - 1 ? [p] : [pts[i - 1], pts[i + 1]].map((q) => p.map((v, j) => v + (q[j] - v) * k))));

/* ------------------------------------------------------------------ small things */

/** A round hatch: collar, lid, hinge and handle. */
export function hatch(m, x, y, z, r, c, { h = 0.05, dome = 0.03, turn = 0 } = {}) {
  m.drum(x, z, r, y - 0.02, y + h, shade(c, 0.92), 16);
  m.soft(40, () => m.loft(Array.from({ length: 16 }, (_, i) => [x + Math.cos((i / 16) * 6.2832) * r * 0.86, z + Math.sin((i / 16) * 6.2832) * r * 0.86]), y + h, Array.from({ length: 16 }, (_, i) => [x + Math.cos((i / 16) * 6.2832) * r * 0.7, z + Math.sin((i / 16) * 6.2832) * r * 0.7]), y + h + dome, shade(c, 1.05), shade(c, 1.1)));
  m.quiet(() => {
    m.box(-0.05, 0.05, y, y + h + 0.03, -r * 0.35, r * 0.35, shade(c, 0.75), { turn, at: [x - Math.cos(turn) * r * 1.02, 0, z - Math.sin(turn) * r * 1.02] });
    m.box(-0.07, 0.07, y + h + dome, y + h + dome + 0.025, -0.012, 0.012, BLACK, { turn: turn + 0.8, at: [x + Math.cos(turn) * r * 0.35, 0, z + Math.sin(turn) * r * 0.35] });
  });
}

/** A plate with a lid on it, any outline [[x, z]...]. */
export const lid = (m, pts, y, h, c) => m.loft(pts, y - 0.01, pts, y + h, shade(c, 0.9), shade(c, 1.08));

/** A periscope: hood and glass, looking along `turn`. */
export const scope = (m, x, y, z, c, { w = 0.17, h = 0.1, d = 0.11, turn = 0 } = {}) => m.quiet(() => {
  m.box(-d / 2, d / 2, y - 0.01, y + h, -w / 2, w / 2, shade(c, 0.85), { turn, at: [x, 0, z] });
  m.box(d / 2 - 0.004, d / 2 + 0.006, y + h * 0.3, y + h * 0.85, -w * 0.4, w * 0.4, GLASS, { turn, at: [x, 0, z] });
});

/** A ring of vision blocks round a commander. */
export const blocks = (m, x, y, z, r, n, c, { h = 0.09, w = 0.17, from = 0 } = {}) => { for (let i = 0; i < n; i++) { const a = from + (i / n) * 6.2832; scope(m, x + Math.cos(a) * r, y, z + Math.sin(a) * r, c, { turn: a, h, w }); } };

/** Slats over a radiator. `along` true: the slats run front to back. */
export function grille(m, x0, x1, z0, z1, y, c, { n = 0, along = false, h = 0.035 } = {}) {
  [z0, z1] = z0 < z1 ? [z0, z1] : [z1, z0];
  m.box(x0, x1, y - 0.02, y + 0.008, z0, z1, BLACK);
  const L = along ? z1 - z0 : x1 - x0, k = n || Math.max(3, Math.round(L / 0.09));
  m.quiet(() => { for (let i = 0; i < k; i++) { const a = (i + 0.2) / k, b = (i + 0.72) / k; along ? m.box(x0, x1, y, y + h, z0 + L * a, z0 + L * b, c) : m.box(x0 + L * a, x0 + L * b, y, y + h, z0, z1, c); } });
  m.box(x0 - 0.03, x0, y - 0.01, y + h + 0.01, z0 - 0.03, z1 + 0.03, c); m.box(x1, x1 + 0.03, y - 0.01, y + h + 0.01, z0 - 0.03, z1 + 0.03, c);
  m.box(x0, x1, y - 0.01, y + h + 0.01, z0 - 0.03, z0, c); m.box(x0, x1, y - 0.01, y + h + 0.01, z1, z1 + 0.03, c);
}

/** A round air intake with a fan under wire. */
export function fan(m, x, z, r, y, c, { spokes = 8, h = 0.06 } = {}) {
  m.drum(x, z, r, y - 0.02, y + h, c, 20); m.drum(x, z, r * 0.88, y + h, y + h + 0.004, BLACK, 20);
  m.quiet(() => { for (let i = 0; i < spokes; i++) { m.box(r * 0.12, r * 0.9, y + h, y + h + 0.018, -0.012, 0.012, shade(c, 0.85), { turn: (i / spokes) * 6.2832, at: [x, 0, z] }); } });
  for (const k of [0.62, 0.34]) { m.quiet(() => hoop(m, x, y + h + 0.012, z, r * k, 0.011, shade(c, 0.85))); }
  m.drum(x, z, r * 0.15, y + h, y + h + 0.03, c, 10);
}
export const hoop = (m, x, y, z, r, t, c, n = 16) => { const ring = (a) => { const q = (a / n) * 6.2832, C = Math.cos(q), S = Math.sin(q); return [[x + C * (r - t), y - t, z + S * (r - t)], [x + C * (r + t), y - t, z + S * (r + t)], [x + C * (r + t), y + t, z + S * (r + t)], [x + C * (r - t), y + t, z + S * (r - t)]]; }; m.skin(Array.from({ length: n + 1 }, (_, i) => ring(i)), c, { caps: [false, false] }); };

/** A headlamp looking forward. */
export function lamp(m, x, y, z, c, r = 0.1) {
  m.quiet(() => { m.lathe([[x - r * 1.3, r * 0.35], [x - r * 0.9, r * 0.75], [x, r], [x + r * 0.25, r * 1.02]], y, z, c, 12); m.lathe([[x + r * 0.25, r * 0.86], [x + r * 0.33, r * 0.8]], y, z, '#e6dfc0', 12); });
}

/** A towing eye with its shackle. */
export const hook = (m, x, y, z, c = STEEL, s = 1) => m.quiet(() => { m.box(x - 0.06 * s, x + 0.05 * s, y - 0.09 * s, y + 0.09 * s, z - 0.035 * s, z + 0.035 * s, shade(c, 0.9)); m.pipe([[x + 0.03 * s, y, z - 0.07 * s], [x + 0.13 * s, y - 0.03 * s, z - 0.06 * s], [x + 0.18 * s, y - 0.05 * s, z], [x + 0.13 * s, y - 0.03 * s, z + 0.06 * s], [x + 0.03 * s, y, z + 0.07 * s]], 0.02 * s, c, 5); });

/** Bolt heads: [x, y, z]... each a stub standing `d` off along n. */
export const bolts = (m, list, r = 0.022, c = STEEL) => m.quiet(() => { for (const [x, y, z] of list) { m.box(x - r, x + r, y - r, y + r, z - r, z + r, c); } });

/** A lifting eye or a grab rail between two points, standing off along `out`. */
export const rail = (m, a, b, out, c = STEEL, r = 0.014) => { const o = (p, k = 1) => p.map((v, i) => v + out[i] * k); m.pipe([a, o(a), o(b), b], r, c, 4); };

/** Tools on a flat place: a shovel, an axe, a crowbar, lengths along x. */
export const tool = (m, kind, x, y, z, l = 1) => m.quiet(() => {
  if (kind === 'shovel') { m.box(x - l / 2, x + l * 0.2, y, y + 0.035, z - 0.018, z + 0.018, WOOD); m.box(x + l * 0.2, x + l / 2, y, y + 0.025, z - 0.1, z + 0.1, STEEL); }
  if (kind === 'axe') { m.box(x - l / 2, x + l / 2, y, y + 0.035, z - 0.018, z + 0.018, WOOD); m.box(x + l / 2 - 0.14, x + l / 2 - 0.03, y, y + 0.04, z - 0.1, z + 0.05, STEEL); }
  if (kind === 'bar') { m.pipe([[x - l / 2, y + 0.02, z], [x + l / 2, y + 0.02, z]], 0.017, STEEL, 5); }
  if (kind === 'rod') { m.pipe([[x - l / 2, y + 0.03, z], [x + l / 2, y + 0.03, z]], 0.028, WOOD, 6); }
  if (kind === 'saw') { m.box(x - l / 2, x + l / 2, y + 0.01, y + 0.02, z - 0.09, z + 0.09, STEEL); for (const s of [-1, 1]) { m.box(x + (l / 2) * s - 0.03, x + (l / 2) * s + 0.03, y, y + 0.04, z - 0.14, z + 0.05, WOOD); } }
});

/** A stowage box with a lid, ribs and a clasp. */
export function chest(m, x0, x1, y0, y1, z0, z1, c, out = 0) {
  m.box(x0, x1, y0, y1 - 0.03, z0, z1, c); m.box(x0 - 0.012, x1 + 0.012, y1 - 0.03, y1, z0 - 0.012, z1 + 0.012, shade(c, 1.05));
  if (out) { const z = out > 0 ? z1 : z0; m.quiet(() => { for (const f of [0.2, 0.8]) { const x = x0 + (x1 - x0) * f; m.box(x - 0.02, x + 0.02, y1 - 0.11, y1 - 0.02, Math.min(z, z + 0.02 * out), Math.max(z, z + 0.02 * out), STEEL); } }); }
}

/** Spare track links in a row along x on a wall `z` off the middle on side k, which leans `lean` inward per metre up. */
export function spares(m, x0, n, y, h, z, k, { w = 0.15, lean = 0, turn = 0 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w, P = (u, v, o) => { const X = u - x0, Z = o; return [x0 + X * Math.cos(turn) - Z * Math.sin(turn), y + v, (z + X * Math.sin(turn) + Z * Math.cos(turn) - v * lean) * k]; };
    const slab = (u0, u1, v0, v1, o0, o1, c) => m.solid([[P(u0, v0, o0), P(u1, v0, o0), P(u1, v1, o0), P(u0, v1, o0)], [P(u0, v0, o1), P(u1, v0, o1), P(u1, v1, o1), P(u0, v1, o1)], [P(u0, v0, o0), P(u1, v0, o0), P(u1, v0, o1), P(u0, v0, o1)], [P(u0, v1, o0), P(u1, v1, o0), P(u1, v1, o1), P(u0, v1, o1)], [P(u0, v0, o0), P(u0, v1, o0), P(u0, v1, o1), P(u0, v0, o1)], [P(u1, v0, o0), P(u1, v1, o0), P(u1, v1, o1), P(u1, v0, o1)]], c);
    slab(a + 0.008, a + w - 0.008, 0, h, 0, 0.035, STEEL); m.quiet(() => { slab(a + 0.03, a + w - 0.03, h * 0.12, h * 0.42, 0.035, 0.06, shade(STEEL, 0.75)); slab(a + 0.03, a + w - 0.03, h * 0.58, h * 0.88, 0.035, 0.06, shade(STEEL, 0.75)); });
  }
}

/** A rolled tarpaulin or a log across or along. */
export const roll = (m, a, b, r, c, straps = 2) => { m.soft(50, () => m.skin([a, b].map((p) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), u = Math.abs(d[0] / l) > 0.7 ? [0, 0, 1] : [1, 0, 0]; return Array.from({ length: 10 }, (_, i) => { const q = (i / 10) * 6.2832; return [p[0] + u[0] * Math.cos(q) * r, p[1] + Math.sin(q) * r, p[2] + u[2] * Math.cos(q) * r]; }); }), c)); m.quiet(() => { for (let i = 0; i < straps; i++) { const f = (i + 0.7) / (straps + 0.4), p = a.map((v, j) => v + (b[j] - v) * f), q = a.map((v, j) => v + (b[j] - v) * (f + 0.03 / Math.max(0.3, Math.hypot(b[0] - a[0], b[2] - a[2])))); m.skin([p, q].map((s) => Array.from({ length: 10 }, (_, t) => { const e = (t / 10) * 6.2832, x = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]); return [s[0] + (x ? 0 : Math.cos(e) * r * 1.05), s[1] + Math.sin(e) * r * 1.05, s[2] + (x ? Math.cos(e) * r * 1.05 : 0)]; })), BLACK, { tone: false }); } }); };

export const aerial = (m, x, y, z, h = 1.6, c = BLACK) => m.quiet(() => { m.drum(x, z, 0.035, y - 0.01, y + 0.1, c, 6); m.tube(y + 0.1, y + h, 0.011, 0.004, x, z, c, 4, true); });

/** Smoke launchers in a fan: `list` of [x, y, z, turn, tilt]. */
export const smokes = (m, list, c, r = 0.045, l = 0.24) => m.quiet(() => { for (const [x, y, z, turn, tilt] of list) { const d = [Math.cos(tilt) * Math.cos(turn), Math.sin(tilt), Math.cos(tilt) * Math.sin(turn)]; m.pipe([[x, y, z], [x + d[0] * l, y + d[1] * l, z + d[2] * l]], r, c, 8); m.pipe([[x + d[0] * l, y + d[1] * l, z + d[2] * l], [x + d[0] * (l + 0.012), y + d[1] * (l + 0.012), z + d[2] * (l + 0.012)]], r * 0.8, BLACK, 8); } });

/** Machine guns on a mount at [x, y, z], which is where the gun pivots. */
export function mg(m, kind, x, y, z, { tilt = 0, c = '#34332c', post = 0.2 } = {}) {
  const C = Math.cos(tilt), S = Math.sin(tilt), P = (u, v = 0, w = 0) => [x + u * C - v * S, y + u * S + v * C, z + w], bar = (a, b, r, k = c, n = 6) => m.pipe([P(...a), P(...b)], r, k, n);
  const slab = (u0, u1, v0, v1, w0, w1, k) => m.box(u0, u1, v0, v1, w0, w1, k, { tilt, at: [x, y, z] });
  m.quiet(() => {
    m.pipe([[x, y - post, z], [x, y - 0.03, z]], 0.028, STEEL, 6);
    if (kind === 'mg34') { slab(-0.42, 0.02, -0.045, 0.045, -0.03, 0.03, c); slab(-0.72, -0.42, -0.075, 0.02, -0.022, 0.022, '#3d2f24'); bar([0.02], [0.5], 0.028); bar([0.5], [0.62], 0.016); m.lathe([[x - 0.18, 0.075], [x - 0.02, 0.075]], y - 0.02, z + 0.1, '#4c4a3a', 10); }
    if (kind === 'dshk') { slab(-0.62, 0.05, -0.07, 0.07, -0.05, 0.05, c); bar([0.05], [0.62], 0.036); bar([0.62], [1.12], 0.021); bar([1.1], [1.24], 0.04); slab(-0.25, 0.1, -0.12, 0.14, 0.08, 0.3, '#474a36'); slab(-0.95, -0.62, -0.02, 0.02, -0.09, -0.07, c); slab(-0.95, -0.62, -0.02, 0.02, 0.07, 0.09, c); for (let i = 0; i < 5; i++) { slab(0.12 + i * 0.1, 0.16 + i * 0.1, -0.05, 0.05, -0.05, 0.05, shade(c, 0.8)); } bar([-0.02, 0.09], [0.3, 0.09], 0.014); }
    if (kind === 'kpv') { slab(-0.85, 0.05, -0.085, 0.09, -0.06, 0.06, c); bar([0.05], [0.95], 0.045); bar([0.95], [1.3], 0.024); bar([1.28], [1.42], 0.042); slab(-0.35, 0.12, -0.16, 0.16, 0.1, 0.36, '#474a36'); slab(-0.4, -0.05, 0.1, 0.2, -0.05, 0.05, c); }
    if (kind === 'm2') { slab(-0.6, 0.05, -0.075, 0.075, -0.045, 0.045, c); bar([0.05], [0.3], 0.036); bar([0.3], [1.02], 0.021); slab(-0.35, -0.08, -0.14, 0.09, 0.07, 0.24, '#4b4f38'); slab(-0.72, -0.6, -0.05, 0.05, -0.07, -0.05, c); slab(-0.72, -0.6, -0.05, 0.05, 0.05, 0.07, c); }
    if (kind === 'mag') { slab(-0.48, 0.02, -0.055, 0.055, -0.032, 0.032, c); slab(-0.78, -0.48, -0.09, 0.03, -0.022, 0.022, '#3b2f25'); bar([0.02], [0.62], 0.02); bar([0.02, -0.045], [0.35, -0.045], 0.012); bar([0.6], [0.72], 0.028); slab(-0.3, -0.08, -0.12, 0.04, -0.2, -0.05, '#4b4f38'); }
  });
}

/* ------------------------------------------------------------------ guns, from the trunnion at x 0 */

/** A gun as a lathe would turn it, and the hole in its end. prof: [x, radius, colour]... */
export function gunTube(g, prof, bore, c, z = 0, n = 16) { g.lathe(prof, 0, z, c, n); const [x] = prof[prof.length - 1]; g.quiet(() => g.lathe([[x + 0.001, bore], [x + 0.006, bore]], 0, z, BLACK, 12)); }

/** The German double-baffle brake: a bell, a gap, a ring. From x, `l` long and `r` across. */
export function baffles(g, x, l, r, c, bore, z = 0) {
  g.lathe([[x, r * 0.62], [x + l * 0.1, r * 0.66], [x + l * 0.3, r], [x + l * 0.4, r]], 0, z, c, 16);
  g.lathe([[x + l * 0.4, r * 0.6], [x + l * 0.66, r * 0.6]], 0, z, BLACK, 12);
  for (const s of [-1, 1]) { g.box(x + l * 0.38, x + l * 0.68, s > 0 ? r * 0.62 : -r * 0.98, s > 0 ? r * 0.98 : -r * 0.62, z - r * 0.4, z + r * 0.4, c); }
  g.lathe([[x + l * 0.66, r], [x + l * 0.94, r], [x + l, r * 0.86]], 0, z, c, 16);
  g.quiet(() => g.lathe([[x + l + 0.001, bore], [x + l + 0.006, bore]], 0, z, BLACK, 12));
}

/** A brake of slots cut in a sleeve. */
export function slotted(g, x, l, r, c, bore, n, z = 0) {
  g.lathe([[x, r * 0.8], [x + 0.05, r], [x + l, r]], 0, z, c, 16);
  g.quiet(() => { for (let i = 0; i < n; i++) { const a = x + l * (0.14 + (0.78 * i) / n), b = a + (l * 0.78 * 0.5) / n; for (const s of [-1, 1]) { g.box(a, b, -r * 0.62, r * 0.62, z + s * r * 0.8 - (s > 0 ? 0 : r * 0.235), z + s * r * 0.8 + (s > 0 ? r * 0.235 : 0), BLACK); } } g.lathe([[x + l + 0.001, bore], [x + l + 0.006, bore]], 0, z, BLACK, 12); });
}

/* ------------------------------------------------------------------ markings */

/** A flat mark on a wall at p, whose outward normal is n; f(u, v) gives points u along the wall and v up it. */
function onWall([x, y, z], n, o) {
  const l = Math.hypot(...n), N = n.map((q) => q / l), h = Math.hypot(N[0], N[2]) || 1, U = [N[2] / h, 0, -N[0] / h], V = [U[1] * N[2] - U[2] * N[1], U[2] * N[0] - U[0] * N[2], U[0] * N[1] - U[1] * N[0]], s = V[1] < 0 ? 1 : -1;
  return { N, P: (u, v) => [0, 1, 2].map((i) => [x, y, z][i] + U[i] * u - V[i] * v * s + N[i] * o) };
}
const flatFan = (m, p, n, o, pts, c) => { const { N, P } = onWall(p, n, o), q = pts.map(([u, v]) => P(u, v)), mid = P(0, 0); m.quiet(() => q.forEach((a, i) => m.tri(mid, a, q[(i + 1) % q.length], N, c))); };
const circle = (r, n = 16) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r]);
export const roundel = (m, p, n, r, colors) => colors.forEach((c, i) => flatFan(m, p, n, 0.008 + i * 0.004, circle(r * (1 - i / colors.length)), c));
export const star = (m, p, n, r, c = '#c8322d') => flatFan(m, p, n, 0.01, Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 6.2832 + Math.PI / 2, q = i % 2 ? r * 0.4 : r; return [Math.cos(a) * q, Math.sin(a) * q]; }), c);
/** Rectangles or corner lists on a wall: [u0, u1, v0, v1, colour]... or [[u, v]..., colour]. */
export const patch = (m, p, n, ...bits) => bits.forEach((b, i) => { const { N, P } = onWall(p, n, 0.008 + i * 0.003), c = b[b.length - 1], q = Array.isArray(b[0]) ? b.slice(0, -1) : [[b[0], b[2]], [b[1], b[2]], [b[1], b[3]], [b[0], b[3]]]; m.quiet(() => m.fan(q.map(([u, v]) => P(u, v)), N, c)); });
export const balken = (m, p, n, s = 1) => patch(m, p, n, ...[[0.23, 0.095, '#efe9d6'], [0.195, 0.06, '#23211c']].flatMap(([l, w, c]) => [[-l * s, l * s, -w * s, w * s, c], [-w * s, w * s, -l * s, l * s, c]]).sort((a, b) => (a[4] === '#23211c') - (b[4] === '#23211c')));

/* ------------------------------------------------------------------ running gear: wheels and links in one piece, moved by the shader */

const TAU = Math.PI * 2;

/** Lower outline of a belt round wheels a (front) to b (rear), each [x, y, r]: tangents and arcs, as points going back. */
function under(circles) {
  // the wheels the belt really touches: each pair of neighbours joined by the line that touches both from below
  const line = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy), base = Math.atan2(dy, dx), off = Math.acos(Math.max(-1, Math.min(1, (a[2] - b[2]) / d))); return base + off; };   // direction from centre to where it touches; dx < 0, so + is below
  const pts = [], touch = []; for (let i = 0; i < circles.length - 1; i++) { touch.push(line(circles[i], circles[i + 1])); }
  return { touch, pts };
}

/** The middle line of a track: closed, evenly dense, starting on top of the front wheel and going forward and down. */
function trackLine(t, w) {
  const [f, b] = [t.front, t.back], h = 0.03, C = [f, [w.x[0], w.y, w.r], [w.x[w.x.length - 1], w.y, w.r], b].map(([x, y, r]) => [x, y, r + h]);
  const { touch } = under(C), pts = [], arc = (c, a0, a1) => { while (a1 > a0) { a1 -= TAU; } const n = Math.max(2, Math.ceil(((a0 - a1) * c[2]) / 0.05)); for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; pts.push([c[0] + Math.cos(a) * c[2], c[1] + Math.sin(a) * c[2]]); } };
  // along the top: from wheel to wheel (or roller to roller), sagging a little between
  const top = [f, ...(t.rest || []).map((r) => (r.length === 3 ? r : [r[0], r[1], 0])), b].map(([x, y, r]) => [x, y + r + h]), sag = t.sag ?? 0.02, up = [];
  const slope = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]);
  const a0 = slope(top[1], top[0]) + Math.PI / 2, a1 = slope(top[top.length - 1], top[top.length - 2]) + Math.PI / 2;
  arc(C[0], a0, touch[0]); arc(C[1], touch[0], touch[1]); arc(C[2], touch[1], touch[2]); arc(C[3], touch[2], a1 - TAU);
  for (let i = top.length - 1; i > 0; i--) { const p = top[i], q = top[i - 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(2, Math.ceil(L / 0.09)); for (let j = i === top.length - 1 ? 1 : 0; j < n; j++) { const u = j / n; up.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u - sag * L * L * 4 * u * (1 - u) * 0.5]); } }
  pts.push(...up);
  const s = [0]; for (let i = 1; i <= pts.length; i++) { const p = pts[i % pts.length], q = pts[i - 1]; s.push(s[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1])); }
  const len = s[pts.length];
  /** Point and direction `d` metres along. */
  const at = (d) => { d = ((d % len) + len) % len; let lo = 0, hi = pts.length; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] <= d) { lo = m; } else { hi = m; } } const p = pts[lo], q = pts[(lo + 1) % pts.length], u = (d - s[lo]) / (s[lo + 1] - s[lo] || 1); return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]; };
  return { len, at, pts };
}

/** Rings turned about z: prof [[radius, z, colour]...], from the inside face round to the outside one. */
const turned = (m, prof, n, col) => m.soft(40, () => prof.slice(1).forEach(([r, z, k], i) => {
  const [r0, z0] = prof[i]; for (let j = 0; j < n; j++) {
    const a = (j / n) * TAU, b = ((j + 1) / n) * TAU, q = (a + b) / 2, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)], out = [Math.cos(q) * (z - z0), Math.sin(q) * (z - z0), r0 - r];
    if (r0 < 1e-6) { m.tri([0, 0, z0], [A[0] * r, A[1] * r, z], [B[0] * r, B[1] * r, z], out, k || col); } else if (r < 1e-6) { m.tri([0, 0, z], [A[0] * r0, A[1] * r0, z0], [B[0] * r0, B[1] * r0, z0], out, k || col); } else { m.quad([A[0] * r0, A[1] * r0, z0], [B[0] * r0, B[1] * r0, z0], [B[0] * r, B[1] * r, z], [A[0] * r, A[1] * r, z], out, k || col); }
  }
}));
/** Small flat marks on a wheel's face: bolt heads, holes. */
const dots = (m, n, r, q, z, c, sides = 4, from = 0) => { for (let i = 0; i < n; i++) { const a = ((i + from) / n) * TAU; m.fan(Array.from({ length: sides }, (_, j) => [Math.cos(a) * r + Math.cos(a + (j / sides) * TAU) * q, Math.sin(a) * r + Math.sin(a + (j / sides) * TAU) * q, z]), [0, 0, 1], c); } };
/** A spoke: a ridge from r0 to r1 at angle a, w wide, standing from z0 up to z1. */
const spoke = (m, a, r0, r1, w0, w1, z0, z1, c) => { const C = Math.cos(a), S = Math.sin(a), P = (u, v, z) => [u * C - v * S, u * S + v * C, z], q = [[r0, -w0], [r1, -w1], [r1, w1], [r0, w0]]; m.quad(...q.map(([u, v]) => P(u, v, z1)), [0, 0, 1], c); for (const [i, j, s] of [[0, 1, -1], [3, 2, 1]]) { m.quad(P(...q[i], z0), P(...q[j], z0), P(...q[j], z1), P(...q[i], z1), [-S * s, C * s, 0], shade(c, 0.8)); } };

/**
 * One wheel at the origin, axle along z, its outer face towards +z.
 * r, w: size. tyre: rubber's thickness (0: a steel rim). hub: radius. dish: how deep the disc lies, 0 to 1.
 * bolts/boltR, holes/holeR/holeAt, spokes/spokeW: what is on the disc.
 */
function wheelMesh(s, c, far) {
  const m = new Mesher(), n = far ? 10 : s.n || 18, w = s.w / 2, T = s.tyre ?? 0.07, R = s.r - T, d = s.dish ?? 0.5, dark = shade(c, 0.72), rim = T ? RUBBER : STEEL;
  if (far) { turned(m, [[0, -w], [s.r, -w], [s.r, w], [R, w], [0, w * 0.7, c]], n, rim); return m; }
  const zf = w * (1 - 2 * d), H = s.hub;
  turned(m, [[0, -w * 0.96], [H, -w * 0.96, dark], [H, -w * 0.9, dark], [R, -w * 0.9, dark], [s.r, -w], [s.r, w * 0.92], [s.r - 0.012, w], [R, w], ...(T ? [[R, w * 0.94, c], [R - 0.03, w * 0.94, c]] : [[R - 0.04, w, c]]), [R - 0.045, zf, dark], [H * 1.3, zf + w * 0.12 * d, c], [H, w * 0.95, c], [H * 0.72, w * 1.04, c], [0, w * 1.08, shade(c, 1.08)]], n, rim);
  if (s.bolts) { dots(m, s.bolts, s.boltR || H * 1.55, 0.017, (s.boltR || 0) > R - 0.06 ? w * 0.95 + 0.004 : zf + w * 0.12 + 0.012, STEEL); }
  if (s.holes) { dots(m, s.holes, s.holeAt || (R + H * 1.3) / 2, s.holeR || 0.05, zf + w * 0.06 + 0.012, BLACK, 7, 0.5); }
  for (let i = 0; i < (s.lugs || 0); i++) { const a = (i / s.lugs) * TAU, k = i % 2 ? 1 : -1; spoke(m, a, s.r - 0.02, s.r + 0.012, TAU * s.r * 0.17 / s.lugs, TAU * s.r * 0.17 / s.lugs, k > 0 ? 0 : -w, k > 0 ? w : 0, shade(RUBBER, 1.25)); }
  for (let i = 0; i < (s.spokes || 0); i++) { spoke(m, (i / s.spokes) * TAU, H * 0.9, R - 0.02, (s.spokeW || 0.05) * 0.6, (s.spokeW || 0.05) * 0.45, zf - 0.02, w * 0.84, c); }
  return m;
}

/** A spare: a wheel somewhere on the hull or the turret, its axle along `n`, its outer face that way. */
export function spareWheel(m, [x, y, z], n, s, c) {
  const q = wheelMesh(s, c), l = Math.hypot(...n), N = n.map((v) => v / l), U = Math.abs(N[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], a = [U[1] * N[2] - U[2] * N[1], U[2] * N[0] - U[0] * N[2], U[0] * N[1] - U[1] * N[0]], b = Math.hypot(...a), A = a.map((v) => v / b), B = [N[1] * A[2] - N[2] * A[1], N[2] * A[0] - N[0] * A[2], N[0] * A[1] - N[1] * A[0]];
  const put = (list, o) => { const out = []; for (let i = 0; i < list.length; i += 3) { for (let e = 0; e < 3; e++) { out.push(A[e] * list[i] + B[e] * list[i + 1] + N[e] * list[i + 2] + o[e]); } } return out; };
  for (const v of put(q.pos, [x, y, z])) { m.pos.push(v); } for (const v of put(q.nor, [0, 0, 0])) { m.nor.push(v); } for (const v of q.col) { m.col.push(v); } for (const v of q.grp) { m.grp.push(v); }
}

/** The driving wheel: two toothed rings on a drum. */
function sprocketMesh(s, c, far) {
  const m = new Mesher(), w = s.w / 2, r = s.r, n = s.teeth || 18;
  if (far) { return wheelMesh({ r, w: s.w, tyre: 0.04 }, c, true); }
  const T = [[0, -0.02], [0.3, -0.02], [0.44, 0.05], [0.62, 0.05], [0.78, -0.02]], p = []; for (let i = 0; i < n; i++) { for (const [f, o] of T) { p.push([((i + f) / n) * TAU, r + o]); } }
  const q = r * 0.76, V = (a, R, z) => [Math.cos(a) * R, Math.sin(a) * R, z];
  for (const [z0, z1] of [[-w, -w + 0.035], [w - 0.035, w]]) { p.forEach(([a, R], i) => { const [b, S] = p[(i + 1) % p.length]; if (z1 > 0) { m.quad(V(a, R, z1), V(b, S, z1), V(b, q, z1), V(a, q, z1), [0, 0, 1], STEEL); } m.quad(V(a, R, z0), V(b, S, z0), V(b, S, z1), V(a, R, z1), [Math.cos(a), Math.sin(a), 0], shade(STEEL, 1.2)); if (z1 < 0) { m.quad(V(a, R, z0), V(b, S, z0), V(b, q, z0), V(a, q, z0), [0, 0, -1], STEEL); } }); }
  const d = s.dish ?? 0.35, zf = w * (1 - 2 * d);
  turned(m, [[0, -w * 0.9], [r * 0.7, -w * 0.9], [r * 0.7, w - 0.04, shade(c, 0.6)], [r * 0.79, w - 0.036], [r * 0.79, w + 0.008], [r * 0.68, w + 0.008], [r * 0.64, zf, shade(c, 0.72)], [r * 0.36, zf + w * 0.15], [r * 0.3, w], [0, w + 0.02]], 18, c);
  dots(m, s.bolts || 12, r * 0.735, 0.017, w + 0.013, STEEL);
  if (s.holes) { dots(m, s.holes, r * 0.5, r * (s.holeR || 0.1), zf + w * 0.1 + 0.01, BLACK, 7, 0.5); }
  for (let i = 0; i < (s.spokes || 0); i++) { spoke(m, (i / s.spokes) * TAU, r * 0.3, r * 0.68, 0.03, 0.025, zf, w * 0.8, c); }
  return m;
}

/**
 * Everything that turns, as one geometry. `hub` = axle x, y, 1 / radius, side; `go` = how far a corner
 * moves when the track runs on by one link, so a link's own place in the next one's shoes: the shader
 * slides every link towards the next and starts over, which cannot be told from running on for ever.
 */
export function gear(d, far) {
  const P = [], N = [], C = [], H = [], G = [], [c] = d.wheel, t = d.track, w = d.wheels, line = t.wheeled ? { pitch: 0.15, len: 0.15 } : trackLine(t, w);
  const done = new Map(), arr = (m) => { if (!done.has(m)) { const g = m.geometry(); done.set(m, ['position', 'normal', 'color'].map((k) => g.attributes[k].array)); } return done.get(m); };
  // its outer face out: on the left side mirrored, so each triangle goes round the other way
  const add = (m, x, y, z, r, side) => { const [p, n, q] = arr(m); for (let t = 0; t < p.length; t += 9) { for (const v of side > 0 ? [0, 3, 6] : [0, 6, 3]) { const i = t + v; P.push(p[i] + x, p[i + 1] + y, p[i + 2] * side + z); N.push(n[i], n[i + 1], n[i + 2] * side); C.push(q[i], q[i + 1], q[i + 2]); H.push(x, y, 1 / r, side); G.push(0, 0); } } };
  const road = wheelMesh({ hub: w.r * 0.24, bolts: 10, w: t.w * 0.7, ...w }, c, far), drive = sprocketMesh({ r: t.drive === 'back' ? t.back[2] : t.front[2], w: t.w * 0.62, ...(t.sprocket || {}) }, c, far), other = t.drive === 'back' ? t.front : t.back;
  const idle = wheelMesh({ r: other[2], w: t.w * 0.6, hub: other[2] * 0.26, tyre: 0, bolts: 6, holes: 6, holeR: other[2] * 0.13, ...(t.idler || {}) }, c, far);
  const small = t.rollers ? wheelMesh({ r: t.rollers[0][2], w: t.w * 0.5, hub: t.rollers[0][2] * 0.35, tyre: 0.03, n: 12, ...(t.roller || {}) }, c, far) : null;
  for (const k of [-1, 1]) {
    const z = t.z * k;
    w.x.forEach((x, i) => { const lay = w.lay ? w.lay[i % w.lay.length] : [0]; for (const o of lay) { add(road, x, w.y, z + o * k, w.r, k); } });
    if (t.wheeled) { continue; }                                                        // an armored car: its tires are all there is
    const [dr, id] = t.drive === 'back' ? [t.back, t.front] : [t.front, t.back];
    add(drive, dr[0], dr[1], z, dr[2], k); add(idle, id[0], id[1], z, id[2], k);
    if (small) { for (const [x, y, r] of t.rollers) { add(small, x, y, z, r, k); } }
    links(line, t, k, far, P, N, C, H, G);
  }
  // the arms between hull and wheels, where they move: they belong to neither
  if (d.arms) { for (const k of [-1, 1]) { const m = new Mesher(); d.arms(m, k); const g = m.geometry(), [p, n, q] = ['position', 'normal', 'color'].map((e) => g.attributes[e].array); for (let i = 0; i < p.length; i += 3) { P.push(p[i], p[i + 1], p[i + 2]); N.push(n[i], n[i + 1], n[i + 2]); C.push(q[i], q[i + 1], q[i + 2]); H.push(0, 0, 1e-6, k); G.push(0, 0); } } }
  const g = new BufferGeometry();
  for (const [name, a, n] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['hub', H, 4], ['go', G, 2]]) { g.setAttribute(name, new Float32BufferAttribute(a, n)); }
  g.computeBoundingSphere();
  return { g, pitch: line.pitch, count: Math.round(line.len / line.pitch) };
}

/**
 * Running gear for a hull that tips on its suspension (the Strv 103): the road wheels stay on the ground, and the sprocket,
 * the idler and the rollers go with the hull, so the track runs another way at every angle. It is worked out at a few of
 * them (KEYS, rad); between two the shader goes from one to the next.
 */
export const KEYS = Array.from({ length: 9 }, (_, i) => ((i - 4) * 3.5 * Math.PI) / 180);
export const PIVOT = 0.8, RISE = 0.5;                                                  // m: the height it tips about, and how far it lifts itself for each radian to clear its wheels
export const tipped = (q) => { const c = Math.cos(q), s = Math.sin(q); return ([x, y, ...more]) => [x * c - (y - PIVOT) * s, PIVOT + RISE * Math.abs(q) + x * s + (y - PIVOT) * c, ...more]; };
export function tippedDesign(d, q, count) { const f = tipped(q), t = d.track; return { ...d, arms: (m, k) => d.arm(m, k, f), track: { ...t, count, front: f(t.front), back: f(t.back), rest: t.rest.map(f), rollers: t.rollers?.map(f) } }; }
export function gears(d, far) {
  const flat = gear(tippedDesign(d, 0), far), at = KEYS.map((q) => (q ? gear(tippedDesign(d, q, flat.count), far).g : flat.g));
  // pairs of neighbours, sharing what they hold
  const pairs = at.slice(1).map((b, i) => { const g = new BufferGeometry(); for (const [n, v] of Object.entries(at[i].attributes)) { g.setAttribute(n, v); } for (const n of ['position', 'hub', 'go']) { g.setAttribute(`${n}B`, b.attributes[n]); } g.boundingSphere = b.boundingSphere; return g; });
  return { ...flat, at, pairs };
}

function links(line, t, k, far, P, N, C, H, G) {
  const n = t.count || Math.round(line.len / (t.pitch || 0.15)), pitch = line.pitch = line.len / n, W = t.w / 2, z = t.z * k, m = new Mesher();
  const place = (s, v) => { const p = line.at(s), a = line.at(s - 0.03), b = line.at(s + 0.03), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - ((b[1] - a[1]) / l) * v, p[1] + ((b[0] - a[0]) / l) * v]; };   // outward is to the left of the way it runs
  const push = (geo, s0) => { const p = geo.attributes.position.array, nn = geo.attributes.normal.array, q = geo.attributes.color.array; for (let i = 0; i < p.length; i += 3) { const a = place(s0 + p[i], p[i + 1]), b = place(s0 + p[i] + pitch, p[i + 1]), e = 0.02, f = place(s0 + p[i] + e, p[i + 1]), l = Math.hypot(f[0] - a[0], f[1] - a[1]) || 1, tx = (f[0] - a[0]) / l, ty = (f[1] - a[1]) / l; P.push(a[0], a[1], p[i + 2] + z); N.push(nn[i] * tx - nn[i + 1] * ty, nn[i] * ty + nn[i + 1] * tx, nn[i + 2]); C.push(q[i], q[i + 1], q[i + 2]); H.push(0, 0, 0, k); G.push(b[0] - a[0], b[1] - a[1]); } };
  // u along, v out, z across: in the belt's own flat world
  const L = pitch, dark = '#45423a', worn = '#6d685c', style = t.style || 'steel';
  if (far) { m.box(0, L * 2, -0.02, 0.04, -W, W, dark); const geo = m.geometry(); for (let i = 0; i < n; i += 2) { push(geo, i * pitch); } return; }
  const lug = (u0, u1, v0, v1, z0, z1, c) => { m.quad([u0, v1, z0], [u1, v1, z0], [u1, v1, z1], [u0, v1, z1], [0, 1, 0], c); m.quad([u0, v0, z0], [u0, v1, z0], [u0, v1, z1], [u0, v0, z1], [-1, 0, 0], shade(c, 0.8)); m.quad([u1, v0, z0], [u1, v1, z0], [u1, v1, z1], [u1, v0, z1], [1, 0, 0], shade(c, 0.8)); for (const [q, n] of [[z0, -1], [z1, 1]]) { m.quad([u0, v0, q], [u1, v0, q], [u1, v1, q], [u0, v1, q], [0, 0, n], shade(c, 0.9)); } };
  lug(L * 0.03, L * 0.9, -0.016, 0.022, -W, W, dark); m.quad([L * 0.03, -0.016, -W], [L * 0.9, -0.016, -W], [L * 0.9, -0.016, W], [L * 0.03, -0.016, W], [0, -1, 0], shade(dark, 0.9));
  if (style === 'steel') { lug(L * 0.34, L * 0.56, 0.022, 0.058, -W * 0.98, W * 0.98, worn); }
  if (style === 'german') { lug(L * 0.2, L * 0.42, 0.022, 0.056, -W * 0.98, W * 0.98, worn); two((s) => lug(L * 0.42, L * 0.86, 0.022, 0.044, s > 0 ? W * 0.45 : -W * 0.62, s > 0 ? W * 0.62 : -W * 0.45, worn)); }
  if (style === 'pad') { two((s) => lug(L * 0.14, L * 0.8, 0.022, 0.056, s > 0 ? W * 0.1 : -W * 0.86, s > 0 ? W * 0.86 : -W * 0.1, '#34332e')); two((s) => lug(L * 0.86, L * 1.06, -0.012, 0.03, s > 0 ? W * 0.8 : -W, s > 0 ? W : -W * 0.8, worn)); }
  for (const o of t.horns || [0]) { const q = [[L * 0.3, -0.016, 0.028], [L * 0.7, -0.016, 0.028], [L * 0.57, -0.1, 0.012], [L * 0.43, -0.1, 0.012]]; two((s) => m.quad(...q.map(([u, v, e]) => [u, v, o + e * s]), [0, 0, s], worn)); m.quad([q[0][0], q[0][1], o - 0.028], [q[3][0], q[3][1], o - 0.012], [q[3][0], q[3][1], o + 0.012], [q[0][0], q[0][1], o + 0.028], [-1, 0, 0], worn); m.quad([q[1][0], q[1][1], o - 0.028], [q[2][0], q[2][1], o - 0.012], [q[2][0], q[2][1], o + 0.012], [q[1][0], q[1][1], o + 0.028], [1, 0, 0], worn); }
  const geo = m.geometry(); for (let i = 0; i < n; i++) { push(geo, i * pitch); }
}

/* ------------------------------------------------------------------ more plate */

/** Thick plate: corners (three or more, flat) pushed out by a vector. */
export const plate = (m, pts, out, c) => { const b = pts.map((p) => p.map((v, i) => v + out[i])); m.solid([pts, b, ...pts.map((p, i) => { const j = (i + 1) % pts.length; return [p, pts[j], b[j], b[i]]; })], c); };
/** Move everything built so far. */
export const shift = (m, [dx, dy, dz]) => { for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] -= dx; m.pos[i + 1] -= dy; m.pos[i + 2] -= dz; } return m; };
/** Side skirts as a row of sheets along x: tops and bottoms as [x, y top, y bottom], front to back. */
export const skirts = (m, k, z, cuts, c, t = 0.012, gap = 0.012) => { for (let i = 0; i < cuts.length - 1; i++) { const [a, at, ab] = cuts[i], [b, bt, bb] = cuts[i + 1]; plate(m, [[a - gap, at, z * k], [b + gap, bt, z * k], [b + gap, bb, z * k], [a - gap, ab, z * k]], [0, 0, t * k], i % 2 ? shade(c, 0.95) : c); } };

/* ------------------------------------------------------------------ cast turrets */

/** A smooth curve through [x, y]... that never overshoots; x may run either way. */
export function curve(pts) {
  const p = pts[0][0] < pts[pts.length - 1][0] ? pts : [...pts].reverse(), n = p.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) { d.push((p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0])); }
  for (let i = 0; i < n; i++) { m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])); }
  return (x) => { if (x <= p[0][0]) { return p[0][1]; } if (x >= p[n - 1][0]) { return p[n - 1][1]; } let i = 0; while (p[i + 1][0] < x) { i++; } const h = p[i + 1][0] - p[i][0], u = (x - p[i][0]) / h, a = 1 - u; return p[i][1] * a * a * (1 + 2 * u) + p[i + 1][1] * u * u * (3 - 2 * u) + h * u * a * (m[i] * a - m[i + 1] * u); };
}

/** More points between corners, on a smooth line through them. */
export const sweep = (p, n = 4) => p.flatMap((b, i) => { if (i === p.length - 1) { return [b]; } const a = p[Math.max(0, i - 1)], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; return Array.from({ length: n }, (_, f) => { const u = f / n; return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u)); }); });

/**
 * A casting as a founder would sweep it: its plan `out` [[x, half width]...] from nose to tail, the
 * height of its spine `spine` [[x, y]...], and one cross-section `sect` [[share of the half width,
 * share of the height]...] from the foot to the middle, stretched to fit at every x. `y0`: its foot.
 * Gives `put(m, c)`, `top(x, z)`: how high it stands there, and `rings(ys)`: its outline at some heights.
 */
export function casting({ out, spine, sect, y0, fine = 2 }) {
  const H = curve(spine), S = sweep(out, fine), n = out.length, wide = curve(out.filter(([x], i) => !i || x < out[i - 1][0] - 1e-4)), inv = curve([...sect].filter(([, h], i) => !i || h >= 0).map(([w, h]) => [w, h]).filter(([w], i, a) => !i || a.slice(0, i).every(([q]) => q > w)));
  const top = (x, z) => { const w = Math.min(1, Math.abs(z) / Math.max(0.01, wide(x))); return y0 + (H(x) - y0) * inv(w); };
  return {
    top, H, wide,
    put(m, c, deg = 40) { m.soft(deg, () => m.skin(S.map(([x, w]) => { const h = H(x) - y0, half = sect.map(([a, b]) => [x, y0 + b * h, a * w]); return [...half, ...[...half].reverse().slice(1).map(([p, q, r]) => [p, q, -r])]; }), c)); },
    rings(ys, k = 9) { return ys.map((y) => { const ok = []; for (let i = 0; i <= 80; i++) { const x = out[0][0] + ((out[n - 1][0] - out[0][0]) * i) / 80; if (H(x) > y + 0.004) { ok.push(x); } } const a = ok[0], b = ok[ok.length - 1]; return Array.from({ length: k }, (_, i) => { const x = a + ((b - a) * (1 - Math.cos((i / (k - 1)) * Math.PI))) / 2, v = (y - y0) / (H(x) - y0); let w = 0; for (let q = 1; q >= 0; q -= 0.01) { if (inv(q) >= v) { w = q; break; } } return [x, y, Math.max(0.01, w * wide(x))]; }); }); },
  };
}

/* ------------------------------------------------------------------ hit zones: closed convex shapes as planes */

/**
 * The outside of a body given by its rings (as Mesher.skin takes them), as planes { n, d, face }. Where a shell
 * strikes, and at what angle, is the shape you see. How thick each plate is stands in plates.js.
 */
export function zones(rings, part, { nose = 0.62, roof = part === 'hull' ? 0.9 : 0.82, all } = {}) {
  const out = [], P = rings.flat(), o = P.reduce((s, p) => s.map((v, i) => v + p[i] / P.length), [0, 0, 0]);
  const add = (a, b, c) => {
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]); let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n); if (l < 1e-7) { return; } n = n.map((v) => v / l);
    const mid = [0, 1, 2].map((i) => (a[i] + b[i] + c[i]) / 3 - o[i]); if (n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] < 0) { n = n.map((v) => -v); }
    const same = out.find((q) => q.n[0] * n[0] + q.n[1] * n[1] + q.n[2] * n[2] > 0.9995); if (same) { return; }
    const d = Math.max(...P.map((p) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2])), flat = Math.hypot(n[0], n[2]) || 1;
    let face = all || (n[1] < -0.9 ? 'roof' : n[1] > roof && !(part === 'hull' && n[0] > 0.12) ? 'roof' : n[0] / flat > nose ? 'front' : n[0] / flat < -nose ? 'rear' : 'side');
    out.push({ n, d, face });
  };
  for (let i = 0; i < rings.length - 1; i++) { const A = rings[i], B = rings[i + 1]; A.forEach((a, j) => { const k = (j + 1) % A.length; add(a, A[k], B[k]); add(a, B[k], B[j]); }); }
  for (const r of [rings[0], rings[rings.length - 1]]) { for (let i = 1; i < r.length - 1; i++) { add(r[0], r[i], r[i + 1]); } }
  return out;
}
/** Right halves to whole rings. */
export const whole = (halves) => halves.map((h) => [...h, ...[...h].reverse().filter((p) => Math.abs(p[2]) > 1e-6).map(([x, y, z]) => [x, y, -z])]);
/** A side profile between two depths, as rings. */
export const slabRings = (p, z0, z1) => [p.map(([x, y]) => [x, y, z0]), p.map(([x, y]) => [x, y, z1])];
/** Each track as a block, from its wheels. */
export const trackZones = (t, w) => [-1, 1].map((k) => { const pts = [], z = t.z * k; for (const [x, y, r] of [t.front, t.back, [w.x[0], w.y, w.r], [w.x[w.x.length - 1], w.y, w.r]]) { for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; pts.push([x + Math.cos(a) * (r + 0.08), y + Math.sin(a) * (r + 0.08)]); } } return zones(slabRings(hull2(pts), z - t.w / 2, z + t.w / 2), 'hull'); });
export function hull2(p) { p.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const c = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (l) => { const h = []; for (const q of l) { while (h.length > 1 && c(h[h.length - 2], h[h.length - 1], q) <= 0) { h.pop(); } h.push(q); } h.pop(); return h; }; return [...half(p), ...half([...p].reverse())]; }
