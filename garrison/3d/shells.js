/**
 * SHELLS
 * ======
 * What a gun can be loaded with, and what each kind does to a plate. Garrison only: the main page has one shell a tank.
 *
 * The angles past which a shell skips off (degrees from square on): 70 for full-caliber AP and 80 for darts are the site owner's
 * own figures (December 2026); the rest are War Thunder's, the angle at which half of them skip off there
 * (its old wiki's ammunition tables: HEAT 65/72/77, HESH 73/77/80, APDS 75/78/80, darts 78/80/81, HE 79/80/81, AP 47-48/60-63/65-71
 * for none/half/all). Here there is no luck in it: one angle, so the same shot always does the same.
 *
 *   sheet    what a skirt, a track or a stowage bin in front of the armor does: `adds` its own thickness, or leaves only a share of the shell
 *   square   the slope of the plate makes it no thicker
 *   inside   how likely it is, against AP, to set off shells or a fire once it is through
 *   burst    it does harm without going through: that share of its damage on bare skin, less the thicker the plate
 */
import { ROLL } from './base/content/tanks.js';

const deg = Math.PI / 180;

export const KINDS = {
  ap: { name: 'AP', long: 'armor-piercing shell', skip: 70 * deg, sheet: 'adds', inside: 1, say: 'does what it says' },
  apds: { name: 'APDS', long: 'sabot shot', skip: 78 * deg, sheet: 'adds', inside: 0.8, say: 'fast, and bites into slopes that turn AP away' },
  apfsds: { name: 'DART', long: 'fin-stabilized dart, APFSDS', skip: 80 * deg, sheet: 'adds', inside: 0.5, say: 'goes through the most and hardly ever skips, but does little beyond the hole' },
  heat: { name: 'HEAT', long: 'shaped charge', skip: 72 * deg, sheet: 0.7, inside: 1, say: 'goes through as much at any range, but slow, and a skirt or a track spoils it' },
  hesh: { name: 'HESH', long: 'squash head', skip: 77 * deg, square: true, sheet: 0.8, inside: 1, say: 'slope makes no difference to it; skirts and tracks do' },
  he: { name: 'HE', long: 'high explosive', skip: 80 * deg, sheet: 'adds', inside: 1.3, burst: 0.4, say: 'a disaster for thin armor, and it hurts a little whatever it hits' },
};

/** Everything a tank carries, its main shell first: { ammo, round, pen, damage, shell }. */
export const rounds = (spec) => (spec.rounds ||= [{ ammo: spec.ammo || 'ap', round: spec.round, pen: spec.pen, damage: spec.damage, shell: spec.shell }, ...(spec.also || [])]);

/** Seconds to change what is loaded, as a share of loading: the shell in the gun has to come out first. */
export const SWAP = 0.5;

/** m from where a big HE shell goes off that it can still be felt: a 130 reaches five. */
export const reach = (gun) => gun / 26;

/** What stands in a shell's way: the armor at the angle it is met at, and any sheet in front of it. `worth`: as good as so many mm against this shell. */
export function worth(hit, ammo) {
  const K = KINDS[ammo] || KINDS.ap, at = (q) => (K.square ? q.mm : q.mm / Math.max(0.05, Math.cos(q.off))), spaced = hit.thin.reduce((s, q) => s + at(q), 0), all = (hit.mm ? at(hit) : 0) + spaced;
  return { mm: hit.mm, slant: hit.off, spaced, worth: K.sheet === 'adds' || !hit.thin.length ? all : all / K.sheet };
}

/** Damage HE does to a plate it can't get through. */
const singe = (pen, damage, w) => Math.round(damage * KINDS.he.burst * Math.max(0.05, 1 - w / (pen * 9)));

/** What a shell (`round`, as in rounds()) can expect of a plate: 'through', 'maybe', 'no', 'skip', 'burst', or 'track' where there is nothing behind it. */
export function odds(hit, round) {
  const K = KINDS[round.ammo], w = worth(hit, round.ammo), harm = K.burst ? singe(round.pen, round.damage, w.worth) : 0;
  if (!hit.mm) { return { ...w, harm, say: K.burst ? 'burst' : 'track' }; }
  if (w.slant > K.skip) { return { ...w, say: 'skip' }; }
  return { ...w, harm, say: round.pen * (1 - ROLL) >= w.worth ? 'through' : round.pen * (1 + ROLL) > w.worth ? 'maybe' : K.burst ? 'burst' : 'no' };
}

/** What becomes of a shell on a tank. result: 'through', 'stopped', 'ricochet', or 'burst' (it went off outside and still did harm). */
export function strike3(hit, b, rnd = Math.random) {
  const K = KINDS[b.ammo] || KINDS.ap, w = worth(hit, b.ammo), base = { ...hit, ...w }, some = (n) => Math.max(1, Math.round(n * (1 - ROLL + rnd() * ROLL * 2)));
  if (hit.mm && w.slant > K.skip) { return { ...base, result: 'ricochet', over: hit.n.y > 0.5, damage: 0 }; }
  const roll = b.pen * (1 - ROLL + rnd() * ROLL * 2);
  if (hit.mm && roll >= w.worth) { return { ...base, roll, result: 'through', damage: some(b.damage) }; }
  if (K.burst) { return { ...base, roll, result: 'burst', damage: some(singe(b.pen, b.damage, w.worth)) }; }
  return { ...base, roll: hit.mm ? roll : undefined, result: 'stopped', damage: 0 };
}

/** What a near miss does to a tank `far` m from where an HE shell went off: skins thinner than its side feel it more. */
export function blast(b, tank, far) {
  const near = 1 - far / reach(b.gun); if (near <= 0) { return 0; }
  return Math.round(singe(b.pen, b.damage, tank.spec.hull[1]) * near * 0.8);
}
