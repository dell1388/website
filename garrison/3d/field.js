/*
 * THE STEPPE
 * ==========
 * Where the 5v5 is fought: open country, 800 by 650 m, made for it and nothing else. This file is its plan: how high the
 * land lies, what stands on it and where everybody starts. steppe.js puts it up.
 *
 * It is the same from either end: turned half round about its middle it falls on itself, hills, walls, trees and all, so
 * neither side has the better ground. Only one half is laid out below; `pair` makes the other. Nothing here is left to chance either: every
 * machine that builds it builds the same one (its own seed, no Math.random).
 *
 *   the line        a railway on a bank as high as a tank, from north to south through the middle, with wagons standing on it, three
 *                   crossings and two breaches: cover for whoever stands behind it, on both sides
 *   the kurgans     two great burial mounds either side of the line, with a hollow in the top of each
 *   the balkas      dry gullies, deep enough to drive up unseen, from each start toward the line
 *   the villages    log houses along a street: each side's own lies on its left, a wood on its right
 *   the rest        long folds in the ground, ploughland, stubble with its straw ricks, belts of trees
 *
 * Metres from the middle here, x east and z south. The world it makes counts as every map does: px from the north-west corner, 8 to the metre.
 */
import { smoothLine, nearLine, lineBeyond, pointAt, rectPoly, discPoly, bbox, insideConvex, tooClose, lineNear, hull } from './base/world/geom.js';
import { makeRng, TAU } from './base/core/rng.js';
import { buildNav } from './base/world/nav.js';

const M = 8, TILE = 40;
export const SIZE = { w: 800, h: 650 };                                         // m
const HX = SIZE.w / 2, HZ = SIZE.h / 2;
/** m of land drawn past the edge, where nobody can go. */
export const PAST = 190;

const pair = (list) => [...list, ...list.map(([x, z, ...rest]) => [-x, -z, ...rest])];
/** For things that face some way: the last figure turns with them. */
const pairTurned = (list) => [...list, ...list.map((o) => [-o[0], -o[1], ...o.slice(2, -1), o[o.length - 1] + Math.PI])];
const soft = (v, a, b) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ------------------------------------------------------------------ the plan */

/** Where the five of each side stand before the start: [x, z, facing]. The middle one is yours. */
const WEST = [[-352, -96, 0], [-346, -46, 0], [-340, 4, 0], [-346, 54, 0], [-352, 104, 0]];

/** [x, z, half length, half width, height, which way it lies]: flat on top, running out softly; below zero, a hollow. */
const HILLS = pair([
  [-88, -70, 66, 62, 15, 0.35], [-90, -72, 15, 14, -3.4, 0],                                       // the kurgan, and the hollow in it
  [-238, 6, 34, 112, 8, 0.06], [-226, -96, 26, 34, -3, 0],                                          // the long fold before the start
  [-204, -262, 74, 44, 10, 0.25],                                                                   // the mill's hill
  [-168, 232, 100, 62, 12, -0.15],                                                                  // the height with the wood on it
  [-66, 128, 62, 25, 6.5, 0.45], [-128, 34, 48, 22, 4.5, -0.35], [-26, -262, 24, 58, 6, 0.15], [-150, -132, 46, 18, 4, -0.2],     // folds to fight from
  [-352, -218, 46, 50, 6, 0], [-356, 206, 40, 54, 5, 0],
  // past the edge, to look at
  [-520, -40, 80, 260, 17, 0], [-270, -440, 240, 70, 15, 0.1], [130, -450, 180, 76, 19, -0.05], [-470, 380, 140, 90, 14, 0.4],
]);

const line = (pts, step = 60) => smoothLine(pts.map(([x, z]) => [x * M, z * M]), step);
const turned = (pts) => [...pts].reverse().map(([x, z]) => [-x, -z]);
const whole = (half) => [...half, [0, 0], ...turned(half)];

/** The railway, and m its top is above nothing; the land falls to about level on either side of it. */
export const RAIL = { line: line(whole([[62, -560], [50, -325], [36, -200], [13, -88]])), top: 2.75, half: 3.4 };
/** Where the bank is gone: m along z, and half as wide as the gap. */
const BREACH = [[-104, 13], [104, 13]];
/** The gullies: down their middle. They start in the fold behind which a side starts, and end just short of the line. */
const BALKA = [[-318, 142], [-262, 116], [-208, 104], [-152, 88], [-104, 64], [-60, 44], [-26, 42]];
const BALKAS = [line(BALKA), line(BALKA.map(([x, z]) => [-x, -z]))], DEEP = 5;

/** Tracks: across the middle, and one round by each village. */
const ROUND = [[-338, 14], [-306, -84], [-232, -170], [-166, -206], [-108, -214], [-50, -210], [36, -204], [104, -186], [190, -152], [262, -124], [312, -78], [338, -14]];
export const TRACKS = [
  { line: line(whole([[-620, 60], [-400, 40], [-338, 14], [-252, -24], [-160, 6], [-72, -8]])), hw: 2.6 },
  { line: line(ROUND), hw: 2.3 }, { line: line(ROUND.map(([x, z]) => [-x, -z])), hw: 2.3 },
  { line: line([[-232, -170], [-262, -240], [-300, -325], [-330, -560]]), hw: 1.9 }, { line: line([[232, 170], [262, 240], [300, 325], [330, 560]]), hw: 1.9 },
];

/** Level ground: [x, z, radius, height, m over which it runs out]. */
const LEVEL = pair([[-110, -214, 64, 1.4, 46]]);

/** Fields: [x, z, w, h, turn, kind]. 0 stubble, 1 plough, 2 winter wheat. */
export const FIELDS = pairTurned([
  [-300, -52, 96, 116, 0, 0.05], [-172, -64, 84, 74, 1, 0.12], [-292, -170, 100, 84, 2, -0.1], [-206, 40, 92, 66, 2, -0.18], [-40, -140, 86, 74, 0, 0.2],
  [92, -268, 84, 88, 0, -0.06], [-318, 236, 120, 100, 1, 0.1], [-130, 128, 60, 48, 0, 0.35],
].map(([x, z, w, h, k, a]) => [x, z, w, h, k, a]));

/** Belts of trees between the fields: down their middle, and how many rows. */
const BELTS = [
  [[[-352, -112], [-296, -118], [-242, -122]], 4], [[[-122, -30], [-128, 0], [-150, 24]], 3], [[[14, -300], [18, -262], [16, -236]], 4],
  [[[-262, 72], [-232, 78], [-196, 74]], 3], [[[-92, 176], [-46, 186], [-2, 180]], 4], [[[-24, -128], [-60, -100], [-84, -112]], 2],
];
/** Woods: [x, z, half length, half width, turn]. */
const WOODS = [[-172, 226, 88, 54, -0.15], [-300, 296, 60, 26, 0], [-30, 306, 50, 18, 0]];

/** Half cover put where it is wanted: [kind, x, z, length m, which way it runs]. */
const COVER = [
  // on the fold, for whoever stays back
  ['bank', -228, -58, 11, 1.62], ['bank', -226, 24, 11, 1.5], ['bank', -230, 78, 11, 1.7], ['bank', -186, -14, 10, 1.4],
  // round the kurgan's top and at its foot
  ['bank', -70, -66, 10, 1.75], ['bank', -88, -52, 10, 0.2], ['logs', -48, -38, 9, 1.1], ['bank', -34, -88, 10, 1.4],
  // the south
  ['bank', -50, 118, 11, 2.1], ['logs', -104, 148, 9, 0.5], ['trunk', -88, 202, 9, 1.0], ['bank', -40, 214, 11, 1.7], ['logs', -26, 164, 9, 1.5],
  // the north, beyond the houses
  ['bank', -20, -232, 11, 1.6], ['lowwall', -30, -190, 12, 1.3], ['bank', -34, -272, 11, 1.7], ['logs', 78, -224, 9, 0.8], ['bank', 92, -160, 11, 1.2],
];
/** What was left here by the last ones: [x, z, facing]. */
const WRECKS = [[-52, -14, 0.5], [-142, 60, 2.4], [-24, 112, -0.6], [-64, -176, 1.2], [58, -176, 2.9], [-198, 142, 0.2], [-180, -36, 3.4], [-12, -56, 1.9]];
/** Boulders: [x, z, radius m]. */
const ROCKS = [[-34, 66, 3.4], [-118, -112, 3.0], [-60, 84, 2.6], [-140, 168, 3.3], [-262, 168, 2.8], [-58, -238, 2.9], [70, -120, 3.2], [128, -120, 2.7], [-286, 40, 2.6], [-20, 232, 3]];

/* ------------------------------------------------------------------ how high the land lies */

const S = 2.5;                                                                   // m between the points it is worked out at
/** No slope is steeper than this, rise over run: every tank climbs it. */
export const STEEP = 0.4;

/** `lots`: { x, z, w, d, a } of what wants level ground under it. Returns height(x, z), m, in metres from the map's corner. */
function layLand(lots) {
  const nx = Math.round((SIZE.w / 2 + PAST) / S) * 2 + 1, nz = Math.round((SIZE.h / 2 + PAST) / S) * 2 + 1, N = nx * nz, X = -((nx - 1) / 2) * S, Z = -((nz - 1) / 2) * S; let h = new Float32Array(N);
  const hills = HILLS.map(([x, z, l, w, a, r]) => [x, z, l, w, a, Math.cos(r), Math.sin(r), Math.max(l, w)]), off = (l, x, z, most) => (lineBeyond(l, x * M, z * M) > most * M ? most : nearLine(l, x * M, z * M).d / M);
  const at = (i, j) => h[Math.max(0, Math.min(nz - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  /** The other half is this one turned round, to the last digit. */
  const mirror = () => { for (let o = 0; o < N / 2; o++) { h[N - 1 - o] = h[o]; } };

  for (let o = 0; o <= N / 2; o++) {
    const x = X + (o % nx) * S, z = Z + Math.floor(o / nx) * S, rail = off(RAIL.line, x, z, 80);
    // the same on both sides of the middle: a cosine is
    let y = 1.5 + Math.cos(x * 0.021 + z * 0.013) * 1.0 + Math.cos(x * 0.034 - z * 0.027) * 0.8 + Math.cos(x * 0.061 + z * 0.052) * 0.4;
    for (const [cx, cz, l, w, a, c, s, R] of hills) { const ex = x - cx, ez = z - cz; if (ex > R || ex < -R || ez > R || ez < -R) { continue; } const u = (ex * c + ez * s) / l, v = (ez * c - ex * s) / w, d = u * u + v * v; if (d < 1) { y += a * (1 - d) * (1 - d); } }
    for (const [cx, cz, r, to, run] of LEVEL) { const d = Math.hypot(x - cx, z - cz); if (d < r + run) { y = to + (y - to) * soft(d, r, r + run); } }
    y = 0.35 + (y - 0.35) * soft(rail, 8, 58);
    for (const b of BALKAS) { const d = off(b, x, z, 24); if (d < 20) { const e = nearLine(b, x * M, z * M).s / b.total; y -= DEEP * (1 - soft(d, 3.5, 17)) * soft(e, 0, 0.12) * soft(1 - e, 0, 0.1); } }
    if (rail < 40) {
      // the bank; long ramps up to it where a track crosses; nothing left of it where it was blown up
      let ramp = 6; for (const t of TRACKS) { const d = off(t.line, x, z, 14); if (d < 13) { ramp = Math.max(ramp, 6 + 17 * (1 - soft(d, 3.5, 13))); } }
      let up = 1 - soft(rail, RAIL.half, RAIL.half + ramp); for (const [bz, w] of BREACH) { up *= soft(Math.abs(z - bz), w - 6, w + 5) * 0.86 + 0.14; }
      y += (RAIL.top - y) * up;
    }
    h[o] = -1 + (y + 1) * soft(Math.min(HX + PAST - Math.abs(x), HZ + PAST - Math.abs(z)), 4, 70);                  // level at last, where the plain takes over
  }
  mirror();
  const cut = (i, j, di, dj, d) => { const o = j * nx + i, v = at(i + di, j + dj) + d * S * STEEP; if (h[o] > v) { h[o] = v; } };
  const slopes = () => { for (let n = 0; n < 2; n++) {
    for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { cut(i, j, -1, 0, 1); cut(i, j, 0, -1, 1); cut(i, j, -1, -1, 1.414); cut(i, j, 1, -1, 1.414); } }
    for (let j = nz - 1; j >= 0; j--) { for (let i = nx - 1; i >= 0; i--) { cut(i, j, 1, 0, 1); cut(i, j, 0, 1, 1); cut(i, j, 1, 1, 1.414); cut(i, j, -1, 1, 1.414); } }
  } mirror(); };
  const smooth = () => { const o = new Float32Array(N); for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { o[j * nx + i] = (at(i, j) * 4 + (at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1)) * 2 + at(i - 1, j - 1) + at(i + 1, j - 1) + at(i - 1, j + 1) + at(i + 1, j + 1)) / 16; } } h = o; };
  slopes();
  // a level lot for what is built, cut into the land; one that touches another shares its level
  const YARD = 4, flat = [];
  for (const l of lots) {
    const c = Math.cos(l.a), s = Math.sin(l.a), R = Math.hypot(l.w, l.d) / 2 + YARD, cells = [];
    for (let j = Math.floor((l.z - R - Z) / S); j <= Math.ceil((l.z + R - Z) / S); j++) { for (let i = Math.floor((l.x - R - X) / S); i <= Math.ceil((l.x + R - X) / S); i++) {
      const dx = X + i * S - l.x, dz = Z + j * S - l.z; if (Math.abs(dx * c + dz * s) < l.w / 2 + YARD && Math.abs(dz * c - dx * s) < l.d / 2 + YARD) { cells.push(j * nx + i); }
    } }
    const mine = flat.filter((q) => q.some((o) => cells.includes(o))), all = [...new Set([...cells, ...mine.flat()])]; for (const q of mine) { flat.splice(flat.indexOf(q), 1); } flat.push(all);
  }
  for (const cells of flat) { const y = cells.reduce((a, o) => a + h[o], 0) / cells.length; for (const o of cells) { h[o] = y; } }
  slopes(); smooth(); smooth(); mirror();

  /** Between the points: a quadratic spline, so there is no crease for a track to feel. */
  const ox = X + HX, oz = Z + HZ;
  const height = (x, z) => {
    const u = (x - ox) / S, v = (z - oz) / S, i = Math.round(u), j = Math.round(v); if (i < 1 || j < 1 || i > nx - 2 || j > nz - 2) { return 0; }
    const a = u - i, b = v - j, p0 = 0.5 * (0.5 - a) * (0.5 - a), p1 = 0.75 - a * a, p2 = 0.5 * (0.5 + a) * (0.5 + a), o = (j - 1) * nx + i, n = o + nx, q = n + nx;
    return 0.5 * (0.5 - b) * (0.5 - b) * (h[o - 1] * p0 + h[o] * p1 + h[o + 1] * p2) + (0.75 - b * b) * (h[n - 1] * p0 + h[n] * p1 + h[n + 1] * p2) + 0.5 * (0.5 + b) * (0.5 + b) * (h[q - 1] * p0 + h[q] * p1 + h[q + 1] * p2);
  };
  // the highest there is in each square of BIG m, for lines of sight that pass well over it
  const BIG = 20, bx = Math.ceil(((nx - 1) * S) / BIG) + 1, bz = Math.ceil(((nz - 1) * S) / BIG) + 1, peaks = new Float32Array(bx * bz).fill(-99);
  for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { const v = h[j * nx + i]; for (const di of [-1, 1]) { for (const dj of [-1, 1]) { const a = Math.floor((i * S + di * 1.5 * S) / BIG), b = Math.floor((j * S + dj * 1.5 * S) / BIG); if (a >= 0 && b >= 0 && a < bx && b < bz && v > peaks[b * bx + a]) { peaks[b * bx + a] = v; } } } } }
  height.peak = (x, z) => { const a = Math.floor((x - ox) / BIG), b = Math.floor((z - oz) / BIG); return a < 0 || b < 0 || a >= bx || b >= bz ? 0 : peaks[b * bx + a]; };
  height.big = BIG; height.ox = ox; height.oz = oz; height.top = h.reduce((a, b) => Math.max(a, b), 0) + 0.1;
  return height;
}

/* ------------------------------------------------------------------ what stands on it */

/** Everything solid, and all there is to draw: { world, art, trees, height, starts }. */
export function layField() {
  const W = SIZE.w * M / TILE, H = SIZE.h * M / TILE, pxW = SIZE.w * M, pxH = SIZE.h * M, rng = makeRng(19430712);
  const buckets = Array.from({ length: W * H }, () => null), solids = [], art = [], trees = [], lots = [];
  const edge = { x0: 6, y0: 6, x1: pxW - 6, y1: pxH - 6 };
  const world = {
    W, H, pxW, pxH, solids, edge, parked: [], rooms: [], roads: [], tracks: [], safeY: Infinity, chaseY: Infinity, frontY: 0, isEast: () => false, riverX: () => Infinity, roomAtPx: () => null, inLair: () => false,
    addSolid(poly, low) { const s = { poly, low: !!low, water: false, ...bbox(poly) }; solids.push(s); for (let ty = Math.max(0, Math.floor(s.y0 / TILE)); ty <= Math.min(H - 1, Math.floor(s.y1 / TILE)); ty++) { for (let tx = Math.max(0, Math.floor(s.x0 / TILE)); tx <= Math.min(W - 1, Math.floor(s.x1 / TILE)); tx++) { (buckets[ty * W + tx] ||= []).push(s); } } return s; },
    near: (tx, ty) => (tx < 0 || ty < 0 || tx >= W || ty >= H ? null : buckets[ty * W + tx]),
    offMap: (x, y) => x < edge.x0 || y < edge.y0 || x > edge.x1 || y > edge.y1,
    _hit(x, y, want) { const l = world.near(Math.floor(x / TILE), Math.floor(y / TILE)); return !!l && l.some((s) => want(s) && x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1 && insideConvex(s.poly, x, y)); },
    isWallPx: (x, y) => x < 0 || y < 0 || x > pxW || y > pxH || world._hit(x, y, (s) => !s.low),
    isCoverPx: (x, y) => world._hit(x, y, (s) => s.low),
    isBlockedPx: (x, y) => world.offMap(x, y) || world._hit(x, y, () => true) || world.wrecks.some((w) => insideConvex(w, x, y)),
    countryAt: () => ({ id: 'steppe' }), wrecks: [],
    /** m from the edge of the nearest track; below zero, on it. (x, z): m from the middle. */
    trackGap(x, z) { let d = Infinity; for (const t of TRACKS) { if (lineBeyond(t.line, x * M, z * M) / M - t.hw < d) { d = Math.min(d, nearLine(t.line, x * M, z * M).d / M - t.hw); } } return d; },
  };

  const px = (x, z) => [(x + HX) * M, (z + HZ) * M], starts = pairTurned(WEST);
  const railOff = (x, z) => nearLine(RAIL.line, x * M, z * M).d / M, balkaOff = (x, z) => Math.min(...BALKAS.map((b) => nearLine(b, x * M, z * M).d / M));
  /** Put it down here, and its twin on the other side. w, h: m. `solid`: '' tall, 'low' half cover, null for nothing in the way. */
  const put = (kind, x, z, w, h, a, solid, more = {}, shape = null) => {
    const seed = rng();
    for (const k of [1, -1]) {
      const [X, Y] = px(x * k, z * k), t = a + (k < 0 ? Math.PI : 0), poly = shape ? shape.map(([u, v]) => [X + u * k * M, Y + v * k * M]) : rectPoly(X, Y, w * M, h * M, t), b = bbox(poly);
      if (solid !== null) { world.addSolid(poly, solid === 'low'); }
      art.push({ kind, x: X, y: Y, w: w * M, h: h * M, r: Math.max(w, h) / 2 * M, a: t, poly, seed, solid, box: { x0: b.x0 - 14, y0: b.y0 - 14, x1: b.x1 + 14, y1: b.y1 + 14 }, ...more });
    }
  };
  /** Is there room? `gap` m to anything solid, `road` to a track, `rail` to the bank. */
  const fits = (x, z, w, h, a, { gap = 7, road = 2, rail = 14, start = 26 } = {}) => {
    const [X, Y] = px(x, z), p = rectPoly(X, Y, w * M, h * M, a), b = bbox(p), g = gap * M;
    if (b.x0 < 12 * M || b.y0 < 12 * M || b.x1 > pxW - 12 * M || b.y1 > pxH - 12 * M) { return false; }
    if (starts.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < start) || railOff(x, z) < rail + Math.max(w, h) / 2) { return false; }
    if (TRACKS.some((t) => lineNear(p, t.line, (t.hw + road) * M))) { return false; }
    for (let ty = Math.floor((b.y0 - g) / TILE); ty <= (b.y1 + g) / TILE; ty++) { for (let tx = Math.floor((b.x0 - g) / TILE); tx <= (b.x1 + g) / TILE; tx++) { const l = world.near(tx, ty); if (l && l.some((s) => tooClose(p, s.poly, g))) { return false; } } }
    return true;
  };
  const lot = (x, z, w, d, a) => { lots.push({ x, z, w, d, a }, { x: -x, z: -z, w, d, a }); };
  const LOWS = { lowwall: 1.5, logs: 2.5, bank: 2.5, trunk: 1.4 };
  const low = (kind, x, z, L, a) => put(kind, x, z, L, LOWS[kind], a, 'low', { tone: 3 });
  const rock = (x, z, r) => { const pts = hull(Array.from({ length: 9 }, (_, i) => { const q = (i / 9) * TAU, k = r * rng.range(0.78, 1.08); return [Math.cos(q) * k, Math.sin(q) * k * 0.86]; })); put('rock', x, z, r * 2, r * 2, 0, '', { r: r * M }, pts); };

  /* ---------------------------------------------------------------- the line: wagons where they were left, and a hut */
  const along = (z) => { let lo = 0, hi = RAIL.line.total; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (pointAt(RAIL.line, m).y / M < z) { lo = m; } else { hi = m; } } const p = pointAt(RAIL.line, lo); return { x: p.x / M, z: p.y / M, a: p.a }; };
  [[-25, 0], [-39.5, 1], [-54, 2], [-134, 3], [-148.5, 3], [-238, 2], [-252.5, 0]].forEach(([z, type]) => { const p = along(z); put('wagon', p.x, p.z, 13, 3.3, p.a, '', { type }); });
  put('house', 21, -20, 9.4, 7, 0.16, '', { state: 'roof', tone: 0 }); lot(21, -20, 9.4, 7, 0.16);

  /* ---------------------------------------------------------------- the village, the mill */
  const house = (x, z, w, h, a, more) => { if (!fits(x, z, w, h, a, { gap: 5.5, road: 2.2 })) { return false; } put('house', x, z, w, h, a, '', { state: 'roof', tone: 5, logs: true, ...more }); lot(x, z, w, h, a); return true; };
  put('church', -92, -236, 9, 14, 0.06, ''); lot(-92, -236, 9, 14, 0.06);
  put('house', -140, -246, 27, 10.5, 0.1, '', { state: 'roof', tone: 1 }); lot(-140, -246, 27, 10.5, 0.1);                    // the farm's barn
  const street = TRACKS[1].line, mid = nearLine(street, -112 * M, -213 * M).s / M;
  for (const side of [-1, 1]) {
    for (let s = mid - 58; s < mid + 58; s += rng.range(17, 23)) {
      const p = pointAt(street, s * M), w = rng.range(8.6, 11.5), h = rng.range(7, 8.6), back = 2.3 + h / 2 + rng.range(4.5, 7.5), a = p.a + rng.range(-0.08, 0.08), nx = -Math.sin(p.a) * side, nz = Math.cos(p.a) * side, x = p.x / M + nx * back, z = p.y / M + nz * back;
      if (!house(x, z, w, h, a)) { continue; }
      // a fence round the yard behind it
      const f = back + h / 2 + 8; if (rng() < 0.7) { const X = p.x / M + nx * f, Z = p.y / M + nz * f; if (fits(X, Z, 11, 1, a, { gap: 1.5 })) { put('fence', X, Z, 11, 0.5, a, 'low'); } }
    }
  }
  const disc = discPoly(0, 0, 4.25, 12); put('mill', -206, -262, 8.5, 8.5, 0, '', { r: 8 * M }, disc); lot(-206, -262, 9, 9, 0);

  /* ---------------------------------------------------------------- cover put by hand */
  for (const [k, x, z, L, a] of COVER) { low(k, x, z, L, a); }
  for (const [x, z, a] of WRECKS) { put('wreck', x, z, 6.8, 3.5, a, ''); }
  for (const [x, z, r] of ROCKS) { rock(x, z, r); }

  /* ---------------------------------------------------------------- ricks on the stubble, and more half cover wherever the ground is bare */
  for (const [x, z, w, h, k, a] of FIELDS.slice(0, FIELDS.length / 2)) {
    if (k !== 0) { continue; }
    for (let i = 0; i < 9; i++) { const u = rng.range(-0.4, 0.4) * w, v = rng.range(-0.4, 0.4) * h, X = x + u * Math.cos(a) - v * Math.sin(a), Z = z + u * Math.sin(a) + v * Math.cos(a), t = a + rng.range(-0.15, 0.15); if (fits(X, Z, 9, 4.4, t, { gap: 24, road: 4 }) && balkaOff(X, Z) > 24) { put('rick', X, Z, 9, 4.4, t, ''); } }
  }
  for (let i = 0; i < 900; i++) {
    const x = rng.range(-HX + 20, HX - 20), z = rng.range(-HZ + 14, 0), a = rng() * Math.PI, roll = rng(), L = rng.range(7.5, 11); if (z > -3 && x > 0) { continue; }
    const wood = WOODS.some(([cx, cz, l, w]) => Math.hypot((-x - cx) / l, (-z - cz) / w) < 1.05); if (balkaOff(x, z) < 15 || !fits(x, z, L, 3, a, { gap: wood ? 20 : 34, road: 3 })) { continue; }
    if (roll < 0.16) { rock(x, z, rng.range(2.2, 3.4)); } else { low(wood ? (roll < 0.6 ? 'trunk' : 'logs') : roll < 0.62 ? 'bank' : 'logs', x, z, L, a); }
  }

  /* ---------------------------------------------------------------- holes shells made */
  for (let i = 0; i < 150; i++) {
    const x = rng.range(-HX - 40, HX + 40), z = rng.range(-HZ - 30, 0), r = 1.2 + rng() ** 2 * 2.6; if (railOff(x, z) < 12 || world.trackGap(x, z) < r + 1 || Math.hypot(x + 110, z + 214) < 70) { continue; }
    if (solids.some((s) => { const [X, Y] = px(x, z); return X > s.x0 - r * M - 16 && X < s.x1 + r * M + 16 && Y > s.y0 - r * M - 16 && Y < s.y1 + r * M + 16; })) { continue; }
    put('crater', x, z, r * 2, r * 2, 0, null, { r: r * M });
  }

  /* ---------------------------------------------------------------- trees: { x, z (m from the corner), kind, n (which of its kind, and how it is turned) } */
  const free = (x, z, r) => { const [X, Y] = px(x, z); return railOff(x, z) > 9 && world.trackGap(x, z) > r * 0.5 + 0.6 && balkaOff(x, z) > 6 && !starts.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 13) && ![0, 1, 2, 3, 4, 5, 6].some((k) => world._hit(X + (k && Math.cos(k * 1.05) * 14), Y + (k && Math.sin(k * 1.05) * 14), () => true)); };
  const plant = (kind, x, z, r) => { const n = Math.floor(rng() * 1000); if (!free(x, z, r)) { return; } for (const k of [1, -1]) { trees.push({ kind, x: (x * k + HX), z: (z * k + HZ), r, n: n % 1000 }); } };
  for (const [pts, rows] of BELTS) { const l = line(pts, 30); for (let k = 0; k < rows; k++) { for (let s = 0; s < l.total; s += rng.range(3.2, 5) * M) { const p = pointAt(l, s), o = (k - (rows - 1) / 2) * 4 + rng.range(-0.7, 0.7); plant(rng() < 0.72 ? 'birch' : 'bare', p.x / M - Math.sin(p.a) * o, p.y / M + Math.cos(p.a) * o, rng.range(3.2, 4.6)); } } }
  for (const [cx, cz, l, w, a] of WOODS) {
    const n = Math.round((l * w * Math.PI) / 25), c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < n; i++) { const q = rng() * TAU, d = Math.sqrt(rng()), u = Math.cos(q) * d * l, v = Math.sin(q) * d * w; plant(rng() < 0.62 ? 'pine' : rng() < 0.5 ? 'fir' : 'birch', cx + u * c - v * s, cz + u * s + v * c, rng.range(3, 4.4)); }
  }
  // telegraph poles along the line
  for (let z = -300; z < 0; z += 42) { const p = along(z), x = p.x - Math.sin(p.a) * 8.6, y = p.z + Math.cos(p.a) * 8.6; if (world.trackGap(x, y) < 1) { continue; } for (const k of [1, -1]) { trees.push({ kind: 'pole', x: x * k + HX, z: y * k + HZ, r: 1, n: 100 }); } }
  for (let i = 0; i < 520; i++) {
    const x = rng.range(-HX - 60, HX + 60), z = rng.range(-HZ - 60, 0), out = Math.abs(x) > HX || z < -HZ, yard = Math.hypot(x + 110, z + 214) < 78; if (rng() > (out ? 1 : yard ? 0.9 : 0.2)) { continue; }
    if (Math.hypot(x + 88, z + 70) < 46) { continue; }                                        // the kurgan is bare
    if (FIELDS.some(([fx, fz, w, h, , a]) => { const dx = x - fx, dz = z - fz; return Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) < w / 2 + 2 && Math.abs(dz * Math.cos(a) - dx * Math.sin(a)) < h / 2 + 2; })) { continue; }
    plant(yard ? 'bare' : rng() < 0.5 ? 'bare' : rng() < 0.6 ? 'birch' : 'fir', x, z, rng.range(2.6, 4.4));
  }
  // woods past the edge, thick enough to close the view here and there
  for (let i = 0; i < 700; i++) { const x = rng.range(-HX - 150, HX + 150), z = rng.range(-HZ - 150, 0), out = Math.max(Math.abs(x) - HX, -HZ - z); if (out < 24 || Math.cos(x * 0.012 + 1.5) + Math.cos(z * 0.017 - 0.6) < 0.55) { continue; } plant(rng() < 0.7 ? 'fir' : 'birch', x, z, rng.range(3.4, 5)); }

  /* ---------------------------------------------------------------- done */
  const nav = buildNav(world, H); world.nav = { ...nav, path: (...a) => nav.path(...a) || [] };
  const height = layLand(lots), five = (l) => l.map(([x, z, a]) => { const [X, Y] = px(x, z); return [X / TILE, Y / TILE, a]; });
  world.spawn = { x: px(...WEST[2])[0], y: px(...WEST[2])[1], angle: 0 };
  return { world, art, trees, height, starts: { west: five(starts.slice(0, 5)), east: five(starts.slice(5)) } };
}

/** From m from the middle to the map's tiles, and the names of places on it. */
export const tiles = ([x, z]) => [((x + HX) * M) / TILE, ((z + HZ) * M) / TILE];
/** Ways across for the crews, west to east, in tiles: by the village, over the middle, by the wood. */
/**
 * How the crews of a 5v5 go about it (bots.js), as seen from the west: [x, z] in metres from lookout to lookout, three ways of each
 * kind for those who start in the north, the middle and the south. The east has the same, turned round.
 */
export const ROUTES = {
  push: [
    [[-160, -184], [-60, -198], [44, -202], [130, -172], [240, -128]],
    [[-160, 2], [-52, -10], [24, 4], [100, 22], [240, 10]],
    [[-130, 156], [-40, 194], [46, 198], [150, 176], [240, 130]],
  ],
  middle: [
    [[-150, -128], [-92, -74], [8, -104], [68, -126], [220, -60]],
    [[-130, 34], [-34, 22], [32, -12], [130, -34], [240, -6]],
    [[-68, 126], [8, 104], [90, 74], [150, 128], [240, 60]],
  ],
  round: [
    [[-226, -256], [-30, -286], [116, -286], [250, -226], [326, -60]],
    [[-276, 130], [-170, 90], [-44, 48], [48, 66], [210, 30]],
    [[-236, 276], [-64, 280], [120, 276], [262, 216], [326, 60]],
  ],
  ridge: [
    [[-204, -250], [-104, -96], [-26, -240], [68, -126], [200, -120]],
    [[-226, 8], [-94, -58], [-22, 24], [90, 74], [226, -8]],
    [[-160, 214], [-68, 126], [26, 106], [150, 128], [204, 200]],
  ],
};
export const PLACES = [['The kurgan', -88, -70], ['The kurgan', 88, 70], ['The village', -110, -196], ['The village', 110, 232], ['The mill', -206, -282], ['The mill', 206, 246], ['The crossing', 0, -4], ['The wood', -172, 226], ['The wood', 172, -226]];
