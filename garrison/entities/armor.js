/*
 * Shell against plate.
 *
 * A tank is two boxes seen from above, hull and turret, each with a thickness in mm for
 * its front, sides and rear (content/tanks.js). A shell's path is followed through both.
 * If it crosses both, either may be the one it hits; which is up to chance. Then:
 *
 *   1. the angle is taken from square on to the plate, counting both how the tank is turned
 *      and how far a front plate leans back (`slope`). Past RICOCHET the shell skips off,
 *      however thin the plate: from dead ahead the noses of the Strv 103 and HSTV-L do this;
 *   2. otherwise the plate counts as thickness / cos(angle);
 *      a HESH shell doesn't care, plate counts as its bare thickness;
 *   3. the gun's penetration rolls within ROLL of its figure (content/tanks.js). More than the
 *      plate: it is through, and does its damage, which rolls the same way. Less: nothing.
 *
 * Half cover (sandbags, low walls, logs) hides the hull of whoever is behind it: a shell that
 * came over some can only hit the turret, or the casemate of a tank destroyer, and otherwise
 * flies on over. The Strv 103 has neither and sits low, so half of those shells clear it and
 * the rest find the hull. Cover a gun is itself leaning on doesn't count: it shoots over that
 * as if it weren't there.
 */

import { ROLL } from '../content/tanks.js';

export const RICOCHET = (70 * Math.PI) / 180;
export const PAD = 3;                 // px: a shell is not a point

const LEAN = 90;                      // px from the muzzle: cover this close is what the gun leans on

const FACES = ['front', 'side', 'rear'];

/** A tank's two boxes in world px. No turret, no second box. */
export function boxes(tk) {
  const out = [{ part: 'hull', x: tk.x, y: tk.y, a: tk.angle, ...tk.box }];
  const t = tk.turretBox;
  if (t) {
    out.push({ part: 'turret', x: tk.x + Math.cos(tk.angle) * t.px, y: tk.y + Math.sin(tk.angle) * t.px, a: tk.turret, f: t.f, b: t.b, hw: t.hw });
  }
  return out;
}

export function inBox(q, px, py, pad = 0) {
  const dx = px - q.x, dy = py - q.y, c = Math.cos(q.a), s = Math.sin(q.a);
  const u = dx * c + dy * s, v = -dx * s + dy * c;
  return u < q.f + pad && u > -q.b - pad && Math.abs(v) < q.hw + pad;
}

/** Where a shell flying along `angle` through (px, py) enters a box, or null if it misses. */
export function entry(q, px, py, angle, pad = 0) {
  const c = Math.cos(q.a), s = Math.sin(q.a), dx = px - q.x, dy = py - q.y;
  const u = dx * c + dy * s, v = -dx * s + dy * c;                          // in the box's own axes
  const du = Math.cos(angle - q.a), dv = Math.sin(angle - q.a);
  let near = -Infinity, far = Infinity, nu = 0, nv = 0;
  for (const [p, d, lo, hi, isU] of [[u, du, -q.b - pad, q.f + pad, true], [v, dv, -q.hw - pad, q.hw + pad, false]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { return null; } continue; }
    const a = (lo - p) / d, b = (hi - p) / d, k = Math.min(a, b);
    if (k > near) { near = k; nu = isU ? -Math.sign(d) : 0; nv = isU ? 0 : -Math.sign(d); }
    far = Math.min(far, Math.max(a, b));
  }
  if (near > far) { return null; }
  return {
    part: q.part,
    face: nu > 0 ? 'front' : nu < 0 ? 'rear' : 'side',
    x: px + Math.cos(angle) * near, y: py + Math.sin(angle) * near,
    nx: nu * c - nv * s, ny: nu * s + nv * c,                                // outward normal, world axes
    off: Math.acos(Math.min(1, Math.abs(du * nu + dv * nv))),              // 0 is square on
  };
}

/** One face to a shell arriving `off` radians from square, seen from above: its mm, the true angle, what it is worth. */
export function plate(spec, part, face, off = 0) {
  const mm = spec[part][FACES.indexOf(face)];
  const lean = face === 'front' && spec.slope ? ((spec.slope[part] || 0) * Math.PI) / 180 : 0;
  const square = Math.cos(lean) * Math.cos(off);
  return { mm, lean, slant: Math.acos(square), worth: mm / Math.max(0.05, square) };
}

const placeName = (tk, part) => (part === 'turret' && tk.spec.fixedTurret ? 'casemate' : part);

/** Did shell `b` come over half cover that hides the hull of `tk`? (b.cover: the last it crossed; x0, y0: the muzzle) */
export function hullHidden(tk, b) {
  if (!b.cover) { return false; }
  const own = Math.hypot(b.cover.x - b.x0, b.cover.y - b.y0);
  return own > LEAN || Math.hypot(b.cover.x - tk.x, b.cover.y - tk.y) < own;
}

/**
 * What becomes of shell `b` ({x, y, angle, pen, damage}) on tank `tk`.
 * `result`: 'through' (full damage), 'stopped', 'ricochet', or 'over': it passed above a hull that
 * half cover hides. Null if the path misses both boxes.
 */
export function strike(tk, b, rnd = Math.random) {
  let met = boxes(tk).map((q) => entry(q, b.x, b.y, b.angle, PAD)).filter(Boolean);
  if (!met.length) { return null; }
  const hidden = hullHidden(tk, b);
  if (hidden) {
    met = tk.turretBox ? met.filter((m) => m.part === 'turret') : rnd() < 0.5 ? met : [];
    if (!met.length) { return { result: 'over', damage: 0 }; }
  }
  const hit = met[met.length > 1 && rnd() < 0.5 ? 1 : 0];
  const p = plate(tk.spec, hit.part, hit.face, hit.off), { mm, slant, lean } = p;
  const worth = b.hesh ? mm : p.worth, where = placeName(tk, hit.part);
  // a shell off a plate that leans back more than it is turned goes up and over the tank
  if (slant > RICOCHET) { return { ...hit, where, mm, slant, worth, hidden, result: 'ricochet', over: lean > hit.off, damage: 0 }; }
  const roll = (b.pen || 0) * (1 - ROLL + rnd() * ROLL * 2);
  const through = roll >= worth;
  return { ...hit, where, mm, slant, worth, hidden, roll, result: through ? 'through' : 'stopped', damage: through ? Math.max(1, Math.round((b.damage || 1) * (1 - ROLL + rnd() * ROLL * 2))) : 0 };
}

/** What to tell the player about a shell that did nothing. */
export function verdict(h) {
  if (h.result === 'over') { return 'OVER THE HULL'; }
  if (h.result === 'ricochet') { return 'RICOCHET'; }
  if (h.result === 'stopped') { return `BLOCKED · ${h.where.toUpperCase()} ${h.face.toUpperCase()} ${Math.round(h.mm)} MM`; }
  return '';
}

/** One hit as a line of the hit log: what became of it, and why. */
export function logLine(h, name, dead) {
  const mm = Math.round, spot = `${h.hidden ? 'over cover, ' : ''}${h.where} ${h.face}`;
  const lost = h.damage >= 1 ? ` −${Math.round(h.damage)}` : '';
  const outcome = dead ? 'destroyed' : h.result === 'ricochet' ? 'ricochet' : h.result === 'stopped' ? 'blocked' : `through${lost}`;
  let why;
  if (h.result === 'ricochet') { why = `${spot}, ${mm(h.mm)} mm at ${mm((h.slant * 180) / Math.PI)}°`; }
  else { why = `${spot}, ${mm(h.mm)}${mm(h.worth) > mm(h.mm) ? `→${mm(h.worth)}` : ''} mm, shell ${mm(h.roll)}`; }
  return { name, outcome, why, tone: dead || h.damage > 0 ? 'in' : 'out' };
}
