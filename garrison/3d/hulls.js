/*
 * HULLS THAT MEET THINGS
 * ======================
 * How a tank meets a wall, a wreck or another tank, in Garrison only: the flat map keeps its own way (entities/tank.js), which
 * tries small hops to the side and is too rough to look at from behind the turret. Here a hull is put back by exactly as far
 * as it got in, square to the face it touched, and what is left of its way goes along that face. So it slides, never hops.
 * All in map pixels, 8 to the metre.
 */
import { TILE } from './base/world/world.js';
import { TONS } from './base/entities/ram.js';
import { M } from './block.js';

const HARD = 0.0001, ROUNDS = 6;
/** m of hull caught on a corner that it still slips past. */
const CORNER = 0.9;
/** m a pivot may ease the hull off a wall in one tick before it is the pivot that gives way. */
const EASE = 0.12;

/** The shortest way out of an overlap of two convex outlines: { x, y, deep } pointing from `q` to `p`, or null if they are apart. */
export function apart(p, q, px, py, qx, qy) {
  let deep = Infinity, nx = 0, ny = 0;
  for (const poly of [p, q]) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey); if (l < 1e-9) { continue; }
      const ux = -ey / l, uy = ex / l; let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
      for (const [x, y] of p) { const v = x * ux + y * uy; if (v < p0) { p0 = v; } if (v > p1) { p1 = v; } }
      for (const [x, y] of q) { const v = x * ux + y * uy; if (v < q0) { q0 = v; } if (v > q1) { q1 = v; } }
      const up = q1 - p0, down = p1 - q0; if (up <= HARD || down <= HARD) { return null; }
      // on a tie the way it lies from the other's middle decides, so it can't flip from one tick to the next
      const near = (px - qx) * ux + (py - qy) * uy, plus = Math.abs(up - down) < 1e-6 ? near >= 0 : up < down, o = plus ? up : down;
      if (o < deep - 1e-6) { deep = o; nx = plus ? ux : -ux; ny = plus ? uy : -uy; }
    }
  }
  return { x: nx, y: ny, deep };
}

const middle = (poly) => { let x = 0, y = 0; for (const p of poly) { x += p[0]; y += p[1]; } return [x / poly.length, y / poly.length]; };

/** For a Tank of the flat map: its own way with walls instead of theirs. */
export const Hulled = (Base) => class extends Base {
  /** The wall it stands deepest in, as apart() has it, or null. */
  _wall() {
    const w = this.world, pts = this.corners(); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, best = null;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const e = w.edge; for (const [d, x, y] of [[e.x0 - x0, 1, 0], [x1 - e.x1, -1, 0], [e.y0 - y0, 0, 1], [y1 - e.y1, 0, -1]]) { if (d > HARD && (!best || d > best.deep)) { best = { x, y, deep: d }; } }
    const seen = this._seen ||= new Set(); seen.clear();
    const meet = (o) => {
      if (seen.has(o) || (o.water && this.wades) || x1 <= o.x0 || x0 >= o.x1 || y1 <= o.y0 || y0 >= o.y1) { return; } seen.add(o);
      const m = o.mid ||= middle(o.poly), h = apart(pts, o.poly, this.x, this.y, m[0], m[1]); if (h && (!best || h.deep > best.deep)) { best = h; h.of = o.poly; h.deepWater = o.water; }
    };
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor(y1 / TILE); ty++) { for (let tx = Math.floor(x0 / TILE); tx <= Math.floor(x1 / TILE); tx++) { const l = w.near(tx, ty); if (l) { for (const o of l) { meet(o); } } } }
    if (this.team === 'player') { for (const o of w.parked) { meet(o); } }
    return best;
  }

  /** Out of whatever it stands in. The faces it was put back from, or null if there is no way out. */
  _out() {
    const met = [];
    for (let i = 0; i < ROUNDS; i++) { const h = this._wall(); if (!h) { return met; } this.x += h.x * h.deep; this.y += h.y * h.deep; met.push(h); }
    return this._wall() ? null : met;
  }

  /** Caught by no more than a corner: how far, and which way, to slip past it. */
  _corner(h) {
    const tx = -h.y, ty = h.x, span = (poly) => { let a = Infinity, b = -Infinity; for (const [x, y] of poly) { const v = x * tx + y * ty; a = Math.min(a, v); b = Math.max(b, v); } return [a, b]; };
    const [a, b] = span(this.corners()), [c, d] = span(h.of), up = d - a, down = b - c, least = Math.min(up, down);
    return least > 0 && least < CORNER * M ? (up < down ? [tx, ty, up] : [-tx, -ty, down]) : null;
  }

  /** Go, and slide along what is in the way. True if that took most of the way it wanted. */
  _move(dx, dy) {
    const x = this.x, y = this.y, want = Math.hypot(dx, dy); if (!want) { return false; }
    this.x += dx; this.y += dy; const met = this._out();
    if (!met) { this.x = x; this.y = y; }
    if (met && !met.length) { return false; }
    if (met && met.some((h) => h.deepWater)) { this.shore = true; }
    // set down inside something, it comes out bit by bit
    const gone = Math.hypot(this.x - x, this.y - y), most = want * 1.05 + 1; if (gone > most) { this.x = x + ((this.x - x) * most) / gone; this.y = y + ((this.y - y) * most) / gone; }
    // the pace goes with the way: what ran into the face is lost, what ran along it is kept
    const ux = dx / want, uy = dy / want; let into = met ? 0 : 1, face = null; if (met) { for (const h of met) { const v = -(h.x * ux + h.y * uy); if (v > into) { into = v; face = h; } } }
    if (face && face.of && into > 0.6) { const q = this._corner(face); if (q) { const sx = this.x, sy = this.y, d = Math.min(q[2], want * 0.7); this.x += q[0] * d; this.y += q[1] * d; if (this._wall()) { this.x = sx; this.y = sy; } } }
    if (into > 0.02) {
      const v = Math.abs(this.speed) / M, along = Math.abs(Math.cos(this.angle) * ux + Math.sin(this.angle) * uy) > 0.9; if (this.wide) { this.wide *= 0.8; }
      if (along) { if (this.touchT <= 0) { this.knock = Math.max(this.knock || 0, v * into); } this.touchT = 0.25; this.speed *= 1 - into * into * 0.16; if (this.bumped <= 0) { this.bumped = 0.25; } }
    }
    return ((this.x - x) * ux + (this.y - y) * uy) / want < 0.35;
  }

  /** A turn that brings a corner into a wall eases the hull off it; where there is no room for that, it doesn't happen. */
  _unturnIfBlocked(before) {
    if (this.angle === before) { return; }
    const x = this.x, y = this.y, met = this._out(); if (met && !met.length) { return; }
    if (met && Math.hypot(this.x - x, this.y - y) <= EASE * M) { return; }
    this.x = x; this.y = y; const want = this.angle; this.angle = before;
    if (this._wall()) { this.angle = want; const free = this._out(); if (!free) { this.x = x; this.y = y; } }                           // wedged already: whatever gets it out
  }
};

/**
 * Two tanks: apart by the shortest way, and the pace they met with shared out by weight. Once in contact they go on together,
 * so pushing is steady. A wreck stays where it is. Returns { closing (m/s, how fast they met just now), nx, ny (from a to b) } or null.
 */
export function press(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y; if (dx * dx + dy * dy > 8100) { return null; }
  let out = apart(b.corners(), a.corners(), b.x, b.y, a.x, a.y); if (!out) { return null; }
  a.touchT = b.touchT = 0.25; const nx = out.x, ny = out.y, ma = TONS[a.model] || 45, mb = TONS[b.model] || 45, still = b.dead;
  const va = a.going(), vb = b.going(), closing = (va[0] - vb[0]) * nx + (va[1] - vb[1]) * ny;
  if (closing > 0) { const j = closing * (still ? ma : (ma * mb) / (ma + mb)); a.shoved(-nx * j / ma, -ny * j / ma); if (!still) { b.shoved((nx * j) / mb, (ny * j) / mb); } }
  // first whoever is lighter gives more way; what a wall behind it won't let it give, the other has to
  for (let i = 0; i < 3 && out; i++) {
    const share = still || i === 1 ? 0 : i === 2 ? 1 : ma / (ma + mb), deep = out.deep + HARD * 2;
    if (share > 0 && !still) { b.nudge(out.x * deep * share, out.y * deep * share); } if (share < 1) { a.nudge(-out.x * deep * (1 - share), -out.y * deep * (1 - share)); }
    out = apart(b.corners(), a.corners(), b.x, b.y, a.x, a.y);
  }
  return { closing: Math.max(0, closing) / M, nx, ny };
}
