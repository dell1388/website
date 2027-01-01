/*
 * THE PICTURES OF WHAT SHELLS LEAVE ON A TANK (scars.js)
 * ======================================================
 * Dot by dot, by sums and no files: sixteen squares, four by four. It takes a second, so it is done in a worker while the city is built.
 */
/** Where each kind is, in squares: some have two, to take turns. */
export const CELLS = { hole: [0, 1], gouge: [2, 3], scrape: [4, 5], star: [6, 7], blown: [8], jet: [9], splash: [10], smear: [11], stove: [12], dart: [13], nick: [14], punch: [15] };

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483647 - 58); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j, s) * (1 - a) + hash(i + 1, j, s) * a) * (1 - b) + (hash(i, j + 1, s) * (1 - a) + hash(i + 1, j + 1, s) * a) * b; };
const rough = (x, y, s) => noise(x, y, s) * 0.55 + noise(x * 2.1, y * 2.1, s + 7) * 0.3 + noise(x * 4.3, y * 4.3, s + 13) * 0.15;
/** Noise that only changes round the circle: `n` rays. */
const rays = (a, n, s) => { const t = ((a / (Math.PI * 2)) + 1) * n, i = Math.floor(t), u = t - i, k = u * u * (3 - 2 * u); return hash(((i % n) + n) % n, 3, s) * (1 - k) + hash((((i + 1) % n) + n) % n, 3, s) * k; };

/** All of it dull: metal laid bare oxidizes within the hour, and the paint comes off down to a brown primer. */
const STEEL = [124, 118, 107], DULL = [88, 82, 73], RUST = [72, 52, 40], SOOT = [30, 27, 23], BLACK = [11, 9, 8], COPPER = [96, 74, 54];
/** Lays color `c` over what is there, `k` thick. */
const over = (q, c, k) => { const a = k + q.a * (1 - k); if (a > 0) { for (let i = 0; i < 3; i++) { q.c[i] = (c[i] * k + q.c[i] * q.a * (1 - k)) / a; } } q.a = a; };

/** A hole with a torn lip: `r0` its radius, burst paint out to `r1`. */
function bore(q, r, a, x, y, s, r0, r1) {
  const e = r0 * (0.92 + 0.22 * rays(a, 11, s)), chip = r1 * (0.72 + 0.5 * rays(a, 9, s + 2) + 0.16 * (rough(x * 9, y * 9, s) - 0.5));
  over(q, RUST, (1 - step(chip - 0.03, chip + 0.07, r)) * 0.6); over(q, STEEL, (1 - step(chip - 0.13, chip - 0.03, r)) * 0.72); over(q, DULL, step(0.35, 0.7, rough(x * 14, y * 14, s + 5)) * (1 - step(chip - 0.1, chip, r)) * 0.7);
  over(q, SOOT, (1 - step(e, e * 1.35, r)) * 0.55); over(q, BLACK, 1 - step(e * 0.84, e * 1.08, r));
  q.h += 0.55 * Math.exp(-(((r - e * 1.25) / (e * 0.3)) ** 2)) * (0.6 + 0.8 * rays(a, 13, s + 4)) - 1.6 * (1 - step(e * 0.55, e * 1.1, r)) - 0.22 * (1 - step(chip - 0.05, chip + 0.03, r));
}
/** Soot in rays out to `far`, `n` of them, as thick as `k`. */
function soot(q, r, a, x, y, s, far, n, k, c = SOOT) {
  const l = far * (0.45 + 0.35 * rays(a, n, s) + 0.3 * rays(a, n * 2 + 3, s + 1)), body = (1 - step(l * 0.35, l, r)) * (0.72 + 0.5 * rough(x * 7, y * 7, s + 3));
  over(q, c, clamp(body) * k);
}
/** Little bright nicks from flying pieces. */
function nicks(q, x, y, s, from, to, r, many) {
  const g = 11, i = Math.floor(x * g), j = Math.floor(y * g); for (let u = -1; u <= 1; u++) { for (let v = -1; v <= 1; v++) { if (hash(i + u, j + v, s) > many) { continue; } const X = (i + u + 0.2 + 0.6 * hash(i + u, j + v, s + 1)) / g, Y = (j + v + 0.2 + 0.6 * hash(i + u, j + v, s + 2)) / g, R = Math.hypot(X, Y); if (R < from || R > to) { continue; } const e = x - X, f = y - Y, l = (e * X + f * Y) / (R || 1), c = (f * X - e * Y) / (R || 1), w = 0.007 + 0.012 * hash(i + u, j + v, s + 3), d = Math.hypot(l / (1.5 + 3 * hash(i + u, j + v, s + 4)), c); over(q, STEEL, (1 - step(w * 0.4, w, d)) * 0.6); q.h -= 0.03 * (1 - step(0, w, d)); } }
}

/** One dot of one picture: x along, y across, both -1 to 1. Leaves color, thickness and height in `q`. */
const DRAW = {
  hole(q, x, y, r, a, s) { soot(q, r, a, x, y, s, 0.95, 15, 0.26); bore(q, r, a, x, y, s, 0.24, 0.4); },
  dart(q, x, y, r, a, s) { soot(q, r, a, x, y, s, 0.8, 13, 0.2); bore(q, r, a, x, y, s, 0.2 * (1 + 0.28 * Math.max(0, Math.cos(a * 5)) ** 6), 0.36); },
  punch(q, x, y, r, a, s) { bore(q, r, a, x, y, s, 0.42, 0.56); },
  gouge(q, x, y, r, a, s) {
    const X = x + 0.1, b = Math.hypot(X * 0.86, y * 1.08), t = Math.atan2(y, X), chip = 0.46 * (0.72 + 0.5 * rays(t, 10, s) + 0.2 * (rough(x * 8, y * 8, s) - 0.5)), dent = 0.27 * (0.85 + 0.3 * rays(t, 8, s + 1));
    soot(q, b, t, x, y, s, 0.92, 17, 0.16, SOOT); over(q, RUST, (1 - step(chip - 0.03, chip + 0.08, b)) * 0.55); over(q, STEEL, (1 - step(chip - 0.15, chip - 0.03, b)) * 0.75); over(q, DULL, step(0.35, 0.68, rough(x * 13, y * 17, s + 4)) * (1 - step(chip - 0.1, chip, b)) * 0.65);
    over(q, [62, 57, 50], step(0.05, 0.9, 1 - b / dent) * 0.6); q.h += -1.15 * (1 - step(0, dent, b)) + 0.4 * Math.exp(-(((b - dent * 1.12) / 0.06) ** 2)) - 0.16 * (1 - step(chip - 0.05, chip + 0.02, b));
  },
  nick(q, x, y, r, a, s) { DRAW.gouge(q, x * 1.25, y * 1.25, r * 1.25, a, s); for (let i = 0; i < 4; i++) { const t = hash(i, 1, s) * 1.6 - 0.8, d = Math.abs(y - x * t), l = x > 0 ? x : 9; over(q, STEEL, (1 - step(0.012, 0.03, d)) * (1 - step(0.5, 0.95, l)) * 0.4); } },
  scrape(q, x, y, r, a, s) {
    const u = (x + 1) / 2, wide = (0.3 + 0.3 * step(0.02, 0.22, u)) * (1 - 0.72 * step(0.28, 1, u)) * step(0, 0.05, u), w = wide * (0.8 + 0.35 * noise(x * 6, 1, s)), v = Math.abs(y + 0.1 * (noise(x * 2.2, 5, s) - 0.5)), streak = noise(x * 2.5, y * 16, s + 2), end = 1 - step(0.62, 0.99, u + 0.3 * (streak - 0.5));
    over(q, SOOT, (1 - step(w, w + 0.34, v)) * 0.18 * (1 - step(0.5, 0.95, u))); over(q, RUST, (1 - step(w - 0.05, w + 0.14, v)) * 0.55 * end); over(q, STEEL, (1 - step(w - 0.18, w - 0.02, v)) * 0.75 * end); over(q, DULL, step(0.4, 0.7, streak) * (1 - step(w - 0.12, w, v)) * 0.75 * end);
    for (let i = 0; i < 3; i++) { const Y = (hash(i, 2, s) - 0.5) * 1.1, f = 0.25 + 0.4 * hash(i, 4, s); over(q, STEEL, (1 - step(0.02, 0.05, Math.abs(y - Y * (0.4 + u * 0.8)))) * step(f, f + 0.06, u) * (1 - step(f + 0.15, f + 0.3, u)) * 0.35); }
    q.h += end * (-0.9 * (1 - step(0, Math.max(0.02, w), v)) + 0.35 * Math.exp(-(((v - w) / 0.09) ** 2)) + 0.25 * (streak - 0.5) * (1 - step(w - 0.1, w, v)));
  },
  star(q, x, y, r, a, s) {
    soot(q, r, a, x, y, s, 1.2, 19, 0.5); soot(q, r, a, x, y, s + 20, 0.75, 11, 0.45); nicks(q, x, y, s, 0.2, 0.75, r, 0.16); const k = 0.2 * (0.7 + 0.6 * rays(a, 9, s + 6)); over(q, DULL, (1 - step(k * 0.3, k, r)) * 0.6); over(q, STEEL, step(0.5, 0.75, rough(x * 15, y * 15, s)) * (1 - step(k * 0.3, k, r)) * 0.5); q.h -= 0.35 * (1 - step(0, 0.24, r)); q.h += 0.3 * (rough(x * 16, y * 16, s + 8) - 0.5) * (1 - step(0.1, 0.4, r));
  },
  blown(q, x, y, r, a, s) { soot(q, r, a, x, y, s, 1.2, 17, 0.52); soot(q, r, a, x, y, s + 20, 0.75, 11, 0.45); nicks(q, x, y, s, 0.28, 0.8, r, 0.18); bore(q, r, a, x, y, s, 0.17 * (0.75 + 0.6 * rays(a, 7, s + 9)), 0.3); },
  jet(q, x, y, r, a, s) { soot(q, r, a, x, y, s, 1, 23, 0.45); over(q, COPPER, Math.exp(-(((r - 0.34) / 0.1) ** 2)) * 0.22); bore(q, r, a, x, y, s, 0.105, 0.24); },
  splash(q, x, y, r, a, s) { soot(q, r, a, x, y, s, 1, 23, 0.45); over(q, COPPER, Math.exp(-(((r - 0.3) / 0.11) ** 2)) * 0.25); const k = 0.19 * (0.75 + 0.5 * rays(a, 9, s + 6)); over(q, STEEL, (1 - step(k * 0.55, k, r)) * 0.75); over(q, [52, 47, 41], (1 - step(0.02, 0.1, r)) * 0.7); q.h -= 0.8 * (1 - step(0, 0.15, r)); },
  smear(q, x, y, r, a, s) { const l = 0.72 * (0.78 + 0.34 * rays(a, 13, s) + 0.12 * rough(x * 6, y * 6, s)); soot(q, r, a, x, y, s, 1.05, 21, 0.32); over(q, [58, 54, 48], (1 - step(l - 0.25, l, r)) * (0.38 + 0.3 * rough(x * 5, y * 5, s + 2))); over(q, DULL, step(0.5, 0.72, rough(x * 9 + r * 4, y * 9, s + 4)) * (1 - step(l * 0.4, l * 0.8, r)) * 0.45); q.h -= 0.5 * (1 - step(0, 0.6, r)); },
  stove(q, x, y, r, a, s) { DRAW.smear(q, x, y, r, a, s); bore(q, r, a, x, y, s, 0.2 * (0.6 + 0.9 * rays(a, 6, s + 9)), 0.36); },
};

/** { color, lie }: the color, and the slope of the metal with how thick it all lies; RGBA, `px` dots to a square's side. */
export function paint(px) {
  const n = px * 4, color = new Uint8ClampedArray(n * n * 4), lie = new Uint8ClampedArray(n * n * 4), H = new Float32Array(px * px), A = new Float32Array(px * px), edge = 3 / px;
  for (const [kind, cells] of Object.entries(CELLS)) {
    for (const cell of cells) {
      const ox = (cell % 4) * px, oy = (cell >> 2) * px, seed = cell * 31 + 5;
      for (let j = 0; j < px; j++) { for (let i = 0; i < px; i++) {
        const x = ((i + 0.5) / px) * 2 - 1, y = ((j + 0.5) / px) * 2 - 1, q = { c: [60, 55, 48], a: 0, h: 0 }; DRAW[kind](q, x, y, Math.hypot(x, y), Math.atan2(y, x), seed);
        H[j * px + i] = q.h; A[j * px + i] = q.a * (1 - step(1 - edge * 5, 1 - edge, Math.max(Math.abs(x), Math.abs(y)))); color.set([q.c[0], q.c[1], q.c[2], 255], ((oy + j) * n + ox + i) * 4);
      } }
      const at = (u, v) => H[clamp(v, 0, px - 1) * px + clamp(u, 0, px - 1)], k = px * 0.036;
      for (let j = 0; j < px; j++) { for (let i = 0; i < px; i++) { const dx = (at(i + 1, j) - at(i - 1, j)) * k, dy = (at(i, j + 1) - at(i, j - 1)) * k, l = Math.hypot(dx, dy, 1); lie.set([127.5 - (dx / l) * 127.5, 127.5 - (dy / l) * 127.5, A[j * px + i] * 255, 255], ((oy + j) * n + ox + i) * 4); } }
    }
  }
  return { color, lie };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) { self.onmessage = ({ data }) => { const all = paint(data); self.postMessage(all, [all.color.buffer, all.lie.buffer]); }; }
