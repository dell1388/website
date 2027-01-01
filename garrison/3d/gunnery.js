/*
 * GUNNERY AND CRUISE CONTROL: the numbers
 * =======================================
 * How true each gun shoots and what spoils that, the rangefinder, the marks of the sight and the steps of the cruise control: everything there is
 * to tune is here, and nothing else is. The rules are the owner's (December 2026):
 *
 *   Nothing ranges the gun for you. Your line of sight is where the shell lands at the range the gun is zeroed to, and that is what the
 *   rangefinder (right click) sets and V puts back to 0. At 0 the bore itself lies on your line of sight and every shell falls below it.
 *   The shell flies at its real speed and drops by gravity alone, so what the marks say is what it does.
 *
 * The crews of the enemy and the bots do lay their guns for the distance by themselves, as ever (layOn in crews.js), out of the same circles.
 * Only sums: nothing of the page or the 3D library. A direction is anything with x, y, z (y up) of length 1. Test: node ops/test-gunnery.mjs
 */
export const G = 9.81;                                                         // m/s²

/**
 * Every shell lands inside a circle, most of them near its middle. Per tank:
 *
 *   at100   its radius at 100 m with everything at rest, m
 *   settle  s until it has closed again
 *   move, hull, turret, shot   how many times `at100` each of these ADDS to it: driving at top speed, the hull turning, the turret (or a gun in its mount)
 *           swinging, a shot. Each opens at once, closes in its own time and counts by itself: 4 and 2.4 at once make it 7.4 times as wide.
 *
 * To begin with they are worked out of the one number each tank had until December 31, 2026 (`wide`, times wider at top speed): move and shot are wide - 1,
 * hull and turret 0.6 of that. So nothing has got better or worse yet.
 */
const gun = (at100, settle, move, hull, turret, shot) => ({ at100, settle, move, hull, turret, shot });
export const AIM = {
  //               at100 settle move  hull  turret shot
  t3457:       gun(0.18, 0.9,   1.8,  1.08, 1.08,  1.8),
  is3:         gun(0.22, 1.3,   2.2,  1.32, 1.32,  2.2),
  is7:         gun(0.2,  1.1,   2,    1.2,  1.2,   2),
  locust:      gun(0.2,  0.7,   1.2,  0.72, 0.72,  1.2),
  sheridan:    gun(0.24, 1.3,   2,    1.2,  1.2,   2),
  hstvl:       gun(0.15, 0.8,   1,    0.6,  0.6,   1),
  amx13:       gun(0.17, 0.9,   1.8,  1.08, 1.08,  1.8),
  char25:      gun(0.17, 0.9,   1.6,  0.96, 0.96,  1.6),
  amx50:       gun(0.2,  1,     2,    1.2,  1.2,   2),
  pvkv:        gun(0.14, 1,     2.6,  1.56, 1.56,  2.6),
  ikv103:      gun(0.17, 1.1,   2.2,  1.32, 1.32,  2.2),
  strv103:     gun(0.1,  1,     2.5,  1.4,  1.4,   2.5),                     // no turret: it aims with the hull, so `hull` is what laying the gun costs it, and `turret` only what tipping it up and down does
  sahariano:   gun(0.2,  0.8,   1.2,  0.72, 0.72,  1.2),
  breda:       gun(0.15, 1.2,   3,    1.8,  1.8,   3),
  of40:        gun(0.15, 0.9,   1,    0.6,  0.6,   1),
  sarc:        gun(0.2,  0.7,   1.3,  0.78, 0.78,  1.3),
  conway:      gun(0.14, 1.4,   2.6,  1.56, 1.56,  2.6),
  fv4005:      gun(0.25, 1.8,   2.5,  1.5,  1.5,   2.5),
  puma:        gun(0.17, 0.8,   1.3,  0.78, 0.78,  1.3),
  tiger2:      gun(0.15, 1.2,   2.2,  1.32, 1.32,  2.2),
  maus:        gun(0.16, 1.6,   2.4,  1.44, 1.44,  2.4),
  // only the enemy has these
  pz4:         gun(0.22, 0.9,   2,    1.2,  1.2,   2),
  leopard1:    gun(0.16, 0.9,   1.6,  0.96, 0.96,  1.6),
  panther:     gun(0.16, 1,     2,    1.2,  1.2,   2),
  tiger1:      gun(0.18, 1.1,   2,    1.2,  1.2,   2),
  jagdtiger:   gun(0.12, 1.5,   2.6,  1.56, 1.56,  2.6),
  leopard2:    gun(0.1,  0.8,   0.7,  0.42, 0.42,  0.7),
  jagdpanther: gun(0.12, 1.2,   2.4,  1.44, 1.44,  2.4),
  is4:         gun(0.22, 1.3,   2.2,  1.32, 1.32,  2.2),
  isu152:      gun(0.24, 1.6,   2.5,  1.5,  1.5,   2.5),
  obj268:      gun(0.18, 1.4,   2.5,  1.5,  1.5,   2.5),
};
/** `hull`, `turret`: rad/s at which each counts in full, less than that by its share. `tap`: the share of `shot` an autocannon has. */
export const SPREAD = { hull: 0.7, turret: 0.9, tap: 0.25 };
/** s: a gun that loads quicker than this only taps: it kicks less, and breaks less inside. */
export const QUICK = 2.5;
/** A tank's `reload` (base/content/tanks.js) is the 5v5's; outside it everybody loads twice as fast, the owner's word (January 2027). Between two shells of one clip it is the same. */
export const SOLO = 1 / 2;

/** `delay`: s from the click to the answer; `step`: m it is rounded to, and the least it says; `shows`: s the answer stays by the crosshair. */
export const RANGEFINDER = { delay: 1, step: 25, shows: 3 };

/** The marks under the middle of the sight: m apart, the first of these that leaves `room` px between two; none nearer the middle than `clear` px, none farther than `most` m. */
export const MARKS = { every: [25, 50, 100, 200, 300, 450], room: 13, clear: 7, most: 900 };

/** Its steps, from full reverse to full ahead. `of`: the share of the tank's own top speed that way; `kmh`: so fast in any tank. */
export const CRUISE = [
  { say: 'FULL REVERSE', of: -1 }, { say: 'REVERSE 5 KM/H', kmh: -5 },
  { say: '', of: 0 },
  { say: '5 KM/H', kmh: 5 }, { say: 'HALF SPEED', of: 0.5 }, { say: 'FULL SPEED', of: 1 },
];
export const STOP = CRUISE.findIndex((c) => !c.of && !c.kmh);
/** The next step up (1) or down (-1), as far as there are any. */
export const step = (level, by) => Math.min(CRUISE.length - 1, Math.max(0, level + by));
/** m/s a step asks for, minus for backwards, of a tank that does `ahead` and `back` m/s. */
export function pace(level, ahead, back) { const c = CRUISE[level], v = c.kmh ? c.kmh / 3.6 : c.of * (c.of < 0 ? back : ahead); return Math.max(-back, Math.min(ahead, v)); }

/* ------------------------------------------------------------------ the sums */

/** Round, for the rangefinder. */
export const rounded = (m) => Math.max(RANGEFINDER.step, Math.round(m / RANGEFINDER.step) * RANGEFINDER.step);

/** Turns the line of sight `d` into the way the bore has to point for a shell of `v` m/s to cross that line `m` m out. At 0: the line itself. */
export function zeroed(d, m, v) {
  if (!(m > 0)) { return d; } let t = m / v, x, y, z, l = 1;
  for (let i = 0; i < 3; i++) { x = d.x * m; y = d.y * m + 0.5 * G * t * t; z = d.z * m; l = Math.hypot(x, y, z); t = l / v; }
  d.x = x / l; d.y = y / l; d.z = z / l; return d;
}

/** And back: the way the bore points into the line of sight that goes with it. */
export function sighted(b, m, v) {
  if (!(m > 0)) { return b; } let t = m / v, x, y, z, l = 1;
  for (let i = 0; i < 4; i++) { x = b.x * v * t; y = b.y * v * t - 0.5 * G * t * t; z = b.z * v * t; l = Math.hypot(x, y, z); t *= m / l; }
  b.x = x / l; b.y = y / l; b.z = z / l; return b;
}

/** How far under the line of sight a shell is `m` m out, rad, the gun zeroed to `zero` and looking up by `pitch` rad. Minus: it is still above it. */
export function under(m, zero, v, pitch = 0) {
  const s = { x: Math.cos(pitch), y: Math.sin(pitch), z: 0 }, q = sighted(zeroed(s, zero, v), m, v); return pitch - Math.atan2(q.y, q.x);
}

/** The marks of the sight: [{ m, y }], y px below the middle in a picture with `scale` px to the rad, down to `low` px. */
export function marks(zero, v, scale, low = Infinity, pitch = 0) {
  const y = (m) => scale * Math.tan(under(m, zero, v, pitch)), { every, room, clear, most } = MARKS;
  const fits = every.find((s) => y(zero + s) - y(zero) >= room) || most, out = [];
  for (let m = (Math.floor(zero / fits) + 1) * fits; m <= most; m += fits) { const q = y(m); if (q >= clear && q <= low) { out.push({ m, y: q }); } }
  return out;
}
