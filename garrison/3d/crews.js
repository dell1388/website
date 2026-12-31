/*
 * Driving, for both sides. The sums are done where the 2D game does them, in map pixels and with
 * its own classes: Tank knows how a hull meets a wall, Enemy knows how a crew thinks. What is added
 * is weight: tanks here gather way, lean, and take their time to swing a turret.
 */
import { Tank } from './base/entities/tank.js';
import { Enemy } from './base/entities/enemy.js';
import { rounds, SWAP } from './shells.js';
import { KMH } from './base/content/tanks.js';
import { clamp, angleDelta, TAU } from './base/core/rng.js';
import { Model } from './tanks.js';
import { M, DEEP, ray } from './block.js';
import { Modules, BREAK } from './modules.js';
import { Hulled } from './hulls.js';
import { Vector3 } from './vendor/three.js';

const G = 9.81;
export const DOWN = (-8 * Math.PI) / 180, UP = (20 * Math.PI) / 180;         // how far a gun dips and lifts
export const TIPS = [(-10 * Math.PI) / 180, (12 * Math.PI) / 180];           // and the Strv 103, which does it with its suspension: the real one's figures

/** What a hill does: the share of its pull that is felt, and how much pace a slope takes, or gives going down (by its rise over run). */
const HILL = { pull: 0.55, up: 1.15, down: 0.3 };
const pace = (rise) => (rise > 0 ? Math.max(0.4, 1 - HILL.up * rise) : 1 - HILL.down * rise);

/** m/s through the deepest of the river. */
const WADE = 3.4;
/** m/s it is slowed to, and how soon, where it is deeper than it can ford: too slow to be across before it drowns (main.js DROWN). */
const SINK = 2.3, SOAK = 4.5;

/**
 * How far a gun with no turret swings in its mount, degrees to the left and to the right; the rest is up to the driver. The real tanks':
 * Jagdtiger Wikipedia; Jagdpanther US War Department handbook TM-E 30-451 (other books: 11 or 12); ISU-152, Object 268, Ikv 103 War
 * Thunder. For the ISU's long BL-10 nobody gives a figure: this is the same mount with its usual gun. The Strv 103's gun is fixed in the hull.
 */
export const MOUNT = { jagdtiger: [10, 10], jagdpanther: [13, 13], isu152: [3, 7], obj268: [6, 6], ikv103: [10, 10], strv103: [0, 0] };
/** The same for any tank, rad: [left, right], or null where the gun goes all the way round. */
export const train = (id, spec) => (spec.fixedTurret ? (MOUNT[id] || [9, 9]).map((v) => (v * Math.PI) / 180) : spec.arc ? [spec.arc, spec.arc] : null);

/**
 * How true each gun shoots: [radius of the circle at 100 m once settled, how many times wider at full speed, seconds to
 * settle]. Every shell lands inside the circle, most of them near its middle. Turning the hull, swinging the turret and
 * firing open it too, more on a tank that is bad on the move. About half of World of Tanks' spread, and quicker to settle.
 */
export const AIM = {
  strv103: [0.1, 5, 1], of40: [0.15, 2, 0.9], hstvl: [0.15, 2, 0.8], is7: [0.2, 3, 1.1], amx50: [0.2, 3, 1], fv4005: [0.25, 3.5, 1.8],
  t3457: [0.18, 2.8, 0.9], is3: [0.22, 3.2, 1.3], locust: [0.2, 2.2, 0.7], sheridan: [0.24, 3, 1.3], amx13: [0.17, 2.8, 0.9], char25: [0.17, 2.6, 0.9], pvkv: [0.14, 3.6, 1], ikv103: [0.17, 3.2, 1.1],
  sahariano: [0.2, 2.2, 0.8], breda: [0.15, 4, 1.2], sarc: [0.2, 2.3, 0.7], conway: [0.14, 3.6, 1.4], puma: [0.17, 2.3, 0.8], maus: [0.16, 3.4, 1.6],
  pz4: [0.22, 3, 0.9], leopard1: [0.16, 2.6, 0.9], panther: [0.16, 3, 1], tiger1: [0.18, 3, 1.1], tiger2: [0.15, 3.2, 1.2], jagdtiger: [0.12, 3.6, 1.5], leopard2: [0.1, 1.7, 0.8],
  jagdpanther: [0.12, 3.4, 1.2], is4: [0.22, 3.2, 1.3], isu152: [0.24, 3.5, 1.6], obj268: [0.18, 3.5, 1.4],
};

/** What a hull sits on: how far it gives to a pull or a blow (1: as a light tank), how stiff, how well damped, how fast bumps come through. Steel this heavy hardly rocks and stops at once; the light ones halfway to that. */
const LIGHT = { give: 0.65, k: 122, c: 15, bump: 12 }, MIDDLE = { give: 0.45, k: 138, c: 18, bump: 11 }, SPRINGS = { hstvl: LIGHT, locust: LIGHT, sheridan: LIGHT, amx13: LIGHT, pvkv: LIGHT, ikv103: LIGHT, sahariano: LIGHT, breda: LIGHT, sarc: LIGHT, puma: LIGHT, char25: MIDDLE, t3457: MIDDLE }, HEAVY = { give: 0.3, k: 150, c: 21, bump: 10 };

/** How hard the ground holds a tank that is pushed, m/s² to begin with: along its tracks, and across them. */
const SCRAPE = { along: 2.2, across: 4 };

/**
 * The engine against the weight. `power`: hp to the tonne, the real tank's. A tank pulls away as hard as its tracks grip,
 * and once it is rolling as hard as its engine can: so a heavy one takes its time. About two and a half times quicker than the
 * real ones, which take half a minute to get going. `brake`, `roll`, `back` m/s²: on the brakes, with nothing pressed, pulling away in
 * reverse. `slip` 1/s: how soon a tank that turns stops sliding the way it was going.
 */
const ENGINE = { is7: 15.4, hstvl: 32, amx50: 20, strv103: 18, of40: 19, fv4005: 13, t3457: 17.5, is3: 11.2, locust: 21, sheridan: 19.7, amx13: 18, char25: 19.7, pvkv: 13, ikv103: 16.5, sahariano: 20, breda: 15.5, sarc: 17, conway: 13, puma: 18.7, tiger2: 10, maus: 7.5 };
/** Top speed in reverse, as a share of that forward. */
export const BACK = 0.38;
const DRIVE = { grip: 3.7, watts: 1.36, brake: 8.5, roll: 3, back: 3.1, slip: 7 };

/** m/s left of `top` where the water is `deep` m. */
export const waded = (top, deep) => top + (Math.min(top, WADE) - top) * Math.min(1, deep / DEEP);

const near = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));

/** What the two sides share: a model, a place on the ground and springs under the hull. */
const Bodied = (Base) => class extends Base {
  dress(block, model) {
    this.block = block; this.model3 = typeof model === 'string' ? new Model(model) : model;
    if (this.inside) { this.inside.clear(); } else { this.inside = new Modules(this); }
    this.tip = 0; this.lean = 0;                                      // the ground under it
    this.rock = [0, 0]; this.rockV = [0, 0];                          // pitch and roll on the springs
    this.yaw = 0; this.lift = 0; this.held = null;                    // the gun, as the turret sees it, and the way it points in the world
    this.push = [0, 0]; this.touchT = 0; this.knock = 0;              // px/s it is being shoved along; since it last touched a wall; how hard, m/s
    this.kickT = 0; this.bloom = 1; this.wasV = 0; this.wasA = this.angle;
    this.load3(rounds(this.spec)[0]);
    const { f, b, hw } = this.model3.d.foot; this.box = { f: f * M, b: b * M, hw: hw * M };          // the hull you see is the hull that bumps into things
  }

  /** By how much longer it takes to load than its spec says: shells burnt or out of their racks, and what a 5v5 asks (battle.js). */
  get loads() { return this.inside.load * this.slower; }
  slower = 1;

  /** The shell it fires from now on, one of rounds(). */
  load3(round) { this.round = round; this.pen = round.pen; this.damage = round.damage; this.shellSpeed3 = round.shell; }

  /** Put the model where the sums say: the hull first, then the gun in it. */
  pose(dt) { this.lie(dt); this.train(dt); }

  lie(dt) {
    this.model3.thrown(this.inside.track[0] > 0, this.inside.track[1] > 0);
    const m = this.model3, g = this.block.ground, x = this.x / M, z = this.y / M, c = Math.cos(this.angle), s = Math.sin(this.angle);
    const under = (at) => { const h = (u, v) => at(x + u * c - v * s, z + u * s + v * c), f = (h(2.5, -1.3) + h(2.5, 1.3)) / 2, b = (h(-2.5, -1.3) + h(-2.5, 1.3)) / 2, r = (h(1.5, 1.4) + h(-1.5, 1.4)) / 2, l = (h(1.5, -1.4) + h(-1.5, -1.4)) / 2; return [(f + b + r + l) / 4, (f - b) / 5, (r - l) / 2.8]; };
    // the bumps are taken up by the springs, the hill isn't: the hull lies on it
    const hill = under(g.hill), dent = under(g.dent), sit = SPRINGS[this.model] || HEAVY, k = sit.bump, soft = this.bumps = this.high === undefined || !this.bumps ? dent : this.bumps.map((q, i) => near(q, dent[i], k, dt));
    this.high = hill[0] + soft[0]; this.tip = Math.atan(hill[1] + soft[1]); this.lean = -Math.atan(hill[2] + soft[2]);
    // springs: squat when it pulls away, dive when it brakes, lean out of a turn (a hull turning right tips left: minus)
    const v = this.speed / M, a = dt > 0 ? clamp((v - this.wasV) / dt, -16, 16) : 0, w = dt > 0 ? angleDelta(this.wasA, this.angle) / dt : 0;
    this.wasV = v; this.wasA = this.angle;
    const want = [a * 0.0052 * sit.give, -v * w * 0.0035 * sit.give];
    for (let i = 0; i < 2; i++) { this.rockV[i] += ((want[i] - this.rock[i]) * sit.k - this.rockV[i] * sit.c) * dt; this.rock[i] = clamp(this.rock[i] + this.rockV[i] * dt, -0.12, 0.12); }
    m.root.position.set(x, this.high, z);
    m.root.rotation.set(this.lean, -this.angle, this.tip, 'YZX');
    if (m.d.tips) { m.tilt(this.lift, this.rock[1]); } else { m.body.rotation.set(this.rock[1], 0, this.rock[0], 'YZX'); }
    const spin = w * 1.4;
    m.run((v + spin) * dt, (v - spin) * dt);
    m.settle();
  }

  train(dt) {
    const m = this.model3;
    if (m.d.tips) { m.tilt(this.lift, this.rock[1]); m.body.position.x -= Math.sin(Math.min(1, Math.max(0, this.kickT) * 1.05) ** 2 * Math.PI) * 0.16; }
    if (!this.blown) {
      if (m.d.tips) { /* the gun is part of the hull, which has just been tipped */ } else if (m.d.fixed) { m.gun.rotation.set(0, -this.yaw, this.lift, 'YZX'); } else { m.turret.rotation.y = -this.yaw; m.gun.rotation.z = this.lift; if (m.rocker) { m.rocker.rotation.z = this.lift; } }
      this.kickT = Math.max(0, this.kickT - dt * 2.4);
      m.gun.position.x = m.d.trunnion[0] - Math.sin(Math.min(1, this.kickT * 1.05) ** 2 * Math.PI) * 0.42;
    }
    this.hitFlash3 = Math.max(0, (this.hitFlash3 || 0) - dt * 6); m.look.flash.value = this.hitFlash3 * 0.7;
    m.settle();
    if (this.blown) { this.held = null; } else { const l = m.d.tips ? 0 : this.lift, y = m.d.tips ? 0 : this.yaw; this.held = new Vector3(Math.cos(l) * Math.cos(y), Math.sin(l), Math.cos(l) * Math.sin(y)).transformDirection(m.body.matrixWorld); }
  }

  /** A blow that sets it rocking: pitch and roll, as a light tank would take it. */
  kick(pitch, roll) { const g = (SPRINGS[this.model] || HEAVY).give * 1.4; this.rockV[0] += pitch * Math.min(1, g); this.rockV[1] += roll * Math.min(1, g); }

  /** Which way it is really going, px/s. */
  going() { const s = this.slide || [Math.cos(this.angle) * this.speed, Math.sin(this.angle) * this.speed]; return [s[0] + this.push[0], s[1] + this.push[1]]; }

  /** Another tank changed its pace by this much: along the tracks it rolls with it, across them it scrapes. */
  shoved(vx, vy) {
    if (this.slide) { this.slide = [this.slide[0] + vx, this.slide[1] + vy]; return; }
    // what works against its own way slows it; what is left carries it off
    const c = Math.cos(this.angle), s = Math.sin(this.angle), on = vx * c + vy * s, own = this.team === 'player' ? on : on * this.speed < 0 ? Math.sign(on) * Math.min(Math.abs(on), Math.abs(this.speed)) : 0;
    this.speed += own; this.push[0] += vx - own * c; this.push[1] += vy - own * s;
  }

  /** Eased aside, without a change of pace. */
  nudge(dx, dy) { const x = this.x, y = this.y; this.x += dx; this.y += dy; if (!this._out()) { this.x = x; this.y = y; } this.moved = true; }

  /** Scrape on for a little where it was shoved. */
  _slip(dt) {
    if (this.touchT > 0) { this.touchT -= dt; }
    if (!this.push[0] && !this.push[1]) { return; }
    this.nudge(this.push[0] * dt, this.push[1] * dt);
    // it rolls along its tracks more easily than it is dragged across them, and neither gets easy at speed
    const c = Math.cos(this.angle), s = Math.sin(this.angle), v = Math.hypot(...this.push) / M, less = (q, by) => Math.sign(q) * Math.max(0, Math.abs(q) - by * (1 + v / 2.5) * M * dt), on = less(this.push[0] * c + this.push[1] * s, SCRAPE.along), off = less(this.push[1] * c - this.push[0] * s, SCRAPE.across);
    this.push = [on * c - off * s, on * s + off * c];
  }

  /** Other tanks may have moved it since it was put down. */
  resettle() { if (!this.moved) { return; } this.moved = false; const m = this.model3; m.root.position.x = this.x / M; m.root.position.z = this.y / M; m.settle(); }

  /** How steep it is the way the hull points: rise over run, up is plus. */
  grade() { const h = this.block.ground.hill, x = this.x / M, z = this.y / M, c = Math.cos(this.angle) * 2.5, s = Math.sin(this.angle) * 2.5; return (h(x + c, z + s) - h(x - c, z - s)) / 5; }

  /** With a track off it goes on the way it was going, brakes locked, and swings round to the side that drags. */
  skid(dt) {
    const c = Math.cos(this.angle), s = Math.sin(this.angle), t = this.inside.track;
    if (!this.slide) { this.slide = [c * this.speed, s * this.speed]; }
    const v = Math.hypot(...this.slide), k = v > 0 ? Math.max(0, v - BREAK.slide.drag * M * dt) / v : 0, side = (t[1] > 0 ? 1 : 0) - (t[0] > 0 ? 1 : 0);
    this.slide = this.slide.map((q) => q * k); this.skids = v * k;
    if (this.skids < 1) { this.speed = 0; this.vx = this.vy = 0; return; }
    const before = this.angle; this.angle = (this.angle + side * Math.sign(this.slide[0] * c + this.slide[1] * s) * BREAK.slide.yaw * (this.skids / M) * dt + TAU * 2) % TAU; this._unturnIfBlocked(before);
    const [dx, dy] = this.slide.map((q) => q * dt), x = this.x, y = this.y;
    if (this._move(dx, dy) && ((this.x - x) * dx + (this.y - y) * dy) / (dx * dx + dy * dy) < 0.35) { this.slide = this.slide.map((q) => q * 0.3); }
    [this.vx, this.vy] = this.slide; this.speed = this.vx * Math.cos(this.angle) + this.vy * Math.sin(this.angle);
  }

  /** The way the gun points, from its base, where the shell starts, to its tip: a barrel that reaches past a tank or into a wall still hits it. */
  bore() {
    const m = this.model3, o = m.point('gun', [0, 0, 0]), tip = m.point('gun', [m.d.muzzle, 0, 0]);
    return { o, d: tip.clone().sub(o).normalize(), tip };
  }

  /** The circle opens at once and closes in its own time. `swung`: rad the turret or the gun moved in `dt`. */
  steady(dt, swung = 0) {
    const [, wide, settle] = AIM[this.model], k = wide - 1;
    const want = 1 + k * Math.min(1, Math.abs(this.speed) / this.maxSpeed) + k * 0.6 * Math.min(1, Math.abs(this.turnedBy || 0) / dt / 0.7) + k * 0.6 * Math.min(1, Math.abs(swung) / dt / 0.9);
    this.bloom = want > this.bloom ? want : want + (this.bloom - want) * Math.exp((-3 / settle) * dt);
  }

  /** The circle's radius as an angle, rad. */
  get spread() { return (AIM[this.model][0] / 100) * this.bloom; }

  /** The direction to lay the gun in to hit a point: straight at it, and up a little for the drop. */
  layOn(p) {
    const from = this.model3.point('gun', [0, 0, 0]), d = p.clone().sub(from), flat = Math.hypot(d.x, d.z), t = flat / this.shellSpeed3;
    d.y += 0.5 * G * t * t;
    return d.normalize();
  }

  /**
   * A direction (world) as the tank sees it from where it lies on the ground, whatever its springs do: x ahead, y off the ground, z to the
   * right. A gun without a turret comes to it by turning the hull by atan2(z, x) on that ground, uphill or across it, and rising asin(y):
   * a compass bearing would leave it beside the mark on any slope, the more so the higher it has to rise.
   */
  _onHull(d) { return d.clone().applyQuaternion(this.model3.root.quaternion.clone().invert()); }

  /**
   * Swing the turret and lift the gun toward a direction (world). The turret sits on the hull and its motor turns it at most `rate` rad/s there: while that is enough
   * the gun stays on what it was on, whatever the hull under it did (turned, tipped, was rammed or kicked). A hull that turns toward the aim
   * helps, one that turns away costs, and one that turns faster than the motor drags the gun along.
   */
  swing(d, rate, dt) {
    const tips = this.model3.d.tips, v = tips ? this._onHull(d) : d.clone().transformDirection(this.model3.inv.hull), ask = Math.atan2(v.z, v.x), far = train(this.model, this.spec), want = tips ? 0 : far ? clamp(ask, -far[0], far[1]) : ask, rise = Math.asin(clamp(v.y, -1, 1)), up = clamp(rise, tips ? TIPS[0] : DOWN, tips ? TIPS[1] : UP);
    this.short = Math.abs(rise - up);                                               // by how much the gun can't dip or lift to it
    const was = this.yaw; let on;                                                   // where it stands on the hull; where on it, it would still point the way it did
    if (this.held) {
      const h = tips ? this._onHull(this.held) : this.held.clone().transformDirection(this.model3.inv.hull), y = Math.atan2(h.z, h.x);
      on = tips ? 0 : far ? clamp(y, -far[0], far[1]) : y; this.lift = clamp(Math.asin(clamp(h.y, -1, 1)), tips ? TIPS[0] : DOWN, tips ? TIPS[1] : UP);
    } else { on = angleDelta(0, was - (this.turnedBy || 0)); if (far) { on = clamp(on, -far[0], far[1]); } }
    const gap = (a, b) => (far ? b - a : angleDelta(a, b)), e = gap(on, want), ease = (Math.abs(e) * 9 + 0.05) * dt, most = rate * dt;
    const to = on + clamp(e, -ease, ease);
    this.yaw = angleDelta(0, was + clamp(gap(was, to), -most, most));
    const swung = clamp(gap(on, this.yaw), -most, most);
    const s = 0.7 * dt, l = clamp(up - this.lift, -s, s); this.lift += l;
    this.steady(dt, Math.hypot(swung, l));
    this.turret = (this.angle + this.yaw + TAU * 2) % TAU;
    return Math.abs(angleDelta(this.yaw, ask));
  }

  shoot() {
    const { o, d, tip } = this.bore();
    // somewhere in the circle, most often near the middle
    let r; do { r = 0.42 * Math.sqrt(-2 * Math.log(1 - Math.random())); } while (r > 1);
    const a = Math.random() * TAU, u = new Vector3(-d.z, 0, d.x).normalize(), v = u.clone().cross(d); r *= Math.tan(this.spread);
    d.addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).normalize();
    this.bloom += (AIM[this.model][1] - 1) * (this.reloadTime < 1 ? 0.25 : 1);
    this.kickT = 1;
    const rel = this.yaw, big = (this.spec.gun / 105) * (this.reloadTime < 1 ? 0.3 : 1);                // an autocannon taps
    this.kick(Math.cos(rel) * 0.62 * big, -Math.sin(rel) * 0.75 * big);
    if (Math.abs(this.speed) > 8) { this.speed -= 6 * big * Math.cos(rel); }                                  // standing still, the brakes hold it
    return { p: o.clone(), v: d.clone().multiplyScalar(this.shellSpeed3), team: this.team, by: this, spec: this.spec, gun: this.spec.gun, ammo: this.round.ammo, skip: this.round.skip, round: this.round.round, pen: this.pen, damage: this.damage, life: 2.6, going: this.speed, mag: this.spec.clip ? this.mag : 0, from: o.clone(), tip, inside: tip.distanceTo(o) };
  }

  /** Rest the wreck: the turret comes off in its own time (main.js throws it). */
  renew() { this.model3.renew(); this.slide = null; this.skids = 0; this.inside.clear(); this.blown = null; this.rock = [0, 0]; this.rockV = [0, 0]; this.lift = 0; this.held = null; this.push = [0, 0]; this.wide = 0; this.knock = 0; this.touchT = 0; this.wasV = 0; this.wasA = this.angle; }
};

/* ------------------------------------------------------------------ you */

/**
 * How the numbers of content/tanks.js feel from behind the turret. On the flat map the OF-40 does 130 km/h
 * and swings its turret round in a second; on a street this size that is a crash. So the paces are drawn
 * together (IS-7 38 km/h, OF-40 75, HSTV-L 80) in the order they had, and turrets have weight.
 */
const QUICKER = { of40: 1.155 };                                                                        // the owner wanted more of it (December 2026)
export const handling = (s, id) => {
  const top = (14.5 + 0.388 * s.speed * KMH) * (QUICKER[id] || 1);                                                          // km/h
  return { top: top / KMH, power: ENGINE[id] || 18, pivot: 0.98 * (s.turn / 1.3) ** 0.8, traverse: 1.5 * ((s.traverse ?? 6.2) / 5) ** 0.6 };
};

/** What stays as it was when you take a tank over from its crew. */
const KEPT = ['x', 'y', 'angle', 'turret', 'yaw', 'lift', 'held', 'tip', 'lean', 'rock', 'rockV', 'push', 'touchT', 'kickT', 'bloom', 'wasV', 'wasA', 'turnedBy', 'speed', 'vx', 'vy', 'throttle', 'slide', 'skids', 'bumps', 'high', 'hp', 'maxHp', 'hitFlash3', 'slower', 'stat', 'no'];

export class Player extends Bodied(Hulled(Tank)) {
  /** `crew`: a bot of yours whose tank you take over, as it is (battle.js); else as good as new, at `spawn`. */
  constructor(block, id, spec, spawn, model, crew) {
    super(block.world);
    this.spawn = spawn; this.spin = 0; this.block = block;
    this.become(id, spec, model);
    if (crew) { this._relieve(crew); } else { this.home(); }
  }

  /** In the seat of `crew`: where it stands, how it moves, what is left of it and what is in the gun. The bot is out of it from this tick on. */
  _relieve(crew) {
    for (const k of KEPT) { this[k] = crew[k]; }
    this.shield = this.calm = this.knock = 0; this.inside = crew.inside; this.inside.tank = this; this.load3(crew.round);
    this.spin = clamp((crew.turnedBy || 0) * 60, -this.feel.pivot, this.feel.pivot);
    this.gun(crew.reload, crew.left);
  }

  /** The gun as a crew had it: s till it can fire, and shells in the clip (all of them while it is being filled). Never longer than it takes you. */
  gun(reload, shells) {
    const clip = this.spec.clip, left = Math.max(0, reload), full = this.reloadTime * this.loads, gap = clip && left && shells < clip.size;
    this.wait = left ? (gap ? clip.gap : full) : 0; this.reload = Math.min(left, this.wait);
    if (clip) { this.clipRefill = !!left && !gap; this.clipLeft = this.clipRefill ? 0 : shells; }
  }

  /** A wreck you left for another tank stays where it is. */
  comeBack() { return false; }

  /** Climb into another tank: full armor, a full clip. */
  become(id, spec, model) {
    this.applySpec(id, spec); this.wait = 0; this.mag = Math.ceil(Math.random() * 1e9);                                  // its magazines are told apart by number
    this.feel = handling(spec, id); this.maxSpeed = this.feel.top; this.wades = this.team === 'player' || (spec.ford || 0) >= DEEP;
    this.dress(this.block, model);
  }

  /** Take the parked tank `b` stands for where it is. */
  take(b, model) {
    this.become(b.model, b.spec, model);
    this.x = b.x; this.y = b.y; this.angle = this.turret = this.wasA = b.angle; this.spin = 0; this.vx = this.vy = 0; this.calm = 9;
    this.high = undefined; this.renew(); this.pose(0);
  }

  home() {
    this.x = this.spawn.x; this.y = this.spawn.y; this.angle = this.turret = this.wasA = this.spawn.angle;
    this.hp = this.maxHp; this.dead = false; this.speed = 0; this.spin = 0; this.yaw = 0; this.shield = 2; this.calm = 9; this.vx = this.vy = 0;
    this.reload = 0; this.wait = 0; this.inside.kits = BREAK.kits.full; this.clipLeft = this.spec.clip ? this.spec.clip.size : 0; this.clipRefill = false;
    this.high = undefined; this.renew(); this.pose(0);
  }

  /** A round out of the rack, or out of the clip: as Tank.fire() has it. */
  spend() {
    const clip = this.spec.clip;
    const load = this.loads;
    if (!clip) { this.reload = this.reloadTime * load; this.wait = this.reload; return; }
    this.clipLeft--;
    if (this.clipLeft > 0) { this.reload = clip.gap; } else { this.reload = this.reloadTime * load; this.clipRefill = true; this.mag++; } this.wait = this.reload;
  }

  /**
   * Another shell, please. While the gun is being loaded that costs nothing; one that is in it has to come out again. An autoloader changes its
   * whole clip, and a clip somebody has fired from is filled from the start. False if it is that one already, or there is none.
   */
  arm(i) {
    const next = rounds(this.spec)[i], clip = this.spec.clip; if (!next || next === this.round || this.dead) { return false; }
    this.load3(next);
    const busy = clip ? this.clipRefill : this.reload > 0; if (busy) { return true; }
    this.reload = this.wait = this.reloadTime * this.loads * (clip && this.clipLeft < clip.size ? 1 : SWAP);
    if (clip) { this.clipLeft = 0; this.clipRefill = true; this.mag++; }
    return true;
  }

  get reloadSpan() { return this.wait || super.reloadSpan; }

  /** drive, turn: -1..1. `aim`: the point (m) the gun is wanted on; null: don't turn to it. */
  step(dt, drive, turn, aim) {
    // no turret: with the hands off the tracks the whole tank swings to where you look
    const to = this.spec.fixedTurret && aim && !drive && !turn ? this._onHull(this.layOn(aim)) : null, lay = to && Math.atan2(to.z, to.x);
    if (lay !== null) { turn = clamp(lay * 5, -1, 1); }
    const v = this.speed / M, hill = this.grade(), deep = this.block.ground.water(this.x / M, this.y / M), top = waded((this.maxSpeed / M) * pace(hill * (drive < 0 ? -1 : 1)), deep); this.wet = Math.min(1, deep / DEEP);
    this.throttle = drive;
    const lame = this.inside.lame; if (lame) { drive = 0; }                          // a track is off: it can only drag itself round, and with both off not even that
    let a = 0;
    if (drive > 0) { a = v < 0 ? DRIVE.brake : Math.min(DRIVE.grip * (this.feel.power / 18) ** 0.4, (DRIVE.watts * this.feel.power) / Math.max(v, 0.1)) * Math.max(0.12, 1 - (v / top) ** 6) * drive; } else if (drive < 0) { a = v > 0.2 ? -DRIVE.brake : -DRIVE.back * (this.feel.power / 18) ** 0.4; }
    if (drive) { a -= G * HILL.pull * hill; }
    let w = v + a * dt;
    const cap = drive < 0 ? -top * BACK : top * Math.max(0.35, Math.abs(drive) || 1);
    if (drive > 0 && w > cap) { w = Math.max(cap, v - 4 * dt); } else if (drive < 0 && w < cap) { w = cap; }
    if (!drive) { const drag = ((lame ? 9 : DRIVE.roll) + G * HILL.pull * hill * Math.sign(v)) * dt; w = Math.abs(v) <= drag ? 0 : v - Math.sign(v) * drag; }
    w -= w * Math.min(0.5, Math.abs(this.spin) * 0.28) * dt;                    // turning scrubs off pace
    this.speed = clamp(w, Math.min(-top * BACK, v + 6 * dt), Math.max(top, v - 6 * dt)) * M;
    this.sunk = deep > (this.spec.ford || 0); if (this.sunk) { const s = Math.min(Math.abs(this.speed), SINK * M) * Math.sign(this.speed); this.speed = s + (this.speed - s) * Math.exp(-SOAK * dt); }

    const pivot = this.feel.pivot * (1 - 0.22 * Math.min(1, Math.abs(v) / top)), want = turn * pivot * (v < -0.6 && lay === null ? -1 : 1) * this.inside.turns;
    this.spin = near(this.spin, want, lay !== null ? 14 : (turn ? 4.4 : 6) * (this.feel.power / 18) ** 0.5, dt);          // it takes a moment to swing that weight round, and to stop it
    if (this.inside.stuck) { this.spin = 0; }
    const before = this.angle;
    this.angle = (this.angle + this.spin * dt + TAU * 2) % TAU;
    this._unturnIfBlocked(before);
    this.turnedBy = angleDelta(before, this.angle);
    if (!this.turnedBy) { this.spin *= 0.6; }

    // turned at speed it goes on a little the way it was going
    this.wide = ((this.wide || 0) - this.speed * Math.sin(this.turnedBy)) * Math.exp(-DRIVE.slip * dt);
    this.vx = Math.cos(this.angle) * this.speed - Math.sin(this.angle) * this.wide; this.vy = Math.sin(this.angle) * this.speed + Math.cos(this.angle) * this.wide;
    if (lame) { this.skid(dt); } else { this.slide = null; this.skids = 0; this._move(this.vx * dt, this.vy * dt); }
    this._slip(dt);
    if (this.bumped > 0) { this.bumped -= dt; }

    if (this.reload > 0) { this.reload = Math.max(0, this.reload - dt); if (!this.reload && this.clipRefill) { this.clipLeft = this.spec.clip.size; this.clipRefill = false; } }
    if (this.shield > 0) { this.shield -= dt; }
    this.calm += dt;                                                                  // as in the 2D game: armor creeps back once it is quiet
    if (this.calm > 5 && this.hp < this.maxHp) { this.hp = Math.min(this.maxHp, this.hp + (this.maxHp * dt) / 18); }
  }

  /** Once it stands where it will stand: the gun, toward `aim`. */
  lay(dt, aim) { this.off = this.swing(this.layOn(aim), this.feel.traverse, dt); this.train(dt); }
}

/* ------------------------------------------------------------------ them */

/** What each weighs, felt: [hull turn, turret rad/s, how much it gathers way, share of its 2D pace]. The Leopard's 97 km/h is for a flat map. */
const HEFT = {
  pz4: [0.46, 0.8, 3.6, 1], leopard1: [0.52, 0.95, 4.6, 0.68], panther: [0.42, 0.75, 3.4, 1], tiger1: [0.36, 0.6, 2.8, 1], tiger2: [0.34, 0.62, 2.6, 1],
  jagdpanther: [0.42, 0.5, 3, 1], jagdtiger: [0.3, 0.4, 2.2, 1], is4: [0.34, 0.6, 2.6, 1], isu152: [0.36, 0.4, 2.8, 1], obj268: [0.42, 0.5, 3, 1],
  leopard2: [0.5, 0.95, 4.4, 0.8],
};

export class Foe extends Bodied(Hulled(Enemy)) {
  constructor(block, def) {
    super(block.world, def);
    this.heft = def.heft || HEFT[def.model]; this.turnMul = this.heft[0]; this.maxSpeed *= this.heft[3];
    this.dress(block, def.body || def.model);
    this.pose(0);
  }

  /** Come back somewhere on its beat, out of your sight and well away. False if there is no such place just now. */
  comeBack(p, hidden) {
    const at = this.posts.length ? this.posts : this.route, ok = at.map((q, i) => ({ q, i, d: Math.hypot(q.x - p.x, q.y - p.y) })).filter((o) => o.d > 700 && hidden(o.q));
    if (!ok.length) { return false; }
    const { q, i } = ok[Math.floor(Math.random() * ok.length)], next = this.route[(i + 1) % this.route.length];
    this.reset();
    this.x = q.x; this.y = q.y;
    if (this.posts.length) { this.home = q; this.angle = q.angle; } else if (this.route.length > 1) { this.wp = (i + 1) % this.route.length; this.angle = Math.atan2(next.y - this.y, next.x - this.x); }
    this.turret = this.wasA = this.angle; this.yaw = 0;
    this.high = undefined; this.renew(); this.pose(0);
    return true;
  }

  /** Think as on the map, then do it with a heavy tank's hands. Returns a shell when it fires. */
  live(dt, player, crews, drawn = true) {
    const a0 = this.angle, v0 = this.speed, t0 = this.turret, x0 = this.x, y0 = this.y, lame = this.inside.lame;
    this.time3 = (this.time3 || 0) + dt; this.others = crews;
    const shot = this.think(dt, { player, world: this.world, enemies: crews });
    this._giveWay(dt, crews);
    if (lame) { this.x = x0; this.y = y0; this.speed = v0; this.stuckT = 0; this.angle = a0 + angleDelta(a0, this.angle) * this.inside.turns; this.skid(dt); }
    else { this.slide = null; this.skids = 0; const hill = this.grade() * (this.speed < 0 ? -1 : 1), top = this.maxSpeed * Math.min(1, pace(hill)); this.speed = clamp(clamp(this.speed, v0 - 5 * M * dt, v0 + Math.max(1, this.heft[2] - G * HILL.pull * hill) * M * dt), -Math.max(top, Math.abs(v0) - 6 * M * dt), Math.max(top, Math.abs(v0) - 6 * M * dt)); }
    if (this.touchT <= 0) { this.stuckT = 0; }                                    // slow to get going is not stuck: only what touches something is
    this._slip(dt); this.knock = 0;
    this.turnedBy = angleDelta(a0, this.angle);
    const live = drawn || this.alert > 0; if (live) { this.lie(dt); } else { this.held = null; }                       // nobody is looking: the sums are enough
    if (!live) { this._idle(dt); return null; }
    const wants = angleDelta(t0, this.turret);
    this.turret = t0;
    // the 2D crew has said which way; how high is worked out here
    let d;
    const sees = this.seen && !player.dead;
    this.layT = Math.max(0, (this.layT || 0) - dt);
    // the first shell after losing you takes longer the farther off you are: time to find cover once you are seen
    if (sees) { if (this.time3 - (this.sawAt ?? -99) > 6) { this.layT = Math.max(this.layT, Math.hypot(player.x - this.x, player.y - this.y) / M / 55); } this.sawAt = this.time3; }
    if (sees) {
      const mark = this.markOn(player, dt), lead = Math.hypot(mark.x - this.x / M, mark.z - this.y / M) / this.shellSpeed3;
      mark.x += (player.vx / M) * lead * 0.85; mark.z += (player.vy / M) * lead * 0.85;
      d = this.layOn(mark);
    } else {
      const a = t0 + clamp(wants * 40, -1.2, 1.2);
      d = new Vector3(Math.cos(a), 0.01, Math.sin(a));
    }
    if (this.spec.fixedTurret) { const on = this._onHull(d); this.skew = sees ? angleDelta(angleDelta(this.angle, Math.atan2(d.z, d.x)), Math.atan2(on.z, on.x)) : 0; }          // for its next turn (enemy.js, bots.js), which goes by the compass
    const off = this.swing(d, this.heft[1] * (this.alert > 0 ? 1 : 0.55), dt); this.train(dt);
    if (!shot) { return null; }
    if (off > 0.02 || this.short > 0.02 || !sees || !this.open || this.layT > 0) { this.reload = 0; return null; }                    // not laid yet: hold it
    // the farther off you are the longer it takes over the next one: its guns are truer here than on the flat map, and
    // this way as many shells find you in a minute as there
    const wide = this.ai.spread * Math.hypot(player.x - this.x, player.y - this.y) / M;
    this.layT = (this.reloadTime * this.inside.load) / Math.max(0.2, 1 - Math.exp(-2.4 / (wide * wide)));
    return this.shoot();
  }

  /**
   * Too far off to be drawn, and after nobody. The model stands where it was last drawn, so where the gun points is not
   * read off it (which had patrols come round the corner with the turret to the side or back to front): it is turned on the hull.
   */
  _idle(dt) {
    const far = train(this.model, this.spec), ask = angleDelta(this.angle, this.turret), most = this.heft[1] * 0.55 * dt;
    this.yaw = this.model3.d.tips ? 0 : angleDelta(0, this.yaw + clamp(angleDelta(this.yaw, far ? clamp(ask, -far[0], far[1]) : ask), -most, most)); this.lift -= clamp(this.lift, -0.7 * dt, 0.7 * dt);
    this.turret = (this.angle + this.yaw + TAU * 2) % TAU; this.steady(dt);
  }

  /** Two that meet in a street would push nose to nose for ever: each edges to its right. */
  _giveWay(dt, crews) {
    if (Math.abs(this.throttle) < 0.1) { return; }
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    for (const o of crews) {
      const dx = o.x - this.x, dy = o.y - this.y; if (o === this || o.dead || Math.abs(dx) > 180 || Math.abs(dy) > 180) { continue; }
      const on = dx * c + dy * s, off = dy * c - dx * s; if (on < 10 || on > 170 || Math.abs(off) > 42 || Math.cos(o.angle - this.angle) * o.speed > 30) { continue; }
      this._move(-s * 20 * dt, c * 20 * dt); return;
    }
  }

  /**
   * The part of you it goes for: the hull, the turret if there is cover in front of the hull, or whatever
   * sticks out past the corner. `open` is false when nothing it could hit is in the clear: it holds its fire
   * and comes round (blockT, as when the 2D crew can see a corner of you and the gun can't).
   */
  markOn(player) {
    if (!this.open || this.short > 0.02) { this.blockT = Math.max(this.blockT || 0, 0.9); }
    return player.model3.point(...(this.pick || ['body', [0, 1.15, 0]]));
  }

  /**
   * What it can see of you, over the walls, through the windows and past the corners as they really stand: from the
   * hatch, and then whether the gun, which sits lower, has a way there too that no hull stands in. In place of the
   * flat map's own look (entities/enemy.js).
   */
  _spot(world, player) {
    if (this.time3 < (this.spotAt || 0)) { return this.mark3 && this.pick ? this._at(player) : null; }
    this.spotAt = this.time3 + 0.12;
    const m = player.model3, eye = this.model3.point('turret', [0, this.model3.d.roof - this.model3.d.ring[1] + 0.2, 0]), gun = this.model3.point('gun', [0, 0, 0]), reach = this.reach(player) / M;
    this.mark3 = null; this.open = false; this.pick = null;
    // a wood between you is as good as a wall
    const w = m.point('body', [0, 1.6, 0]).sub(eye), deep = w.length(); if (deep > 45 && deep < reach && this.block.trees.veil(eye, w.normalize(), deep) >= VEIL) { return null; }
    for (const q of m.d.armor.turret.length ? MARKS : LOW) {
      const p = m.point(...q), far = p.distanceTo(eye); if (far > reach || ray(this.block, eye, p.clone().sub(eye).normalize(), far - 0.6)) { continue; }
      if (!this.pick) { this.pick = q; this.mark3 = {}; }
      const d = p.clone().sub(gun), l = d.length(); d.normalize();
      if (!ray(this.block, gun, d, l - 0.6) && !this._inWay(gun, d, l)) { this.pick = q; this.open = true; break; }
    }
    return this.pick ? this._at(player) : null;
  }

  _at(player) { const p = player.model3.point(...this.pick); return { x: p.x * M, y: p.z * M, clear: this.open }; }

  /** Is one of its own, or a wreck, standing in the line of fire? */
  _inWay(o, d, l) {
    return (this.others || []).some((t) => { if (t === this) { return false; } const x = t.x / M - o.x, z = t.y / M - o.z, at = x * d.x + z * d.z; if (at < 0 || at > l + 4 || Math.abs(x * d.z - z * d.x) > 5) { return false; } const h = t.model3.plateAt(o, d); return h && h.t < l; });
  }
}

const VEIL = 6;                                                                // this many trees in the way and a crew doesn't see you
const LOW = [['body', [0, 1.25, 0]], ['body', [2.2, 1.0, 0.9]], ['body', [2.2, 1.0, -0.9]], ['body', [-2.6, 1.3, 0.9]], ['body', [-2.6, 1.3, -0.9]]];                 // the Strv 103 has no turret to aim for
const MARKS = [['body', [0.4, 1.15, 0]], ['turret', [0.2, 0.42, 0]], ['body', [2.4, 1.2, 0.9]], ['body', [2.4, 1.2, -0.9]], ['body', [-2.4, 1.2, 0.9]], ['body', [-2.4, 1.2, -0.9]]];

/* ------------------------------------------------------------------ shells on their way: what they do to a plate is in shells.js */

/** Follow a shell from `p` at `v` until it meets something: { p, t, tank, plate, wall } or null after `time` s. */
export function flight(block, p, v, tanks, time = 0.7, step = 0.07) {
  const a = p.clone(), u = v.clone();
  for (let t = 0; t < time; t += step) {
    const hit = leg(block, a, u, tanks, step);
    if (hit) { return { ...hit, t: t + hit.l / u.length() }; }
    a.addScaledVector(u, step); a.y -= 0.5 * G * step * step; u.y -= G * step;
  }
  return { p: a, t: time, tank: null, wall: null, sky: true };
}

/** One short straight leg of it. `off`: a tank it has just skipped off: on its way out from behind a track or a skirt of that one, those don't stop it. */
export function leg(block, a, u, tanks, dt, trees = false, off = null) {
  const d = u.clone(); d.y -= 0.5 * G * dt; const l = d.length() * dt; d.normalize();
  let best = ray(block, a, d, l, { trees }), out = best && { l: best.t, wall: best };
  for (const tk of tanks) {
    const h = tk.model3.plateAt(a, d);
    if (h && !h.mm && tk === off) { continue; }
    if (h && h.t <= l && (!out || h.t < out.l)) { out = { l: h.t, tank: tk, plate: h }; }
  }
  return out ? { ...out, d, p: a.clone().addScaledVector(d, out.l) } : null;
}
export { G };
