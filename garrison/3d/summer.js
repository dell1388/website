/*
 * THE VINEYARD, AS IT LOOKS
 * =========================
 * What is laid out in vineyard.js, for stage.js to put up: plastered houses under tiles, cliffs of yellow stone, vines, olives and cypresses.
 *
 * August, late in the afternoon: dry grass, white dust on the roads, no water in the brook.
 */
import { layVineyard, beyond as pastCliff, SIZE, PAST, TRACKS, LANES, SQUARES, TOWN, TIERS, VINES, BROOK, CLIFF } from './vineyard.js';
import { noise } from './valley.js';
import { nearLine, pointAt } from './base/world/geom.js';
import { makeRng, TAU } from './base/core/rng.js';
import { STAND, worn, M } from './block.js';
import { Grass, woods } from './country.js';
import { Mesher, shade, mix, rgb } from './mesh.js';
import { ROUND } from './far.js';
import { placed } from './stage.js';
import { Mesh, MeshLambertMaterial, CanvasTexture, SRGBColorSpace, Matrix4, Quaternion, Vector3 } from './vendor/three.js';

const HX = SIZE.w / 2, HZ = SIZE.h / 2;
const PLASTER = ['#d8c49a', '#cda672', '#d9b88c', '#c48b62', '#ded2b2', '#c4ad86', '#b98d68'], TILE = ['#a65a3e', '#b0664a', '#97503a', '#b57253', '#a8644a'], STONE = '#b3a483', DARK = '#2b2620', PANE = '#39434a', SHUTTER = ['#5d6f58', '#6f7f86', '#7a5a42', '#54655f', '#8a7a5c'], WOOD = '#6d553c', LEAF = '#68793f', DRY = '#b7a468';

/* ------------------------------------------------------------------ what the city has none of */

/** One of the things that stand elsewhere too (block.js), without its snow. `tone`: what the snow makes way for; `warm`: the color of the light on the rest. */
const thawed = (kind, tone, warm = [1, 1, 1]) => { const to = rgb(tone); return (a, b) => {
  const was = { m: b.m.tris, f: b.f.tris }; STAND[kind](a, b);
  for (const k of ['m', 'f']) { const { col } = b[k]; for (let i = was[k] * 9; i < col.length; i += 3) { const t = Math.max(0, Math.min(1, (Math.min(col[i], col[i + 1], col[i + 2]) - 0.26) / 0.3)); for (let j = 0; j < 3; j++) { col[i + j] = col[i + j] * warm[j] * (1 - t) + to[j] * t; } } }
}; };

/** Windows in a wall: `P(s, y, d)` is a point s m along it, d m out from it. Glass, a sill and a pair of shutters, some of them closed. */
function windows(t, rng, P, out, L, floors, { from = 0, storey = 3.1, odds = 0.86, color, tall = 1.45 }) {
  const n = Math.max(1, Math.round(L / 2.9)), w = L / n, q = (a, b, y0, y1, d, c) => t.quad(P(a, y0, d), P(b, y0, d), P(b, y1, d), P(a, y1, d), out, c);
  for (let f = from; f < floors; f++) { for (let i = 0; i < n; i++) {
    if (rng() > odds) { continue; } const m = (i + 0.5) * w, y = f * storey + (f ? 0.85 : 1.15), h = f === floors - 1 && floors > 2 ? tall * 0.72 : tall, shut = rng() < 0.3, c = shade(color, rng.range(0.85, 1.1));
    q(m - 0.46, m + 0.46, y, y + h, 0.05, shut ? c : PANE); q(m - 0.62, m + 0.62, y - 0.14, y, 0.09, '#cfc3a4'); if (!shut) { q(m - 0.98, m - 0.5, y, y + h, 0.08, c); q(m + 0.5, m + 0.98, y, y + h, 0.08, c); }
  } }
}
/** A tiled roof over a block of 2w by 2h, its ridge along the longer side: rows of tiles, eaves, gables of `wall`. */
function tiles(m, rng, w, h, y, wall, { pitch = 0.42, e = 0.55, hip = false } = {}) {
  const long = w >= h, W = long ? w : h, H = long ? h : w, P = (u, v, k) => (long ? [u, k, v] : [-v, k, u]), N = (u, v, k) => (long ? [u, k, v] : [-v, k, u]), top = y + H * pitch, c = rng.pick(TILE), rows = 4, cut = hip ? Math.min(H * 0.95, W * 0.8) : 0, lo = y - e * pitch;
  for (const s of [-1, 1]) {
    for (let r = 0; r < rows; r++) { const a = r / rows, b = (r + 1) / rows, va = (H + e) * (1 - a), vb = (H + e) * (1 - b), ya = lo + (top - lo) * a, yb = lo + (top - lo) * b, ua = W + (hip ? e : 0.3) - cut * a, ub = W + (hip ? e : 0.3) - cut * b; m.quad(P(-ua, s * va, ya + (r ? 0.05 : 0)), P(ua, s * va, ya + (r ? 0.05 : 0)), P(ub, s * vb, yb), P(-ub, s * vb, yb), N(0, s * pitch, 1), shade(c, rng.range(0.88, 1.1))); }
    m.quad(P(-W - 0.3, s * (H + e), lo - 0.02), P(W + 0.3, s * (H + e), lo - 0.02), P(W + 0.3, s * H * 0.9, lo - 0.02), P(-W - 0.3, s * H * 0.9, lo - 0.02), [0, -1, 0], '#5d4a38'); m.quad(P(-W - 0.3, s * (H + e), lo), P(W + 0.3, s * (H + e), lo), P(W + 0.3, s * (H + e), lo - 0.16), P(-W - 0.3, s * (H + e), lo - 0.16), N(0, s, 0), shade(c, 0.7));
    if (hip) { for (let r = 0; r < rows; r++) { const a = r / rows, b = (r + 1) / rows, va = (H + e) * (1 - a), vb = (H + e) * (1 - b), ya = lo + (top - lo) * a, yb = lo + (top - lo) * b, ua = W + e - cut * a, ub = W + e - cut * b; m.quad(P(s * ua, -va, ya), P(s * ua, va, ya), P(s * ub, vb, yb), P(s * ub, -vb, yb), N(s * pitch, 0, 1), shade(c, rng.range(0.86, 1.06))); } } else { m.tri(P(s * W, -H, y), P(s * W, H, y), P(s * W, 0, top - 0.08), N(s, 0, 0), wall); }
  }
  return top;
}
const sides = (w, h) => [[(s, y, d) => [-w + s, y, -h - d], [0, 0, -1], w * 2], [(s, y, d) => [w + d, y, -h + s], [1, 0, 0], h * 2], [(s, y, d) => [w - s, y, h + d], [0, 0, 1], w * 2], [(s, y, d) => [-w - d, y, h - s], [-1, 0, 0], h * 2]];
/** A dark opening with a round top, in a frame of stone. */
function arch(t, P, out, m, w, h, d, c = DARK) { for (const [k, e, q] of [[0.22, d, '#c2b48f'], [0, d + 0.03, c]]) { const a = w / 2 + k, y = h - w / 2, pts = [P(m - a, 0, e), P(m + a, 0, e)]; for (let i = 0; i <= 6; i++) { const r = (i / 6) * Math.PI; pts.push(P(m + Math.cos(r) * a, y + Math.sin(r) * a, e)); } t.fan(pts, out, q); } }

const OWN = {
  bank: thawed('bank', DRY), logs: thawed('logs', '#a98c62'), trunk: thawed('trunk', '#a98c62'), rock: thawed('rock', '#c0ad82', [1.5, 1.2, 0.82]), lowwall: thawed('lowwall', '#b3a483', [1.32, 1.12, 0.84]),
  /** A house of the town: plaster over stone, two to four storeys, shops and doors below, shutters above. */
  casa(a, b) {
    placed(a, b, ({ m, f, t, rng }) => {
      const w = a.w / M / 2, h = a.h / M / 2, H = a.floors * 3.1 + 0.25, wall = shade(mix(PLASTER[a.tone], '#cbb890', rng.range(0, 0.3)), rng.range(0.92, 1.05)), color = rng.pick(SHUTTER);
      m.box(-w, w, -0.7, H, -h, h, wall); m.box(-w - 0.06, w + 0.06, -0.7, rng.range(0.5, 0.95), -h - 0.06, h + 0.06, shade(STONE, rng.range(0.8, 0.95)));
      const top = tiles(m, rng, w, h, H, wall, { pitch: rng.range(0.34, 0.46), hip: rng() < 0.35 });
      sides(w, h).forEach(([P, out, L]) => {
        windows(t, rng, P, out, L, a.floors, { from: 1, color }); const n = Math.max(1, Math.round(L / 2.9)), g = L / n, door = rng.int(0, n - 1);
        for (let i = 0; i < n; i++) { const s = (i + 0.5) * g; if (i === door) { arch(t, P, out, s, 1.3, 2.5, 0.08, rng.pick(['#5b4632', '#4c5a50', '#6b4a36'])); } else if (rng() < 0.18) { arch(t, P, out, s, 1.9, 2.6, 0.08); } else if (rng() < 0.6) { const c = shade(color, 0.95); t.quad(P(s - 0.42, 1.2, 0.09), P(s + 0.42, 1.2, 0.09), P(s + 0.42, 2.3, 0.09), P(s - 0.42, 2.3, 0.09), out, rng() < 0.5 ? c : PANE); } }
        if (a.floors > 2 && rng() < 0.4) { const s = rng.range(0.25, 0.75) * L, y = 3.1 * rng.int(1, a.floors - 1) + 0.55; f.quad(P(s - 1.1, y, 0.75), P(s + 1.1, y, 0.75), P(s + 1.1, y, 0), P(s - 1.1, y, 0), [0, 1, 0], '#bfae88'); f.quad(P(s - 1.1, y, 0.75), P(s + 1.1, y, 0.75), P(s + 1.1, y + 0.75, 0.75), P(s - 1.1, y + 0.75, 0.75), out, '#54534c'); }
      });
      const x = rng.range(-0.55, 0.55) * w, z = rng.range(-0.4, 0.4) * h; m.box(x - 0.35, x + 0.35, H, top + rng.range(0.4, 1), z - 0.3, z + 0.3, shade(wall, 0.85));
    });
  },
  /** A garden behind a wall, in a corner between houses. */
  yard(a, b) {
    placed(a, b, ({ m, f, rng }) => { const w = a.w / M / 2, h = a.h / M / 2, H = 1.7 + a.seed * 0.5; m.box(-w, w, -0.5, H, -h, h, shade('#b7a37a', 0.9 + a.seed * 0.16)); for (let x = -w + 0.8; x < w; x += 1.5) { if (rng() < 0.6) { f.stone(x, H - 0.15, rng.range(-0.3, 0.3), rng.range(0.5, 1), shade('#66763f', rng.range(0.8, 1.15)), rng); } } });
  },
  /** The bell tower on the market. */
  belfry(a, b) {
    placed(a, b, ({ m, t, rng }) => {
      const w = a.w / M / 2, c = '#cbb68a', trim = '#b09c72'; m.box(-w - 0.25, w + 0.25, -0.7, 1.1, -w - 0.25, w + 0.25, trim); m.box(-w, w, 1.1, 17, -w, w, c); for (const y of [6.2, 11.6, 16.8]) { m.box(-w - 0.18, w + 0.18, y, y + 0.35, -w - 0.18, w + 0.18, trim); }
      for (const x of [-1, 1]) { for (const z of [-1, 1]) { m.box(x * (w - 0.55) - 0.55, x * (w - 0.55) + 0.55, 17.1, 21, z * (w - 0.55) - 0.55, z * (w - 0.55) + 0.55, c); } } m.box(-w * 0.3, w * 0.3, 18.6, 20.2, -w * 0.3, w * 0.3, '#6e6242'); m.box(-w - 0.2, w + 0.2, 21, 21.5, -w - 0.2, w + 0.2, trim);
      tiles(m, rng, w, w * 0.999, 21.5, c, { pitch: 1.0, hip: true, e: 0.35 }); sides(w, w).forEach(([P, out, L], i) => { arch(t, P, out, L / 2, 1.3, 2.7, 0.3, i ? DARK : '#5b4632'); for (const y of [7.6, 13]) { t.quad(P(L / 2 - 0.35, y, 0.05), P(L / 2 + 0.35, y, 0.05), P(L / 2 + 0.35, y + 1.6, 0.05), P(L / 2 - 0.35, y + 1.6, 0.05), out, DARK); } });
      for (const [P, out, L] of sides(w, w).filter((_, i) => i % 2 === 0)) { t.fan(Array.from({ length: 12 }, (_, i) => P(L / 2 + Math.cos((i / 12) * TAU) * 1.25, 15.2 + Math.sin((i / 12) * TAU) * 1.25, 0.08)), out, '#e6dfca'); t.quad(P(L / 2 - 0.06, 15.2, 0.12), P(L / 2 + 0.06, 15.2, 0.12), P(L / 2 + 0.06, 16.2, 0.12), P(L / 2 - 0.06, 16.2, 0.12), out, DARK); t.quad(P(L / 2, 15.14, 0.12), P(L / 2 + 0.7, 15.14, 0.12), P(L / 2 + 0.7, 15.26, 0.12), P(L / 2, 15.26, 0.12), out, DARK); }
    });
  },
  /** The town hall: an arcade below, tall windows above. */
  hall(a, b) {
    placed(a, b, ({ m, t, rng }) => {
      const w = a.w / M / 2, h = a.h / M / 2, H = 9.6, c = '#d3bd8d'; m.box(-w, w, -0.7, H, -h, h, c); m.box(-w - 0.12, w + 0.12, -0.7, 0.7, -h - 0.12, h + 0.12, '#a89671'); m.box(-w - 0.15, w + 0.15, 4.5, 4.8, -h - 0.15, h + 0.15, '#b7a478'); m.box(-w - 0.25, w + 0.25, H, H + 0.4, -h - 0.25, h + 0.25, '#b7a478');
      tiles(m, rng, w, h, H + 0.4, c, { hip: true, pitch: 0.36 }); sides(w, h).forEach(([P, out, L]) => { const n = Math.round(L / 3.4), g = L / n; for (let i = 0; i < n; i++) { const s = (i + 0.5) * g; arch(t, P, out, s, 2.1, 3.7, 0.14); t.quad(P(s - 0.6, 5.5, 0.05), P(s + 0.6, 5.5, 0.05), P(s + 0.6, 8.2, 0.05), P(s - 0.6, 8.2, 0.05), out, PANE); t.quad(P(s - 0.85, 8.2, 0.12), P(s + 0.85, 8.2, 0.12), P(s + 0.85, 8.5, 0.12), P(s - 0.85, 8.5, 0.12), out, '#b7a478'); t.quad(P(s - 0.8, 5.3, 0.12), P(s + 0.8, 5.3, 0.12), P(s + 0.8, 5.5, 0.12), P(s - 0.8, 5.5, 0.12), out, '#b7a478'); } });
    });
  },
  /** The market's well, two posts and a beam over it. */
  well(a, b) { placed(a, b, ({ m }) => { const r = a.w / M / 2 * 0.92; m.drum(0, 0, r, -0.2, 0.95, '#a3946f', 12); m.drum(0, 0, r * 0.72, 0.95, 0.97, '#2f3a3a', 12); for (const s of [-1, 1]) { m.box(s * r * 0.86 - 0.12, s * r * 0.86 + 0.12, 0.9, 2.7, -0.12, 0.12, '#5b564a'); } m.box(-r, r, 2.6, 2.8, -0.1, 0.1, '#5b564a'); }); },
  /** A cart, left with its casks on. */
  cart(a, b) {
    placed(a, b, ({ m, rng }) => {
      const w = a.w / M / 2, h = a.h / M / 2; m.wood(() => { m.box(-w + 0.9, w, 0.72, 0.86, -h + 0.25, h - 0.25, WOOD); for (const s of [-1, 1]) { m.box(-w + 0.9, w, 0.86, 1.2, s * (h - 0.28) - 0.05, s * (h - 0.28) + 0.05, shade(WOOD, 1.1)); m.box(-w, -w + 1.1, 0.5, 0.62, s * 0.5 - 0.06, s * 0.5 + 0.06, WOOD); } });
      for (const s of [-1, 1]) { for (const x of [-0.4, w - 0.8]) { const n = 10, z = s * (h - 0.1), disc = (d) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * 0.62, 0.62 + Math.sin((i / n) * TAU) * 0.62, z + d]), A = disc(-0.07), B = disc(0.07); m.solid([A, B, ...A.map((p, i) => [p, A[(i + 1) % n], B[(i + 1) % n], B[i]])], '#4d4032'); } }
      for (const x of [-w + 1.6, -w + 2.7, w - 0.8]) { if (rng() < 0.85) { m.drum(x, rng.range(-0.15, 0.15), 0.46, 0.86, 1.75, shade('#7d6040', rng.range(0.85, 1.1)), 9); } }
    });
  },
  /** The church on the hill: a nave of yellow stone, an apse, a tower at its corner. */
  church(a, b) {
    placed(a, b, ({ m, t, rng }) => {
      const w = a.w / M / 2, h = a.h / M / 2, c = '#cdb98e', trim = '#a9976e', H = 8, z0 = -h + 3.4; m.box(-w - 0.15, w + 0.15, -1.2, 0.7, -h - 0.02, h + 0.15, trim); m.box(-w, w, 0.7, H, z0, h, c); m.box(-w - 0.15, w + 0.15, H - 0.35, H, z0, h + 0.12, trim);
      // the choir, round, at the far end
      m.drum(0, z0, w * 0.72, -1.2, 6.2, c, 12); m.drum(0, z0, w * 0.76, 6.2, 8.4, TILE[0], 12, 0.4);
      for (const s of [-1, 1]) { for (let r = 0; r < 4; r++) { const x0 = s * (w + 0.5) * (1 - r / 4), x1 = s * (w + 0.5) * (1 - (r + 1) / 4), y0 = H + r * 0.85, y1 = H + (r + 1) * 0.85; m.quad([x0, y0, z0 - 0.3], [x0, y0, h + 0.3], [x1, y1, h + 0.3], [x1, y1, z0 - 0.3], [s * 0.5, 1, 0], shade(TILE[1], rng.range(0.9, 1.08))); } m.tri([-w, H, s > 0 ? h : z0], [w, H, s > 0 ? h : z0], [0, H + 3.3, s > 0 ? h : z0], [0, 0, s], c); for (const z of [z0 + 3, z0 + 9, z0 + 15]) { m.box(s * w - 0.45, s * w + 0.45, -1.2, 5.6, z - 0.5, z + 0.5, trim); } }
      // the front: a door, a round window
      const F = [(s, y, d) => [w - s, y, h + d], [0, 0, 1]]; arch(t, F[0], F[1], w, 2.4, 4.3, 0.18, '#5b4632'); for (const [r, d, q] of [[1.35, 0.1, trim], [1.05, 0.14, '#3f4a56']]) { t.fan(Array.from({ length: 14 }, (_, i) => F[0](w + Math.cos((i / 14) * TAU) * r, 7.4 + Math.sin((i / 14) * TAU) * r, d)), F[1], q); }
      for (const s of [-1, 1]) { for (const z of [z0 + 6, z0 + 12, z0 + 18]) { const P = (q, y, d) => [s * (w + d), y, z - s * q]; arch(t, (q, y, d) => P(q, y + 3, d), [s, 0, 0], 0, 0.95, 2.9, 0.05, '#3f4a56'); } }
      const x = w - 2.1, z = h - 2.1, r = 2.35; m.box(x - r, x + r, -1.2, 16.5, z - r, z + r, shade(c, 0.97)); for (const y of [9.6, 16.3]) { m.box(x - r - 0.15, x + r + 0.15, y, y + 0.35, z - r - 0.15, z + r + 0.15, trim); }
      for (const [P, out] of sides(r, r)) { arch(t, (s, y, d) => { const p = P(s, y + 12, d); return [p[0] + x, p[1], p[2] + z]; }, out, r, 1.6, 3.5, 0.05); }
      const e = r + 0.35; for (const [p, q, n] of [[[-e, -e], [e, -e], [0, -1]], [[e, -e], [e, e], [1, 0]], [[e, e], [-e, e], [0, 1]], [[-e, e], [-e, -e], [-1, 0]]]) { m.tri([x + p[0], 16.6, z + p[1]], [x + q[0], 16.6, z + q[1]], [x, 20.6, z], [n[0], 0.6, n[1]], shade(TILE[2], rng.range(0.92, 1.08))); } m.box(x - 0.06, x + 0.06, 20.4, 22.2, z - 0.06, z + 0.06, '#4c4a45'); m.box(x - 0.45, x + 0.45, 21.4, 21.52, z - 0.06, z + 0.06, '#4c4a45');
    });
  },
  /** The wine farm: a long house of rough stone, wide arched doors to the cellar. */
  farm(a, b) {
    placed(a, b, ({ m, t, rng }) => {
      const w = a.w / M / 2, h = a.h / M / 2, H = 6.3, c = '#c2ab7f'; m.box(-w, w, -1, H, -h, h, c); m.box(-w - 0.08, w + 0.08, -1, 0.8, -h - 0.08, h + 0.08, '#99896a'); const top = tiles(m, rng, w, h, H, c, { pitch: 0.42 });
      sides(w, h).forEach(([P, out, L]) => { windows(t, rng, P, out, L, 2, { from: 1, color: '#5d6f58', odds: 0.75, tall: 1.2 }); const n = Math.max(1, Math.round(L / 6)); for (let i = 0; i < n; i++) { arch(t, P, out, ((i + 0.5) * L) / n, 2.6, 3.1, 0.1, '#54402c'); } }); m.box(-0.5, 0.5, H, top + 1, -0.4, 0.4, '#a08d68');
    });
  },
  /** A stone barn with a plank door. */
  barn(a, b) {
    placed(a, b, ({ m, t, rng }) => {
      const w = a.w / M / 2, h = a.h / M / 2, H = 4.4, c = shade('#b8a47c', rng.range(0.92, 1.06)); m.box(-w, w, -1, H, -h, h, c); tiles(m, rng, w, h, H, c, { pitch: 0.4 });
      sides(w, h).forEach(([P, out, L], i) => { if (i % 2 === 0) { t.wood(() => t.quad(P(L / 2 - 1.5, 0, 0.06), P(L / 2 + 1.5, 0, 0.06), P(L / 2 + 1.5, 3.2, 0.06), P(L / 2 - 1.5, 3.2, 0.06), out, '#6b543b')); t.quad(P(L / 2 - 1.8, 3.2, 0.1), P(L / 2 + 1.8, 3.2, 0.1), P(L / 2 + 1.8, 3.55, 0.1), P(L / 2 - 1.8, 3.55, 0.1), out, '#8d7c5a'); } else { t.quad(P(L / 2 - 0.4, 2.6, 0.05), P(L / 2 + 0.4, 2.6, 0.05), P(L / 2 + 0.4, 3.5, 0.05), P(L / 2 - 0.4, 3.5, 0.05), out, DARK); } });
    });
  },
  /** The olive press: a barn with a chimney, and its old millstones against the wall. */
  press(a, b) {
    OWN.barn(a, b); placed(a, b, ({ m }) => { const w = a.w / M / 2, h = a.h / M / 2; m.box(w - 1.6, w - 0.5, 4, 9.4, -0.55, 0.55, '#9c6a4e'); m.box(w - 1.75, w - 0.35, 9.2, 9.5, -0.7, 0.7, '#8a5c44'); for (const x of [-w * 0.6, -w * 0.25]) { m.drum(x, h + 0.35, 0.8, -0.2, 0.42, '#a59a80', 12); } });
  },
  /** What is left of the watchtower: a ring of wall, high on one side and gone on the other. */
  ruin(a, b) {
    placed(a, b, ({ m, f, rng }) => {
      const R = a.r / M, n = 18, at = (i, r) => [Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r], top = Array.from({ length: n + 1 }, (_, i) => 3.2 + 5.6 * (0.5 + 0.5 * Math.cos(((i % n) / n) * TAU + 2.2)) + noise((i % n) * 1.7, 3.5) * 1.8);
      for (let i = 0; i < n; i++) { const [p, q, s, u] = [at(i, R), at(i + 1, R), at(i, R - 1), at(i + 1, R - 1)], c = shade('#b09e78', rng.range(0.88, 1.08)), o = [p[0] + q[0], 0, p[1] + q[1]]; m.quad([p[0], -1, p[1]], [q[0], -1, q[1]], [q[0], top[i + 1], q[1]], [p[0], top[i], p[1]], o, c); m.quad([s[0], -1, s[1]], [u[0], -1, u[1]], [u[0], top[i + 1], u[1]], [s[0], top[i], s[1]], [-o[0], 0, -o[2]], shade(c, 0.75)); m.quad([p[0], top[i], p[1]], [q[0], top[i + 1], q[1]], [u[0], top[i + 1], u[1]], [s[0], top[i], s[1]], [0, 1, 0], shade(c, 1.1)); }
      for (let i = 0; i < 26; i++) { const q = rng() * TAU, d = R * rng.range(1.05, 1.6); f.stone(Math.cos(q) * d, -0.05, Math.sin(q) * d, rng.range(0.2, 0.6), shade('#b09e78', rng.range(0.85, 1.1)), rng); }
    });
  },
  /** A length of the cliff: `at`: columns of points up its face, m from the piece's middle and above the land there (vineyard.js). */
  cliff(a, b) {
    const { r, f, rng } = b, X = a.x / M, Z = a.y / M, C = a.at.map((q) => q.map(([x, y, z]) => [X + x, y, Z + z]));
    for (let i = 1; i < C.length; i++) { for (let j = 1; j < C[i].length; j++) {
      const p = [C[i - 1][j - 1], C[i][j - 1], C[i][j], C[i - 1][j]], n = [a.out[0] * -1, j > 4 ? 1.4 : 0.25, a.out[1] * -1], tone = mix('#bfa779', j % 2 ? '#a88f66' : '#cbb68c', rng.range(0.2, 0.9)), k = shade(tone, rng.range(0.86, 1.08)), l = shade(tone, rng.range(0.86, 1.08));
      if (rng() < 0.5) { r.tri(p[0], p[1], p[2], n, k); r.tri(p[0], p[2], p[3], n, l); } else { r.tri(p[0], p[1], p[3], n, k); r.tri(p[1], p[2], p[3], n, l); }
    } }
    for (const q of C) { for (let i = 0; i < 2; i++) { const d = rng.range(0.4, 3.4); f.stone(q[0][0] - a.out[0] * d, -0.1, q[0][2] - a.out[1] * d, rng.range(0.2, 0.75), shade('#b8a277', rng.range(0.85, 1.1)), rng); } }
  },
};

/* ------------------------------------------------------------------ what grows */

/** Trees of the south, from near and from afar, as in country.js: [near, far, height m, thickness of the trunk m, share of its size on the map]. */
function trees() {
  const lump = (m, rng, x, y, z, r, h, k, c) => {
    const R = [[0.55, -0.75], [1, -0.1], [0.72, 0.55]].map(([s, v], l) => Array.from({ length: k }, (_, i) => { const q = ((i + l * 0.5) / k) * TAU + x, j = rng.range(0.84, 1.14); return [x + Math.cos(q) * r * s * j, y + v * h * rng.range(0.9, 1.1), z + Math.sin(q) * r * s * j]; }));
    for (let l = 0; l < 2; l++) { for (let i = 0; i < k; i++) { const j = (i + 1) % k, o = [R[l][i][0] + R[l][j][0] - 2 * x, l ? h : -h * 0.2, R[l][i][2] + R[l][j][2] - 2 * z], q = shade(c, (l ? 1.08 : 0.8) * rng.range(0.92, 1.08)); m.tri(R[l][i], R[l][j], R[l + 1][j], o, q); m.tri(R[l][i], R[l + 1][j], R[l + 1][i], o, q); } } m.fan(R[2], [0, 1, 0], shade(c, 1.2)); m.fan([...R[0]].reverse(), [0, -1, 0], shade(c, 0.55));
  };
  const cypress = (far) => { const m = new Mesher(), rng = makeRng(31), n = far ? 4 : 7, L = [[0.35, 0.5], [0.95, 1.6], [1.12, 3.4], [0.9, 6], [0.5, 8.4], [0.06, 10]].filter((_, i) => !far || i % 2 === 0 || i === 5); if (!far) { m.drum(0, 0, 0.16, -0.3, 0.9, '#5c4a38', 5); } const ring = ([r, y]) => Array.from({ length: n }, (_, i) => { const q = (i / n) * TAU, j = rng.range(0.86, 1.12); return [Math.cos(q) * r * j, y, Math.sin(q) * r * j]; }); const R = L.map(ring);
    for (let l = 1; l < R.length; l++) { for (let i = 0; i < n; i++) { const j = (i + 1) % n, o = [R[l][i][0] + R[l][j][0], 0.4, R[l][i][2] + R[l][j][2]], c = shade('#3f5236', rng.range(0.82, 1.12)); m.tri(R[l - 1][i], R[l - 1][j], R[l][j], o, c); m.tri(R[l - 1][i], R[l][j], R[l][i], o, shade(c, 1.05)); } } return m.geometry(); };
  const olive = (far) => { const m = new Mesher(), rng = makeRng(57); if (!far) { m.pipe([[0, -0.3, 0], [0.1, 0.9, 0.06], [-0.35, 1.9, 0.1]], [0.3, 0.22, 0.12], '#6e6250', 6); m.pipe([[0.1, 0.9, 0.06], [0.6, 1.9, -0.2]], [0.18, 0.1], '#6e6250', 5); } else { m.drum(0, 0, 0.2, -0.2, 1.6, '#6e6250', 3); }
    for (const [x, y, z, r, h] of far ? [[0, 3, 0, 2.1, 1.3]] : [[-0.7, 2.7, 0.3, 1.5, 1.05], [0.9, 2.9, -0.3, 1.45, 1.1], [0.1, 3.6, 0.5, 1.35, 0.95], [0.1, 2.8, -1.0, 1.1, 0.9]]) { lump(m, rng, x, y, z, r, h, far ? 5 : 7, rng.pick(['#7d875f', '#868f69', '#737f58'])); } return m.geometry(); };
  /** An umbrella pine: a bare trunk, and one flat crown. */
  const pino = (far) => { const m = new Mesher(), rng = makeRng(71); m.drum(0, 0, 0.24, -0.3, 7.4, '#7c5a42', far ? 3 : 7, 0.15); if (!far) { for (let i = 0; i < 4; i++) { const q = i * 1.6; m.pipe([[0, 5.8 + i * 0.3, 0], [Math.cos(q) * 1.6, 7.4, Math.sin(q) * 1.6]], [0.1, 0.05], '#7c5a42', 4); } }
    for (const [x, y, z, r, h] of far ? [[0, 8, 0, 3.4, 1.3]] : [[0, 8.4, 0, 2.3, 1.2], [1.8, 7.9, 0.4, 1.7, 0.95], [-1.4, 7.9, 1.2, 1.7, 0.95], [-0.7, 7.8, -1.7, 1.7, 0.95]]) { lump(m, rng, x, y, z, r, h, far ? 6 : 8, rng.pick(['#50673a', '#5a7040', '#496035'])); } return m.geometry(); };
  return { cypress: [cypress(false), cypress(true), 9.5, 0.2, 0], olive: [olive(false), olive(true), 3.8, 0.28, 1], pine: [pino(false), pino(true), 8.6, 0.24, 1] };
}

const rows = [];                                                                // fields of vines: { x, z, w, d, c, s }
for (const [x, z, w, d, a] of VINES) { rows.push({ x, z, w, d, c: Math.cos(a), s: Math.sin(a) }); }
/** Which row of vines (x, z) is in: { v: m from its middle, a: which way it runs, u: m along it }, or null. Metres from the middle. */
function vine(x, z) {
  const n = nearLine(CLIFF, x * M, z * M), d = n.d / M, s = n.s / M; for (const [a, b, p, q] of TIERS) { if (s > a && s < b && d > p && d < q) { const k = (d - p) % 3; return { v: k - 1.5, a: n.a, u: s }; } }
  for (const f of rows) { const dx = x - f.x, dz = z - f.z, u = dx * f.c + dz * f.s, v = dz * f.c - dx * f.s; if (Math.abs(u) < f.w / 2 && Math.abs(v) < f.d / 2) { return { v: ((v + f.d / 2) % 3) - 1.5, a: Math.atan2(f.s, f.c), u }; } }
  return null;
}

/** Dry grass, and none of it among the houses. */
class Tufts extends Grass {
  _square(i, j) {
    const k = i * 4096 + j; let l = this.kept.get(k); if (l) { return l; } l = []; this.kept.set(k, l); const X = (i + 0.5) * 4 - HX, Z = (j + 0.5) * 4 - HZ, w = this.world; if (inTown(X, Z) || pastCliff(X, Z) > -2) { return l; }
    const rng = makeRng((i * 73856093 ^ j * 19349663) >>> 0 || 1), q = new Quaternion(), up = new Vector3(0, 1, 0), n = nearLine(BROOK.line, X * M, Z * M).d / M < 6 ? 1 : 4;
    for (let t = 0; t < n; t++) { const x = (i + rng()) * 4, z = (j + rng()) * 4, s = rng.range(0.6, 1.35); if (rng() < 0.2 || w.trackGap(x - HX, z - HZ) < 0.3 || paved(x - HX, z - HZ) || w._hit(x * M, z * M, () => true)) { continue; } l.push(new Matrix4().compose(new Vector3(x, this.ground.height(x, z) - 0.02, z), q.setFromAxisAngle(up, rng() * TAU), new Vector3(s, s, s)).toArray(new Float32Array(16))); }
    return l;
  }
}
/** The vines themselves, in their rows: only looks, a tank goes through them. */
class Vines extends Grass {
  constructor(...a) {
    super(...a); const m = new Mesher(), rng = makeRng(12), leaf = (x, y, z, r) => { const n = 5, R = [[0.7, -0.5], [1, 0.1], [0.5, 0.6]].map(([k, v]) => Array.from({ length: n }, (_, i) => { const q = (i / n) * TAU + x * 3 + v, j = rng.range(0.8, 1.2); return [x + Math.cos(q) * r * k * j * 1.25, y + v * r, z + Math.sin(q) * r * k * j * 0.8]; })); for (let l = 0; l < 2; l++) { for (let i = 0; i < n; i++) { const o = (i + 1) % n, d = [R[l][i][0] + R[l][o][0] - 2 * x, l ? 0.6 : 0, R[l][i][2] + R[l][o][2] - 2 * z], c = shade(LEAF, rng.range(0.78, 1.22) * (l ? 1.05 : 0.82)); m.tri(R[l][i], R[l][o], R[l + 1][o], d, c); m.tri(R[l][i], R[l + 1][o], R[l + 1][i], d, c); } } m.fan(R[2], [0, 1, 0], shade(LEAF, 1.2)); };
    m.box(-0.05, 0.05, -0.2, 1.45, -0.05, 0.05, '#6f5d45'); leaf(-0.62, 0.95, 0.04, 0.5); leaf(0.1, 1.08, -0.05, 0.52); leaf(0.78, 0.92, 0.03, 0.48);
    this.mesh.geometry.dispose(); this.mesh.geometry = m.geometry();
  }
  _square(i, j) {
    const k = i * 4096 + j; let l = this.kept.get(k); if (l) { return l; } l = []; this.kept.set(k, l); const w = this.world, up = new Vector3(0, 1, 0), q = new Quaternion(), seen = new Set();
    for (let a = 0; a < 5; a++) { for (let b = 0; b < 5; b++) {
      const x0 = (i + a / 5) * 4 - HX, z0 = (j + b / 5) * 4 - HZ, r = vine(x0, z0); if (!r || Math.abs(r.v) > 0.5) { continue; } const g = Math.round(r.u / 2.2), key = `${g},${Math.round((x0 * -Math.sin(r.a) + z0 * Math.cos(r.a)) / 2)}`; if (seen.has(key)) { continue; } seen.add(key);
      const du = g * 2.2 - r.u, x = x0 + HX + Math.cos(r.a) * du + Math.sin(r.a) * r.v, z = z0 + HZ + Math.sin(r.a) * du - Math.cos(r.a) * r.v, rng = makeRng((Math.round(x * 7) * 73856093 ^ Math.round(z * 7) * 19349663) >>> 0 || 1), s = rng.range(0.82, 1.15);
      if (Math.floor(x / 4) !== i || Math.floor(z / 4) !== j || rng() < 0.05 || w.trackGap(x - HX, z - HZ) < 1.2 || w._hit(x * M, z * M, () => true)) { continue; } l.push(new Matrix4().compose(new Vector3(x, this.ground.height(x, z) - 0.04, z), q.setFromAxisAngle(up, -r.a), new Vector3(1, s, 1)).toArray(new Float32Array(16)));
    } }
    return l;
  }
}
const paved = (x, z) => LANES.some((l) => { const b = l.line.box, g = l.hw * M; return x * M > b.x0 - g && x * M < b.x1 + g && z * M > b.y0 - g && z * M < b.y1 + g && nearLine(l.line, x * M, z * M).d < g; });
const inTown = (x, z) => { let c = false; for (let i = 0, j = TOWN.length - 1; i < TOWN.length; j = i++) { const [ax, az] = TOWN[i], [bx, bz] = TOWN[j]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) { c = !c; } } return c; };

/* ------------------------------------------------------------------ how it is painted */

const trace = (g, l) => { g.beginPath(); for (const p of l) { g.lineTo(p.x / M, p.y / M); } g.stroke(); };
/** Down the slope from the cliff: a line s0 to s1 m along it, d m below it. */
const along = (s0, s1, d) => { const out = []; for (let s = s0; s <= s1; s += 3) { const p = pointAt(CLIFF, s * M); out.push([p.x / M - Math.sin(p.a) * d, p.y / M + Math.cos(p.a) * d]); } return out; };

/** The whole ground from above, `k` px to the metre. What is finer than that the shader adds. */
function paint(art, k, list) {
  const c = document.createElement('canvas'), W = SIZE.w + PAST * 2, H = SIZE.h + PAST * 2, rng = makeRng(79); c.width = Math.round(W * k); c.height = Math.round(H * k);
  const g = c.getContext('2d', { alpha: false }); g.setTransform(c.width / W, 0, 0, c.height / H, (c.width / W) * (PAST + HX), (c.height / H) * (PAST + HZ));          // metres from the middle from here on
  g.fillStyle = '#b09c62'; g.fillRect(-HX - PAST, -HZ - PAST, W, H);
  const blot = (x, y, r, t, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${t},${a})`); q.addColorStop(1, `rgba(${t},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 1100; i++) { blot(rng.range(-HX - PAST, HX + PAST), rng.range(-HZ - PAST, HZ + PAST), rng.range(8, 46), rng.pick(['143,136,78', '190,170,110', '128,130,72', '176,152,92', '160,146,86']), 0.5); }
  g.lineCap = 'butt'; g.lineJoin = 'round'; const row = (l, w, s) => { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); for (const [x, y] of l) { g.lineTo(x, y); } g.stroke(); };
  for (const [a, b, p, q] of TIERS) { row(along(a, b, (p + q) / 2), q - p, 'rgba(150,118,76,0.75)'); for (let d = p + 1.5; d < q; d += 3) { row(along(a, b, d), 1.35, 'rgba(86,98,48,0.92)'); } }
  for (const f of rows) { g.save(); g.transform(f.c, f.s, -f.s, f.c, f.x, f.z); g.fillStyle = 'rgba(150,118,76,0.75)'; g.fillRect(-f.w / 2, -f.d / 2, f.w, f.d); g.fillStyle = 'rgba(86,98,48,0.92)'; for (let v = -f.d / 2 + 1.5; v < f.d / 2; v += 3) { g.fillRect(-f.w / 2, v - 0.68, f.w, 1.35); } g.restore(); }
  // the brook: gravel, and green along its banks where there is some water left below
  g.lineCap = 'round'; for (const [w, s] of [[26, 'rgba(110,120,64,0.35)'], [21, 'rgba(112,118,66,0.45)'], [15, 'rgba(168,154,120,0.8)'], [9, '#b9ac8c'], [4, 'rgba(146,134,108,0.8)']]) { g.lineWidth = w; g.strokeStyle = s; trace(g, BROOK.line); }
  // the town: trodden earth between the houses, stone in the lanes
  g.fillStyle = 'rgba(158,140,104,0.95)'; g.strokeStyle = 'rgba(158,140,104,0.6)'; g.lineWidth = 9; g.beginPath(); for (const [x, y] of TOWN) { g.lineTo(x, y); } g.closePath(); g.fill(); g.stroke();
  for (const t of TRACKS) {
    g.strokeStyle = 'rgba(196,178,134,0.6)'; g.lineWidth = t.hw * 2 + 2; trace(g, t.line); g.strokeStyle = '#c9b88e'; g.lineWidth = t.hw * 2; trace(g, t.line);
    g.strokeStyle = 'rgba(150,130,94,0.75)'; g.lineWidth = 0.75; for (const s of [-1.15, 1.15]) { g.beginPath(); for (const p of t.line) { g.lineTo(p.x / M - Math.sin(p.a) * s, p.y / M + Math.cos(p.a) * s); } g.stroke(); }
  }
  for (const [grow, s] of [[0.6, '#a5967a'], [-0.8, '#b5a78a']]) { g.strokeStyle = s; for (const l of LANES) { g.lineWidth = l.hw * 2 + grow; trace(g, l.line); } g.fillStyle = s; for (const [x, z, l, w, a] of SQUARES) { g.save(); g.translate(x, z); g.rotate(a); g.fillRect(-l - grow / 2, -w - grow / 2, l * 2 + grow, w * 2 + grow); g.restore(); } }
  for (const t of list) { if (t.kind !== 'cypress') { blot(t.x - HX, t.z - HZ, t.r * 1.05, '92,88,52', 0.42); } }
  for (const a of art) {
    const x = a.x / M - HX, z = a.y / M - HZ;
    if (a.kind === 'crater') { blot(x, z, (a.r / M) * 2.2, '92,74,50', 0.7); blot(x, z, (a.r / M) * 1.2, '66,52,36', 0.7); } else if (a.kind === 'wreck') { blot(x, z, 7, '50,42,34', 0.9); } else if (['church', 'farm', 'barn', 'press', 'ruin'].includes(a.kind)) { blot(x, z, Math.max(a.w, a.h) / M * 0.95, '172,152,112', 0.75); } else if (a.kind === 'rock' || a.solid === 'low') { blot(x, z, 5, '150,134,96', 0.4); }
  }
  return c;
}

function soil(canvas) {
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  return worn(new MeshLambertMaterial({ map }), `
    { vec2 uv = vWp.xz; float w = length(fwidth(uv)), near = clamp(1.0 - w * 5.0, 0.0, 1.0), close = clamp(1.0 - w * 20.0, 0.0, 1.0);
      float big = vn(uv * 0.021 + 3.0), mid = vn(uv * 0.16), up = normalize(vWn).y;
      float k = 0.88 + 0.14 * big + 0.12 * mid + (vn(uv * 1.3) - 0.5) * 0.2 * clamp(1.0 - w * 1.2, 0.0, 1.0) + (vn(vec2(uv.x * 7.0 + uv.y * 2.0, uv.y * 6.0)) - 0.5) * 0.3 * near + (vn(uv * 24.0) - 0.5) * 0.24 * close;
      diffuseColor.rgb *= k;
      float bare = smoothstep(0.95, 0.90, up + (mid - 0.5) * 0.04); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.29, 0.165) * k, bare * 0.55);
      float crag = smoothstep(0.84, 0.72, up + (vn(uv * 0.17) - 0.5) * 0.1), band = vn(vec2((uv.x + uv.y) * 0.05, vWp.y * 0.5 + vn(uv * 0.05) * 3.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.37, 0.235) * (0.7 + 0.45 * band), crag * 0.92); }`);
}

/** The rock of the cliffs: beds of yellow limestone, cracks, and scrub on the ledges. */
function rock() {
  return worn(new MeshLambertMaterial({ vertexColors: true, side: 2 }), `
    { vec3 n = normalize(vWn); float side = dot(vWp.xz, normalize(vec2(-n.z, n.x) + 1e-5)); vec2 uv = vec2(side, vWp.y + side * 0.05); float w = length(fwidth(vWp)), near = clamp(1.0 - w * 4.0, 0.0, 1.0), some = clamp(1.0 - w * 1.0, 0.0, 1.0);
      float bed = vn(vec2(uv.x * 0.09, uv.y * 1.3)), fine = vn(vec2(uv.x * 0.5, uv.y * 4.6)), a = abs(vn(uv * vec2(0.8, 0.35)) - 0.5), b = abs(vn(uv * vec2(2.1, 0.9) + 7.0) - 0.5), crack = smoothstep(0.0, 0.07, a) * 0.6 + smoothstep(0.0, 0.06, b) * 0.4;
      diffuseColor.rgb *= (0.72 + 0.42 * bed + (fine - 0.5) * 0.34 * some) * mix(1.0, 0.60 + 0.40 * crack, some) * (1.0 + (vn(uv * 13.0) - 0.5) * 0.3 * near) * mix(vec3(1.08, 1.0, 0.88), vec3(0.96, 0.98, 1.0), vn(uv * 0.16 + 3.0));
      float grow = smoothstep(0.62, 0.8, abs(n.y) + (vn(vWp.xz * 0.5) - 0.5) * 0.5) * smoothstep(0.42, 0.6, vn(vWp.xz * 0.3 + 4.0)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.25, 0.10) * (0.8 + 0.5 * vn(vWp.xz * 3.0)), grow * 0.75); }`);
}

/** The country round about: low hills, one behind the other, as far as the haze. */
function beyond(group) {
  const m = new Mesher(), rng = makeRng(9), F = { x0: -PAST, z0: -PAST, x1: SIZE.w + PAST, z1: SIZE.h + PAST }, S = 55, cut = (a, b, lo, hi) => { const l = []; for (let v = a - Math.ceil(ROUND / S) * S; v < a - 1; v += S) { l.push(v); } const n = Math.round((b - a) / S); for (let i = 0; i <= n; i++) { l.push(a + ((b - a) * i) / n); } for (let i = 1; i <= Math.ceil(ROUND / S); i++) { l.push(b + i * S); } return l; }, X = cut(F.x0, F.x1), Z = cut(F.z0, F.z1);
  const far = (x, z) => Math.hypot(Math.max(F.x0 - x, x - F.x1, 0), Math.max(F.z0 - z, z - F.z1, 0)), y = (x, z) => { const d = far(x, z), t = Math.min(1, d / 330); return -1.05 + t * t * (3 - 2 * t) * (noise(x / 260 + 4, z / 260) * 62 + noise(x / 95, z / 95 + 7) * 20 - 14); }, tone = (x, z) => { const n = noise(x / 120 + 9, z / 120), q = noise(x / 48, z / 48 + 3); return mix(mix('#b09c62', '#8f8c4e', n), q > 0.62 ? '#6d7a42' : '#c0a970', 0.35); };
  for (let j = 1; j < Z.length; j++) { for (let i = 1; i < X.length; i++) {
    const [a, b, c, d] = [X[i - 1], X[i], Z[j - 1], Z[j]]; if ((a + b) / 2 > F.x0 && (a + b) / 2 < F.x1 && (c + d) / 2 > F.z0 && (c + d) / 2 < F.z1) { continue; } const P = (x, z) => [x, y(x, z), z], k = [tone(a, c), tone(b, c), tone(b, d), tone(a, d)]; m.tri(P(a, c), P(b, c), P(b, d), [0, 1, 0], k[0], k[1], k[2]); m.tri(P(a, c), P(b, d), P(a, d), [0, 1, 0], k[0], k[2], k[3]);
  } }
  for (let i = 0; i < 230; i++) { const x = rng.range(F.x0 - 420, F.x1 + 420), z = rng.range(F.z0 - 420, F.z1 + 420), d = far(x, z); if (d < 14 || noise(x / 90 + 30, z / 90) < 0.5) { continue; } const h = y(x, z); for (let q = 0; q < 5; q++) { const px = x + rng.range(-16, 16), pz = z + rng.range(-16, 16), r = rng.range(2.4, 4.4), t = h + rng.range(4.5, 8); m.quiet(() => m.drum(px, pz, r, h - 5, t, shade('#56673a', rng.range(0.8, 1.1)), 5, r * 0.35)); } }
  const o = new Mesh(m.geometry(), new MeshLambertMaterial({ vertexColors: true })); o.matrixAutoUpdate = false; group.add(o);
}

/** The vineyard as a map: its ground seen from above, the slopes lit from the north-west, and what stands on it. */
function chart(block, canvas, art, list, k) {
  const c = document.createElement('canvas'), h = block.ground.hill, W = SIZE.w, H = SIZE.h; c.width = W * k; c.height = H * k; const g = c.getContext('2d'), s = canvas.width / (W + PAST * 2);
  g.drawImage(canvas, PAST * s, PAST * s, W * s, H * s, 0, 0, c.width, c.height); g.fillStyle = 'rgba(232,218,176,0.36)'; g.fillRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, 0, 0);
  for (let z = 0; z < H; z += 2) { for (let x = 0; x < W; x += 2) { const l = (h(x + 3, z + 1) - h(x - 1, z + 1) + h(x + 1, z + 3) - h(x + 1, z - 1)) / 4, i = Math.abs(l); if (i > 0.025) { g.fillStyle = l > 0 ? `rgba(255,248,218,${Math.min(0.65, i * 1.9)})` : `rgba(70,54,26,${Math.min(0.55, i * 1.6)})`; g.fillRect(x, z, 2.05, 2.05); } } }
  g.fillStyle = 'rgba(64,86,44,0.7)'; for (const t of list) { if (t.x < 0 || t.z < 0 || t.x > W || t.z > H) { continue; } g.beginPath(); g.arc(t.x, t.z, t.kind === 'cypress' ? 1.3 : 1.9, 0, 7); g.fill(); }
  const line = (l) => { g.beginPath(); for (const p of l) { g.lineTo(p.x / M + HX, p.y / M + HZ); } g.stroke(); }, fill = (p) => { g.beginPath(); for (const [x, y] of p) { g.lineTo(x / M, y / M); } g.fill(); }; g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = '#8a7446'; g.lineWidth = 5; for (const t of TRACKS) { line(t.line); } g.strokeStyle = '#f3e8c8'; g.lineWidth = 3.4; for (const t of TRACKS) { line(t.line); }
  g.fillStyle = '#c6b38c'; g.beginPath(); for (const [x, z] of TOWN) { g.lineTo(x + HX, z + HZ); } g.fill(); g.strokeStyle = '#efe5cb'; for (const l of LANES) { g.lineWidth = l.hw * 2 - 1; line(l.line); } g.fillStyle = '#efe5cb'; for (const [x, z, l, w, a] of SQUARES) { g.save(); g.translate(x + HX, z + HZ); g.rotate(a); g.fillRect(-l, -w, l * 2, w * 2); g.restore(); }
  // what is behind the cliffs is out of the map
  g.fillStyle = 'rgba(58,56,44,0.72)'; g.beginPath(); for (const p of CLIFF) { g.lineTo(p.x / M + HX, p.y / M + HZ); } g.lineTo(W + 400, -300); g.lineTo(-400, -300); g.fill(); g.strokeStyle = '#6b6250'; g.lineWidth = 7; line(CLIFF); g.strokeStyle = '#3a352b'; g.lineWidth = 1.6; line(CLIFF);
  for (const a of art) { if (a.solid === null) { continue; } g.fillStyle = a.solid === 'low' ? '#7d6233' : a.kind === 'rock' || a.kind === 'wreck' ? '#6d6a5c' : ['church', 'belfry', 'hall', 'ruin', 'press'].includes(a.kind) ? '#3f5878' : '#a5563c'; fill(a.poly); if (a.solid === 'low') { g.strokeStyle = '#7d6233'; g.lineWidth = 0.7; g.closePath(); g.stroke(); } }
  c.k = k; c.ox = 0; c.oz = 0; return c;
}

const AIR = { haze: '#d3cdb6', high: '#5d8fc0', warm: '#ffe6b8', sun: '#ffe3b0', sunny: 3.0, over: '#bcd2ea', under: '#a8936a', day: 1.55, flakes: false };

/** Two kinds of growth round the eye, asked for as one. */
const growth = (...all) => ({ show(x, z) { for (const g of all) { g.show(x, z); } }, off() { for (const g of all) { g.off(); } } });

export const vineyard = {
  id: 'vineyard', name: 'the vineyard', size: SIZE, past: PAST, air: AIR, lay: layVineyard, own: OWN, reaches: { cliff: 2, casa: 1.2, church: 2, farm: 1, barn: 1, press: 2, belfry: 1, hall: 1, ruin: 4, cart: 1.5, well: 1 }, more: () => [], rock, trees, paint, soil, beyond, chart,
  grass: (block, small) => growth(new Tufts(block.world, block.ground, block.group, small ? 400 : 1700, small ? 28 : 44), new Vines(block.world, block.ground, block.group, small ? 420 : 2600, small ? 44 : 100)),
};
