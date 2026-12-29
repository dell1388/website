import { TAU } from '../core/rng.js';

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
 *   3. the gun's penetration varies by SPREAD either way, as in World of Tanks. More than
 *      the plate: full damage. Less: none.
 */

export const RICOCHET = (70 * Math.PI) / 180;
export const SPREAD = 0.25;
export const PAD = 3;                 // px: a shell is not a point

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

/**
 * What becomes of shell `b` ({x, y, angle, pen, damage}) on tank `tk`.
 * `result`: 'through' (full damage), 'stopped' or 'ricochet'. Null if the path misses both boxes.
 */
export function strike(tk, b, rnd = Math.random) {
  const met = boxes(tk).map((q) => entry(q, b.x, b.y, b.angle, PAD)).filter(Boolean);
  if (!met.length) { return null; }
  const hit = met[met.length > 1 && rnd() < 0.5 ? 1 : 0];
  const p = plate(tk.spec, hit.part, hit.face, hit.off), { mm, slant, lean } = p;
  const worth = b.hesh ? mm : p.worth, where = placeName(tk, hit.part);
  // a shell off a plate that leans back more than it is turned goes up and over the tank
  if (slant > RICOCHET) { return { ...hit, where, mm, slant, worth, result: 'ricochet', over: lean > hit.off, damage: 0 }; }
  const roll = (b.pen || 0) * (1 - SPREAD + rnd() * SPREAD * 2);
  const through = roll >= worth;
  return { ...hit, where, mm, slant, worth, roll, result: through ? 'through' : 'stopped', damage: through ? b.damage || 1 : 0 };
}

/**
 * A howitzer shell bursting at (x, y). On the tank it comes through the thin roof: full damage.
 * Beside it the blast does half at most, less with distance, and less again if the plate
 * facing it is thicker than the shell can break (`pen`).
 */
export function blast(tk, b) {
  if (boxes(tk).some((q) => inBox(q, b.x, b.y, PAD))) { return { part: 'roof', where: 'roof', result: 'through', damage: b.damage }; }
  const d = tk.distTo(b.x, b.y), toward = (Math.atan2(b.y - tk.y, b.x - tk.x) - tk.angle + TAU * 2) % TAU;
  const corner = Math.atan2(tk.box.hw, tk.box.f);
  const face = toward < corner || toward > TAU - corner ? 'front' : Math.abs(toward - Math.PI) < corner ? 'rear' : 'side';
  const { mm } = plate(tk.spec, 'hull', face);
  const share = 0.5 * (1 - (0.5 * d) / b.splash) * Math.min(1, (b.pen || 1) / Math.max(1, mm));
  return { part: 'hull', where: 'hull', face, mm, result: 'blast', damage: b.damage * share };
}

/** What to tell the player about a shell that did nothing. */
export function verdict(h) {
  if (h.result === 'ricochet') { return 'RICOCHET'; }
  if (h.result === 'stopped') { return `BLOCKED · ${h.where.toUpperCase()} ${h.face.toUpperCase()} ${Math.round(h.mm)} MM`; }
  return '';
}

/** One hit as a line of the hit log: what became of it, and why. */
export function logLine(h, name, dead) {
  const mm = Math.round, spot = h.face ? `${h.where} ${h.face}` : h.where;
  const lost = h.damage >= 0.05 ? ` −${+h.damage.toFixed(1)}` : '';
  const outcome = dead ? 'destroyed' : h.result === 'ricochet' ? 'ricochet' : h.result === 'stopped' ? 'blocked' : h.result === 'blast' ? `near miss${lost}` : `through${lost}`;
  let why = `${spot}, howitzer`;
  if (h.result === 'ricochet') { why = `${spot}, ${mm(h.mm)} mm at ${mm((h.slant * 180) / Math.PI)}°`; }
  else if (h.roll) { why = `${spot}, ${mm(h.mm)}${mm(h.worth) > mm(h.mm) ? `→${mm(h.worth)}` : ''} mm, shell ${mm(h.roll)}`; }
  return { name, outcome, why, tone: dead || h.damage > 0 ? 'in' : 'out' };
}
