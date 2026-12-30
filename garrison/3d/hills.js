/*
 * THE HILLS
 * =========
 * How high the land lies outside the city, in 3D only: the flat map knows nothing of it. Hills are put down by hand, some
 * long and some round, with a swell between them, and then made to fit what is there: level by the river, the ponds, the
 * boss's lair and the shooting range, gentle along the tracks (so those run through the valleys), a level terrace under every
 * house, and nothing left of them where the city starts. In the far corner of the forest the land climbs to a mountain: you can drive up it, and see and shoot a long way from the top. No slope is steeper than STEEP, which every tank can climb.
 */
import { nearLine } from './base/world/geom.js';
import { TILE } from './base/world/world.js';
import { ENEMIES } from './base/content/site.js';
import { RANGE_BOX as BOX } from './country.js';

export const STEEP = 0.4;
const M = 8, S = 2.5;                                       // px to the metre; m between the points it is worked out at; rise over run

/** [x, y, half length, half width (tiles), height m, which way it lies]. A hill is flat on top and runs out softly. */
const HILLS = [
  // the fields: low and broad, one with the mill on it
  [12, 18, 13, 12, 9, 0.2], [41, 8, 17, 12, 13, 0], [68, 12, 10, 12, 10, 0.2], [41, 32, 12, 6, 6, 0], [68, 31, 8, 7, 6, 0], [8, 34, 9, 6, 5, 0],
  // the steppe: the big ones
  [97, 9, 9, 11, 13, 0.1], [118, 8, 15, 14, 16, 0], [141, 7, 11, 11, 17, 0.1], [173, 9, 12, 13, 17, 0], [97, 32, 13, 11, 12, 0], [118, 31, 9, 8, 12, 0], [169, 34, 11, 8, 12, 0],
  // the forest: ridges between the tracks
  [131, 38, 9, 8, 13, 0], [130, 60, 9, 7, 13, 0.4], [150, 50, 8, 15, 17, 0.1], [150, 77, 9, 9, 14, 0], [130, 74, 10, 7, 12, 0], [179, 77, 8, 9, 13, 0], [161, 60, 6, 7, 6, 0],
  [142, 30, 8, 5, 9, 0.5], [122, 47, 7, 6, 9, 0.3], [140, 70, 5, 8, 8, 0.2], [141, 52, 4, 8, 7, 0],
  // more to hide behind in the fields and the steppe, and hollows in the big hills to sit in
  [27, 27, 6, 5, 6, 0.4], [55, 30, 5, 6, 6, 0], [80, 12, 5, 9, 7, 0], [108, 33, 5, 8, 8, 0.2], [157, 30, 7, 4, 7, 0], [68, 9, 4, 4, -6, 0], [141, 4, 4, 3, -8, 0], [150, 44, 3, 4, -9, 0],
  // the meadows: banks behind the targets
  [186, 107, 8, 14, 12, 0], [153, 126, 26, 8, 8, 0],
];

/** The mountain: where it is highest (tiles; at the map's edge, where peak.js goes on from it), how high (m), how far its foot reaches (m), and half the width of the top. */
export const MOUNTAIN = { x: 181, y: 41, h: 56, foot: 150, top: 7 };
/** Its shape before the slopes are cut back: spurs and gullies running down from the top. */
const mountain = (x, z) => {
  const dx = x - MOUNTAIN.x * 5, dz = z - MOUNTAIN.y * 5, a = Math.atan2(dz, dx), r = Math.hypot(dx, dz) * (1 + 0.15 * Math.sin(a * 3 + 0.6) + 0.07 * Math.sin(a * 7 + 2)), u = Math.max(0, 1 - Math.max(0, r - MOUNTAIN.top) / MOUNTAIN.foot);
  return MOUNTAIN.h * (0.55 * u * u + 0.45 * u);
};

const soft = (v, a, b) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const outside = (x, z, b) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));

/** Height above the city's streets at (x, z), m. `far`: the land that is drawn, px. */
export function layHills(world, art, far) {
  const X = far.x0 / M, Z = far.y0 / M, nx = Math.ceil((far.x1 - far.x0) / M / S) + 4, nz = Math.ceil((far.y1 - far.y0) / M / S) + 4;
  let h = new Float32Array(nx * nz);
  const t = TILE / M, city = { x0: -1e4, z0: world.city.y0 / M, x1: world.city.x1 / M, z1: 1e4 }, range = { x0: BOX.x0 * t - 4, z0: BOX.y0 * t, x1: BOX.x1 * t, z1: BOX.y1 * t };
  const lair = world.lair, edge = { x0: X, z0: Z, x1: far.x1 / M, z1: far.y1 / M }, ponds = art.filter((a) => a.kind === 'pond'), hills = HILLS.map(([x, y, l, w, a, r]) => [x * t, y * t, l * t, w * t, a, Math.cos(r), Math.sin(r)]);
  const roads = world.roads.map((r) => ({ line: r.line, hw: r.hw, b: r.line.box }));
  const at = (i, j) => h[Math.max(0, Math.min(nz - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = X + i * S, z = Z + j * S; let k = soft(outside(x, z, city), 4, 48);
      if (!k) { continue; }
      const river = nearLine(world.river.line, x * M, z * M).d / M - world.river.hw / M; k *= soft(river, 5, 42);
      k *= soft(outside(x, z, range), 2, 30) * soft(Math.hypot(x - lair.x * t, z - lair.y * t) - lair.r * t, 3, 32);
      const rim = Math.min(x - edge.x0, edge.x1 - x, z - edge.z0, edge.z1 - z), high = mountain(x, z) * k * soft(Math.min(z - edge.z0, edge.z1 - z), 1, 34); k *= soft(rim, 1, 30);
      for (const p of ponds) { k *= soft(Math.hypot(x - p.x / M, z - p.y / M) - p.r / M, 2, 26); }
      if (!k && !high) { continue; }
      let gap = 40; for (const r of roads) { if (x * M > r.b.x0 - 320 && x * M < r.b.x1 + 320 && z * M > r.b.y0 - 320 && z * M < r.b.y1 + 320) { gap = Math.min(gap, nearLine(r.line, x * M, z * M).d / M - r.hw / M); } }
      k *= 0.38 + 0.62 * soft(gap, 0, 30);
      let y = 1.4 + Math.sin(x * 0.045 + z * 0.02) * 0.8 + Math.sin(z * 0.052 - x * 0.017 + 2) * 0.8;
      for (const [cx, cz, l, w, a, c, s] of hills) { const u = ((x - cx) * c + (z - cz) * s) / l, v = ((z - cz) * c - (x - cx) * s) / w, d = u * u + v * v; if (d < 1) { y += a * (1 - d) * (1 - d); } }
      h[j * nx + i] = Math.max(y * k, high + (high > 2 ? Math.min(1, (high - 2) / 8) * y * k * 0.25 : 0));
    }
  }
  // nowhere steeper than a tank can climb: cut back whatever stands too far over its neighbour
  const cut = (i, j, di, dj, d) => { const o = j * nx + i, v = at(i + di, j + dj) + d * S * STEEP; if (h[o] > v) { h[o] = v; } };
  const slopes = () => { for (let n = 0; n < 2; n++) {
    for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { cut(i, j, -1, 0, 1); cut(i, j, 0, -1, 1); cut(i, j, -1, -1, 1.414); cut(i, j, 1, -1, 1.414); } }
    for (let j = nz - 1; j >= 0; j--) { for (let i = nx - 1; i >= 0; i--) { cut(i, j, 1, 0, 1); cut(i, j, 0, 1, 1); cut(i, j, 1, 1, 1.414); cut(i, j, -1, 1, 1.414); } }
  } };
  const smooth = () => { const o = new Float32Array(h.length); for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { o[j * nx + i] = (at(i, j) * 4 + (at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1)) * 2 + at(i - 1, j - 1) + at(i + 1, j - 1) + at(i - 1, j + 1) + at(i + 1, j + 1)) / 16; } } h = o; };
  slopes();
  // a terrace cut into the hill for what is built on it, one for each farm or village; and a scrape where a crew lies in wait
  const lots = [], dug = ENEMIES.flatMap((e) => (e.posts || (e.at ? [e.at] : [])).map(([x, y]) => ({ kind: 'post', x: (x + 0.5) * TILE, y: (y + 0.5) * TILE })));
  for (const a of [...art, ...dug]) {
    if (!(a.kind in FLAT) || !world.countryAt(a.x, a.y)) { continue; }
    const x = a.x / M, z = a.y / M, box = a.kind === 'house', w = box ? a.w / M / 2 : (a.r || 0) / M + FLAT[a.kind], d = box ? a.h / M / 2 : w, c = Math.cos(a.a || 0), s = Math.sin(a.a || 0), R = Math.hypot(w, d) + YARD, cells = [];
    for (let j = Math.floor((z - R - Z) / S); j <= Math.ceil((z + R - Z) / S); j++) { for (let i = Math.floor((x - R - X) / S); i <= Math.ceil((x + R - X) / S); i++) {
      const dx = X + i * S - x, dz = Z + j * S - z, u = Math.abs(dx * c + dz * s), v = Math.abs(dz * c - dx * s);
      if (i >= 0 && j >= 0 && i < nx && j < nz && (box ? Math.hypot(Math.max(0, u - w), Math.max(0, v - d)) < YARD : Math.hypot(dx, dz) < w + YARD)) { cells.push(j * nx + i); }
    } }
    const mine = lots.filter((l) => l.at.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + R + 9)), all = { at: [[x, z, R], ...mine.flatMap((l) => l.at)], cells: [...cells, ...mine.flatMap((l) => l.cells)] };
    for (const l of mine) { lots.splice(lots.indexOf(l), 1); } lots.push(all);
  }
  for (const l of lots) { const y = Math.min(...l.cells.map((o) => h[o])); for (const o of l.cells) { h[o] = y; } }
  slopes(); smooth(); smooth();

  /** Between the points: a quadratic spline, so there is no crease for a track to feel. */
  const height = (x, z) => {
    if (x < city.x1 - 6 && z > city.z0 + 6) { return 0; }
    const u = (x - X) / S, v = (z - Z) / S, i = Math.round(u), j = Math.round(v); if (i < 1 || j < 1 || i > nx - 2 || j > nz - 2) { return 0; }
    const a = u - i, b = v - j, p0 = 0.5 * (0.5 - a) * (0.5 - a), p1 = 0.75 - a * a, p2 = 0.5 * (0.5 + a) * (0.5 + a), o = (j - 1) * nx + i, n = o + nx, q = n + nx;
    return 0.5 * (0.5 - b) * (0.5 - b) * (h[o - 1] * p0 + h[o] * p1 + h[o + 1] * p2) + (0.75 - b * b) * (h[n - 1] * p0 + h[n] * p1 + h[n + 1] * p2) + 0.5 * (0.5 + b) * (0.5 + b) * (h[q - 1] * p0 + h[q] * p1 + h[q + 1] * p2);
  };
  height.city = { x1: city.x1 - 6, z0: city.z0 + 6 }; height.top = h.reduce((a, b) => Math.max(a, b), 0) + 0.1;
  return height;
}

/** What wants level ground, and how far past its own radius, m. YARD: and this much round that. */
const YARD = 6, FLAT = { pond: 0, house: 0, mill: 1, lookout: 3, silos: 12, post: -0.5 };
