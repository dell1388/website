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
  const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
};
const mid = (pts) => pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0]);

export class Mesher {
  constructor() { this.pos = []; this.nor = []; this.col = []; }

  get tris() { return this.pos.length / 9; }

  /** A triangle facing `n` (any vector on its outer side). One colour, or one per corner. */
  tri(a, b, c, n, ca, cb = ca, cc = ca) {
    let m = cross(a, b, c);
    if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0) { [b, c, cb, cc] = [c, b, cc, cb]; m = [-m[0], -m[1], -m[2]]; }
    this.pos.push(...a, ...b, ...c); this.nor.push(...m, ...m, ...m);
    this.col.push(...rgb(ca), ...rgb(cb), ...rgb(cc));
  }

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

  /** Round bar along x (a gun, an exhaust) or, with `up`, a drum standing at x, z. */
  tube(x0, x1, r0, r1, y, z, c, n = 10, up = false) {
    const ring = (x, r) => Array.from({ length: n }, (_, i) => {
      const q = ((i + 0.5) / n) * Math.PI * 2;
      return up ? [y + Math.cos(q) * r, x, z + Math.sin(q) * r] : [x, y + Math.cos(q) * r, z + Math.sin(q) * r];
    });
    const a = ring(x0, r0), b = ring(x1, r1);
    this.solid([a, b, ...a.map((_, i) => { const j = (i + 1) % n; return [a[i], a[j], b[j], b[i]]; })], rgb(c));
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

  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}
