/*
 * THE VALLEY
 * ==========
 * The other place where the 5v5 is fought, and the steppe's opposite: a river between two rocky ridges, in the snow. As big, 800 by
 * 650 m, but you seldom see far. This file is its plan; winter.js puts it up.
 *
 *   the river       from north to south through the middle, too deep for nearly everybody, with five ways over it: a stone bridge in the
 *                   village, a ford above and one below it, and a timber bridge at either end, near one side's ridge and far from the other's
 *   the ridges      one before each side's start, as high as a house of eight storeys, with a wall of rock along the top. Three passes go through it, and two
 *                   notches just wide enough to look out of, hull down, over the river
 *   the chapel      a hill on each side with a hollow in the top, over the village and the ford
 *   the village     log houses on both banks, right up to the stone bridge: close quarters
 *   the woods       firs along the river and on the slopes, thick enough to lose a tank in
 *   the mountains   all round. Where they come down into the map a rock face is the end of it
 *
 * Like the steppe it is the same from either end, turned half round, and the same on every machine (plot.js).
 */
import { nearLine, pointAt, bbox, insideConvex, hull, rectPoly } from './base/world/geom.js';
import { makeRng, TAU } from './base/core/rng.js';
import { buildNav } from './base/world/nav.js';
import { M, STEEP, pair, pairTurned, soft, line, whole, off, layLand, plot } from './plot.js';

export const SIZE = { w: 800, h: 650 };                                         // m
const HX = SIZE.w / 2, HZ = SIZE.h / 2;
/** m of land drawn past the edge, where nobody can go. */
export const PAST = 190;

/* ------------------------------------------------------------------ the plan */

/** Where the five of each side stand before the start: [x, z, facing]. The middle one is yours. */
const WEST = [[-352, -96, 0], [-346, -46, 0], [-340, 4, 0], [-346, 54, 0], [-352, 104, 0]];

/** The river: down its middle; `hw`: m from there to the bank. */
export const RIVER = { line: line(whole([[60, -600], [128, -500], [182, -410], [158, -325], [124, -238], [92, -170], [50, -106], [16, -46]]), 50), hw: 13.5 };
/** m: the water, below the banks; how deep it is, and how deep on a ford; how far out from the bank the bed slopes. */
export const WATER = -0.85, DEPTH = 1.95, SHOAL = 0.5;
const SHELVE = 8.5;
/** Where a ford is, m along the river, and half as long as it is shallow. */
const at = (x, z) => nearLine(RIVER.line, x * M, z * M).s / M;
const FORDS = [at(53, -110), at(-53, 110)], WADE = 15;
/** The bridges: { x, z, a (the way the river runs under it), w (m wide), kind }. */
const L = 34;                                                                   // m from end to end
export const BRIDGES = [[0, 0, 15, 'bridge'], [123, -235, 14, 'timber'], [-123, 235, 14, 'timber']].map(([x, z, w, kind]) => { const p = pointAt(RIVER.line, at(x, z) * M); return { x: p.x / M, z: p.y / M, a: p.a, w, kind }; });

/** m of water at `s` m along it, in the middle. */
export const deep = (s) => { let d = DEPTH; for (const f of FORDS) { d = Math.min(d, SHOAL + (DEPTH - SHOAL) * soft(Math.abs(s - f), WADE, WADE + 9)); } return d; };
/** Squares of 8 m the river touches: elsewhere nobody need ask how far off it is. */
const wet = (() => { const s = new Set(), R = RIVER.hw + 9; for (const p of RIVER.line) { for (let x = p.x / M - R; x <= p.x / M + R; x += 8) { for (let z = p.y / M - R; z <= p.y / M + R; z += 8) { s.add(Math.floor(x / 8) * 4096 + Math.floor(z / 8)); } } } return s; })();
const decks = BRIDGES.map((b) => rectPoly(b.x, b.z, L, b.w, b.a + Math.PI / 2));
/** How far below its banks the river's bed is, m (below zero); 0 on land. `over`: a bridge counts as land. Metres from the middle. */
export function bed(x, z, over = true) {
  if (!wet.has(Math.floor(x / 8) * 4096 + Math.floor(z / 8))) { return 0; } const n = nearLine(RIVER.line, x * M, z * M), d = n.d / M;
  if (d >= RIVER.hw || (over && decks.some((p) => insideConvex(p, x, z)))) { return 0; }
  return (WATER - deep(n.s / M)) * soft(RIVER.hw - d, -SHELVE * 0.35, SHELVE);
}

/** The ridge before the west's start: down its crest; the east's is this one turned round. */
const RIDGE = line([[-6, -372], [-34, -300], [-74, -228], [-124, -140], [-168, -36], [-196, 58], [-236, 158], [-268, 250], [-300, 340]], 50), RIDGES = [RIDGE, line([[-6, -372], [-34, -300], [-74, -228], [-124, -140], [-168, -36], [-196, 58], [-236, 158], [-268, 250], [-300, 340]].map(([x, z]) => [-x, -z]), 50)];
const on = (z) => { let lo = 0, hi = RIDGE.total; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (pointAt(RIDGE, m).y / M < z) { lo = m; } else { hi = m; } } return lo / M; };
/** Ways through it: [m along, half as wide as the gap in the rock, how much of the ridge is left there]. Passes, and notches to look out of. */
const GAPS = [[on(-182), 12, 0.26], [on(-88), 6.5, 0.94], [on(-8), 13, 0.2], [on(66), 6.5, 0.94], [on(146), 12, 0.26]], CREST = 15;

/** [x, z, half length, half width, height, which way it lies]: flat on top, running out softly; below zero, a hollow. */
const HILLS = pair([
  [-104, 62, 50, 42, 11, 0.5], [-101, 60, 14, 12, -2.6, 0],                                            // the chapel's hill
  [-262, -44, 30, 60, 4, 0.1], [-268, 82, 26, 50, 4, -0.1], [-216, -196, 60, 34, 6, 0.5],              // folds behind the ridge
  [-10, -250, 46, 30, 5, -0.3], [-14, -148, 34, 22, 4.5, 0.9], [-196, 246, 30, 26, 5, 0], [-84, 168, 30, 18, 4, 1.0], [-94, -48, 38, 28, 5, 0.4], [-150, 186, 32, 24, 4.5, 0.6], [30, -196, 34, 20, 3, 0.4],
]);

/** Tracks: over the stone bridge; by the timber bridges; along the river; down to the fords. */
const NORTH = [[-336, 0], [-300, -86], [-226, -150], [-150, -174], [-101, -183], [-44, -204], [40, -232], [104, -243], [123, -235], [142, -228], [186, -192], [231, -148], [290, -104], [326, -58], [338, -6]];
const BANKS = [[92, -240], [58, -196], [24, -142], [-2, -96], [-26, -46], [-34, -12], [-44, 30], [-68, 78], [-92, 128], [-126, 176], [-150, 214]], DOWN = [[-101, -183], [-58, -146], [-4, -122], [53, -110], [104, -96], [150, -60]];
export const TRACKS = [
  { line: line(whole([[-640, 30], [-400, 12], [-338, 4], [-262, -14], [-166, -8], [-96, -16], [-40, -10]])), hw: 2.7 },
  { line: line(NORTH), hw: 2.3 }, { line: line(NORTH.map(([x, z]) => [-x, -z])), hw: 2.3 }, { line: line(BANKS), hw: 1.9 }, { line: line(BANKS.map(([x, z]) => [-x, -z])), hw: 1.9 }, { line: line(DOWN), hw: 1.9 }, { line: line(DOWN.map(([x, z]) => [-x, -z])), hw: 1.9 },
];

/** Walls of rock in the low ground, to fight round: [points, height, half width]. */
const RIBS = [
  [[[-26, -186], [-36, -162], [-34, -140]], 6.5, 4.2], [[[-86, -70], [-78, -48], [-82, -30]], 6, 4], [[[-120, 118], [-136, 140], [-140, 160]], 6.5, 4.2], [[[4, -276], [30, -268], [52, -272]], 7, 4.5],
  [[[-46, -108], [-28, -92]], 5, 3.6], [[[-186, 206], [-170, 222], [-166, 240]], 6, 4], [[[-262, -120], [-246, -104]], 5, 3.6], [[[-278, 24], [-272, 44]], 4.5, 3.4],
  [[[-62, -134], [-78, -116], [-80, -98]], 6, 4], [[[-152, 16], [-146, 36], [-150, 54]], 5.5, 4], [[[4, -152], [20, -140]], 5, 3.6], [[[-58, -66], [-44, -74]], 4.5, 3.4],
];
/** Where the mountains come down into the map: their foot, corner by corner. South-west and north-west; the others are these turned round. */
const FEET = [[[-48, -352], [-96, -334], [-214, -278], [-330, -212], [-404, -146]], [[-404, 162], [-374, 210], [-330, 256], [-268, 300], [-214, 330]]];
const ALL_FEET = [...FEET, ...FEET.map((f) => f.map(([x, z]) => [-x, -z]))];
/** What lies past them or past the edge: how far, m. */
const beyond = (x, z) => {
  let e = Math.max(Math.abs(x) - HX, Math.abs(z) - HZ);
  for (const f of ALL_FEET) { for (let i = 1; i < f.length; i++) { const [ax, az] = f[i - 1], [bx, bz] = f[i], l = Math.hypot(bx - ax, bz - az), v = ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / l, s = Math.sign((0 - ax) * (bz - az) - (0 - az) * (bx - ax)); e = Math.max(e, -v * s); } }
  return e;
};

/** Houses of the village by hand: [x, z, w, d, turn]. */
const HOUSES = [[-37, -29, 9.6, 7.6, 0.2], [-60, -33, 8.8, 7.4, -0.1], [-58, 6, 10.2, 7.8, 0.12], [-33, 13, 8.6, 7.2, 0.35], [-83, 6, 9.4, 7.6, 0.05], [-24, 38, 9.8, 7.4, 1.35], [-14, -44, 9, 7.4, 1.1], [-56, 40, 8.6, 7.2, 0.9], [-196, -176, 9.2, 7.4, 0.3], [-292, 62, 9.4, 7.6, -0.2], [-80, -34, 9, 7.4, 0.15], [-98, 12, 8.8, 7.4, -0.12], [-60, 24, 8.4, 7, 0.2], [-42, -48, 9.2, 7.2, 0.7]];
/** Woods: [x, z, half length, half width, turn, how thick]. */
const WOODS = [[-6, -262, 60, 24, -0.2, 1.3], [-2, -168, 26, 20, 0.6, 1.4], [-300, -152, 50, 22, 0.45, 1.25], [-196, 262, 44, 24, 0.5, 1.3], [-108, 158, 20, 22, 0.5, 1.3], [-104, 104, 28, 11, 0.2, 1.3], [-300, 166, 40, 26, -0.6, 0.9], [-66, -92, 20, 14, 1.0, 1.4], [60, -276, 40, 18, 0.1, 1.3], [-44, -88, 15, 11, 0.5, 1.4], [30, -154, 16, 12, 0.9, 1.4], [-134, -44, 13, 24, 0.3, 1.3], [-156, 104, 16, 18, 0.2, 1.3], [-116, 6, 16, 9, 0.1, 1.2], [-62, 168, 9, 20, 0.7, 1.3]];

/** Half cover put where it is wanted: [kind, x, z, length m, which way it runs]. */
const COVER = [
  ['lowwall', -46, -18.5, 11, 0.12], ['lowwall', -70, -8, 11, 1.5], ['lowwall', -40, 28, 11, 0.5], ['logs', -20, 22, 9, 1.2],                                  // the village
  ['logs', 26, -206, 9, 0.3], ['logs', 44, -208, 9, 0.2], ['logs', 52, -176, 9, 1.0], ['trunk', 14, -120, 9, 0.8], ['logs', -10, -106, 9, 1.4],                 // the sawmill, the ford
  ['bank', -84, 48, 11, 1.4], ['bank', -90, 84, 11, 2.2], ['bank', -122, 40, 10, 0.4],                                                                       // round the chapel
  ['bank', -146, -92, 9, 1.9], ['bank', -178, 68, 9, 1.75], ['bank', -212, -20, 11, 1.5], ['bank', -128, 22, 10, 1.4], ['trunk', -128, -56, 9, 0.6],
  ['bank', -72, 126, 10, 0.4], ['trunk', -84, 206, 9, 0.7], ['logs', -160, 196, 9, 2.0], ['bank', -108, 214, 11, 1.1], ['bank', -262, 128, 11, 1.6], ['bank', -170, -128, 11, 1.2], ['logs', -262, -66, 9, 1.5], ['bank', 94, -214, 10, 0.5],
];
/** What was left here by the last ones: [x, z, facing]. */
const WRECKS = [[-26, -8, 0.4], [30, -96, 2.2], [-134, -186, 0.3], [-150, -12, 2.9], [92, -254, 1.4], [-222, 156, 0.8]];
/** Boulders: [x, z, radius m]. */
const ROCKS = [[14, -84, 2.8], [34, -132, 3], [-112, -98, 3.4], [-70, 14, 2.4], [-126, 88, 3], [-60, 150, 3.2], [-190, 176, 3.4], [-206, 30, 3], [-190, -72, 3.2], [-292, -34, 3], [-300, 118, 3.2], [-50, -240, 3.4], [-158, -212, 3.2], [-44, 66, 2.6], [86, -154, 2.8]];

/**
 * How the crews go about it (bots.js), from the west: [x, z] in metres from lookout to lookout, three ways of each kind for those who
 * start in the north, the middle and the south. The east has the same, turned round.
 */
const ROUTES = {
  push: [
    [[-128, -176], [16, -218], [92, -244], [178, -200], [250, -130]],
    [[-190, -10], [-72, -22], [-24, -4], [72, 22], [190, 10]],
    [[-256, 148], [-108, 126], [-64, 112], [30, 116], [104, 176]],
  ],
  middle: [
    [[-128, -176], [-20, -118], [44, -112], [104, -72], [204, -36]],
    [[-190, -10], [-112, 44], [-40, 50], [-24, -4], [100, -40], [200, 0]],
    [[-190, -10], [-104, 70], [-60, 108], [16, 104], [84, 150]],
  ],
  round: [
    [[-128, -176], [40, -226], [146, -228], [236, -150], [330, -40]],
    [[-190, -10], [-52, -78], [52, -110], [130, -120], [236, -150]],
    [[-256, 148], [-146, 216], [-100, 246], [20, 220], [104, 180]],
  ],
  ridge: [
    [[-160, -92], [-60, -120], [20, -100], [110, -80], [204, -66]],
    [[-196, 66], [-116, 48], [-48, 20], [60, 6], [190, 10]],
    [[-196, 66], [-100, 72], [-72, 116], [16, 116], [108, 176]],
  ],
};
/** Names on the big map. */
const PLACES = [['The bridge', 0, 12], ['The upper ford', 53, -98], ['The lower ford', -53, 122], ['The chapel', -106, 76], ['The chapel', 104, -44], ['The timber bridge', 100, -250], ['The timber bridge', -100, 250], ['The pass', -101, -168], ['The pass', 101, 198], ['The saddle', -178, 10], ['The saddle', 178, 6], ['The pass', -231, 166], ['The pass', 231, -132], ['The sawmill', 34, -176], ['The sawmill', -34, 192]];

/* ------------------------------------------------------------------ how high the land lies */

/** Even noise, 0 to 1, from whole numbers only: the same to the last digit wherever it is worked out. */
const speck = (i, j) => { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (speck(i, j) * (1 - a) + speck(i + 1, j) * a) * (1 - b) + (speck(i, j + 1) * (1 - a) + speck(i + 1, j + 1) * a) * b; };
const crag = (x, y) => 1 - Math.abs(noise(x, y) * 2 - 1);

/** m, at (x, z), before slopes are eased. */
function raw() {
  const hills = HILLS.map(([x, z, l, w, a, r]) => [x, z, l, w, a, Math.cos(r), Math.sin(r), Math.max(l, w)]);
  return (x, z) => {
    const river = off(RIVER.line, x, z, 420), e = beyond(x, z);
    let y = 1.6 + Math.cos(x * 0.026 + z * 0.017) * 0.9 + Math.cos(x * 0.041 - z * 0.033) * 0.7 + Math.cos(x * 0.07 + z * 0.061) * 0.35 + 7 * soft(river, 80, 250);
    for (const r of RIDGES) {
      const d = off(r, x, z, 66); if (d >= 64) { continue; } const s = nearLine(r, x * M, z * M).s / M; let k = 1;
      for (const [g, w, left] of GAPS) { k = Math.min(k, left + (1 - left) * soft(Math.abs(s - g), w * 0.7, w + 34)); }
      y += CREST * k * (0.92 + 0.16 * noise(s / 38, 3.5)) * (1 - soft(d, 3, 62));
    }
    for (const [cx, cz, l, w, a, c, s, R] of hills) { const ex = x - cx, ez = z - cz; if (ex > R || ex < -R || ez > R || ez < -R) { continue; } const u = (ex * c + ez * s) / l, v = (ez * c - ex * s) / w, d = u * u + v * v; if (d < 1) { y += a * (1 - d) * (1 - d); } }
    // level by the water, for bridges and banks
    y *= soft(river, RIVER.hw + 7, RIVER.hw + 38);
    // the mountains; the river has cut its way out between them
    if (e > 0) { const n = crag(x / 74 + 5, z / 74) * 0.6 + crag(x / 33, z / 33 + 9) * 0.28 + noise(x / 13, z / 13) * 0.12, up = Math.min(e, 150) * (0.42 + 0.66 * n) + soft(e, 0, 60) * (n - 0.45) * 46; y += up * soft(river, 22, 105) * (1 - soft(e, 168, 190) * 0.5); }
    return y;
  };
}

/* ------------------------------------------------------------------ what stands on it */

/** Everything solid, and all there is to draw: { world, art, trees, height, starts, routes, places }. */
export function layValley() {
  const rng = makeRng(19441216), trees = [], starts = pairTurned(WEST), { world, art, lots, px, put, fits: room, lot, low, rock, clear, stand } = plot({ id: 'valley', size: SIZE, tracks: TRACKS, starts, rng });
  const river = (x, z) => off(RIVER.line, x, z, 60), fits = (x, z, w, h, a, o = {}) => river(x, z) >= (o.river ?? RIVER.hw + 4) + Math.max(w, h) / 2 && beyond(x, z) < -12 && room(x, z, w, h, a, o);

  /* ---------------------------------------------------------------- the river: where it is too deep, and the bridges */
  { const l = RIVER.line, wide = RIVER.hw - SHELVE * 0.55, dry = (s) => FORDS.some((f) => Math.abs(s - f) < WADE + 1.5) || BRIDGES.some((b) => Math.abs(s - at(b.x, b.z)) < b.w / 2 + 0.4);
    for (let s = 0, run = null; s <= l.total / M; s += 0.5) {
      if (dry(s) || s > l.total / M - 0.6) { run = null; continue; } run ??= s; if (s - run < 5.9 && !dry(s + 0.5)) { continue; }
      const p = pointAt(l, run * M), q = pointAt(l, s * M), c = (o, k) => [o.x - Math.sin(o.a) * wide * M * k + HX * M, o.y + Math.cos(o.a) * wide * M * k + HZ * M]; world.addSolid(hull([c(p, 1), c(p, -1), c(q, 1), c(q, -1)]), false, true); run = s;
    } }
  for (const b of BRIDGES) {
    const [X, Y] = px(b.x, b.z), t = b.a + Math.PI / 2, poly = rectPoly(X, Y, L * M, b.w * M, t), [A, B, C, D] = poly, v = bbox(poly);
    // its parapets are as low as they look
    for (const [p, q] of [[A, B], [D, C]]) { world.addSolid(rectPoly((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, L * M, 0.6 * M, t), true); }
    art.push({ kind: b.kind, x: X, y: Y, w: L * M, h: b.w * M, r: L / 2 * M, a: t, poly: [A, D, C, B], seed: 0.37, solid: null, deck: true, box: { x0: v.x0 - 14, y0: v.y0 - 14, x1: v.x1 + 14, y1: v.y1 + 14 } });
  }

  /* ---------------------------------------------------------------- walls of rock */
  /** Along `l` (from m to m): rings of corners across it, joined up by winter.js; what of it is at the height of a hull stops one. */
  const wall = (l, from, to, H, w, fade = [7, 7]) => {
    const len = to - from, n = Math.max(3, Math.round(len / 2.7)), lean = rng.range(-0.18, 0.18), R = [], salt = rng.range(0, 90);
    const V = [-1, -0.9, -0.66, -0.34, 0.02, 0.36, 0.68, 0.9, 1], Y = [0, 0.44, 0.74, 0.93, 1, 0.95, 0.76, 0.42, 0];
    for (let i = 0; i <= n; i++) {
      const s = (len * i) / n, p = pointAt(l, (from + s) * M), ease = Math.min(soft(s, -fade[0] * 0.3, fade[0]), soft(len - s, -fade[1] * 0.3, fade[1])), k = 0.4 + 0.6 * ease, h = H * (0.3 + 0.7 * ease) * (0.66 + 0.62 * noise(s / 7.5 + salt, 1.5)), ww = w * k * (0.84 + 0.34 * noise(s / 9 + salt, 7.5)), c = Math.cos(p.a), q = Math.sin(p.a);
      R.push(V.map((v, j) => { const foot = j === 0 || j === 8, a = foot ? 0 : rng.range(-0.75, 0.75), e = v * ww * (foot ? rng.range(0.95, 1.05) : rng.range(0.9, 1.06)) + lean * Y[j] * ww, y = foot ? 0 : Y[j] * h * rng.range(0.86, 1.1); return [p.x / M - q * e + c * a, y, p.y / M + c * e + q * a]; }));
    }
    for (const k of [1, -1]) { for (let i = 0; i < n; i++) { const f = ([x, , z]) => px(x * k, z * k); world.addSolid(hull([f(R[i][0]), f(R[i][8]), f(R[i + 1][8]), f(R[i + 1][0])]), false); } }
    for (let i = 0; i < n; i += 5) { const part = R.slice(i, i + 6); if (part.length < 2) { continue; } const mid = part[part.length >> 1][4], P = part.map((r) => r.map(([x, y, z]) => [x - mid[0], y, z - mid[2]])); put('crag', mid[0], mid[2], 14, 14, 0, null, { rings: P, ends: [i === 0, i + 6 > n], tone: noise(salt, i) }, hull(P.flat().map(([x, , z]) => [x, z]))); }
  };
  { const ends = [0, ...GAPS.flatMap(([s, w]) => [s - w, s + w]), RIDGE.total / M]; for (let i = 0; i < ends.length; i += 2) { const a = Math.max(on(-330), ends[i]), b = Math.min(on(330), ends[i + 1]); wall(RIDGE, a, b, 9, 5.6); } }
  for (const [pts, h, w] of RIBS) { const l = line(pts, 20); wall(l, 0, l.total / M, h, w); }
  for (const f of FEET) { const l = line(f, 40); wall(l, 0, l.total / M, 15, 8, [1, 1]); }
  // what is behind their feet is out of reach
  for (const f of ALL_FEET) { const c = [Math.sign(f[2][0]) * HX, Math.sign(f[2][1]) * HZ]; for (let i = 1; i < f.length; i++) { world.addSolid(hull([f[i - 1], f[i], c].map(([x, z]) => px(x, z))), false); } }

  /* ---------------------------------------------------------------- the village, the chapel, the sawmill */
  for (const [x, z, w, d, a] of HOUSES) { put('house', x, z, w, d, a, '', { state: 'roof', tone: 5, logs: true }); lot(x, z, w, d, a); }
  put('chapel', -106, 60, 7.4, 11, 1.2, ''); lot(-106, 60, 7.4, 11, 1.2);
  put('sawmill', 30, -184, 22, 9.5, -0.9, ''); lot(30, -184, 22, 9.5, -0.9);

  /* ---------------------------------------------------------------- cover put by hand */
  for (const [k, x, z, l, a] of COVER) { low(k, x, z, l, a); }
  for (const [x, z, a] of WRECKS) { put('wreck', x, z, 6.8, 3.5, a, ''); }
  for (const [x, z, r] of ROCKS) { rock(x, z, r); }
  const pass = (x, z) => { const d = nearLine(RIDGE, x * M, z * M), e = nearLine(RIDGES[1], x * M, z * M); return [d, e].some((n) => n.d / M < 40 && GAPS.some(([s, w]) => Math.abs(n.s / M - s) < w + 6)); };
  for (let i = 0; i < 700; i++) {
    const x = rng.range(-HX + 20, HX - 20), z = rng.range(-HZ + 14, 0), a = rng() * Math.PI, roll = rng(), l = rng.range(7.5, 10.5); if ((z > -3 && x > 0) || pass(x, z)) { continue; }
    const wood = WOODS.some(([cx, cz, u, v]) => Math.min(Math.hypot((x - cx) / u, (z - cz) / v), Math.hypot((-x - cx) / u, (-z - cz) / v)) < 1.05); if (!fits(x, z, l, 3, a, { gap: wood ? 15 : 24, road: 3 })) { continue; }
    if (roll < 0.34) { rock(x, z, rng.range(2, 3.4)); } else { low(wood ? (roll < 0.7 ? 'trunk' : 'logs') : roll < 0.6 ? 'bank' : roll < 0.8 ? 'trunk' : 'logs', x, z, l, a); }
  }
  // boulders in the river where nobody drives, and holes shells made
  for (let i = 0; i < 60; i++) { const s = rng.range(on(-330), RIVER.line.total / M / 2), p = pointAt(RIVER.line, s * M), o = rng.range(-9, 9), r = rng.range(0.7, 1.9); if (FORDS.some((f) => Math.abs(s - f) < WADE + 5) || BRIDGES.some((b) => Math.abs(s - at(b.x, b.z)) < b.w / 2 + 4)) { continue; } put('stone', p.x / M - Math.sin(p.a) * o, p.y / M + Math.cos(p.a) * o, r * 2, r * 2, rng() * TAU, null, { r: r * M }); }
  for (let i = 0; i < 70; i++) {
    const x = rng.range(-HX, HX), z = rng.range(-HZ, 0), r = 1.1 + rng() ** 2 * 2.2; if (river(x, z) < RIVER.hw + 7 || beyond(x, z) > -14 || world.trackGap(x, z) < r + 1) { continue; }
    const [X, Y] = px(x, z), g = r * M + 16; if (world.solids.some((s) => X > s.x0 - g && X < s.x1 + g && Y > s.y0 - g && Y < s.y1 + g)) { continue; } put('crater', x, z, r * 2, r * 2, 0, null, { r: r * M });
  }

  /* ---------------------------------------------------------------- firs: { x, z (m from the corner), kind, n (which of its kind, and how it is turned) } */
  const height = layLand({ size: SIZE, past: PAST, raw: raw(), lots, steep: (x, z) => (beyond(x, z) > 3 ? 1.35 : STEEP) });
  const free = (x, z, r) => river(x, z) > RIVER.hw + 1.5 && world.trackGap(x, z) > r * 0.5 + 0.6 && !starts.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 13) && !decks.some((p) => insideConvex(p, x, z)) && (beyond(x, z) > 6 || clear(x, z));
  const plant = (kind, x, z, r) => { const n = Math.floor(rng() * 1000); if (!free(x, z, r)) { return; } for (const k of [1, -1]) { trees.push({ kind, x: x * k + HX, z: z * k + HZ, r, n: n % 1000 }); } };
  for (const [cx, cz, l, w, a, thick] of WOODS) {
    const n = Math.round((l * w * Math.PI * thick) / 27), c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < n; i++) { const q = rng() * TAU, d = Math.sqrt(rng()), u = Math.cos(q) * d * l, v = Math.sin(q) * d * w; plant(rng() < 0.86 ? 'fir' : rng() < 0.6 ? 'birch' : 'bare', cx + u * c - v * s, cz + u * s + v * c, rng.range(3, 5)); }
  }
  // here and there on the slopes, and as thick as they will grow on the mountains up to where nothing does
  for (let i = 0; i < 620; i++) { const x = rng.range(-HX, HX), z = rng.range(-HZ, 0); if (beyond(x, z) > 0 || pass(x, z) || noise(x / 40, z / 40) < 0.36 + rng() * 0.3) { continue; } plant(rng() < 0.8 ? 'fir' : 'bare', x, z, rng.range(2.6, 4.6)); }
  for (let i = 0; i < 3600; i++) { const x = rng.range(-HX - 120, HX + 120), z = rng.range(-HZ - 120, 0), e = beyond(x, z), y = height(x + HX, z + HZ); if (e < 7 || y > 52 + noise(x / 30, z / 30) * 34 || noise(x / 26 + 40, z / 26) < 0.34 || Math.hypot(height(x + HX + 1, z + HZ) - y, height(x + HX, z + HZ + 1) - y) > 0.95) { continue; } plant(rng() < 0.93 ? 'fir' : 'bare', x, z, rng.range(3.2, 5.4)); }

  /* ---------------------------------------------------------------- done */
  const nav = buildNav(world, world.H); world.nav = { ...nav, path: (...a) => nav.path(...a) || [] };
  world.spawn = { x: px(...WEST[2])[0], y: px(...WEST[2])[1], angle: 0 };
  return { world, art, trees, height, starts: stand(), routes: ROUTES, places: PLACES };
}
