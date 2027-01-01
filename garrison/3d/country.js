/*
 * THE COUNTRY
 * ===========
 * What stands outside the city (laid out by garrison/world/wilds.js): fields behind low walls, the steppe with its log
 * houses, the pine forest and the boss's lair. block.js puts it up with everything else, so a shell, a look and the
 * camera meet here too just what is drawn. The pines are old ones, bare up to twice a tank's height: you see and
 * shoot between the trunks.
 */
import { rectPoly, bbox } from './base/world/geom.js';
import { TILE } from './base/world/world.js';
import { makeRng, TAU } from './base/core/rng.js';
import { Mesher, shade, mix } from './mesh.js';
import { M, metres, prism } from './block.js';
import { InstancedMesh, Float32BufferAttribute, MeshLambertMaterial, Matrix4, Quaternion, Vector3, DynamicDrawUsage } from './vendor/three.js';

const SNOW = '#e6e5e0', BARK = '#6d583f', CUT = '#c2a67b', EARTH = '#7f6f57', DARK = '#332e27';

/** Points of a thing laid out along its own length: u along, v across, m. */
const along = (a) => { const c = Math.cos(a.a || 0), s = Math.sin(a.a || 0), x = a.x / M, z = a.y / M; return (u, y, v) => [x + u * c - v * s, y, z + u * s + v * c]; };

/* ------------------------------------------------------------------ for hulls and the plan */

export const SOLID_OUT = {
  rock(a, to) { to.push(prism(a.poly, tall(a), 'rock')); },
  logs(a, to) { to.push(prism(a.poly, 1.3, 'tree', true)); },
  trunk(a, to) { to.push(prism(a.poly, 1.0, 'tree', true)); },
  bank(a, to) { to.push(prism(a.poly, 1.1, 'bank', true)); },
  teeth(a, to) { to.push(prism(a.poly, 1.1, 'wall', true)); },
  mill(a, to) { to.push(prism(Array.from({ length: 12 }, (_, i) => [a.x + Math.cos((i / 12) * TAU) * 34, a.y + Math.sin((i / 12) * TAU) * 34]), 11, 'house')); },
  lookout(a, to) { to.push(prism(a.poly, 11, 'wood')); },
};
export const REACH_OUT = { rock: 0.6, logs: 0.6, trunk: 3, bank: 0.6, mill: 6, lookout: 1.5, net: 1, teeth: 0.4 };

const tall = (a) => Math.max(3.1, (a.r / M) * 1.05);

/* ------------------------------------------------------------------ what it looks like */

export const STAND_OUT = {
  /** A boulder the ice left: widest at the foot, so what stops you is what you see. */
  rock(a, b) {
    const p = metres(a.poly), rng = b.rng, x = a.x / M, z = a.y / M, H = tall(a), lean = [rng.range(-0.16, 0.16), rng.range(-0.16, 0.16)], stone = mix('#85837c', '#77705f', rng());
    const ring = ([k, h], r) => p.map(([px, pz]) => { const j = r > 1 ? rng.range(0.86, 1.1) : 1; return [x + (px - x) * k * j + lean[0] * h * H, h * H * (r > 1 ? rng.range(0.88, 1.08) : 1) - (r ? 0 : 0.3), z + (pz - z) * k * j + lean[1] * h * H]; });
    const R = [[1, 0], [0.98, 0.3], [0.82, 0.66], [0.46, 0.96]].map(ring), n = p.length;
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, o = [R[r][i][0] + R[r][j][0] - 2 * x, 0.6, R[r][i][2] + R[r][j][2] - 2 * z], c = shade(stone, rng.range(0.82, 1.08) * (r ? 1 : 0.86)), d = r === 2 ? mix(c, SNOW, rng.range(0.3, 0.85)) : c;
        b.m.tri(R[r][i], R[r][j], R[r + 1][j], o, c); b.m.tri(R[r][i], R[r + 1][j], R[r + 1][i], o, d);
      }
    }
    b.m.fan(R[3], [0, 1, 0], SNOW);
    for (let i = 0; i < 5; i++) { const q = rng() * TAU, d = (a.r / M) * rng.range(1.02, 1.2); b.f.stone(x + Math.cos(q) * d, -0.05, z + Math.sin(q) * d, rng.range(0.15, 0.45), stone, rng); }
  },

  /** Felled pines in a pile, three below and two on them. */
  logs(a, b) {
    const P = along(a), rng = b.rng, L = a.w / M / 2;
    b.m.wood(() => {
      for (const [v, y] of [[-0.82, 0.4], [0, 0.4], [0.82, 0.4], [-0.42, 1.06], [0.42, 1.06]]) {
        const o = rng.range(-0.25, 0.25), r = rng.range(0.38, 0.43); log(b.m, P(-L + 0.3 + o, y, v), P(L - 0.3 + o, y, v), r, r * 0.9, shade(BARK, rng.range(0.85, 1.12)));
      }
      for (const u of [-L * 0.6, L * 0.6]) { for (const v of [-1.24, 1.24]) { b.m.box(-0.07, 0.07, -0.1, 1.15, -0.07, 0.07, '#5b4a35', { turn: a.a, at: P(u, 0, v) }); } }
    });
    const s = L * 0.7; for (const v of [-0.42, 0.42]) { b.f.quad(P(-s, 1.49, v - 0.16), P(s, 1.49, v - 0.16), P(s, 1.49, v + 0.16), P(-s, 1.49, v + 0.16), [0, 1, 0], SNOW); }
  },

  /** A tree brought down by the wind, its roots in the air. */
  trunk(a, b) {
    const P = along(a), rng = b.rng, L = a.w / M / 2, c = shade('#6a5842', rng.range(0.9, 1.1));
    b.m.wood(() => {
      log(b.m, P(-L, 0.55, 0), P(L, 0.42, 0), 0.62, 0.4, c, 8);
      for (let i = 0; i < 7; i++) { const q = (i / 7) * TAU + rng.range(-0.2, 0.2), l = rng.range(0.7, 1.15); b.m.pipe([P(-L + 0.1, 0.6, 0), P(-L - 0.2, 0.6 + Math.sin(q) * l * 0.6, Math.cos(q) * l * 0.55), P(-L - 0.35, Math.max(0, 0.6 + Math.sin(q) * l), Math.cos(q) * l * 0.62)], [0.2, 0.11, 0.04], '#57462f', 4); }
      for (let i = 0; i < 6; i++) { const u = rng.range(-0.1, 0.9) * L, s = rng() < 0.5 ? -1 : 1, l = rng.range(0.8, 1.9); b.m.pipe([P(u, 0.5, 0), P(u + l * 0.5, 0.75 + l * 0.35, s * 0.45), P(u + l * 0.8, 0.9 + l * 0.7, s * 0.62)], [0.1, 0.06, 0.025], '#57462f', 4); }
    });
    b.f.quad(P(-L * 0.8, 1.19, -0.2), P(L * 0.7, 0.9, -0.14), P(L * 0.7, 0.9, 0.14), P(-L * 0.8, 1.19, 0.2), [0, 1, 0], SNOW);
  },

  /** Earth thrown up in a hurry; steep, so you stop where it starts. */
  bank(a, b) {
    const P = along(a), rng = b.rng, L = a.w / M / 2, w = a.h / M / 2, n = Math.max(3, Math.round(L)), H = Array.from({ length: n + 1 }, (_, i) => (i === 0 || i === n ? 0.85 : rng.range(1.0, 1.3))), O = H.map(() => rng.range(-0.12, 0.12));
    const col = () => shade(mix(EARTH, '#94836a', rng()), rng.range(0.88, 1.06)), U = (i) => -L + (2 * L * i) / n;
    for (let i = 0; i < n; i++) {
      const [u, v] = [U(i), U(i + 1)], [h, k] = [H[i], H[i + 1]], [o, q] = [O[i], O[i + 1]], T = (x, y, z, y1) => P(Math.sign(x) * Math.min(Math.abs(x), L - 0.45), y1, z);
      for (const s of [-1, 1]) {
        const out = P(0, 1.2, s), c0 = P(0, 0, 0), N = [out[0] - c0[0], 0.8, out[2] - c0[2]], f = col();
        b.m.quad(P(u, -0.15, s * w), P(v, -0.15, s * w), T(v, 0, s * w * 0.42 + q, k), T(u, 0, s * w * 0.42 + o, h), N, f, f, shade(f, 1.1), shade(f, 1.1));
      }
      b.m.quad(T(u, 0, -w * 0.42 + o, h), T(v, 0, -w * 0.42 + q, k), T(v, 0, w * 0.42 + q, k), T(u, 0, w * 0.42 + o, h), [0, 1, 0], mix(col(), SNOW, rng.range(0.25, 0.7)));
    }
    for (const s of [-1, 1]) { const i = s < 0 ? 0 : n, e = P(s, 0, 0), c0 = P(0, 0, 0); b.m.quad(P(s * L, -0.15, -w), P(s * L, -0.15, w), P(s * (L - 0.45), H[i], w * 0.42 + O[i]), P(s * (L - 0.45), H[i], -w * 0.42 + O[i]), [e[0] - c0[0], 0.5, e[2] - c0[2]], col()); }
    for (let i = 0; i < 9; i++) { const q = P(rng.range(-1, 1) * L, 0, (rng() < 0.5 ? -1 : 1) * w * rng.range(1, 1.3)); b.f.stone(q[0], -0.03, q[2], rng.range(0.08, 0.26), col(), rng); }
  },

  /** Dragon's teeth: concrete in two rows, the end of the map. */
  teeth(a, b) {
    const P = along(a), rng = b.rng, L = a.w / M / 2, n = Math.max(2, Math.round((2 * L) / 1.9)), k = 0.66;
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const u = -L + ((i + (s < 0 ? 0.28 : 0.72)) * 2 * L) / n, h = rng.range(1.05, 1.25), t = 0.26, c = shade('#9b968a', rng.range(0.86, 1.06)), v = s * 0.85;
        const lo = [P(u - k, -0.1, v - k), P(u + k, -0.1, v - k), P(u + k, -0.1, v + k), P(u - k, -0.1, v + k)], hi = [P(u - t, h, v - t), P(u + t, h, v - t), P(u + t, h, v + t), P(u - t, h, v + t)];
        b.m.solid([hi, ...lo.map((_, j) => [lo[j], lo[(j + 1) % 4], hi[(j + 1) % 4], hi[j]])], [mix(c, SNOW, 0.7), c, shade(c, 0.94), c, shade(c, 0.94)]);
      }
    }
  },

  /** One of its sails is shot away. */
  mill(a, b) {
    const m = b.m, x = a.x / M, z = a.y / M, wall = '#c9c0ab', q = 0.7, C = Math.cos(q), S = Math.sin(q), D = (u, y, d) => [x + C * d - S * u, y, z + S * d + C * u];
    m.drum(x, z, 4.25, -0.2, 0.7, '#8d877a', 12, 4.2); m.drum(x, z, 4.1, 0.7, 10.6, wall, 12, 3.0); m.drum(x, z, 3.35, 10.6, 11, '#7d776a', 12); m.drum(x, z, 3.3, 11, 13.6, '#6d4a37', 12, 0.35);
    for (const [e, y] of [[0.4, 3.6], [2.6, 6.4], [4.4, 4.2]]) { const r = 4.1 - (y / 10.6) * 1.0; m.box(r - 0.35, r + 0.03, y, y + 1.3, -0.45, 0.45, DARK, { turn: e, at: [x, 0, z] }); }
    m.box(3.5, 4.2, 0, 2.5, -0.75, 0.75, '#5b4a35', { turn: q + 0.9, at: [x, 0, z] });
    m.wood(() => {
      log(m, D(0, 10.9, 1.5), D(0, 10.9, 4.2), 0.24, 0.2, '#4c3a2a');
      for (let i = 0; i < 4; i++) {
        const w = i * (TAU / 4) + 0.5, u = Math.cos(w), v = Math.sin(w), Q = (l, k, d = 3.95) => D(u * l - v * k, 10.9 + v * l + u * k, d), len = i === 2 ? 3.1 : 7.6;
        m.pipe([Q(0, 0), Q(len, 0)], [0.17, 0.09], '#5b4a35', 4); if (i === 2) { continue; }
        for (let l = 1.6; l < 7.5; l += 0.74) { m.pipe([Q(l, -0.2), Q(l, 1.55)], 0.045, '#6d583f', 4); } for (const k of [0.75, 1.55]) { m.pipe([Q(1.6, k), Q(7.4, k)], 0.045, '#6d583f', 4); }
        for (let l = 1.6; l < 7.2; l += 1.48) { if (b.rng() < 0.62) { const c = shade('#cfc6b0', b.rng.range(0.8, 1.05)); m.quad(Q(l, 0.05, 3.9), Q(l + 1.45, 0.05, 3.9), Q(l + 1.45, 1.5, 3.9), Q(l, 1.5, 3.9), [C, 0, S], c); m.quad(Q(l, 0.05, 3.88), Q(l + 1.45, 0.05, 3.88), Q(l + 1.45, 1.5, 3.88), Q(l, 1.5, 3.88), [-C, 0, -S], shade(c, 0.8)); } }
      }
    });
  },

  /** The foresters' fire tower. */
  lookout(a, b) {
    const P = along(a), w = 2.6, t = 1.75, H = 9, m = b.m, at = (y) => w + ((t - w) * y) / H, c = '#6d583f';
    m.wood(() => {
      for (const [s, r] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { log(m, P(s * w, -0.1, r * w), P(s * t, H, r * t), 0.2, 0.16, c, 6); }
      for (const [y0, y1] of [[0.35, 3.2], [3.2, 6.1], [6.1, 8.8]]) {
        const p = at(y0), q = at(y1);
        for (const f of [(u, y, k) => P(u, y, k), (u, y, k) => P(u, y, -k), (u, y, k) => P(k, y, u), (u, y, k) => P(-k, y, u)]) { m.pipe([f(-p, y0, p), f(q, y1, q)], 0.08, c, 4); m.pipe([f(p, y0, p), f(-q, y1, q)], 0.08, c, 4); m.pipe([f(-p, y0, p), f(p, y0, p)], 0.09, c, 4); }
      }
      const o = { turn: a.a, at: P(0, 0, 0) };
      m.box(-2.3, 2.3, H, H + 0.18, -2.3, 2.3, '#7d6642', o); m.box(-1.7, 1.7, H + 0.18, H + 1.2, -1.7, 1.7, '#8a6f4d', o);
      for (const [s, r] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { m.box(s * 1.6 - 0.09, s * 1.6 + 0.09, H + 1.2, H + 2.5, r * 1.6 - 0.09, r * 1.6 + 0.09, c, o); }
      for (let i = 0; i < 27; i++) { m.box(-0.28, 0.28, 0.3 + i * 0.32, 0.36 + i * 0.32, -0.05, 0.05, c, { turn: a.a, at: P(0, 0, at(i * 0.32) + 0.16) }); }
    });
    const e = 2.2, y = H + 2.45, K = P(0, y + 1.25, 0), Q = [P(-e, y, -e), P(e, y, -e), P(e, y, e), P(-e, y, e)], mid = P(0, y, 0);
    Q.forEach((p, i) => { const q = Q[(i + 1) % 4], n = [(p[0] + q[0]) / 2 - mid[0], 1.6, (p[2] + q[2]) / 2 - mid[2]]; m.tri(p, q, K, n, SNOW); m.tri(p, q, P(0, y + 1.1, 0), n.map((v) => -v), '#4a3b2d'); });
  },

  /** The boss's net, on poles that fall over like trees. Nothing stops at it. */
  net(a, b) {
    const x = a.x / M, z = a.y / M, r = a.r / M, rng = b.rng, n = 15, at = (i, j) => { const u = (i / n) * 2 - 1, v = (j / n) * 2 - 1, k = Math.max(Math.abs(u), Math.abs(v)) / (Math.hypot(u, v) || 1), d = Math.hypot(u, v) * k; return [x + u * k * r * 1.12, 6.0 - d * d * 1.7 + Math.sin(i * 1.9 + j * 2.7) * 0.16, z + v * k * r * 0.92]; };
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (rng() < 0.3) { continue; }
        const [p, q, s, t] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], c = shade(rng.pick(['#59613f', '#6d6b48', '#847657', '#4d5638', '#d8d4c6']), rng.range(0.85, 1.05));
        b.t.quad(p, q, s, t, [0, 1, 0], c); b.t.quad(p, q, s, t, [0, -1, 0], shade(c, 0.55));
      }
    }
  },
};

/** A log house: courses that cross at the corners, carved white window frames, snow on the roof. */
export function izba(a, b, p, y) {
  const m = b.m, rng = b.rng, c = shade(rng.pick(['#7a6044', '#6c5a47', '#86694a']), rng.range(0.9, 1.05)), h = 0.36, n = Math.round(y / h), frame = rng.pick(['#d9d4c4', '#8fa3a8', '#cfc9b6']);
  m.wood(() => {
    p.forEach((q, i) => {
      const r = p[(i + 1) % 4], L = Math.hypot(r[0] - q[0], r[1] - q[1]), turn = Math.atan2(r[1] - q[1], r[0] - q[0]), at = [q[0], 0, q[1]];
      for (let k = 0; k <= n; k++) { const lo = (k - (i % 2 ? 0.5 : 0)) * h; if (lo > y - 0.05) { continue; } m.box(-0.28, L + 0.28, Math.max(-0.1, lo), Math.min(y, lo + h - 0.035), 0.02, 0.3, shade(c, rng.range(0.86, 1.08)), { turn, at }); }
      m.box(0.1, L - 0.1, 0, y, 0.12, 0.26, '#3c3226', { turn, at });                       // moss and dark between the logs
      const w = Math.max(1, Math.floor(L / 3.4));
      for (let k = 0; k < w; k++) {
        const u = ((k + 0.5) / w) * L, o = { turn, at };
        if (!i && k === 0) { m.box(u - 0.55, u + 0.55, 0, 2.0, -0.06, 0.1, '#5a4632', o); m.box(u - 0.72, u - 0.55, 0, 2.15, -0.1, 0.1, frame, o); m.box(u + 0.55, u + 0.72, 0, 2.15, -0.1, 0.1, frame, o); m.box(u - 0.8, u + 0.8, 2.1, 2.28, -0.14, 0.1, frame, o); continue; }
        m.box(u - 0.42, u + 0.42, 1.0, 2.0, -0.05, 0.05, rng() < 0.3 ? [1.9, 1.15, 0.42] : '#3d4a50', o);
        for (const s of [-1, 1]) { m.box(u + s * 0.5 - 0.08, u + s * 0.5 + 0.08, 0.92, 2.08, -0.1, 0.06, frame, o); } m.box(u - 0.62, u + 0.62, 2.04, 2.3, -0.13, 0.06, frame, o); m.box(u - 0.6, u + 0.6, 0.84, 0.96, -0.13, 0.06, frame, o); m.box(u - 0.03, u + 0.03, 1.0, 2.0, -0.08, 0.05, frame, o);
      }
    });
  });
}

function log(m, p, q, r0, r1, c, n = 7) {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d), t = Math.atan2(d[2], d[0]), k = Math.asin(d[1] / l), ct = Math.cos(t), st = Math.sin(t), ck = Math.cos(k), sk = Math.sin(k);
  const ring = (o, r) => Array.from({ length: n }, (_, i) => { const w = ((i + 0.5) / n) * TAU, y = Math.cos(w) * r, z = Math.sin(w) * r; return [o[0] - y * sk * ct - z * st, o[1] + y * ck, o[2] - y * sk * st + z * ct]; });
  const A = ring(p, r0), B = ring(q, r1);
  m.soft(70, () => { for (let i = 0; i < n; i++) { const j = (i + 1) % n, o = [A[i][0] + A[j][0] - 2 * p[0], A[i][1] + A[j][1] - 2 * p[1], A[i][2] + A[j][2] - 2 * p[2]]; m.quad(A[i], A[j], B[j], B[i], o, c); } });
  m.fan(A, d.map((v) => -v), CUT); m.fan(B, d, CUT);
}

/* ------------------------------------------------------------------ the edge of the map, and beyond */

/** Where the map ends and nothing stands: rubble round the city, dragon's teeth across open country. */
export function edging(world, a, rng) {
  const out = [], step = 7 * M, thick = 3.2 * M;
  const sides = [[a.x0, a.y0, a.x1, a.y0, 0, 1], [a.x0, a.y1, a.x1, a.y1, 0, -1], [a.x0, a.y0, a.x0, a.y1, 1, 0], [a.x1, a.y0, a.x1, a.y1, -1, 0]];
  for (const [ax, ay, bx, by, nx, ny] of sides) {
    const len = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / len, dy = (by - ay) / len;
    for (let s = step / 2; s < len; s += step) {
      const x = ax + dx * s + nx * thick * 0.4, y = ay + dy * s + ny * thick * 0.4, town = !world.countryAt(x, y);
      if ([-1, 0, 1].every((k) => world._hit(x + dx * k * step * 0.4, y + dy * k * step * 0.4, (q) => (town ? !q.low : q.water)))) { continue; }
      const w = town ? step * rng.range(1.0, 1.14) : step, h = town ? thick * rng.range(0.9, 1.2) : 3.1 * M, t = Math.atan2(dy, dx) + (town ? rng.range(-0.06, 0.06) : 0), poly = rectPoly(x, y, w, h, t);
      if (town) { world.addSolid(poly); out.push({ kind: 'heap', poly, tone: 4, tall: 2.5, steep: true, coarse: true }); }
      else { world.addSolid(poly, 'low'); out.push({ kind: 'teeth', poly, x, y, w, h, a: t, seed: rng() }); }
    }
  }
  return out;
}

/** Woods in the haze: rows of points, no more. */
export function woods(m, rng, x, z, k) {
  for (let i = 0; i < 6; i++) {
    const px = x + rng.range(-9, 9) * k, pz = z + rng.range(-9, 9) * k, h = rng.range(9, 15), r = rng.range(2.4, 4), c = shade('#4b5a4c', rng.range(0.8, 1.1)), y = -2;
    m.quiet(() => m.drum(px, pz, r, y, h, c, 5, 0.15));
  }
}

/* ------------------------------------------------------------------ trees, that fall when a tank leans on them */

/** Drawn from near and from afar: [name, near, far, height m, thickness of the trunk m, share of its size on the map]. */
function kinds() {
  const bare = (seed, bark, twig, H, n) => {
    const make = (far) => { const m = new Mesher(), rng = makeRng(seed); m.drum(0, 0, 0.2, -0.2, H, bark, far ? 3 : 6, 0.08);
      if (!far && bark === '#cfcabd') { for (let i = 0; i < 9; i++) { m.box(0.1, 0.215 - i * 0.012, 0.5 + i * 0.55, 0.62 + i * 0.55, -0.07, 0.07, '#3a352e', { turn: i * 2.2 }); } }
      for (let i = 0; i < (far ? n / 2 : n); i++) { const l = rng.range(1, 2.7), o = { turn: rng() * TAU, tilt: rng.range(0.3, 1), at: [0, H * rng.range(0.4, 0.95), 0] }, k = far ? 0.07 : 0.05; if (far) { m.solid(sliver(o, l, k), twig); } else { m.box(0, l, -k, k, -k, k, twig, o); } }
      return m.geometry(); };
    return [make(false), make(true)];
  };
  // a twig from afar: a sliver with three sides
  const sliver = ({ turn, tilt, at }, l, k) => { const c = Math.cos(turn), s = Math.sin(turn), e = [at[0] + Math.cos(tilt) * l * c, at[1] + Math.sin(tilt) * l, at[2] + Math.cos(tilt) * l * s], a = [at[0], at[1] + k, at[2]], b = [at[0] - s * k, at[1] - k, at[2] + c * k], d = [at[0] + s * k, at[1] - k, at[2] - c * k]; return [[a, b, e], [b, d, e], [d, a, e]]; };
  const fir = (far) => { const m = new Mesher(), n = far ? 5 : 8, L = [[2.2, 1.2, 3.4], [1.75, 2.6, 4.9], [1.25, 4.1, 6.2], [0.75, 5.5, 7.4]]; if (!far) { m.drum(0, 0, 0.22, -0.2, 1.6, '#4a3b2c', 6); }
    (far ? [[2.1, 1.2, 4.9], [1.3, 3.8, 7.4]] : L).forEach(([r, a, b], i) => { m.drum(0, 0, r, a, b, shade('#4c5f4a', 0.9 + i * 0.06), n, 0.12); const u = far ? 0.42 : 0.3; m.drum(0, 0, r + (0.12 - r) * u + 0.05, a + (b - a) * u, b + 0.05, SNOW, n, 0.17); }); return m.geometry(); };
  /** An old Scots pine: red bark, and the green all at the top. */
  const pine = (seed, far) => {
    const m = new Mesher(), rng = makeRng(seed), H = 13, n = far ? 3 : 7, bend = rng.range(-0.5, 0.5), X = (y) => bend * Math.sin((y / H) * 2.4);
    const ring = (y, r) => Array.from({ length: n }, (_, i) => { const q = (i / n) * TAU; return [X(y) + Math.cos(q) * r, y, Math.sin(q) * r]; });
    m.soft(70, () => { m.skin([ring(-0.3, 0.27), ring(3.2, 0.22)], '#564638', { tone: false, caps: [false, false] }); m.skin([ring(3.2, 0.22), ring(4.4, 0.205)], '#684c38', { tone: false, caps: [false, false] }); m.skin([ring(4.4, 0.205), ring(5.8, 0.185)], '#7d563b', { tone: false, caps: [false, false] }); m.skin([ring(5.8, 0.185), ring(8.5, 0.15), ring(12, 0.07)], '#91603e', { tone: false, caps: [false, false] }); });
    const puff = (x, y, z, r, h) => {
      const k = far ? 5 : 7, t = rng() * 6, R = [[0.5, -0.5], [1, -0.08], [0.55, 0.72]].map(([s, v], l) => Array.from({ length: k }, (_, i) => { const q = t + ((i + l * 0.5) / k) * TAU, j = rng.range(0.82, 1.14); return [x + Math.cos(q) * r * s * j, y + v * h * (far ? 1 : rng.range(0.85, 1.15)), z + Math.sin(q) * r * s * j]; })), g = shade(rng.pick(['#4a5b43', '#53644a', '#445440']), rng.range(0.9, 1.08));
      for (let l = 0; l < 2; l++) { for (let i = 0; i < k; i++) { const j = (i + 1) % k, o = [R[l][i][0] + R[l][j][0] - 2 * x, l ? h : -h * 0.3, R[l][i][2] + R[l][j][2] - 2 * z], c = l ? mix(g, SNOW, rng.range(0.1, 0.5)) : shade(g, 0.8); m.tri(R[l][i], R[l][j], R[l + 1][j], o, c); m.tri(R[l][i], R[l + 1][j], R[l + 1][i], o, c); } }
      m.fan(R[2], [0, 1, 0], mix(g, SNOW, 0.8)); m.fan([...R[0]].reverse(), [0, -1, 0], shade(g, 0.6));
    };
    const heads = [[0, 12.0, 1.35, 1.9], [0.5, 10.7, 1.9, 1.5], [2.7, 10.1, 1.85, 1.35], [4.4, 9.2, 1.9, 1.15], [1.6, 8.7, 1.6, 1.0], [3.4, 7.9, 1.2, 0.75]];
    heads.slice(0, far ? 4 : 6).forEach(([q, y, r, h], i) => { const d = i ? r * 0.62 : 0, x = X(y) + Math.cos(q * 2 + seed) * d, z = Math.sin(q * 2 + seed) * d; if (i > 1 && !far) { m.pipe([[X(y - 1), y - 1, 0], [x, y - 0.2, z]], [0.08, 0.04], '#8a5c3c', 4); } puff(x, y, z, r * (far ? 1.12 : 1), h); });
    return m.geometry();
  };
  const pole = () => { const m = new Mesher(); m.drum(0, 0, 0.1, -0.3, 4.75, '#5f4a33', 6, 0.08); return m.geometry(); };
  const [a, A] = bare(3, '#3d352c', '#463d33', 6, 8), [b, B] = bare(11, '#3d352c', '#463d33', 6, 8), [c, C] = bare(29, '#cfcabd', '#5b5046', 7.4, 12);
  const p = pole(), f = [fir(false), fir(true)];
  return { bare: [a, A, 6, 0.2, 1], bare2: [b, B, 6, 0.2, 1], birch: [c, C, 7.4, 0.2, 1], fir: [...f, 5, 0.2, 1.25], pine: [pine(5, false), pine(5, true), 11, 0.25, 0], pine2: [pine(8, false), pine(8, true), 11, 0.25, 0], pole: [p, p, 4.7, 0.1, 0] };
}

/* ------------------------------------------------------------------ leaves in front of the sight */

/**
 * In the sight, what is soft and stands close to your tank isn't drawn (the owner's wish, January 2027): leaves, twigs, vines and grass up to `near` m from it (about
 * 10 m and half a crown: it goes by where the stem stands), and thinner and thinner from `edge` m farther out. Trunks stay. It takes `time` s to go and to come back. Only the picture on this screen: it hides a tank as it did (Trees.veil).
 */
const THIN = { near: 12, edge: 2, time: 0.2 };
const thin = { value: new Vector3() };                                         // x, z and how much of it is on, 0 to 1
/** Once a picture: is the sight open, and where the tank stands. */
export function clearView(on, x, z, dt) { thin.value.set(x, z, Math.min(1, Math.max(0, thin.value.z + (on ? dt : -dt) / THIN.time))); }
/** Let a material for many of a kind (InstancedMesh) do so: dot by dot, so nothing has to be sorted. `all`: the whole plant goes, else what `leaf` marks. */
function thins(mat, all) {
  mat.customProgramCacheKey = () => `thins ${!!all}`;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uThin = thin;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform vec3 uThin; varying float vThin;${all ? '' : ' attribute float leaf;'}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvThin = ${all ? '' : 'leaf * '}uThin.z * (1.0 - smoothstep(${THIN.near.toFixed(1)}, ${(THIN.near + THIN.edge).toFixed(1)}, distance(instanceMatrix[3].xz, uThin.xy)));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vThin;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vThin > 0.002 && vThin >= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;');
  };
  return mat;
}
/** Marks what is leaf and twig on a tree: green or snow, or farther than `r` m from the middle of the trunk. */
function leaves(g, r) {
  if (g.attributes.leaf) { return g; } const p = g.attributes.position, c = g.attributes.color, l = new Float32Array(p.count);
  for (let i = 0; i < p.count; i += 3) {
    const [a, b, d] = [c.getX(i), c.getY(i), c.getZ(i)], far = Math.max(...[0, 1, 2].map((k) => Math.hypot(p.getX(i + k), p.getZ(i + k)))); if (r && (b >= a || d > a * 0.9 || far > r)) { l.fill(1, i, i + 3); }
  }
  g.setAttribute('leaf', new Float32BufferAttribute(l, 1)); return g;
}

const LOT = 12;                                                                // m: trees are filed by squares of this size

export class Trees {
  /** `list`: [{ kind, x, y, r, seed, out }] off the map; `out`: 'forest', 'steppe'..., nothing in the city. `more`: kinds of its own, as kinds() makes them. */
  constructor(list, ground, group, posts, seedOf, more = {}) {
    const mat = thins(new MeshLambertMaterial({ vertexColors: true })), K = { ...kinds(), ...more }, sets = {};
    for (const name of Object.keys(K)) { const [near, far, tall, thick, big] = K[name]; const r = name === 'pole' ? 0 : /^(bare|birch)/.test(name) ? 0.35 : 0.8; sets[name] = { near: leaves(near, r), far: leaves(far, r), tall, thick, big, all: [] }; }
    list.forEach((a, i) => {
      const n = seedOf(a) % 1000, pick = more[a.kind] ? a.kind : a.kind === 'pole' ? 'pole' : a.kind === 'tree' ? (a.out && n % 5 === 0 ? 'birch' : i % 2 ? 'bare2' : 'bare') : a.out === 'forest' ? (n < 110 ? 'fir' : n < 180 ? 'birch' : n % 2 ? 'pine' : 'pine2') : a.out && n < 420 ? 'birch' : 'fir', s = sets[pick];
      const x = a.x / M, z = a.y / M, k = s.big ? (a.r / M / 3.4) * s.big * (a.out === 'forest' ? 0.72 : 1) : pick === 'pole' ? 1 : 0.86 + (n % 37) / 100;
      s.all.push({ s, x, z, y: ground.height(x, z), k, turn: n / 100, fall: 0, v: 0, way: 0, m: new Float32Array(16) });
    });
    this.sets = Object.values(sets).filter((s) => s.all.length);
    for (const s of this.sets) {
      const make = (geo, cast) => { const o = new InstancedMesh(geo, mat, s.all.length); o.instanceMatrix.setUsage(DynamicDrawUsage); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; o.count = 0; group.add(o); return o; };
      s.close = make(s.near, true); s.off = make(s.far, false);
      for (const t of s.all) { this._put(t); }
    }
    for (const p of posts) { this.sets.push({ posts: true, all: [] }); const s = this.sets[this.sets.length - 1]; s.all.push({ ...p, s, y: ground.height(p.x, p.z), fall: 0, v: 0, way: 0, turn: 0 }); }
    this.lots = new Map();
    for (const s of this.sets) { for (const t of s.all) { const k = this._lot(t.x, t.z); let l = this.lots.get(k); if (!l) { l = []; this.lots.set(k, l); } l.push(t); } }
    this.falling = []; this.where = null;
  }

  _lot(x, z) { return Math.floor(x / LOT) * 4096 + Math.floor(z / LOT); }

  _put(t) {
    if (t.s.posts) { const g = t.group; g.quaternion.setFromAxisAngle(new Vector3(Math.sin(t.way), 0, -Math.cos(t.way)), -t.fall); g.updateMatrix(); g.updateMatrixWorld(true); return; }
    const q = new Quaternion().setFromAxisAngle(new Vector3(Math.sin(t.way), 0, -Math.cos(t.way)), -t.fall).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), t.turn));
    new Matrix4().compose(new Vector3(t.x, t.y, t.z), q, new Vector3(t.k, t.k, t.k)).toArray(t.m); this.stale = true;
  }

  /** Seen from (x, z): whole trees up to `near` m, a few faces each up to `far`, none beyond. `cone`: { x, z, near, wide }, whole ones only that near and further out within that cosine of a direction. */
  show(x, z, near, far, cone = null) { this.where = [x, z, near, far, cone]; this.stale = true; }
  _fill() {
    if (!this.stale || !this.where) { return; } this.stale = false;
    const [x, z, near, far, cone] = this.where, n2 = near * near, f2 = far * far, q2 = cone ? cone.near ** 2 : 0, L = cone ? Math.hypot(cone.x, cone.z) || 1 : 1;
    const whole = (t, d) => d < n2 && (!cone || d < q2 || (t.x - x) * cone.x + (t.z - z) * cone.z > cone.wide * L * Math.sqrt(d));
    for (const s of this.sets) {
      if (s.posts) { for (const t of s.all) { t.group.visible = (t.x - x) ** 2 + (t.z - z) ** 2 < f2; } continue; }
      let a = 0, b = 0; const A = s.close.instanceMatrix.array, B = s.off.instanceMatrix.array;
      for (const t of s.all) { if (this.cut?.size && this.cut.has(t)) { continue; } const d = (t.x - x) * (t.x - x) + (t.z - z) * (t.z - z); if (whole(t, d)) { A.set(t.m, a++ * 16); } else if (d < f2) { B.set(t.m, b++ * 16); } }
      for (const [o, c] of [[s.close, a], [s.off, b]]) { o.count = c; o.visible = c > 0; if (c) { o.instanceMatrix.clearUpdateRanges(); o.instanceMatrix.addUpdateRange(0, c * 16); o.instanceMatrix.needsUpdate = true; } }
    }
  }

  /** The first trunk still standing in the way of a line. */
  hit(o, d, max) {
    const l = Math.hypot(d.x, d.z); if (l < 1e-3) { return null; }
    const l2 = l * l, ex = o.x + d.x * max, ez = o.z + d.z * max, nx = -d.z / l, nz = d.x / l; let best = null;
    for (let i = Math.floor((Math.min(o.x, ex) - 5) / LOT); i <= Math.floor((Math.max(o.x, ex) + 5) / LOT); i++) {
      for (let j = Math.floor((Math.min(o.z, ez) - 5) / LOT); j <= Math.floor((Math.max(o.z, ez) + 5) / LOT); j++) {
        if (Math.abs(((i + 0.5) * LOT - o.x) * nx + ((j + 0.5) * LOT - o.z) * nz) > LOT * 0.71 + 5) { continue; }
        for (const t of this.lots.get(i * 4096 + j) || []) {
          if (t.fall) { continue; }
          const s = t.s;
          if (s.posts) { const h = t.tris.hit({ x: o.x - t.x, y: o.y - t.y, z: o.z - t.z }, d, best ? best.t : max); if (h) { best = { ...h, tree: t }; } continue; }
          const dx = t.x - o.x, dz = t.z - o.z, at = (dx * d.x + dz * d.z) / l2; if (at < 0 || at > max) { continue; }
          const off = Math.abs(dx * nx + dz * nz), y = o.y + d.y * at - t.y, r = s.thick * t.k * (1 - (0.6 * y) / (s.tall * t.k));
          if (off > r || y < 0 || y > s.tall * t.k || (best && best.t < at)) { continue; }
          best = { t: Math.max(0, at - r / l), n: [-d.x / l, 0, -d.z / l], kind: 'tree', tree: t };
        }
      }
    }
    return best;
  }

  /** How many trees stand close by the line from `o` along unit `d` for `max` m: enough of them hide a tank. */
  veil(o, d, max) {
    const l = Math.hypot(d.x, d.z) || 1, nx = -d.z / l, nz = d.x / l, seen = new Set(); let n = 0;
    for (let t = 6; t < max; t += LOT * 0.6) {
      const k = this._lot(o.x + d.x * t, o.z + d.z * t); if (seen.has(k)) { continue; } seen.add(k);
      for (const q of this.lots.get(k) || []) { if (!q.fall && !q.s.posts && Math.abs((q.x - o.x) * nx + (q.z - o.z) * nz) < 1.3) { n++; } }
    }
    return n;
  }

  /** Over it goes, along `way`. */
  fell(t, way, v = 1.2) { if (!t.fall) { t.fall = 0.02; t.v = v; t.way = way; this.falling.push(t); } }

  /** A hull at (x, z) heading `a`: what it touches goes over. True if something just did. */
  push(x, z, a, way) {
    let hit = false; const c = Math.cos(a), n = Math.sin(a);
    for (let i = Math.floor((x - 5) / LOT); i <= Math.floor((x + 5) / LOT); i++) {
      for (let j = Math.floor((z - 5) / LOT); j <= Math.floor((z + 5) / LOT); j++) {
        for (const t of this.lots.get(i * 4096 + j) || []) { const dx = t.x - x, dz = t.z - z; if (t.fall || Math.abs(dx * c + dz * n) > 3.7 || Math.abs(-dx * n + dz * c) > 1.9) { continue; } this.fell(t, way, 0.7); hit = true; }
      }
    }
    return hit;
  }

  step(dt) { this.falling = this.falling.filter((t) => { t.v += Math.sin(t.fall) * 5 * dt + 0.6 * dt; t.fall = Math.min(1.5, t.fall + t.v * dt); this._put(t); return t.fall < 1.5; }); }
  /** Once a picture. What stands between the eye and your tank isn't drawn: a trunk in your face is no fun. */
  draw(eye, at) {
    const dx = at.x - eye.x, dz = at.z - eye.z, l2 = dx * dx + dz * dz || 1; let key = 0; const cut = [];
    for (let i = Math.floor((Math.min(eye.x, at.x) - 4) / LOT); i <= Math.floor((Math.max(eye.x, at.x) + 4) / LOT); i++) {
      for (let j = Math.floor((Math.min(eye.z, at.z) - 4) / LOT); j <= Math.floor((Math.max(eye.z, at.z) + 4) / LOT); j++) {
        for (const t of this.lots.get(i * 4096 + j) || []) {
          if (t.s.posts || t.fall > 1) { continue; } const u = Math.max(0, Math.min(1, ((t.x - eye.x) * dx + (t.z - eye.z) * dz) / l2)), off = Math.hypot(t.x - eye.x - dx * u, t.z - eye.z - dz * u);
          if (off < 0.8 + (1 - u) * (t.s.big ? 1.6 : 0.5)) { cut.push(t); key += t.x * 31 + t.z; }
        }
      }
    }
    if (key !== this.cutKey) { this.cutKey = key; this.cut = new Set(cut); this.stale = true; }
    this._fill();
  }
}

/* ------------------------------------------------------------------ dry grass */

/** Tufts round the eye, wherever the ground is wild. The same tuft always stands in the same spot. */
export class Grass {
  constructor(world, ground, group, most = 900, reach = 46) {
    const m = new Mesher(), rng = makeRng(77);
    for (let i = 0; i < 7; i++) { const q = rng() * TAU, l = rng.range(0.3, 0.75), w = 0.035, x = rng.range(-0.22, 0.22), z = rng.range(-0.22, 0.22), e = [x + Math.cos(q) * l * 0.45, l, z + Math.sin(q) * l * 0.45], c = rng.pick(['#a8966a', '#94845e', '#b7a77c']), a = [x - Math.sin(q) * w, 0, z + Math.cos(q) * w], b = [x + Math.sin(q) * w, 0, z - Math.cos(q) * w]; for (const s of [1, -1]) { m.tri(a, b, e, [Math.cos(q) * s, 0.4, Math.sin(q) * s], shade(c, 0.6), shade(c, 0.6), c); } }
    const o = this.mesh = new InstancedMesh(m.geometry(), thins(new MeshLambertMaterial({ vertexColors: true }), true), most); o.instanceMatrix.setUsage(DynamicDrawUsage); o.frustumCulled = false; o.receiveShadow = true; o.count = 0; group.add(o);
    Object.assign(this, { world, ground, most, reach, kept: new Map(), at: null });
  }

  /** The tufts of one 4 m square: a flat list of matrices. */
  _square(i, j) {
    const k = i * 4096 + j; let l = this.kept.get(k); if (l) { return l; } l = []; this.kept.set(k, l);
    const w = this.world, rng = makeRng((i * 73856093 ^ j * 19349663) >>> 0 || 1), z0 = w.countryAt((i + 0.5) * 32, (j + 0.5) * 32); if (!z0) { return l; }
    const n = z0.id === 'forest' ? 2 : z0.id === 'steppe' ? 3 : 2, q = new Quaternion(), up = new Vector3(0, 1, 0);
    for (let t = 0; t < n; t++) {
      const x = (i + rng()) * 4, z = (j + rng()) * 4, s = rng.range(0.7, 1.5), y = this.ground.height(x, z); if (rng() < 0.35 || y < -0.3 || w.roadGap(x * M, z * M) < 6 || w.isBlockedPx(x * M, z * M) || w.inLair({ x: x * M, y: z * M })) { continue; }
      l.push(new Matrix4().compose(new Vector3(x, y - 0.02, z), q.setFromAxisAngle(up, rng() * TAU), new Vector3(s, s, s)).toArray(new Float32Array(16)));
    }
    return l;
  }

  off() { this.gone = true; this.mesh.visible = false; }

  show(x, z) {
    if (this.gone || this.at && Math.hypot(x - this.at[0], z - this.at[1]) < 3) { return; } this.at = [x, z];
    if (this.kept.size > 6000) { this.kept.clear(); }
    const R = this.reach, A = this.mesh.instanceMatrix.array; let n = 0;
    for (let i = Math.floor((x - R) / 4); i <= (x + R) / 4; i++) { for (let j = Math.floor((z - R) / 4); j <= (z + R) / 4; j++) { if (Math.hypot((i + 0.5) * 4 - x, (j + 0.5) * 4 - z) > R) { continue; } for (const m of this._square(i, j)) { if (n < this.most) { A.set(m, n++ * 16); } } } }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ the shooting range (range.js), which wants open ground */

/** Where it is, in tiles. */
export const RANGE_BOX = { x0: 129, y0: 96, x1: 177, y1: 117 };
export const inRange = (x, y) => x > RANGE_BOX.x0 * TILE && x < RANGE_BOX.x1 * TILE && y > RANGE_BOX.y0 * TILE && y < RANGE_BOX.y1 * TILE;
const KEEP = new Set(['paint', 'crater', 'rails', 'frontline', 'border', 'label', 'puddle']);
/** Take away what stands on it. `gone(poly)` takes an outline off the map's walls. */
export function clearRange(world, lists, gone) {
  for (const s of world.solids.filter((q) => !q.water && inRange((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2))) { gone(s.poly); }
  for (const list of lists) {
    for (let i = list.length - 1; i >= 0; i--) {
      const a = list[i], n = a.poly ? a.poly.length : 1, x = a.x ?? a.poly.reduce((s, p) => s + p[0], 0) / n, y = a.y ?? a.poly.reduce((s, p) => s + p[1], 0) / n;
      if (KEEP.has(a.kind) || !inRange(x, y)) { continue; }
      list.splice(i, 1);
    }
  }
}
