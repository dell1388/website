/*
 * THE CREWS OF THE 5v5
 * ====================
 * How a bot thinks when it fights beside you or against you. The crews of the rest of Garrison (base/entities/enemy.js) keep
 * their own, simpler way; what a crew does with its hands, driving, laying the gun and seeing, is the same for both (crews.js).
 *
 *   it knows     only the tanks it has spotted itself, where they were when it last did, where it half saw something, and who hit it. Nobody tells it anything. That one
 *                of its own is in a fight it can see, like you can
 *   where to     it looks over some sixty places round about, a few at a time, and takes the best: one it can hit its target from, that
 *                shows its turret and not its hull, that nobody else covers, at the distance its gun likes, on the side of a tank it can't
 *                go through from the front, not on top of a friend and not in his line of fire. And a hiding place close by
 *   what it does there    it turns its thick plate to the danger, a little aslant where that helps, and fires. The thin-skinned and
 *                the badly hurt back into the hiding place while they load, if that takes long enough; the rest stay on
 *   whom         whoever it can hurt most, for how much is left of them; so two who see the same tank often go for the same one
 *   what at      it goes over the target as it sees it and picks the spot where its shell does the most: a lower plate, a cupola, a
 *                flank. If nothing gives, it doesn't waste shells there but breaks a track, loads something else or goes round
 *   nobody about it goes by a plan for its kind: heavies up the middle and through the village, light ones round the outside,
 *                destroyers from ridge to ridge, stopping to look
 *
 * It aims no better than anybody: its shells land somewhere in the same circle as yours, roll the same dice, and it loads as long as you do. Loaded and with somebody
 * in sight it fires: it doesn't wait for a better shot than it has (PACE, DOUBT).
 */
import { Foe, handling, waded } from './crews.js';
import { M, ray } from './block.js';
import { lays } from './laying.js';
import { PLAYER_TANKS, ROLL } from './base/content/tanks.js';
import { TILE } from './base/world/world.js';
import { clamp, angleDelta, TAU } from './base/core/rng.js';
import { clearLine } from './base/entities/enemy.js';
import { rounds, odds, SWAP } from './shells.js';
import { SPOT } from './spotting.js';
import { Vector3 } from './vendor/three.js';

/*
 * How far a crew sees is not in here: it spots by the same rules as you, with the view range of its tank (spotting.js, Spotted.watch), on every map, as
 * the owner asked (December 2026: "decrease the bots spotting").
 */
/** m: from here on it makes no difference how much farther off a target is. */
const LONG = 250;
/**
 * How long a crew takes from one shell to the next, times what the gun needs (`clip`: to fill a clip): no longer than you, as the owner
 * asked (December 2026: "if they have acquired a target when they load, they should fire as quickly as possible"). `least`: s, for the quickest.
 */
export const PACE = { calm: 1, clip: 1, least: 0.2 };
/** s from spotting a tank to the first shell at it, and for one it had in sight a moment ago. That it takes longer to spot the farther off it is comes before that. */
const NOTICE = { fresh: 0.5, known: 0.15 };
/** It fires unless the circle is wider than this, m, or no plate gives; and then it waits no longer than so many s. */
const DOUBT = { wide: 2.2, close: 0.8, plate: 1.6 };

/**
 * How each kind goes about it. `range`: m it likes to fight at. `hold`: s it waits at a lookout before it moves up. `round`: how much it makes of a target's side.
 * `shy`: how much it minds being seen. `slides`: it never stands still while somebody has it in his sights. `plan`: which of the map's ROUTES (field.js, valley.js, vineyard.js).
 */
const KINDS = {
  Light: { range: 80, hold: 3, round: 1.5, shy: 0.85, slides: true, plan: 'round' },
  Medium: { range: 90, hold: 3, round: 1.0, shy: 0.8, plan: 'middle' },
  Autoloader: { range: 95, hold: 3, round: 0.9, shy: 0.95, plan: 'middle' },
  Heavy: { range: 65, hold: 2, round: 0.5, shy: 0.5, plan: 'push' },
  'Tank destroyer': { range: 110, hold: 8, round: 0.3, shy: 1.2, plan: 'ridge' },
  Sniper: { range: 115, hold: 9, round: 0.3, shy: 1.25, plan: 'ridge' },
  'Heavy hitter': { range: 75, hold: 5, round: 0.5, shy: 1.1, plan: 'middle' },
};
/** Noses like a pike's: turned aslant they only show a flat side. */
const PIKE = new Set(['is3', 'is7']);
/** s it goes on reckoning with a tank it no longer sees. */
const MEMORY = 22;
/**
 * Hit by somebody it hasn't spotted, it only knows which way the shell came. It turns its sight there, a little zoomed in (SPOT.look.hit), and looks for so many s
 * (`looks`; at most twice that, the turning included). Whom it spots that way it fights; if nobody, it makes for the nearest place that can't be seen from over there,
 * within `within` m if there is one, and waits `stays` s. In the open, with nothing to hide behind within the second of them, it gets on with its route for `runs` s, whoever goes on hitting it. The owner's wish (January 2027): before, it fired back from any distance. `hurt`: with less of its health than that it doesn't stop to look.
 */
const HIT = { looks: 3, hurt: 0.3, within: [70, 170], runs: 15, stays: 7, most: 35, off: 0.05 };
/** What a tank shows, for a quick look: hull, turret. */
const HULL = 1.0, TOP = 2.15, EYE = 2.3, GUN = 1.9;
const VEIL = 6;                                                              // this many trees in the way hide a tank (crews.js)

const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) / M;

export class Bot extends Foe {
  /** side: 'ally' or 'enemy'; n: its number; at: [x, y, facing] in tiles; body: the model to use. */
  constructor(ground, { id, side, n, at, body }) {
    const spec = PLAYER_TANKS[id], h = handling(spec, id), way = KINDS[spec.kind] || KINDS.Medium;
    super(ground, {
      id: `${side}-${n}`, model: id, spec, body, mode: 'patrol', facing: at[2], route: [[at[0] - 0.5, at[1] - 0.5]],
      heft: [h.pivot / 1.9, h.traverse, 3.7 * (h.power / 18) ** 0.4, h.top / spec.speed], ai: { sight: spec.view * M, range: way.range * M, retreat: 0, spread: 0 },
    });
    this.dry = this.maxSpeed; if (ground.ground.deep) { this.wades = (spec.ford || 0) >= ground.ground.deep; }                    // a river it can stand in anywhere, or one it keeps to the fords of
    this.sight3 = spec.view; this.team = side; this.ally = side === 'ally'; this.reload = 0; this.way = way; this.stat = { damage: 0, kills: 0 }; this.left = spec.clip ? spec.clip.size : 0;
    this.quarry = null; this.known = new Map(); this.clock = 0; this.turnOf = n; this.glanceT = Math.random() * 0.15; this.weighT = 0; this.gridT = 0; this.good = 0; this.dull = 0; this.next = null;
    this.hitBy = null; this.spot = null; this.hide = null; this.ducked = false; this.planT = Math.random() * 0.5; this.over = null; this.stayT = 0; this.sure = 0; this.notice = 1;
    // its plan, from its own end of the field: three to choose from by where it stands, and there it goes on to when it is through. A map that isn't the same from both ends has a set for each
    const west = this.x < ground.world.pxW / 2, own = ground.routes[west ? 'west' : 'east'], k = west || own ? 1 : -1, side3 = clamp(Math.round(((this.y / M - ground.world.pxH / M / 2 - (ground.routes.mid || 0)) * k) / (own ? 50 : 70)), -1, 1) + 1;
    this.legs = (own || ground.routes)[way.plan][side3].map(([x, z]) => ({ x: x * k * M + ground.world.pxW / 2, y: z * k * M + ground.world.pxH / 2 })); this.leg = 0;
  }

  /** `rivals` and `friends`: tanks. `field`: all ten. */
  join(rivals, friends, field) { this.rivals = rivals; this.friends = friends; this.field = field; this.quarry = rivals[this.turnOf % rivals.length]; }

  /* ---------------------------------------------------------------- what it knows */

  /** It sees `t` now, or has just been hit by it. */
  _note(t, sees) { const k = this.known.get(t) || this.known.set(t, {}).get(t); k.x = t.x; k.y = t.y; k.vx = t.vx || 0; k.vy = t.vy || 0; k.angle = t.angle; k.at = this.clock; if (sees) { k.seen = this.clock; } return k; }

  /** Somebody hit it. One it has spotted it knows; of anybody else it only gets the direction. */
  rouse(by) {
    if (this.dead || !by || by.dead) { return; } const was = this.known.get(by); this.hitT = this.clock; this.alert = Math.max(this.alert, 6);
    if (this.spies(by) || far(this, by) < 12) { this._note(by, false); if (!this.seen) { this.quarry = by; } if (!was || !this.spot || !this.hide) { this.planT = Math.min(this.planT, 0.1); } return; }
    if (this.clock < (this.runT || 0)) { return; }
    const a = Math.atan2(by.y - this.y, by.x - this.x) + (Math.random() - 0.5) * 2 * HIT.off, old = this.hitBy, from = this._whence(a), q = this.hitBy = { t: by, a, from, t0: this.clock, on: 0, there: 0, at: { x: this.x, y: this.y } };
    if (old) { q.t0 = old.t0; q.on = old.on; if (old.list) { if (old.to && !old.there && Math.abs(angleDelta(old.a, a)) < 0.5) { Object.assign(q, { list: old.list, i: old.i, best: old.best, to: old.to, from: old.from }); } else { q.on = 99; q.from = [...from, ...old.from.slice(0, 2)]; } } }
    if (!was || this.clock - (was.seen ?? -99) > 6) { const k = was || this.known.set(by, {}).get(by); Object.assign(k, { x: from[0].x * M, y: from[0].z * M, vx: 0, vy: 0, angle: a + Math.PI }); } this.known.get(by).at = this.clock; if (!this.seen) { this.quarry = by; }
  }

  /** Where over there, in the direction `a`, a shell can have come from: places with a clear line to it. First the likeliest: just past what it can see. */
  _whence(a) {
    const g = this.block.ground, w = this.world, x0 = this.x / M, z0 = this.y / M, y0 = g.height(x0, z0) + TOP, c = Math.cos(a), s = Math.sin(a), all = [];
    for (let d = 40; d < 900; d += 20) { const x = x0 + c * d, z = z0 + s * d; if (x < 4 || z < 4 || x > w.pxW / M - 4 || z > w.pxH / M - 4) { break; } const y = g.height(x, z); if (this._open(x0, y0, z0, x, y + EYE, z)) { all.push({ x, y, z, d }); } }
    if (!all.length) { const d = this.sight3, x = clamp(x0 + c * d, 4, w.pxW / M - 4), z = clamp(z0 + s * d, 4, w.pxH / M - 4); return [{ x, y: g.height(x, z), z, d }]; }
    const one = all.find((o) => o.d > this.sight3 * 0.9) || all[all.length - 1], end = all[all.length - 1], mid = all[(all.indexOf(one) + all.length - 1) >> 1]; return [...new Set([one, mid, end])];
  }

  /** Told where to look, when nothing has happened for a while. */
  hear(p) { if (this.dead || this.seen) { return; } const t = this.rivals.filter((r) => !r.dead).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]; if (t) { this._note(t, false); this.quarry = t; this.stayT = 0; this.planT = 0; } }

  /** Everybody it reckons with, the freshest first. */
  _threats() { const l = []; for (const [t, k] of this.known) { if (t.dead || this.clock - k.at > MEMORY) { this.known.delete(t); } else { l.push([t, k]); } } return l.sort((a, b) => b[1].at - a[1].at); }

  /** One of them that it has spotted: is anything of it in sight just now? */
  _glimpse(t) {
    if (!this.spies(t)) { return false; } const m = this.model3, eye = m.point('turret', [0, m.d.roof - m.d.ring[1] + 0.2, 0]), d = far(this, t);
    for (const p of [t.model3.point('turret', [0, 0.45, 0]), t.model3.point('body', [0.3, 1.2, 0])]) { const v = p.sub(eye), n = v.length(); v.normalize(); if (d > 45 && this.block.trees.veil(eye, v, n) >= VEIL) { return false; } if (!ray(this.block, eye, v, n - 0.8)) { return true; } }
    return false;
  }

  /** Looks round, one of them at a time, and decides whom to go for. */
  _choose(dt) {
    const up = this.rivals.filter((t) => !t.dead); if (!up.length) { return; }
    this.glanceT -= dt; if (this.glanceT <= 0) {
      this.glanceT = 0.1; this.turnOf = (this.turnOf + 1) % up.length; const t = up[this.turnOf], v = this.spied && this.spied.get(t), sees = t !== this.quarry && this._glimpse(t);
      // one it only half sees, or the flash of its gun: something is there
      if (sees || (v && v.line && v.v >= SPOT.levels[1])) { const fresh = !this.known.has(t); this._note(t, sees); if (fresh) { this.planT = Math.min(this.planT, 0.15); } }
    }
    this.weighT -= dt; if (this.weighT > 0 && !this.quarry.dead) { return; } this.weighT = this.due < 0.4 && !(this.seen && this.open) ? 0.15 : 0.6;                          // loaded and nothing to shoot at: is there somebody else?
    let best = null, top = -1;
    for (const t of up) {
      const k = this.known.get(t); if (!k) { continue; } const age = this.clock - (k.seen ?? -99), d = Math.hypot(k.x - this.x, k.y - this.y) / M, hurt = this.damage * (t === this.quarry && this.seen ? Math.max(0.12, this.good) : this._guess(t, k));
      let v = Math.min(1.3, hurt / Math.max(1, t.hp)) + 0.12; if (hurt >= t.hp) { v += 0.5; }                                    // one more shell and it's out
      v *= 1.25 - Math.min(1, d / LONG) * 0.6; if (age > 1) { v *= 0.35; } if (t.inside && t.inside.lame) { v *= 1.2; }
      if (Math.abs(angleDelta(t.turret, Math.atan2(this.y - t.y, this.x - t.x))) < 0.12 && age < 1) { v *= 1.25; }                 // its gun is on this very tank
      if (t === this.quarry) { v *= this.seen && (!this.open || this.short > 0.02) ? 0.5 : 1.3; } if (v > top) { top = v; best = t; }
    }
    if (best && best !== this.quarry) { this.quarry = best; this.spotAt = 0; this.gridT = 0; this.good = 0; this.dull = 0; this.pick = null; this.spotT = Math.min(this.spotT, 0.2); this.planT = Math.min(this.planT, 0.3); }
    else if (!best && !this.seen) { this.quarry = up[this.turnOf % up.length]; }
  }

  /** The share of its damage it can hope for against a tank it isn't laid on: by the plate it would meet, roughly. */
  _guess(t, k) {
    const a = Math.abs(angleDelta(k.angle, Math.atan2(this.y - k.y, this.x - k.x))), s = t.spec, i = a < 0.7 ? 0 : a < 2.4 ? 1 : 2, lean = i ? 0 : ((s.slope?.hull || 0) * Math.PI) / 180;
    return clamp((this.pen / (s.hull[i] / Math.max(0.3, Math.cos(lean))) - 0.7) * 1.6, 0.05, 1);
  }

  /* ---------------------------------------------------------------- looking down the gun */

  /** What a shell of this kind can be expected to do to the plate `h`, hit points. */
  _worth(h, r) {
    const o = odds(h, r); if (!h.mm) { return 0; } const pen = r.pen * (1 + ROLL), low = r.pen * (1 - ROLL), p = (o.say === 'through' ? 1 : o.say === 'maybe' ? clamp((pen - o.worth) / (pen - low), 0, 1) : 0) * (1 - (o.off || 0));
    return p * r.damage + (1 - p) * (o.harm || 0);
  }

  /**
   * In place of the simpler crews' look: is it in sight, and if so which spot on it is worth the shell? It lays a net over the target
   * as the gun sees it, asks each knot what a hit there would do, and takes the best stretch as wide as its circle.
   */
  _spot(world, t) {
    if (this.time3 < (this.spotAt || 0)) { return this.pick ? this._at(t) : null; } this.spotAt = this.time3 + 0.12;
    if (!this._glimpse(t)) { this.pick = null; this.open = false; return null; }
    const g = this.model3.point('gun', [0, 0, 0]);
    if (this.pick && this.open) { const p = t.model3.point(...this.pick), d = p.sub(g), l = d.length(); d.normalize(); this.open = !ray(this.block, g, d, l - 0.6) && !this._inWay(g, d, l); }
    if (this.pick && this.open && this.time3 < this.gridT) { return this._at(t); }
    this.gridT = this.time3 + 0.5; this.open = false; this.pick ||= ['turret', [0.1, 0.42, 0]];
    const c = t.model3.root.position, dx = c.x - g.x, dz = c.z - g.z, D = Math.hypot(dx, dz) || 1, rx = -dz / D, rz = dx / D, all = rounds(this.spec), net = [], tall = t.model3.d.roof + 0.45, U = 0.42, wide = clamp(Math.tan(this.spread / this.bloom) * D * 0.75, 0.2, 1.1);
    // what of it is in sight from the gun, in twelve parts: a hill hides the lower ones, a corner those on one side
    const clear = [0, 1, 2, 3].map((r) => [-1.3, 0, 1.3].map((u) => { const v = 0.6 + ((tall - 0.9) * r) / 3, d = new Vector3(c.x + rx * u - g.x, c.y + v - g.y, c.z + rz * u - g.z), n = d.length(); return !ray(this.block, g, d.normalize(), n - 2.5); }));
    for (let v = 0.45; v < tall; v += 0.36) { for (let i = -5; i <= 5; i++) {
      const u = i * U; if (!clear[clamp(Math.round(((v - 0.6) / (tall - 0.9)) * 3), 0, 3)][clamp(Math.round(u / 1.3), -1, 1) + 1]) { continue; } const d = new Vector3(c.x + rx * u - g.x, c.y + v - g.y, c.z + rz * u - g.z); const n = d.length(); d.normalize(); const h = t.model3.plateAt(g, d); if (!h || h.t > n + 6) { continue; }
      net.push({ u, v, d, t: h.t, h, w: all.map((r) => this._worth(h, r)) });
    } }
    const now = all.indexOf(this.round), at = (k, q) => { let s = 0, n = 0; for (const o of net) { const e = Math.hypot(o.u - q.u, o.v - q.v); if (e < wide + 0.25) { const f = 1 - e / (wide + 0.3); s += o.w[k] * f; n += f; } } return s / Math.max(n, 2.2); };        // what lies past its edge counts for nothing
    for (const q of net) { q.all = all.map((_, k) => at(k, q)); }
    // the best first, until one is found that neither ground nor friend is in the way of
    const list = [...net].sort((a, b) => b.all[now] - a.all[now] || a.t - b.t); let done = null;
    for (let i = 0, tries = 0; i < list.length && tries < 7; i += tries < 3 ? 1 : 5, tries++) { const q = list[i]; if (!ray(this.block, g, q.d, q.t - 0.5) && !this._inWay(g, q.d, q.t)) { done = q; break; } }
    if (!done) { this.good = 0; return this._at(t); }                                                          // in sight, but no way there for the gun
    this.good = done.all[now] / this.damage;
    // nothing to be had with this shell: would another do better? It goes in with the next loading
    const top = all.map((_, k) => Math.max(...net.map((q) => q.all[k]))), k = top.indexOf(Math.max(...top)); this.next = top[k] > top[now] * 1.35 ? all[k] : null;
    if (this.good < 0.06) { const tr = net.filter((q) => q.h.track !== undefined && q.h.track !== null && q.h.thin.some((s) => s.track)).sort((a, b) => Math.abs(b.u) - Math.abs(a.u))[0]; if (tr && !(t.inside && t.inside.lame) && !ray(this.block, g, tr.d, tr.t - 0.5)) { done = tr; this.good = 0.07; } }
    const p = g.clone().addScaledVector(done.d, done.t + 0.05), part = done.h.part === 'turret' ? 'turret' : 'body', q = p.applyMatrix4(t.model3.inv[part === 'turret' ? 'turret' : 'hull']);
    this.pick = [part, [q.x, q.y, q.z]]; this.open = true; return this._at(t);
  }

  markOn(t) { return t.model3.point(...(this.pick || ['body', [0, 1.15, 0]])); }

  /** Its own, still in one piece, and every wreck: a shell would stop there. */
  _inWay(o, d, l) { this.others = this.field.filter((t) => t.dead || t.team === this.team || (this.ally && t.team === 'player')); return super._inWay(o, d, l); }

  /* ---------------------------------------------------------------- where to be */

  /** Start looking for a better place: round about, and round whom it is after. */
  _survey() {
    const threats = this._threats().slice(0, 4).map(([t, k]) => ({ t, x: k.x / M, z: k.y / M, y: this.block.ground.height(k.x / M, k.y / M), angle: k.angle, now: this.clock - (k.seen ?? -99) < 1 })), R = Math.random, list = [], x0 = this.x / M, z0 = this.y / M;
    const main = threats.find((o) => o.t === this.quarry) || threats[0] || null, about = (x, z, rings) => { for (const [r, n] of rings) { const a0 = R() * TAU; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU; list.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); } } };
    const quick = clamp(this.maxSpeed / M / 11, 0.7, 1.5); list.push([x0, z0]); if (this.spot) { list.push([this.spot.x / M, this.spot.y / M]); }
    about(x0, z0, [[7, 5], [15 * quick, 8], [28 * quick, 9], [46 * quick, 9]]);
    if (main) { const d = Math.hypot(main.x - x0, main.z - z0); about(main.x, main.z, [[Math.min(this.way.range, d + 20), 12]]); if (d > 60) { list.push([x0 + (main.x - x0) * 0.3, z0 + (main.z - z0) * 0.3]); } }
    // nobody about: it looks at what lies ahead as if somebody stood there
    else { const next = this.legs[this.leg + 1] || this.legs[this.leg], a = Math.atan2(next.y - this.y, next.x - this.x); about(this.legs[this.leg].x / M, this.legs[this.leg].y / M, [[0, 1], [12, 6], [26, 8]]); for (const [da, l] of [[0, 130], [0.5, 110], [-0.5, 110]]) { const x = x0 + Math.cos(a + da) * l, z = z0 + Math.sin(a + da) * l; threats.push({ t: null, x, z, y: this.block.ground.height(x, z), angle: a + Math.PI, now: false }); } }
    const up = this.friends.filter((f) => f !== this && !f.dead), close = up.filter((f) => far(f, this) < 130).length, hurt = this.hp / this.maxHp, many = main ? threats.filter((o) => o.now).length - 1 - close * 0.7 : 0, lead = up.length + 1 - this.rivals.filter((t) => !t.dead).length;
    this.over = { threats, main, list, i: 0, best: null, out: [], up, shy: this.way.shy * (hurt < 0.35 ? 1.9 : hurt < 0.6 ? 1.25 : 1) * (many > 0 ? 1 + many * 0.35 : 1) * (lead > 1 ? 0.7 : 1), round: this.way.round + (main && main.t === this.quarry && this.seen && this.good < 0.25 ? 1.8 : 0) };
  }

  /** From (x, y, z) to there: nothing in between? */
  _open(ax, ay, az, bx, by, bz) { const d = new Vector3(bx - ax, by - ay, bz - az), l = d.length(); if (l < 1) { return true; } return !ray(this.block, { x: ax, y: ay, z: az }, d.normalize(), l - 0.5); }

  /** Standing at (x, z), nose to it, could the gun dip or lift enough for a point `at` ({ x, y, z })? The hull lies as the hill does. */
  _bears(x, y, z, at) {
    const h = this.block.ground.hill, gx = (h(x + 2.5, z) - h(x - 2.5, z)) / 5, gz = (h(x, z + 2.5) - h(x, z - 2.5)) / 5, dx = at.x - x, dy = at.y - y - GUN, dz = at.z - z, [low, high] = lays(this.model);
    const rise = Math.asin(clamp((dy - dx * gx - dz * gz) / (Math.hypot(dx, dy, dz) * Math.hypot(gx, 1, gz)), -1, 1)); return rise > low + 0.01 && rise < high - 0.01;
  }

  /** What a place is worth. Null if it can't stand there. */
  _rate(x, z) {
    const w = this.world, o = this.over, nav = w.nav, X = x * M, Z = z * M; if (!nav.passable(Math.floor(X / TILE), Math.floor(Z / TILE))) { return null; }
    const y = this.block.ground.height(x, z), go = Math.hypot(X - this.x, Z - this.y) / M, pace = Math.max(3, (this.maxSpeed / M) * 0.75); let s = -Math.min(2.2, (go / pace) * 0.11), shown = 0, hull = false, can = false;
    for (const t of o.threats) {
      const d = Math.hypot(t.x - x, t.z - z); if (d > this.sight3 + 30) { continue; } const big = t === o.main || !t.t, top = this._open(t.x, t.y + EYE, t.z, x, y + TOP, z), low = top && this._open(t.x, t.y + EYE, t.z, x, y + HULL, z);
      if (big && d < this.sight3 && this._bears(x, y, z, { x: t.x, y: t.y + 1.3, z: t.z }) && this._open(x, y + GUN, z, t.x, t.y + 1.3, t.z)) { can = true; }
      if (!top) { continue; } shown++; if (low) { hull = true; } const k = !t.t ? 0.35 : t === o.main ? 0.55 : 1.15; s -= (low ? 1.15 : 0.4) * k * o.shy * (d < 60 ? 1.15 : 1);
    }
    const q = o.main;
    if (q) {
      const d = Math.hypot(q.x - x, q.z - z), like = this.way.range; s -= (Math.abs(d - like) / like) * (d < like ? 0.75 : 0.95); if (can) { s += 2.1; if (!hull) { s += 0.9; } }
      // its side is worth more than its front, all the more if the front turns every shell away
      if (d < LONG) { const a = angleDelta(q.angle, Math.atan2(z - q.z, x - q.x)); s += o.round * (1 - Math.cos(a)) * 0.45 * (can ? 1 : 0.5); }
    } else { if (can) { s += 0.7; if (!hull) { s += 0.8; } } const g = this.legs[this.leg]; s -= Math.hypot(g.x / M - x, g.y / M - z) * 0.03; }
    for (const f of o.up) {
      const p = f.spot || f, d = Math.min(Math.hypot(p.x / M - x, p.y / M - z), Math.hypot(f.x / M - x, f.y / M - z)); if (d < 11) { s -= 2; } else if (d < 26) { s -= 0.5; }
      // not between him and whom he is shooting at
      const e = f.seen && f.quarry; if (e) { const ax = e.x - f.x, az = e.y - f.y, l2 = ax * ax + az * az || 1, u = ((X - f.x) * ax + (Z - f.y) * az) / l2; if (u > 0.05 && u < 1 && Math.hypot(X - f.x - ax * u, Z - f.y - az * u) < 5 * M) { s -= 0.9; } }
    }
    if (this.spot && Math.hypot(this.spot.x - X, this.spot.y - Z) < 4 * M) { s += 0.45; }
    for (const p of this.poor || []) { if (this.clock - p.at < 25 && Math.hypot(p.x - X, p.y - Z) < 9 * M) { s -= 1.8; } }                  // tried, and saw nothing from there
    return { x: X, y: Z, s, shown, hull, can };
  }

  /** A few places a tick; then it makes up its mind. */
  _weigh(n) {
    const o = this.over;
    for (; n > 0 && o.i < o.list.length; n--) { const r = this._rate(...o.list[o.i++]); if (!r) { continue; } if (!r.shown) { o.out.push(r); } if (!o.best || r.s > o.best.s) { o.best = r; } }
    if (o.i < o.list.length) { return; }
    // a place to hide within reach of the one it takes: looked for close round it, if none turned up on the way
    if (o.best && !o.near) { o.near = true; if (o.main && o.best.shown) { const x = o.best.x / M, z = o.best.y / M, a = Math.atan2(z - o.main.z, x - o.main.x); for (const [r, m] of [[8, 5], [14, 7]]) { for (let i = 0; i < m; i++) { const b = a + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.9) / (m / 2); o.list.push([x + Math.cos(b) * r, z + Math.sin(b) * r]); } } o.keep = o.best; } if (o.i < o.list.length) { return; } }
    const best = o.keep || o.best; this.over = null; if (!best) { this.planT = 1; return; }
    let hide = null; for (const h of o.out) { const d = Math.hypot(h.x - best.x, h.y - best.y) / M; if (d < 24 && (!hide || d < hide.d)) { hide = { x: h.x, y: h.y, d }; } }
    if (!this.spot || Math.hypot(this.spot.x - best.x, this.spot.y - best.y) > 3 * M) { this.spot = best; this.ducked = false; this.there = false; } else { Object.assign(this.spot, { can: best.can, shown: best.shown, hull: best.hull }); }
    this.hide = best.shown ? hide : { x: best.x, y: best.y, d: 0 }; this.planT = (o.main ? 2.2 : 5) + Math.random() * 1.2;
  }

  /* ---------------------------------------------------------------- a tick of thought */

  think(dt, { player, world }) {
    this.clock += dt; this.stateT += dt; this.replanT -= dt; if (this.hitFlash > 0) { this.hitFlash -= dt; } if (this.rousedT > 0) { this.rousedT -= dt; }
    const mark = player.dead ? null : this._spot(world, player), sees = !!mark; if (sees) { this._note(player, true); this.alert = 3; } else { this.alert = Math.max(0, this.alert - dt); }
    this.seen = sees; this.spotT = sees ? this.spotT + dt : 0; const threats = this._threats(); if (threats.length) { this.alert = Math.max(this.alert, 0.5); }
    this.dull = sees && this.good < 0.12 ? this.dull + dt : 0;

    // where to: a look at the ground now and then, spread over some ticks
    if (this.over) { this._weigh(3); } else { this.planT -= dt; if (this.planT <= 0 && (threats.length || this._near(this.legs[this.leg], 42))) { this._survey(); } }
    // a track is off: it can't go anywhere, so it keeps its front to them till that is mended
    const lame = this.inside.lame && threats.length ? { mode: 'hold', face: this._face(Math.atan2(threats[0][1].y - this.y, threats[0][1].x - this.x)) } : null;
    // about to be loaded with somebody in its sights: without a turret it has to turn to them, and a long shot is better from a halt. If the gun can't dip or lift to them there is no use in that: it has to find another place
    const halt = sees && this.open && !(this.short > 0.02) && this.due < 0.9 && (this.spec.fixedTurret || (!this.way.slides && this.reloadTime * this.loads > 3 && far(this, player) > 80)) ? { mode: 'hold', face: Math.atan2(player.y - this.y, player.x - this.x) } : null;
    this._applyDrive(dt, lame || halt || this._struck(dt) || (threats.length ? this._fight(dt, threats) : this._march(dt)));
    return this._lay(dt, player, mark, threats);
  }

  _near(p, m) { return Math.hypot(p.x - this.x, p.y - this.y) < m * M; }
  /** s until it can fire again. */
  get due() { return Math.max(this.reload, this.layT || 0); }

  /** Which way to turn the hull: the danger ahead, and the hull a little aslant where that makes the front no worse and the side no target. */
  _face(a) {
    const s = this.spec; if (s.fixedTurret || PIKE.has(this.model) || s.arc) { return a; }
    const most = Math.min(0.5, Math.atan(s.hull[1] / s.hull[0]) * 0.75); if (s.hull[0] < 60) { return a; }
    if (this.hide && this.hide.d > 3) { const back = Math.atan2(this.y - this.hide.y, this.x - this.hide.x), e = angleDelta(a, back); if (Math.abs(e) < 1.5) { this.lean3 = e < 0 ? -1 : 1; } }                                  // so that it backs straight into cover
    this.lean3 ||= Math.random() < 0.5 ? -1 : 1; return a + most * this.lean3;
  }

  /** Go there: in reverse if it is close and behind, so that the front stays where it belongs. */
  _to(p, speed) {
    const d = Math.hypot(p.x - this.x, p.y - this.y), off = Math.abs(angleDelta(this.angle, Math.atan2(p.y - this.y, p.x - this.x)));
    if (d < 34 * M && off > 1.75 && this.alert > 0 && clearLine(this.world, this.x, this.y, p.x, p.y, 14)) { return { x: p.x, y: p.y, mode: 'back', speed: 0.42 }; }
    return { x: p.x, y: p.y, mode: 'go', speed };
  }

  /** Can't it be seen at (x, z) from `o`? The ground, the walls, a wood. */
  _hidden(x, z, o) {
    const y = this.block.ground.height(x, z) + TOP; if (!this._open(o.x, o.y + EYE, o.z, x, y, z)) { return true; }
    const e = new Vector3(o.x, o.y + EYE, o.z), v = new Vector3(x, y, z).sub(e), l = v.length(); return this.block.trees.veil(e, v.normalize(), l) >= VEIL;
  }

  /** Places all round it from `r` to `most` m off: [x, z, how far]. */
  _rings(r, most) {
    const l = [], x = this.x / M, z = this.y / M; for (; r <= most; r += r < 24 ? 6 : 10) { const n = r ? Math.min(14, 5 + Math.round(r / 5)) : 1, a0 = Math.random() * TAU; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU; l.push([x + Math.cos(a) * r, z + Math.sin(a) * r, r]); } }
    return l;
  }

  /** Hit from somewhere, and it doesn't know by whom (HIT): look that way, then out of the way. Null if it has something better to do. */
  _struck(dt) {
    const q = this.hitBy, done = () => { this.hitBy = null; this.planT = Math.min(this.planT, 0.1); return null; }; if (!q) { return null; }
    if (q.t.dead || this.spies(q.t) || this.clock - q.t0 > HIT.most) { return done(); } if (this.seen) { return null; }
    const still = { mode: 'hold', face: this._face(q.a) };
    if (!q.list) {
      if (Math.abs(angleDelta(this.turret, q.a)) < 0.15) { q.on += dt; } if (q.on < HIT.looks && this.clock - q.t0 < HIT.looks * 2 && this.hp > this.maxHp * HIT.hurt) { return still; }
      q.list = this._rings(0, HIT.within[0]); q.i = 0;
    }
    // the nearest first, a few a tick, until what is left is farther off than the best is worth
    for (let n = 5; n > 0 && q.i < q.list.length; n--) {
      const [x, z, r] = q.list[q.i++], nav = this.world.nav; if (q.best && q.best.s >= -r) { q.i = q.list.length; break; }
      if (!nav.passable(Math.floor((x * M) / TILE), Math.floor((z * M) / TILE)) || !this._hidden(x, z, q.from[0])) { continue; }
      const c = -Math.sin(q.a) * 2.2, d = Math.cos(q.a) * 2.2; let s = -r; for (const k of [-1, 1]) { if (!this._hidden(x + c * k, z + d * k, q.from[0])) { s -= 12; } } for (const o of q.from.slice(1)) { if (!this._hidden(x, z, o)) { s -= 18; } }
      for (const f of this.friends) { if (f !== this && !f.dead && Math.hypot(f.x / M - x, f.y / M - z) < 9) { s -= 20; } }
      for (const [t, k] of this.known) { if (t !== q.t && !t.dead && this.clock - (k.seen ?? -99) < 8 && !this._hidden(x, z, { x: k.x / M, y: this.block.ground.height(k.x / M, k.y / M), z: k.y / M })) { s -= 25; } }
      if (!q.best || s > q.best.s) { q.best = { s, x: x * M, y: z * M }; }
    }
    if (q.i >= q.list.length && !q.best && !q.wide) { q.wide = true; q.i = 0; q.list = this._rings(HIT.within[0] + 10, HIT.within[1]); } if (q.i < q.list.length) { return still; }
    // nowhere to go: on with what it was about, and quickly
    if (!q.best) { this.known.delete(q.t); this.runT = this.clock + HIT.runs; this.spot = this.hide = this.over = null; return done(); } q.to ||= q.best;
    if (q.there || Math.hypot(q.to.x - this.x, q.to.y - this.y) < 2.6 * M) { q.there += dt; if (q.there > HIT.stays) {
        // out again, and not to where it was hit. The first time it goes looking, the next it gets on with its route
        const k = this.known.get(q.t), p = this.pinned, again = p && p.t === q.t && this.clock - p.at < 60; (this.poor ||= []).unshift({ x: q.at.x, y: q.at.y, at: this.clock }); this.poor.length = Math.min(this.poor.length, 4); this.pinned = { t: q.t, at: this.clock };
        if (again) { this.known.delete(q.t); this.spot = this.hide = this.over = null; } else if (k) { k.at = this.clock; } return done();
      } return still; }
    return this._to(q.to, 1);
  }

  /** Somebody is about. */
  _fight(dt, threats) {
    const [t, k] = threats.find(([q]) => q === this.quarry) || threats[0], face = this._face(Math.atan2(k.y - this.y, k.x - this.x)), spot = this.spot; this.stayT = 0;
    if (!spot) { return { mode: 'hold', face }; }
    // the careful ones and the badly hurt: loading takes a while and there is somewhere to do it: out of sight, and back just in time
    const pace = Math.max(2.5, (this.maxSpeed / M) * 0.35), hide = this.hide, away = hide && hide.d > 2 ? hide.d / pace + 0.8 : 0, watched = threats.some(([, q]) => this.clock - (q.seen ?? -99) < 1.5) || this.clock - (this.hitT ?? -99) < 5;
    if (away && watched && !this.ducked && (this.way.shy > 1 || this.hp < this.maxHp * 0.45) && this.due > away * 2 + 1.5 && (this.there || this._near(spot, 12))) { this.ducked = true; } else if (this.ducked && (!away || this.due < away + 0.2)) { this.ducked = false; }
    // hurt, and seen by more than it can take on: stay down until they come
    const low = this.hp < this.maxHp * 0.25 && away && threats.length > 1 && this.clock - (this.hitT ?? -99) < 9; if (low) { this.ducked = true; }
    const to = this.ducked ? hide : spot, d = Math.hypot(to.x - this.x, to.y - this.y); if (to === spot && d < 2.6 * M) { this.there = true; }
    if (d < (this.there && to === spot ? 5 : 2.4) * M) {
      // light ones don't make a target of themselves
      if (this.way.slides && this.seen && !this.ducked) { this.strafeT -= dt; if (this.strafeT <= 0) { this.strafeT = 1.3 + Math.random() * 1.4; this.strafeSide *= -1; } const a = Math.atan2(k.y - this.y, k.x - this.x) + 1.35 * this.strafeSide, x = this.x + Math.cos(a) * 90, y = this.y + Math.sin(a) * 90; if (Math.hypot(x - spot.x, y - spot.y) < 20 * M && clearLine(this.world, this.x, this.y, x, y, 14)) { return { x, y, mode: 'go', speed: 0.7, direct: true }; } }
      // it should see them from here, and doesn't: after a while it goes and looks
      if (to === spot && !(this.seen && this.open && !(this.short > 0.02))) { this.blindT = (this.blindT || 0) + dt; if (this.blindT > (this.seen ? 1.5 : 3 + this.way.shy * 3)) { this.blindT = 0; (this.poor ||= []).unshift({ x: spot.x, y: spot.y, at: this.clock }); this.poor.length = Math.min(this.poor.length, 4); this.planT = 0; } } else { this.blindT = 0; }
      return { mode: 'hold', face };
    }
    return this._to(to, 1);
  }

  /** Nobody about: on along its plan, from lookout to lookout. */
  _march(dt) {
    // one of its own is fighting not far off: over there
    const f = this.friends.find((q) => q !== this && !q.dead && q.seen && q.quarry && !q.quarry.dead && far(q, this) < 190 && far(q, this) > 45); if (f && this.way.plan !== 'ridge') { const a = Math.atan2(f.y - f.quarry.y, f.x - f.quarry.x) + (this.turnOf % 2 ? 0.7 : -0.7); return { x: clamp(f.x + Math.cos(a) * 160, 200, this.world.pxW - 200), y: clamp(f.y + Math.sin(a) * 160, 200, this.world.pxH - 200), mode: 'go', speed: 0.95 }; }
    const leg = this.legs[this.leg]; if (!this._near(leg, 42)) { this.spot = this.hide = null; return { ...leg, mode: 'go', speed: 0.95 }; }
    const to = this.spot || leg, next = this.legs[(this.leg + 1) % this.legs.length], face = Math.atan2(next.y - this.y, next.x - this.x), arrived = Math.hypot(to.x - this.x, to.y - this.y) < 4 * M; if (arrived || this._near(leg, 6)) { this.stayT += dt; }
    if (this.stayT > this.way.hold || (this.farT = (this.farT || 0) + dt) > this.way.hold + 25) { this.stayT = this.farT = 0; this.spot = this.hide = null; this.leg = (this.leg + 1) % this.legs.length; }
    return arrived ? { mode: 'hold', face } : this._to(to, 0.8);
  }

  /** Where the gun goes, and whether this is the moment. */
  _lay(dt, t, mark, threats) {
    let aim; const sees = !!mark, k = threats.length ? threats[0][1] : null;
    if (sees) { aim = Math.atan2(mark.y - this.y, mark.x - this.x); } else if (this.hitBy) { this.sweep += dt * 1.1; aim = this.hitBy.a + Math.sin(this.sweep) * 0.1; } else if (k) { this.sweep += dt * 1.1; aim = Math.atan2(k.y - this.y, k.x - this.x) + Math.sin(this.sweep) * Math.min(0.5, (this.clock - k.at) * 0.05); } else { this.sweep += dt * 0.55; aim = this.angle + Math.sin(this.sweep) * 0.75; }
    if (this.spec.fixedTurret) { this.fixedTurn = clamp(angleDelta(this.angle, aim + (this.skew || 0)) * 4, -1, 1); if (!sees && !k) { this.fixedTurn *= 0.3; } this.turret = this.angle; } else { const step = (this.alert > 0 ? 2.8 : 1.2) * dt; this.turret = (this.turret + clamp(angleDelta(this.turret, aim), -step, step) + TAU * 2) % TAU; }
    if (this.reload > 0) { this.reload -= dt; }
    if (!sees || this.spotT < this.notice || this.reload > 0 || this.layT > 0) { this.sure = 0; return null; }
    // loaded, and it has somebody: out with it. Only where that would be a shell wasted does it give the circle, or a better shell, a moment
    this.sure += dt; const wide = Math.tan(this.spread) * far(this, t); if (wide > DOUBT.wide && this.sure < DOUBT.close) { return null; }
    if (this.good < 0.06 && this.sure < DOUBT.plate) { return null; }
    return { fire: true };
  }

  /** Its turn. Returns a shell when it fires. */
  live(dt) {
    this._choose(dt); this.maxSpeed = waded(this.dry / M, this.block.ground.water(this.x / M, this.y / M)) * M;                    // slower in water, as you are
    // how soon it can be on this one: at once if it knew where to lay the gun, back from behind a hill
    const k = this.known.get(this.quarry); if (!this.seen) { this.notice = k && this.clock - (k.seen ?? -99) < 14 ? NOTICE.known : NOTICE.fresh; } this.sawAt = this.time3 || 0;                // (on its very first tick there is no time yet, and who has somebody in sight right then waits no longer for it)
    const shot = super.live(dt, this.quarry, this.friends, true); this.calmT = 0;                                                  // no mending
    this.vx = Math.cos(this.angle) * this.speed; this.vy = Math.sin(this.angle) * this.speed;
    this._free(dt);
    if (shot) { this.sure = this.dull = 0; if (this.spec.clip && --this.left > 0) { this.layT = Math.max(PACE.least, this.spec.clip.gap); } else { this._refill(1); } this.reload = this.layT; }
    // what it has in the gun does nothing to this one, and another shell would: out with it
    else if (this.next && this.dull > 0.5 && this.reload <= 0 && !(this.layT > 0)) { this._refill(SWAP); this.reload = this.layT; }
    return shot;
  }

  /** Wedged between a rock and a fence: wants to go and doesn't. It backs out, turning one way and next time the other. */
  _free(dt) {
    const s = this.stand ||= { x: this.x, y: this.y, t: 0, n: 0 }; if (Math.hypot(this.x - s.x, this.y - s.y) > 2.5 * M) { s.x = this.x; s.y = this.y; s.t = 0; s.n = 0; return; }
    if (Math.abs(this.throttle) < 0.3 || this.inside.lame) { return; } s.t += dt; if (s.t < 2.5) { return; }
    s.t = 0; this.reverseT = 1 + 0.5 * Math.min(3, ++s.n); this.reverseTurn = s.n % 2 ? 1 : -1; this.path = null;
  }

  /** Loads, with whatever suits what it is after. `k`: the share of the time that takes. */
  _refill(k) {
    const { clip } = this.spec; if (clip) { this.left = clip.size; }
    this.layT = Math.max(PACE.least, this.reloadTime * this.loads * (clip ? PACE.clip : PACE.calm) * k); if (this.next) { this.load3(this.next); this.next = null; this.gridT = 0; this.dull = 0; }
  }

  comeBack() { return false; }
}
