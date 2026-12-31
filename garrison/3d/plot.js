/*
 * GROUND FOR A 5v5: WHAT EVERY PLAN NEEDS
 * =======================================
 * The maps of the 5v5 (maps.js) are each laid out in a file of their own (field.js, valley.js, vineyard.js). This is what those have in common:
 * the land worked out on a net of points, the outlines hulls meet, and putting things down in twos, so that a map turned
 * half round about its middle falls on itself and neither side has the better ground. A map that isn't the same from both ends says
 * `twin: false` (vineyard.js): there everything is put down once, where it says, and what is fair is for its plan to see to.
 *
 * Nothing here is left to chance: every machine makes the same map (a seed of its own, no Math.random).
 * A plan counts in metres from the middle, x east and z south. The world it makes counts as every map does: px from the north-west corner, 8 to the metre.
 */
import { smoothLine, nearLine, lineBeyond, rectPoly, bbox, insideConvex, tooClose, lineNear, hull } from './base/world/geom.js';
import { TAU } from './base/core/rng.js';

export const M = 8, TILE = 40;
/** No slope anybody can drive on is steeper than this, rise over run: every tank climbs it. */
export const STEEP = 0.4;
/** m between the points the land is worked out at. */
const S = 2.5;

export const pair = (list) => [...list, ...list.map(([x, z, ...rest]) => [-x, -z, ...rest])];
/** For things that face some way: the last figure turns with them. */
export const pairTurned = (list) => [...list, ...list.map((o) => [-o[0], -o[1], ...o.slice(2, -1), o[o.length - 1] + Math.PI])];
export const soft = (v, a, b) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export const line = (pts, step = 60) => smoothLine(pts.map(([x, z]) => [x * M, z * M]), step);
export const turned = (pts) => [...pts].reverse().map(([x, z]) => [-x, -z]);
/** One half of a line that runs through the middle, made whole. */
export const whole = (half) => [...half, [0, 0], ...turned(half)];
/** m from (x, z) to a line, or `most` if it is further off than that. */
export const off = (l, x, z, most) => (lineBeyond(l, x * M, z * M) > most * M ? most : nearLine(l, x * M, z * M).d / M);

/* ------------------------------------------------------------------ how high the land lies */

/**
 * `raw(x, z)`: m, before slopes are eased; `past`: m of land drawn beyond the edge; `lots`: { x, z, w, d, a } of what wants level ground
 * under it; `steep(x, z)`: how steep it may be there, where that isn't STEEP; `twin`: see above. Returns height(x, z), m, in metres from the map's corner.
 */
export function layLand({ size, past, raw, lots, steep = null, twin = true }) {
  const HX = size.w / 2, HZ = size.h / 2, nx = Math.round((size.w / 2 + past) / S) * 2 + 1, nz = Math.round((size.h / 2 + past) / S) * 2 + 1, N = nx * nz, X = -((nx - 1) / 2) * S, Z = -((nz - 1) / 2) * S; let h = new Float32Array(N);
  const at = (i, j) => h[Math.max(0, Math.min(nz - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  /** The other half is this one turned round, to the last digit. */
  const mirror = () => { if (!twin) { return; } for (let o = 0; o < N / 2; o++) { h[N - 1 - o] = h[o]; } };
  const half = twin ? N / 2 : N - 1; for (let o = 0; o <= half; o++) { h[o] = raw(X + (o % nx) * S, Z + Math.floor(o / nx) * S); }
  mirror(); const lim = steep ? new Float32Array(N) : null; if (steep) { for (let o = 0; o <= half; o++) { lim[o] = steep(X + (o % nx) * S, Z + Math.floor(o / nx) * S); if (twin) { lim[N - 1 - o] = lim[o]; } } }
  const cut = (i, j, di, dj, d) => { const o = j * nx + i, v = at(i + di, j + dj) + d * S * (lim ? lim[o] : STEEP); if (h[o] > v) { h[o] = v; } };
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

const LOWS = { lowwall: 1.5, logs: 2.5, bank: 2.5, trunk: 1.4 };

/** An empty map, and the ways to fill it. `starts`: [x, z, facing] of both sides. */
export function plot({ id, size, tracks, starts, rng, twin = true }) {
  const W = size.w * M / TILE, H = size.h * M / TILE, pxW = size.w * M, pxH = size.h * M, HX = size.w / 2, HZ = size.h / 2;
  const buckets = Array.from({ length: W * H }, () => null), solids = [], art = [], lots = [];
  const edge = { x0: 6, y0: 6, x1: pxW - 6, y1: pxH - 6 };
  const world = {
    W, H, pxW, pxH, solids, edge, parked: [], rooms: [], roads: [], tracks: [], safeY: Infinity, chaseY: Infinity, frontY: 0, isEast: () => false, riverX: () => Infinity, roomAtPx: () => null, inLair: () => false,
    addSolid(poly, low, water = false) { const s = { poly, low: !!low, water, ...bbox(poly) }; solids.push(s); for (let ty = Math.max(0, Math.floor(s.y0 / TILE)); ty <= Math.min(H - 1, Math.floor(s.y1 / TILE)); ty++) { for (let tx = Math.max(0, Math.floor(s.x0 / TILE)); tx <= Math.min(W - 1, Math.floor(s.x1 / TILE)); tx++) { (buckets[ty * W + tx] ||= []).push(s); } } return s; },
    near: (tx, ty) => (tx < 0 || ty < 0 || tx >= W || ty >= H ? null : buckets[ty * W + tx]),
    offMap: (x, y) => x < edge.x0 || y < edge.y0 || x > edge.x1 || y > edge.y1,
    _hit(x, y, want) { const l = world.near(Math.floor(x / TILE), Math.floor(y / TILE)); return !!l && l.some((s) => want(s) && x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1 && insideConvex(s.poly, x, y)); },
    isWallPx: (x, y) => x < 0 || y < 0 || x > pxW || y > pxH || world._hit(x, y, (s) => !s.low && !s.water),
    isCoverPx: (x, y) => world._hit(x, y, (s) => s.low),
    isBlockedPx: (x, y) => world.offMap(x, y) || world._hit(x, y, () => true) || world.wrecks.some((w) => insideConvex(w, x, y)),
    countryAt: () => ({ id }), wrecks: [],
    /** m from the edge of the nearest track; below zero, on it. (x, z): m from the middle. */
    trackGap(x, z) { let d = Infinity; for (const t of tracks) { if (lineBeyond(t.line, x * M, z * M) / M - t.hw < d) { d = Math.min(d, nearLine(t.line, x * M, z * M).d / M - t.hw); } } return d; },
  };

  const px = (x, z) => [(x + HX) * M, (z + HZ) * M];
  /** Put it down here, and its twin, if it has one, on the other side. w, h: m. `solid`: '' tall, 'low' half cover, null for nothing in the way. */
  const put = (kind, x, z, w, h, a, solid, more = {}, shape = null) => {
    const seed = rng();
    for (const k of twin ? [1, -1] : [1]) {
      const [X, Y] = px(x * k, z * k), t = a + (k < 0 ? Math.PI : 0), poly = shape ? shape.map(([u, v]) => [X + u * k * M, Y + v * k * M]) : rectPoly(X, Y, w * M, h * M, t), b = bbox(poly);
      if (solid !== null) { world.addSolid(poly, solid === 'low'); }
      art.push({ kind, x: X, y: Y, w: w * M, h: h * M, r: Math.max(w, h) / 2 * M, a: t, poly, seed, solid, box: { x0: b.x0 - 14, y0: b.y0 - 14, x1: b.x1 + 14, y1: b.y1 + 14 }, ...more });
    }
  };
  /** Is there room? `gap` m to anything solid, `road` to a track, `start` to where somebody starts. */
  const fits = (x, z, w, h, a, { gap = 7, road = 2, start = 26 } = {}) => {
    const [X, Y] = px(x, z), p = rectPoly(X, Y, w * M, h * M, a), b = bbox(p), g = gap * M;
    if (b.x0 < 12 * M || b.y0 < 12 * M || b.x1 > pxW - 12 * M || b.y1 > pxH - 12 * M) { return false; }
    if (starts.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < start)) { return false; }
    if (tracks.some((t) => lineNear(p, t.line, (t.hw + road) * M))) { return false; }
    for (let ty = Math.floor((b.y0 - g) / TILE); ty <= (b.y1 + g) / TILE; ty++) { for (let tx = Math.floor((b.x0 - g) / TILE); tx <= (b.x1 + g) / TILE; tx++) { const l = world.near(tx, ty); if (l && l.some((s) => tooClose(p, s.poly, g))) { return false; } } }
    return true;
  };
  return {
    world, art, lots, px, put, fits,
    lot: (x, z, w, d, a) => { lots.push({ x, z, w, d, a }); if (twin) { lots.push({ x: -x, z: -z, w, d, a }); } },
    low: (kind, x, z, L, a) => put(kind, x, z, L, LOWS[kind], a, 'low', { tone: 3 }),
    rock: (x, z, r) => { const pts = hull(Array.from({ length: 9 }, (_, i) => { const q = (i / 9) * TAU, k = r * rng.range(0.78, 1.08); return [Math.cos(q) * k, Math.sin(q) * k * 0.86]; })); put('rock', x, z, r * 2, r * 2, 0, '', { r: r * M }, pts); },
    /** Nothing solid within 14 px of there. */
    clear: (x, z) => { const [X, Y] = px(x, z); return ![0, 1, 2, 3, 4, 5, 6].some((k) => world._hit(X + (k && Math.cos(k * 1.05) * 14), Y + (k && Math.sin(k * 1.05) * 14), () => true)); },
    /** Where the ten start, in tiles: the west's five, then the east's. */
    stand: () => { const five = (l) => l.map(([x, z, a]) => { const [X, Y] = px(x, z); return [X / TILE, Y / TILE, a]; }); return { west: five(starts.slice(0, 5)), east: five(starts.slice(5)) }; },
  };
}
