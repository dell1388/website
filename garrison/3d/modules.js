/*
 * WHAT CAN BREAK
 * ==============
 * Beside its hit points a tank has two tracks, a place where its shells lie and an engine with its fuel. A shell can
 * throw a track, and with both of them off a tank stays where it is and points where it points; one that goes through the armor flies on inside, and may set off shells or start a fire on its way.
 * The same rules for both sides. Nothing is broken for good: the crew mends it, or you use a repair kit (E).
 */
import { Vector3 } from './vendor/three.js';
import { KINDS } from './shells.js';
import { QUICK } from './gunnery.js';

/** All that can be tuned. Chances are per hit, times in seconds. */
export const BREAK = {
  track: { run: 0.4, wheel: 0.7, big: 150, small: 0.5, time: 7, turn: 0.22 },     // on the run, by the driving or the leading wheel; a gun this big always does; an autocannon half as often; how fast it still turns
  slide: { drag: 8, yaw: 0.035 },                                                         // a tank that throws a track on the move: m/s it loses a second, rad/s it swings round to that side for each m/s
  rack: { chance: 0.4, more: 0.5, slow: 1.5, time: 12 },                              // half as much damage again, and loading takes half as long again for a while
  fire: { petrol: 0.45, diesel: 0.25, turbine: 0.35, time: 8, whole: 0.2, tick: 0.5 },     // share of its full hit points a whole fire takes: most of it at first (burnt)
  kits: { full: 3, back: 45 },                                                            // seconds to a new one
};

/** Where shells and engine lie, off the sections of the drawings: [part, x0, x1, y0, y1, half width from, to] on the tank as drawn; and what it burns. */
export const INSIDE = {
  tiger2: { rack: [['hull', -0.9, 1.6, 1.2, 1.8, 0.7, 1.7], ['turret', -1.9, -1.0, 2.0, 2.6, 0, 0.8]], engine: ['hull', -3.4, -1.5, 0.7, 1.7, 0, 0.95], fuel: 'petrol' },
  jagdtiger: { rack: [['hull', -0.9, 1.4, 1.2, 1.75, 0.7, 1.4], ['turret', -1.4, -0.7, 1.9, 2.5, 0, 0.9]], engine: ['hull', -3.4, -1.7, 0.7, 1.7, 0, 0.95], fuel: 'petrol' },
  tiger1: { rack: [['hull', -0.9, 1.3, 1.1, 1.75, 0.8, 1.6]], engine: ['hull', -2.9, -1.2, 0.6, 1.6, 0, 0.9], fuel: 'petrol' },
  panther: { rack: [['hull', -0.9, 1.0, 1.1, 1.7, 0.7, 1.5]], engine: ['hull', -3.1, -1.3, 0.6, 1.6, 0, 0.9], fuel: 'petrol' },
  jagdpanther: { rack: [['hull', -0.9, 1.0, 1.1, 1.7, 0.7, 1.4]], engine: ['hull', -3.1, -1.4, 0.6, 1.6, 0, 0.9], fuel: 'petrol' },
  pz4: { rack: [['hull', -0.8, 0.9, 0.8, 1.55, 0.4, 1.35]], engine: ['hull', -2.7, -1.1, 0.6, 1.5, 0, 0.85], fuel: 'petrol' },
  leopard1: { rack: [['hull', 1.2, 2.6, 0.7, 1.3, -0.9, 0.05], ['turret', -0.9, -0.3, 1.7, 2.15, 0, 0.7]], engine: ['hull', -3.2, -1.2, 0.6, 1.5, 0, 0.95], fuel: 'diesel' },
  of40: { rack: [['hull', 1.2, 2.6, 0.7, 1.3, -0.9, 0.05], ['turret', -0.9, -0.3, 1.7, 2.15, 0, 0.7]], engine: ['hull', -3.2, -1.2, 0.6, 1.5, 0, 0.95], fuel: 'diesel' },
  leopard2: { rack: [['hull', 1.4, 2.9, 0.7, 1.3, -0.95, 0.05], ['turret', -2.4, -1.5, 1.9, 2.3, -0.9, 0.05]], engine: ['hull', -3.6, -1.7, 0.6, 1.6, 0, 0.95], fuel: 'diesel' },
  is4: { rack: [['turret', -0.75, -0.2, 1.6, 2.1, 0, 0.8], ['hull', 0.2, 1.3, 0.6, 1.1, 0.4, 0.8]], engine: ['hull', -2.9, -1.0, 0.6, 1.4, 0, 0.8], fuel: 'diesel' },
  is7: { rack: [['turret', -1.45, -0.6, 1.7, 2.2, 0, 0.9], ['hull', -0.4, 1.0, 0.6, 1.1, 0.4, 0.9]], engine: ['hull', -3.2, -1.2, 0.6, 1.5, 0, 0.9], fuel: 'diesel' },
  isu152: { rack: [['turret', -0.7, 0.3, 1.3, 2.0, 0, 1.0]], engine: ['hull', -2.9, -0.95, 0.6, 1.5, 0, 0.8], fuel: 'diesel' },
  obj268: { rack: [['turret', -0.6, 0.2, 1.6, 2.2, 0, 1.0]], engine: ['hull', -2.9, -0.95, 0.6, 1.5, 0, 0.8], fuel: 'diesel' },
  amx50: { rack: [['turret', -2.4, -1.0, 2.1, 2.7, 0, 0.8], ['hull', 0.9, 1.9, 0.7, 1.3, 0.2, 0.9]], engine: ['hull', -3.4, -1.4, 0.7, 1.6, 0, 0.95], fuel: 'petrol' },
  fv4005: { rack: [['turret', -1.7, -0.7, 1.9, 3.0, 0, 1.2]], engine: ['hull', -3.4, -1.5, 0.7, 1.6, 0, 0.9], fuel: 'petrol' },
  strv103: { rack: [['hull', -2.8, -1.2, 0.8, 1.7, 0, 1.0]], engine: ['hull', 0.9, 2.5, 0.6, 1.1, 0, 1.0], fuel: 'turbine' },
  t3457: { rack: [['hull', -0.5, 1.2, 0.5, 0.85, 0, 0.8], ['turret', -0.9, -0.4, 1.7, 2.1, 0, 0.5]], engine: ['hull', -2.6, -0.9, 0.6, 1.4, 0, 0.8], fuel: 'diesel' },
  is3: { rack: [['turret', -0.9, -0.3, 1.6, 2.1, 0, 0.9], ['hull', 0.3, 1.4, 0.6, 1.1, 0.4, 0.9]], engine: ['hull', -2.9, -1.0, 0.6, 1.4, 0, 0.8], fuel: 'diesel' },
  locust: { rack: [['hull', -0.6, 0.6, 0.7, 1.15, 0.45, 0.95]], engine: ['hull', -1.8, -0.8, 0.5, 1.15, 0, 0.6], fuel: 'petrol' },
  sheridan: { rack: [['hull', -0.9, 0.9, 0.6, 1.4, 0.4, 0.95]], engine: ['hull', -2.6, -1.4, 0.6, 1.5, 0, 0.8], fuel: 'diesel' },
  amx13: { rack: [['turret', -1.9, -1.1, 1.6, 1.95, 0, 0.55], ['hull', 0.4, 1.0, 0.5, 1.1, -0.8, -0.1]], engine: ['hull', 0.3, 1.7, 0.5, 1.2, 0.05, 0.8], fuel: 'petrol' },
  char25: { rack: [['turret', -1.7, -0.9, 1.8, 2.08, 0, 0.76], ['hull', 0.6, 1.6, 0.5, 1.1, 0.2, 0.9]], engine: ['hull', -2.4, -1.0, 0.5, 1.4, 0, 0.9], fuel: 'petrol' },
  pvkv: { rack: [['hull', -0.4, 0.5, 0.6, 1.2, 0.3, 0.7]], engine: ['hull', -1.8, -0.7, 0.5, 1.15, 0, 0.6], fuel: 'petrol' },
  ikv103: { rack: [['hull', -0.2, 0.9, 0.6, 1.2, 0.35, 0.9]], engine: ['hull', -2.2, -0.6, 0.5, 1.3, 0, 0.6], fuel: 'petrol' },
  sahariano: { rack: [['hull', -0.2, 1.0, 0.6, 1.1, 0.5, 1.1]], engine: ['hull', -2.2, -0.6, 0.5, 1.25, 0, 0.8], fuel: 'petrol' },
  breda: { rack: [['hull', -1.3, -0.4, 1.1, 1.4, 0, 0.6]], engine: ['hull', -2.8, -1.6, 0.8, 1.8, 0, 0.6], fuel: 'petrol' },
  sarc: { rack: [['hull', -0.6, 0.3, 0.7, 1.1, 0.3, 0.7]], engine: ['hull', -1.9, -1.0, 0.6, 1.15, 0, 0.4], fuel: 'petrol' },
  conway: { rack: [['turret', -1.3, -0.5, 1.9, 2.8, 0, 0.7], ['hull', 0.9, 1.9, 0.7, 1.3, 0.2, 0.9]], engine: ['hull', -3.4, -1.5, 0.7, 1.6, 0, 0.9], fuel: 'petrol' },
  puma: { rack: [['hull', -0.4, 0.7, 0.7, 1.3, 0.35, 0.8]], engine: ['hull', -2.6, -1.2, 0.6, 1.35, 0, 0.45], fuel: 'diesel' },
  maus: { rack: [['hull', -3.2, -1.2, 1.1, 1.8, 0.7, 1.4], ['turret', -3.0, -1.6, 2.4, 3.0, 0, 1.0]], engine: ['hull', 0.4, 2.2, 0.7, 1.7, 0, 0.5], fuel: 'petrol' },
  hstvl: { rack: [['turret', -0.8, 0.1, 1.55, 1.85, -0.2, 0.7]], engine: ['hull', -2.8, -1.3, 0.6, 1.45, 0, 0.9], fuel: 'turbine' },
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Does a line from p along v pass through the box within `far` m? A box that starts off the middle stands on both sides, unless its first width is below zero: then it is where it says. */
function through([, x0, x1, y0, y1, w0, w1], ring, p, v, far) {
  const q = [p.x + ring[0], p.y + ring[1], p.z + ring[2]], d = [v.x, v.y, v.z];
  const box = (z0, z1) => { let a = 0, b = far; for (const [i, lo, hi] of [[0, x0, x1], [1, y0, y1], [2, z0, z1]]) { if (Math.abs(d[i]) < 1e-6) { if (q[i] < lo || q[i] > hi) { return false; } continue; } const s = (lo - q[i]) / d[i], t = (hi - q[i]) / d[i]; a = Math.max(a, Math.min(s, t)); b = Math.min(b, Math.max(s, t)); } return a < b; };
  return w0 < 0 ? box(w0, w1) : w0 === 0 ? box(-w1, w1) : box(w0, w1) || box(-w1, -w0);
}

const NONE = [0, 0, 0];
/** How much of its harm a fire has done after a share `u` of its time: half in the first fifth, and it tails off. */
const burnt = (u) => 1 - (1 - u) ** 3;

/** The state of one tank's insides. Times left, s: 0 is whole. */
export class Modules {
  constructor(tank) { this.tank = tank; this.track = [0, 0]; this.rack = 0; this.fire = 0; this.kits = BREAK.kits.full; this.kitT = 0; this.clear(); }

  /** All whole again. */
  clear() { this.track[0] = this.track[1] = 0; this.rack = 0; this.fire = 0; this.tickT = 0; this.lost = 0; this.by = null; this.shell = null; this.out(); }
  out() { this.fire = 0; if (this.flame) { this.flame.left = 0; this.flame = null; } }

  get lame() { return this.track[0] > 0 || this.track[1] > 0; }
  /** Both tracks off: it can neither drive nor turn its hull (the site owner's rule, December 2026). */
  get stuck() { return this.track[0] > 0 && this.track[1] > 0; }
  /** How well the hull still turns: 1 is as ever. */
  get turns() { return this.stuck ? 0 : this.lame ? BREAK.track.turn : 1; }
  get hurt() { return this.lame || this.rack > 0 || this.fire > 0; }
  /** How much longer loading takes. */
  get load() { return this.rack > 0 ? BREAK.rack.slow : 1; }

  /**
   * What a shell does beside its damage. hit: from plateAt; r: from strike3; d: the way it flies; b: the shell.
   * Returns what broke, and `more`: damage to add.
   */
  take(hit, r, p, d, b, rnd = Math.random) {
    const m = this.tank.model3, T = m.d.track, W = m.d.wheels, out = { broke: [], more: 0 }, quick = b.by && b.by.reloadTime < QUICK;
    for (const q of hit.thin) {
      if (!q.track) { continue; }
      const at = p.clone().addScaledVector(d, Math.max(0, q.t - hit.t)).applyMatrix4(m.inv.hull), end = at.x > W.x[0] + 0.1 || at.x < W.x[W.x.length - 1] - 0.1 || at.x > T.front[0] - 0.4;
      const chance = b.gun >= BREAK.track.big || (b.ammo === 'he' && !quick) ? 1 : (end ? BREAK.track.wheel : BREAK.track.run) * (quick ? BREAK.track.small : 1), i = q.track < 0 ? 0 : 1;
      if (!this.track[i] && rnd() < chance) { this.track[i] = BREAK.track.time; out.broke.push('track'); }
      break;
    }
    if (r.result === 'through') {
      const k = KINDS[b.ammo]?.inside ?? 1, inn = INSIDE[this.tank.model], cross = (q) => { const part = q[0] === 'turret' && m.d.armor.turret.length ? 'turret' : 'hull', inv = m.inv[part]; return through(q, part === 'turret' ? m.d.ring : NONE, p.clone().applyMatrix4(inv), new Vector3(d.x, d.y, d.z).transformDirection(inv), 4.5); };
      if (inn.rack.some(cross) && rnd() < BREAK.rack.chance * k) { this.rack = BREAK.rack.time; out.broke.push('rack'); out.more = Math.round(r.damage * BREAK.rack.more); }
      if (!this.fire && cross(inn.engine) && rnd() < BREAK.fire[inn.fuel] * k) { this.fire = BREAK.fire.time; this.tickT = BREAK.fire.tick; this.lost = 0; this.by = b.by; this.shell = b; out.broke.push('fire'); }
    }
    return out;
  }

  /** Time passes: the crew mends, the fire eats. Returns the damage it did just now. */
  step(dt) {
    for (const i of [0, 1]) { this.track[i] = Math.max(0, this.track[i] - dt); } this.rack = Math.max(0, this.rack - dt);
    if (this.kits < BREAK.kits.full) { this.kitT += dt; if (this.kitT >= BREAK.kits.back) { this.kitT = 0; this.kits++; } } else { this.kitT = 0; }
    if (!this.fire) { return 0; }
    const F = BREAK.fire, full = this.tank.maxHp * F.whole, done = () => Math.round(full * burnt(clamp(1 - this.fire / F.time, 0, 1)));
    this.fire = Math.max(0, this.fire - dt); this.tickT -= dt; let n = 0;
    if (this.tickT <= 0 || !this.fire) { this.tickT += F.tick; n = Math.max(0, done() - this.lost); this.lost += n; }
    if (this.flame) { this.flame.k = 0.4 + 0.65 * (this.fire / F.time); }
    if (!this.fire) { this.out(); }
    return n;
  }

  /** A repair kit puts everything right at once. False if there is nothing to mend or no kit. */
  mend() { if (!this.hurt || !this.kits) { return false; } this.kits--; this.clear(); return true; }

  /** Where flames come out: over the engine. */
  hearth() { const [, x0, x1, , y1] = INSIDE[this.tank.model].engine; return this.tank.model3.point('body', [(x0 + x1) / 2, y1 + 0.1, 0]); }
}
