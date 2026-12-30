/*
 * Tank against tank.
 *
 * What a crash does to each depends on both weights and on how fast they came together:
 *
 *   force      m1 * m2 / (m1 + m2) (t) times (closing speed - GENTLE, m/s) to the power EASE. Below GENTLE nothing.
 *   the split  the lighter tank takes more: each its share by the square of the other's weight.
 *   damage     HARD * force * share, give or take ROLL like a shell's.
 *
 * Real crashes go by the square of the speed, but the tanks on the main page go two or three times as fast
 * as the real ones, so any bump by a quick one would kill it: hence EASE.
 *
 * One crash is one hit. Two tanks that have touched, however gently, can't ram each other again until they have
 * been APART and REST has passed since: leaning on somebody or scraping along them does nothing.
 *
 * Both games use this, and nothing here knows about either's scene:
 *
 *   const rams = new Rams();
 *   every step, for each pair that may hurt each other, touching or not:
 *     const r = rams.meet(a, b, gap, speed, now);       // gap m between them, closing speed m/s, now s
 *     if (r) { a loses r.a; b loses r.b }               // r = { a, b, speed: km/h, tons: [a's, b's] }, else null
 *
 * `a` and `b` are tanks with a `model` id. The speed is the one along the contact's normal (closing(), with touch()
 * or a normal of your own), from before the contact is resolved. new Rams(k)
 * multiplies all damage by k, for a game whose tanks are slower.
 */

import { ROLL } from '../content/tanks.js';

/** Combat weight in tonnes: War Thunder's cards, December 2026 (the Leopard 2A7+ is the 2A7V's, as its armor is). */
export const TONS = {
  is7: 68, hstvl: 20, amx50: 57.8, strv103: 42.5, of40: 43, fv4005: 50,
  pz4: 23.7, leopard1: 40, panther: 44.8, tiger1: 57.3, tiger2: 69.8, jagdtiger: 75.2, jagdpanther: 46, leopard2: 66.3,
  is4: 60, isu152: 46, obj268: 50,
  t3457: 28.5, is3: 46.5, locust: 7.4, sheridan: 15.2, amx13: 14.8, char25: 25.4, pvkv: 12, ikv103: 8.8, sahariano: 13.5, breda: 8.9, sarc: 6.4, conway: 50, puma: 11.7, maus: 188,
};

const GENTLE = 2.8;                  // m/s (10 km/h): slower than this is a nudge
const EASE = 0.75;
const HARD = 4.8;
const APART = 3;                     // m clear of each other...
const REST = 3;                      // ...and s since the last touch, before they can crash again

/** What tanks of `ma` and `mb` tonnes closing at `v` m/s do to each other: { a, b } damage, before the roll. */
export function crash(ma, mb, v) {
  const force = ((ma * mb) / (ma + mb)) * Math.pow(Math.max(0, v - GENTLE), EASE), all = ma * ma + mb * mb;
  return { a: (HARD * force * mb * mb) / all, b: (HARD * force * ma * ma) / all };
}

/**
 * Two hulls on flat ground, each { x, y, angle, box: { f, b, hw } } (nose, tail and half width from the middle): the gap
 * between them, 0 or less when they touch, and the way { nx, ny } the contact faces, from a to b. In their own unit.
 */
export function touch(a, b) {
  const mid = (t) => { const o = (t.box.f - t.box.b) / 2, c = Math.cos(t.angle), s = Math.sin(t.angle); return { x: t.x + c * o, y: t.y + s * o, c, s, l: (t.box.f + t.box.b) / 2, w: t.box.hw }; };
  const p = mid(a), q = mid(b), dx = q.x - p.x, dy = q.y - p.y;
  const reach = (t, x, y) => t.l * Math.abs(t.c * x + t.s * y) + t.w * Math.abs(t.c * y - t.s * x);
  let best = { gap: -Infinity, nx: 1, ny: 0 };
  for (const [x, y] of [[p.c, p.s], [-p.s, p.c], [q.c, q.s], [-q.s, q.c]]) {
    const d = dx * x + dy * y, gap = Math.abs(d) - reach(p, x, y) - reach(q, x, y), side = d < 0 ? -1 : 1;
    if (gap > best.gap) { best = { gap, nx: x * side, ny: y * side }; }
  }
  return best;
}

/** How fast a and b { angle, speed } come together along the way { nx, ny } from a to b, in the unit of their speed. */
export function closing(a, b, { nx, ny }) {
  const along = (t) => (Math.cos(t.angle) * nx + Math.sin(t.angle) * ny) * t.speed;
  return along(a) - along(b);
}

export class Rams {
  constructor(scale = 1) { this.scale = scale; this.met = new Map(); }

  /** One step of one pair (always in the same order). The damage if this is a crash, otherwise null. */
  meet(a, b, gap, speed, now, rnd = Math.random) {
    let row = this.met.get(a);
    if (gap > 0) {
      const t = row && row.get(b);
      if (t !== undefined && gap > APART && now - t > REST) { row.delete(b); }
      return null;
    }
    if (!row) { this.met.set(a, row = new Map()); }
    const again = row.has(b);
    row.set(b, now);
    if (again || speed <= GENTLE) { return null; }
    const tons = [TONS[a.model] || 45, TONS[b.model] || 45], q = crash(...tons, speed);
    const hit = (n) => Math.max(1, Math.round(n * this.scale * (1 - ROLL + rnd() * ROLL * 2)));
    return { a: hit(q.a), b: hit(q.b), speed: speed * 3.6, tons };
  }
}
