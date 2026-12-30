/** A pile of flat-coloured faces that becomes one mesh. Metres; every face turns the way its normal says. */
import { BufferGeometry, Float32BufferAttribute, Color } from './vendor/three.js';

const cache = new Map();
/** '#rrggbb' to linear [r, g, b]. */
export function rgb(hex) {
  if (typeof hex !== 'string') { return hex; }
  let c = cache.get(hex);
  if (!c) { const k = new Color(hex); c = [k.r, k.g, k.b]; cache.set(hex, c); }
  return c;
}
export const shade = (c, k) => { const q = rgb(c); return [q[0] * k, q[1] * k, q[2] * k]; };
export const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]; };

const cross = (a, b, c) => {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n);
  if (l < 1e-9) { return [0, 0, 0]; }
  return [n[0] / l, n[1] / l, n[2] / l];
};
const mid = (pts) => pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);

const QUIET = { quiet: true };
let ids = 0;

export class Mesher {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.grp = []; this.group = null; this.inked = true; this.long = 1; }

  get tris() { return this.pos.length / 9; }

  /** A triangle facing `n` (any vector on its outer side). One colour, or one per corner. */
  tri(a, b, c, n, ca, cb = ca, cc = ca) {
    let m = cross(a, b, c);
    if (!m[0] && !m[1] && !m[2]) { return; }
    if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0) { [b, c, cb, cc] = [c, b, cc, cb]; m = [-m[0], -m[1], -m[2]]; }
    this.pos.push(...a, ...b, ...c); if (this.long !== 1) { m = m.map((v) => v * this.long); } this.nor.push(...m, ...m, ...m);
    this.col.push(...rgb(ca), ...rgb(cb), ...rgb(cc)); this.grp.push(this.inked ? this.group : this.group || QUIET);
  }

  /** What `f` adds is one rounded piece: faces that meet at less than `deg` run into each other. */
  soft(deg, f) { const was = this.group; this.group = { cos: Math.cos((deg * Math.PI) / 180), ink: this.inked }; f(); this.group = was; }

  /** What `f` adds is timber: its normals are half as long, which the city's shader takes as a sign to draw grain and not bricks. */
  wood(f) { const was = this.long; this.long = 0.5; f(); this.long = was; }

  /** What `f` adds gets no ink lines: small round things that would turn black. */
  quiet(f) { const was = this.inked; this.inked = false; f(); this.inked = was; }

  quad(a, b, c, d, n, ca, cb = ca, cc = ca, cd = ca) { this.tri(a, b, c, n, ca, cb, cc); this.tri(a, c, d, n, ca, cc, cd); }

  /** Flat convex outline. */
  fan(pts, n, c) { for (let i = 1; i < pts.length - 1; i++) { this.tri(pts[0], pts[i], pts[i + 1], n, c); } }

  /** A solid from its faces, each a list of corners: they all turn away from its middle. */
  solid(faces, colors) {
    const o = mid(faces.flat());
    faces.forEach((f, i) => { const m = mid(f); this.fan(f, [m[0] - o[0], m[1] - o[1], m[2] - o[2]], Array.isArray(colors) && typeof colors[0] !== 'number' ? colors[i % colors.length] : colors); });
  }

  /** Box between two corners, the top a little lighter and the bottom darker. */
  box(x0, x1, y0, y1, z0, z1, c, { turn = 0, at = [0, 0, 0], tilt = 0 } = {}) {
    const cs = Math.cos(turn), sn = Math.sin(turn), ct = Math.cos(tilt), st = Math.sin(tilt);
    const P = (x, y, z) => { const X = x * ct - y * st, Y = x * st + y * ct; return [at[0] + X * cs - z * sn, at[1] + Y, at[2] + X * sn + z * cs]; };
    const v = [P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)];
    const side = rgb(c), top = shade(c, 1.12), low = shade(c, 0.7);
    this.solid([[v[0], v[1], v[2], v[3]], [v[4], v[5], v[6], v[7]], [v[0], v[4], v[7], v[3]], [v[1], v[5], v[6], v[2]], [v[3], v[2], v[6], v[7]], [v[0], v[1], v[5], v[4]]], [side, side, side, side, top, low]);
  }

  /** Side profile [[x, y]...] (convex) from z0 to z1. */
  slab(profile, z0, z1, c, side = c) {
    const a = profile.map(([x, y]) => [x, y, z0]), b = profile.map(([x, y]) => [x, y, z1]);
    const faces = [a, b, ...profile.map((_, i) => { const j = (i + 1) % profile.length; return [a[i], a[j], b[j], b[i]]; })];
    this.solid(faces, [rgb(side), rgb(side), ...profile.map(() => rgb(c))]);
  }

  /** Between two outlines [[x, z]...] of as many corners at two heights. */
  loft(low, y0, high, y1, c, top = c) {
    const a = low.map(([x, z]) => [x, y0, z]), b = high.map(([x, z]) => [x, y1, z]);
    const faces = [b, a, ...low.map((_, i) => { const j = (i + 1) % low.length; return [a[i], a[j], b[j], b[i]]; })];
    this.solid(faces, [rgb(top), shade(c, 0.7), ...low.map(() => rgb(c))]);
  }

  /** A closed skin over rings of corners [x, y, z], as many in each; colour by how each face looks at the sky. */
  skin(rings, c, { caps = [true, true], tone = true } = {}) {
    const paint = (n) => (tone ? shade(c, n > 0 ? 1 + 0.12 * n : 1 + 0.3 * n) : rgb(c));
    for (let i = 0; i < rings.length - 1; i++) {
      const A = rings[i], B = rings[i + 1], ca = mid(A), cb = mid(B), o = mid([ca, cb]), l = A.length;
      for (let j = 0; j < l; j++) {
        const k = (j + 1) % l, a = A[j], b = A[k], p = B[k], q = B[j], m = mid([a, b, p, q]), out = [m[0] - o[0], m[1] - o[1], m[2] - o[2]];
        // of the two ways to fold a bent quad, the one that bulges
        const up = (u, v) => (u[0] + v[0]) * out[0] + (u[1] + v[1]) * out[1] + (u[2] + v[2]) * out[2], n = cross(a, b, p), w = n[0] || n[1] || n[2] ? n : cross(a, p, q), f = paint(w[0] * out[0] + w[1] * out[1] + w[2] * out[2] < 0 ? -w[1] : w[1]);
        if (up(a, p) >= up(b, q)) { this.tri(a, b, p, out, f); this.tri(a, p, q, out, f); } else { this.tri(a, b, q, out, f); this.tri(b, p, q, out, f); }
      }
    }
    [0, 1].forEach((e) => { if (caps[e]) { const r = e ? rings[rings.length - 1] : rings[0], other = mid(e ? rings[rings.length - 2] : rings[1]), m = mid(r), n = [m[0] - other[0], m[1] - other[1], m[2] - other[2]], l = Math.hypot(...n) || 1; this.fan(r, n, paint(n[1] / l)); } });
  }

  /** A skin that is the same left and right: each ring given as its right half, z from the middle out and back. */
  body(halves, c, opts) { this.skin(halves.map((h) => [...h, ...[...h].reverse().filter((p) => Math.abs(p[2]) > 1e-6).map(([x, y, z]) => [x, y, -z])]), c, opts); }

  /** Turned on a lathe along x: [x, radius, colour of the stretch before it]... The ends are closed. */
  lathe(prof, y, z, c, n = 14, deg = 38) {
    const ring = ([x, r]) => Array.from({ length: n }, (_, i) => { const q = ((i + 0.5) / n) * Math.PI * 2; return [x, y + Math.cos(q) * r, z + Math.sin(q) * r]; });
    this.soft(deg, () => prof.slice(1).forEach((p, i) => {
      const a = prof[i];
      if (Math.abs(a[0] - p[0]) < 1e-6) { const R = ring(a), S = ring(p), d = a[1] > p[1] ? 1 : -1; R.forEach((_, j) => { const k = (j + 1) % n; this.quad(R[j], R[k], S[k], S[j], [d, 0, 0], p[2] || c); }); return; }
      const R = ring(a), S = ring(p); R.forEach((_, j) => { const k = (j + 1) % n, m = mid([R[j], R[k], S[k], S[j]]); this.quad(R[j], R[k], S[k], S[j], [0, m[1] - y, m[2] - z], p[2] || c); });
    }));
    const f = prof[0], l = prof[prof.length - 1], s = Math.sign(l[0] - f[0]) || 1;
    if (f[1] > 0) { this.fan(ring(f), [-s, 0, 0], c); } if (l[1] > 0) { this.fan(ring(l), [s, 0, 0], l[2] || c); }
  }

  /** A bent bar or a cable through some points. */
  pipe(pts, r, c, n = 5) {
    const D = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; });
    const X = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); };
    let u = unit(X(D[0], Math.abs(D[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const rings = pts.map((p, i) => { const w = unit(X(D[i], u)); u = unit(X(w, D[i])); const R = Array.isArray(r) ? r[i] : r; return Array.from({ length: n }, (_, j) => { const q = (j / n) * 6.2832, a = Math.cos(q) * R, b = Math.sin(q) * R; return [p[0] + u[0] * a + w[0] * b, p[1] + u[1] * a + w[1] * b, p[2] + u[2] * a + w[2] * b]; }); });
    this.quiet(() => this.soft(80, () => this.skin(rings, c, { tone: false })));
  }

  /** Round bar along x (a gun, an exhaust) or, with `up`, a drum standing at x, z. */
  tube(x0, x1, r0, r1, y, z, c, n = 10, up = false) {
    const ring = (x, r) => Array.from({ length: n }, (_, i) => {
      const q = ((i + 0.5) / n) * Math.PI * 2;
      return up ? [y + Math.cos(q) * r, x, z + Math.sin(q) * r] : [x, y + Math.cos(q) * r, z + Math.sin(q) * r];
    });
    const a = ring(x0, r0), b = ring(x1, r1);
    this.soft(n < 6 ? 1 : 361 / n, () => this.solid([a, b, ...a.map((_, i) => { const j = (i + 1) % n; return [a[i], a[j], b[j], b[i]]; })], rgb(c)));
  }

  drum(x, z, r, y0, y1, c, n = 10, r1 = r) { this.tube(y0, y1, r, r1, x, z, c, n, true); }

  /** A uneven lump. */
  stone(x, y, z, r, c, rng) {
    const k = () => r * (0.6 + rng() * 0.6), t = rng() * 6.28, C = Math.cos(t), S = Math.sin(t);
    const P = (a, b, d) => [x + a * C - d * S, y + b, z + a * S + d * C];
    const lo = [P(-k(), 0, -k()), P(k(), 0, -k()), P(k(), 0, k()), P(-k(), 0, k())], h = k();
    const hi = [P(-k() * 0.6, h, -k() * 0.6), P(k() * 0.6, h * 0.8, -k() * 0.6), P(k() * 0.6, h, k() * 0.6), P(-k() * 0.6, h * 0.9, k() * 0.6)];
    this.solid([hi, ...lo.map((_, i) => { const j = (i + 1) % 4; return [lo[i], lo[j], hi[j], hi[i]]; })], [shade(c, 1.12), rgb(c), shade(c, 0.9), rgb(c), shade(c, 0.85)]);
  }

  /** Rounded pieces share their normals where they run into each other. */
  _round() {
    const at = new Map(), p = this.pos, key = (i, g) => `${g.id ||= ++ids}|${Math.round(p[i] * 2000)},${Math.round(p[i + 1] * 2000)},${Math.round(p[i + 2] * 2000)}`;
    const face = (t) => { const i = t * 9; const l = Math.hypot(this.nor[i], this.nor[i + 1], this.nor[i + 2]) || 1; return [this.nor[i] / l, this.nor[i + 1] / l, this.nor[i + 2] / l]; }, area = (t) => { const i = t * 9, a = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]], b = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]]; return Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]); };
    const flat = this.grp.map((g, t) => (g && g !== QUIET ? { n: face(t), a: area(t) } : null));
    flat.forEach((f, t) => { if (f) { for (let c = 0; c < 3; c++) { const k = key(t * 9 + c * 3, this.grp[t]); (at.get(k) || at.set(k, []).get(k)).push(f); } } });
    const out = this.nor.slice();
    flat.forEach((f, t) => { if (!f) { return; } for (let c = 0; c < 3; c++) {
      const i = t * 9 + c * 3, s = [0, 0, 0]; for (const q of at.get(key(i, this.grp[t]))) { if (q.n[0] * f.n[0] + q.n[1] * f.n[1] + q.n[2] * f.n[2] >= this.grp[t].cos - 1e-4) { s[0] += q.n[0] * q.a; s[1] += q.n[1] * q.a; s[2] += q.n[2] * q.a; } }
      const l = (Math.hypot(...s) || 1) / (Math.hypot(this.nor[i], this.nor[i + 1], this.nor[i + 2]) || 1); out[i] = s[0] / l; out[i + 1] = s[1] / l; out[i + 2] = s[2] / l;
    } });
    return out;
  }

  /** The lines a draughtsman would ink: where two faces meet at more than `deg`, but not inside a rounded piece. */
  edges(deg = 28) {
    const cos = Math.cos((deg * Math.PI) / 180), seen = new Map(), p = this.pos, k = (i) => `${Math.round(p[i] * 1000)},${Math.round(p[i + 1] * 1000)},${Math.round(p[i + 2] * 1000)}`, out = [];
    this.grp.forEach((g, t) => {
      if (g === QUIET || (g && !g.ink)) { return; }
      const i = t * 9, n = [this.nor[i], this.nor[i + 1], this.nor[i + 2]];
      for (let e = 0; e < 3; e++) { const a = i + e * 3, b = i + ((e + 1) % 3) * 3, A = k(a), B = k(b); if (A === B) { continue; } const q = A < B ? `${A}/${B}` : `${B}/${A}`; (seen.get(q) || seen.set(q, { a, b, f: [] }).get(q)).f.push({ n, g }); }
    });
    for (const { a, b, f } of seen.values()) {
      if (f.length > 1 && f.every((x, i) => !i || x.n[0] * f[0].n[0] + x.n[1] * f[0].n[1] + x.n[2] * f[0].n[2] > (x.g && x.g === f[0].g ? Math.min(cos, x.g.cos - 0.02) : cos))) { continue; }
      out.push(p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2]);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(out, 3)); return g;
  }

  /**
   * Lift it onto a hill: each corner by `up(x, z)`. An edge that would leave a bend of the ground by more than `slack` m
   * is cut in two first, so a long wall follows the slope. `runs`: [triangles so far, ...] marks, moved along with it.
   */
  drape(up, runs = [], slack = 0.07) {
    const { pos, nor, col, grp } = this, P = [], N = [], C = [], G = [], marks = runs.map((r) => r[0]); let next = 0;
    const off = (a, b) => (Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]) < 1.6 ? 0 : Math.max(...[0.25, 0.5, 0.75].map((k) => Math.abs(up(a[0] + (b[0] - a[0]) * k, a[2] + (b[2] - a[2]) * k) - up(a[0], a[2]) * (1 - k) - up(b[0], b[2]) * k))));
    const half = (a, b) => a.map((v, i) => (v + b[i]) / 2);
    const put = (t, g, deep) => {
      const e = deep > 7 ? [0, 0, 0] : [0, 1, 2].map((i) => off(t[i], t[(i + 1) % 3])), i = e.indexOf(Math.max(...e));
      if (e[i] > slack) { const a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], m = half(a, b); put([a, m, c], g, deep + 1); put([m, b, c], g, deep + 1); return; }
      for (const v of t) { P.push(v[0], v[1] + up(v[0], v[2]), v[2]); N.push(v[3], v[4], v[5]); C.push(v[6], v[7], v[8]); } G.push(g);
    };
    for (let i = 0; i < grp.length; i++) {
      while (next < marks.length && marks[next] <= i) { runs[next++][0] = G.length; }
      put([0, 1, 2].map((k) => { const o = (i * 3 + k) * 3; return [pos[o], pos[o + 1], pos[o + 2], nor[o], nor[o + 1], nor[o + 2], col[o], col[o + 1], col[o + 2]]; }), grp[i], 0);
    }
    while (next < marks.length) { runs[next++][0] = G.length; }
    this.pos = P; this.nor = N; this.col = C; this.grp = G;
  }

  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.grp.some((q) => q && q !== QUIET) ? this._round() : this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}
