/*
 * SPOTTING: who looks at what
 * ===========================
 * Sixty times a second, for each enemy tank: what every one of yours that is worked out here (you, and the bots of your side) makes of it, by the
 * rules in spotting.js. Alone, V is kept here; in a battle between players what was seen goes to the server, which keeps V for the whole side and
 * says what it is (live.js). Then each picture: what is drawn of it (ghosts.js for a tank that is only half seen), and which has a line round it.
 *
 * And the other way round, by the same rules: what each crew makes of the tanks it is up against (watch). That is its own alone, nobody tells it: a
 * tank is only fired at by a crew that has itself seen it for what it is (V3); outside the 5v5 also by one it has just hit. A bot that is hit only looks
 * where that came from, a little zoomed in (bots.js, HIT).
 *
 * Left on each tank: `v`; `lvl`, 0 to 4; `visible`, seen for what it is (V3 and up); `hpSeen`, the share of its health your side last saw; `seenT`, `seenAt`.
 */
import { Vector3 } from './vendor/three.js';
import { M, ray } from './block.js';
import { SPOT, Track, best, level, areaOf, observability, revealed, spotFar, closeness, attention } from './spotting.js';
import { Ghosts } from './ghosts.js';
import { angleDelta } from './base/core/rng.js';

const DEG = 180 / Math.PI, LINE = { foe: '#e2521f', friend: '#2f93a3', px: 2.4 };
/** s between two looks past the walls and trees at one tank: yours, and a bot's. In between only the angles and distances change. */
const EVERY = { you: 0.12, crew: 0.3 };
/** The line of fire to the tank you point at: s between two looks along it, and s without one before the line round the tank goes, so that it doesn't flicker at a corner. */
const FIRE = { every: 0.1, hold: 0.25 };
/** Where a shell might find it: [part, share of its length ahead or behind, height in m (for the turret, over its ring), share of its half width]. */
const SPOTS = [['turret', 0, 0.4, 0], ['body', 0, 1.2, 0], ['body', 0.8, 1.1, 0], ['body', -0.8, 1.1, 0], ['body', 0.75, 0.8, 0.8], ['body', 0.75, 0.8, -0.8], ['body', -0.75, 0.8, 0.8], ['body', -0.75, 0.8, -0.8], ['turret', 0, 0.75, 0], ['body', 0, 1.3, 0.85], ['body', 0, 1.3, -0.85]];
/** What of a tank has to be in the clear: turret, roof, both ends, both sides. */
const PARTS = [['turret', [0, 0.5, 0]], ['turret', [0, 0.9, 0]], ['body', [3, 1.3, 0]], ['body', [-3, 1.3, 0]], ['body', [0, 1.4, 1.4]], ['body', [0, 1.4, -1.4]]];

export class Spotted {
  constructor(game) {
    this.g = game; this.ghosts = new Ghosts(game); this.notes = []; this.calm = 0; this.swing = 0; this.over = null; this.at = null;
    addEventListener('mousemove', (e) => { this.at = [e.clientX, e.clientY]; });
  }

  /** As if it had never been seen: it is another tank now. */
  forget(f) { f.track = new Track(); f.v = f.vTo = 0; f.lvl = 0; f.visible = false; f.hpSeen = null; f.eyes = new Map(); f.seenT = -99; if (f.spied) { f.spied.clear(); } }
  _known(f) { if (!f.track) { this.forget(f); } return f; }

  /** A gun has gone off. */
  fired(tk) { tk.firedAt = this.g.time; if (tk.track) { tk.track.shot(); } }

  /* ---------------------------------------------------------------- a tick */

  /** What the crew `by` makes of those it is up against: a V for each, in `by.spied`. A crew outside the 5v5 has a limit of its own besides (`ai.sight`). */
  watch(by, dt) {
    const { g } = this, all = by.spied ||= new Map();
    for (const t of by.rivals || [g.me]) {
      if (t.dead) { all.delete(t); continue; } let k = all.get(t); if (!k) { all.set(t, k = new Track()); }
      if (t.firedAt !== k.shotAt) { k.shotAt = t.firedAt; if (g.time - t.firedAt < 0.1) { k.shot(); } }
      const q = !by.rivals && Math.hypot(t.x - by.x, t.y - by.y) > by.ai.sight ? undefined : this._look(by, t); k.line = !!(q && q.line); k.step(dt, q);
    }
  }

  step(dt) {
    const { g } = this, { me, battle, time } = g, net = battle && battle.net, own = this._eye(), crews = g.allies.filter((a) => !a.dead && !a.remote), said = [];
    this.notes = this.notes.filter((q) => time - q.t < SPOT.look.alert.for);
    for (const t of g.tanks) { t.restT = Math.abs(t.speed) < 3 ? (t.restT || 0) + dt : 0; }
    for (const f of g.foes) {
      this._known(f); if (f.dead) { continue; }
      const heard = !me.dead && Math.abs(f.speed) > 8 && Math.hypot(f.x - me.x, f.y - me.y) / M < SPOT.look.alert.hears; if (heard) { this._note(f); }
      const looks = crews.map((a) => this._look(a, f)); if (own) { looks.push(this._look(me, f, own)); }
      const q = best(looks);
      if (net) { f.v += (f.vTo - f.v) * (1 - Math.exp(-14 * dt)); if (q.line || q.reveal) { said.push([f, q]); } } else { f.v = f.track.step(dt, q); }
      f.lvl = level(net ? f.vTo : f.v); f.visible = f.lvl >= 3;
      if (f.lvl) { this._note(f); } if (f.visible) { f.seenT = time; f.seenAt = { x: f.x, y: f.y }; } if (f.lvl === 4) { f.hpSeen = f.hp / f.maxHp; }
    }
    if (net) { battle.seen(said); }
  }

  /** Something was noticed there: for a while you look harder about that place. */
  _note(f) { let q = this.notes.find((o) => o.f === f); if (!q) { this.notes.push(q = { f }); } q.x = f.x; q.y = f.y; q.t = this.g.time; }

  /** Your own eye, or null while you are out of it. */
  _eye() { const { g } = this; return g.me.dead || !g.dir ? null : { p: g.cam.position, d: g.dir, zoom: g.inScope ? g.power : 1, kmh: g.me.speed * 0.45 }; }

  /** What `by` makes of `f`: see Track.step. `own`: it is you who looks, through that eye. */
  _look(by, f, own) {
    const { g } = this, none = { rate: 0, sees: false, reveal: false, line: false }, m = f.model3, spec = by.spec, mid = m.root.position, eye = own ? own.p : null, x = mid.x - (eye ? eye.x : by.x / M), z = mid.z - (eye ? eye.z : by.y / M), d = Math.hypot(x, z, eye ? mid.y + 1.3 - eye.y : 0), fresh = g.time - (f.firedAt ?? -99);
    // too far for anything but a flash: no need to look past the houses
    if (d > g.reachM || (d > SPOT.far.most && fresh > SPOT.flash.for)) { return none; }
    const eyes = f.eyes ||= new Map(); let q = eyes.get(by); if (!q) { eyes.set(by, q = { due: g.time + Math.random() * 0.1, share: 0, veil: 0, area: 0 }); this._past(q, by, f, eye); }
    if (g.time >= q.due || (f.firedAt > q.at)) { q.due = g.time + (own ? EVERY.you : EVERY.crew); this._past(q, by, f, eye); }
    if (!q.share) { return none; }
    const b = observability({ camo: f.spec.camo || 0, area: q.area * q.share, run: Math.abs(f.speed) / f.maxSpeed, still: f.restT, shot: fresh, veil: q.veil });
    if (!own) {
      const h = by.hitBy, turn = h ? Math.abs(angleDelta(by.turret, Math.atan2(f.y - by.y, f.x - by.x))) * DEG : 180, there = turn < SPOT.look.edge, zoom = there ? SPOT.look.hit.zoom : 1;
      const c = closeness(d, spotFar(spec.view, zoom, b)); return { rate: c * (there ? Math.max(SPOT.look.crew, attention({ off: turn, zoom, calm: h.on, alert: true, kmh: by.speed * 0.45 })) : SPOT.look.crew), sees: c > 0, reveal: d < revealed(b), line: true };
    }
    // through the sight only what is in the picture is brought closer; the rest is what the corner of an eye makes of it
    const at = new Vector3(mid.x, mid.y + 1.3, mid.z), s = at.clone().project(g.cam), inside = s.z < 1 && s.z > -1 && Math.abs(s.x) < 1.04 && Math.abs(s.y) < 1.04, zoom = inside ? own.zoom : 1;
    const c = closeness(d, spotFar(spec.view, zoom, b)), off = !inside && own.zoom > 1 ? 180 : Math.acos(Math.min(1, Math.max(-1, at.sub(own.p).normalize().dot(own.d)))) * DEG;
    const alert = this.notes.some((n) => Math.hypot(n.x - f.x, n.y - f.y) / M < SPOT.look.alert.near);
    return { rate: c * attention({ off, zoom, calm: this.calm, swing: this.swing, alert, kmh: own.kmh }), sees: c > 0, reveal: inside && d < revealed(b), line: true };
  }

  /** The walls, hills and trees between: what share of `f` is in the clear, from which side it is seen, and how many leaves are in front. */
  _past(q, by, f, eye) {
    const { block } = this.g, m = f.model3, bm = by.model3, from = eye || bm.point('turret', [0, bm.d.roof - bm.d.ring[1] + 0.2, 0]), parts = eye ? PARTS : [PARTS[0], PARTS[2], PARTS[3], PARTS[4]]; let n = 0; q.at = this.g.time;
    for (const [p, at] of parts) { const v = m.point(p, at).sub(from), l = v.length(); if (!ray(block, from, v.normalize(), l)) { n++; } }
    q.share = n / parts.length; if (!n) { return; }
    const v = m.point('body', [0, 1.3, 0]).sub(from), l = v.length(); v.normalize(); q.veil = Math.min(1, block.trees.veil(from, v, l) / SPOT.tank.veil.trees);
    const { f: ahead, b: behind, hw } = m.d.foot, e = m.body.matrixWorld.elements; q.area = areaOf([ahead + behind, hw * 2, m.d.roof], [0, 4, 8].map((i) => v.x * e[i] + v.y * e[i + 1] + v.z * e[i + 2]));
  }

  /* ---------------------------------------------------------------- a picture */

  /** How steadily you look: by where the picture points, from one to the next. */
  _gaze(dt) {
    const { g } = this, was = this.wasDir; this.wasDir = g.dir.clone(); if (!was || dt <= 0) { return; }
    const turn = (Math.acos(Math.min(1, was.dot(g.dir))) * DEG) / dt; this.swing += (turn - this.swing) * (1 - Math.exp(-dt / 0.12));
    this.calm = this.swing < SPOT.look.steady.under ? this.calm + dt : 0;
  }

  /** The tank under the crosshair; with the mouse set free, the one under the pointer. Failing one in the clear, one behind whatever is there, if it is `known`. Only with a line of fire to it. */
  _pointed() {
    const { g } = this, free = g.controls.loose && this.at; if (!free && !g.dirNow) { return g.over; }
    const o = free ? g.cam.position : g._from(), d = free ? new Vector3((this.at[0] / innerWidth) * 2 - 1, 1 - (this.at[1] / innerHeight) * 2, 0.5).unproject(g.cam).sub(o).normalize() : g.dirNow;
    let hit = g.over; if (free) { const wall = ray(g.block, o, d, g.reachM); hit = this._first(o, d, wall ? wall.t : g.reachM, (f) => this.shows(f)); }
    const f = hit && !hit.dead ? hit : this._first(o, d, g.reachM, (q) => this.known(q)); return f && this._open(f, o, d) ? f : null;
  }

  /**
   * Is there a line of fire from your gun to any part of `f`? The owner's rule for the line round it (January 2027): what a shell goes through doesn't matter (trees,
   * vines), what stops one does (houses, walls, hills, other tanks and wrecks). Which is which is what the shells themselves go by (leg in crews.js). Where the gun points, how far
   * it lifts and how a shell drops don't come into it. `o`, `d`: the line you point along.
   */
  _open(f, o, d) {
    const now = performance.now() / 1000; let q = this.fire; if (!q || q.f !== f) { q = this.fire = { f, due: 0, ok: -9, last: null }; }
    if (now >= q.due) {
      q.due = now + FIRE.every; const at = f.model3.plateAt(o, d), { f: ahead, b: behind, hw } = f.model3.d.foot, place = ([part, x, y, z]) => f.model3.point(part, part === 'body' ? [x > 0 ? x * ahead : x * behind, y, z * hw] : [x, y, z]);
      // the spot you point at, the one that was in the clear last time, and then the rest
      const ok = (at && this._reaches(f, new Vector3(o.x, o.y, o.z).addScaledVector(d, at.t + 0.1))) || (q.last && this._reaches(f, place(q.last))) || (q.last = SPOTS.find((s) => s !== q.last && this._reaches(f, place(s))) || null);
      if (ok) { q.ok = now; }
    }
    return now - q.ok <= FIRE.hold;
  }

  /** Would a shell from your gun, flying straight at `p`, get to `f`? */
  _reaches(f, p) {
    const { g } = this, from = g.seat.model3.point('gun', [0, 0, 0]), d = p.sub(from).normalize(), h = f.model3.plateAt(from, d); if (!h || ray(g.block, from, d, h.t)) { return false; }
    // one in the way that your side hasn't noticed isn't given away by it
    const t = this._first(from, d, h.t - 0.01, (q) => q !== f && this.shows(q)); if (t) { return false; }
    return !!g.battle || !g.garage.list.some((q) => { const k = q.near && q.model3.plateAt(from, d); return k && k.t < h.t; });
  }

  /** The nearest tank on that line that `may` be found, no farther than `t` m. */
  _first(o, d, t, may) {
    const { g } = this, at = new Vector3(); let hit = null;
    for (const f of g.crews) {
      if (!f.near || f === g.seat || !may(f)) { continue; } const p = f.model3.root.position, u = at.set(p.x - o.x, p.y + 1.4 - o.y, p.z - o.z).dot(d); if (u < -6 || u > t + 6 || at.addScaledVector(d, -u).length() > 7) { continue; }
      const h = f.model3.plateAt(o, d); if (h && h.t < t) { t = h.t; hit = f; }
    }
    return hit;
  }

  /** Does your side know where it is, walls or no walls? Its tag hangs over it then, so the line round it gives nothing away. One only half seen (V2) must be in the clear. */
  known(f) { return !f.dead && (f.ally || f.visible); }

  /** Is there anything of it to see? */
  shows(f) { return f.dead || f.ally || (f.lvl || 0) > 0; }

  paint(dt) {
    const { g } = this; this._gaze(dt); const hot = this._pointed();
    for (const a of g.allies) { a.model3.root.visible = a.near; if (!a.dead) { this._ring(a, a === hot, LINE.friend); } else { this._wreck(a); } }
    for (const f of g.foes) {
      this._known(f); f.model3.root.visible = f.near && (f.dead || f.v >= SPOT.levels[2]);
      if (f.dead) { this._wreck(f); } else { this._ring(f, f === hot && f.visible, LINE.foe); }
    }
    this.ghosts.paint(g.foes.filter((f) => f.near && !f.dead), hot, dt);
  }

  /** A line round it only while it is pointed at, and then through whatever is in front of it. */
  _ring(f, on, color) { if (on || f.model3.through) { f.model3.outline(color, LINE.px, on); } f.model3.ring(on); }
  _wreck(f) { f.model3.outline('#262a1d', 1.3); f.model3.ring(!f.far3); }
}
