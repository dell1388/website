import { TILE } from '../world/world.js';
import { clamp, angleDelta, TAU } from '../core/rng.js';
import { hullBox, turretBox } from '../render/models.js';
import { boxes, inBox } from './armor.js';

const HULL_R = 15;

export class Tank {
  constructor(world) {
    this.world = world;
    this.x = world.spawn.x;
    this.y = world.spawn.y;
    this.angle = world.spawn.angle;      // hull heading
    this.turret = world.spawn.angle;     // turret heading
    this.speed = 0;
    this.vx = 0; this.vy = 0;
    this.treadOffset = 0;   // kept for anything that just wants "is it rolling"
    this.treadL = 0;        // distance each track's surface has travelled
    this.treadR = 0;
    this.reload = 0;
    this.reloadTime = 0.85;
    this.recoil = 0;
    this.throttle = 0;
    this.turn = 0;
    this.boost = 0;
    this.r = HULL_R;
    this.box = { f: HULL_R, b: HULL_R, hw: HULL_R * 0.75 };   // hull footprint, see hullBox()
    this.maxSpeed = 235;
    this.bumped = 0;
    this.team = 'player';
    this.hp = 5;
    this.maxHp = 5;
    this.dead = false;
    this.calm = 0;         // s since you were last hit (armor regenerates after a while)
    this.shield = 0;       // s of invulnerability after a respawn
    this.turnMul = 1;
    this.turretBox = null; // turret footprint, see turretBox()
    this.exposedT = 0;     // s the rear is no shelter, after hitting someone
    this.pen = 0;          // mm of plate the gun goes through
    this.note = '';        // what your plate did to the last shell, shown for noteT s
    this.noteT = 0;
    this.damage = 1;
    this.muzzle = 34;
    this.spec = null;
  }

  /** Take on a vehicle's stats from content/tanks.js (full armor, fresh clip). */
  applySpec(id, spec) {
    this.model = id;
    this.spec = spec;
    this.maxSpeed = spec.speed;
    this.reloadTime = spec.reload;
    this.hp = this.maxHp = spec.hp;
    this.r = spec.r;
    this.box = hullBox(id) || { f: spec.r, b: spec.r, hw: spec.r * 0.75 };
    this.turnMul = spec.turn ?? 1;
    this.turretBox = spec.turret ? turretBox(id) : null;
    this.pen = spec.pen ?? 100;
    this.damage = spec.damage ?? 1;
    this.muzzle = spec.muzzle ?? 34;
    this.clipLeft = spec.clip ? spec.clip.size : 0;
    this.clipRefill = false;
    this.reload = 0;
    this.speed = 0;
    if (spec.fixedTurret) { this.turret = this.angle; }
  }

  get speed01() { return Math.min(1, Math.abs(this.speed) / this.maxSpeed); }

  update(dt, input, aimWorld) {
    const fwd = input.axis('KeyS', 'KeyW', -input.touch.dy);
    let turn = input.axis('KeyA', 'KeyD', input.touch.dx);
    // A turretless gun aims with the hull: with no drive keys held, swing it to the mouse.
    let laying = false;
    if (this.spec && this.spec.fixedTurret && aimWorld && fwd === 0 && turn === 0) {
      const d = angleDelta(this.angle, Math.atan2(aimWorld.y - this.y, aimWorld.x - this.x));
      if (Math.abs(d) > 0.004) { turn = clamp(d * 5, -1, 1); laying = true; }
    }
    const boosting = input.down('ShiftLeft') || input.down('ShiftRight');
    this.boost += ((boosting ? 1 : 0) - this.boost) * Math.min(1, dt * 6);
    this.throttle = fwd;
    this.turn = turn;

    const maxS = this.maxSpeed * (1 + this.boost * 0.42);
    const accel = 720 * (1 + this.boost * 0.3) * Math.max(0.6, this.maxSpeed / 235);
    if (fwd !== 0) {
      this.speed += fwd * accel * dt;
    } else {
      const drag = 900 * dt;
      this.speed = Math.abs(this.speed) <= drag ? 0 : this.speed - Math.sign(this.speed) * drag;
    }
    this.speed = clamp(this.speed, -maxS * 0.55, maxS);

    // Tanks pivot in place, but turn faster when rolling.
    const rate = (1.75 + Math.min(1, Math.abs(this.speed) / 170) * 0.9) * (1 - this.boost * 0.2) * this.turnMul;
    const before = this.angle;
    this.angle += turn * rate * dt * (this.speed < -5 && !laying ? -1 : 1);
    this.angle = (this.angle + TAU * 2) % TAU;
    this._unturnIfBlocked(before);

    const nx = Math.cos(this.angle) * this.speed;
    const ny = Math.sin(this.angle) * this.speed;
    this.vx = nx; this.vy = ny;
    this._move(nx * dt, ny * dt);

    // Each track moves at hull speed plus or minus its share of the turn
    // (left is local -y, right +y; a clockwise turn slows the right track).
    // The scale keeps the pattern slow enough that it never strobes backwards.
    const spin = dt > 0 ? angleDelta(before, this.angle) / dt : 0;
    const TRACK = 30;
    this.treadL += ((this.speed + spin * TRACK) * dt) / 6;
    this.treadR += ((this.speed - spin * TRACK) * dt) / 6;
    this.treadOffset += (Math.abs(this.speed) * dt) / 6 + Math.abs(spin) * dt * 5;

    // Turret aim (a turretless tank's gun simply follows the hull)
    if (this.spec && this.spec.fixedTurret) {
      this.turret = this.angle;
    } else if (aimWorld) {
      const want = Math.atan2(aimWorld.y - this.y, aimWorld.x - this.x);
      const d = angleDelta(this.turret, want);
      const step = (this.spec?.traverse ?? 6.2) * dt;
      this.turret += clamp(d, -step, step);
    } else {
      const t = (input.down('ArrowRight') || input.down('KeyE') ? 1 : 0) -
                (input.down('ArrowLeft') || input.down('KeyQ') ? 1 : 0);
      this.turret += t * 2.6 * dt;
    }
    this.turret = (this.turret + TAU * 2) % TAU;

    if (this.reload > 0) {
      this.reload = Math.max(0, this.reload - dt);
      if (this.reload === 0 && this.clipRefill) { this.clipLeft = this.spec.clip.size; this.clipRefill = false; }
    }
    this.recoil *= Math.pow(0.0006, dt);
    if (this.bumped > 0) { this.bumped -= dt; }
  }

  /** Axis-separated hull-vs-wall resolution. */
  _move(dx, dy) {
    const x0 = this.x, y0 = this.y;
    const hit = !this._step(dx, 0) | !this._step(0, dy);
    if (hit) {
      // Sliding along a wall keeps its pace; only a head-on stop bleeds speed.
      const want = Math.hypot(dx, dy) || 1;
      const along = ((this.x - x0) * dx + (this.y - y0) * dy) / (want * want);
      if (along < 0.35) { this.speed *= 0.3; }
      if (this.bumped <= 0) { this.bumped = 0.25; }
    }
    return hit;
  }

  /** One axis step; when blocked, try easing sideways along a slanted wall or round a corner. */
  _step(dx, dy) {
    if (!dx && !dy) { return true; }
    this.x += dx; this.y += dy;
    if (!this._collides()) { return true; }
    const d = Math.abs(dx + dy);
    for (const k of [0.25, -0.25, 0.6, -0.6, 1, -1]) {
      const sx = dy ? k * d : 0, sy = dx ? k * d : 0;
      this.x += sx; this.y += sy;
      if (!this._collides()) { return true; }
      this.x -= sx; this.y -= sy;
    }
    this.x -= dx; this.y -= dy;
    return false;
  }

  /** A pivot that would swing the hull into a wall eases the hull off it, or doesn't happen. */
  _unturnIfBlocked(before) {
    if (this.angle === before || !this._collides()) { return; }
    const x = this.x, y = this.y;
    for (const d of [1.5, 3.5]) {
      for (let k = 0; k < 8; k++) {
        this.x = x + Math.cos((k * Math.PI) / 4) * d; this.y = y + Math.sin((k * Math.PI) / 4) * d;
        if (!this._collides()) { return; }
      }
    }
    this.x = x; this.y = y;
    const want = this.angle;
    this.angle = before;
    if (this._collides()) { this.angle = want; }   // already wedged: let it turn free
  }

  /** The hull's four corners in world px. */
  corners() {
    const { f, b, hw } = this.box, c = Math.cos(this.angle), s = Math.sin(this.angle);
    return [[f, -hw], [f, hw], [-b, hw], [-b, -hw]].map(([lx, ly]) =>
      [this.x + lx * c - ly * s, this.y + lx * s + ly * c]);
  }

  /** The parts of the tank somebody might see, best to shoot at first: turret, middle, sides, corners. World px. */
  marks() {
    const { f, b, hw } = this.box, c = Math.cos(this.angle), s = Math.sin(this.angle), t = this.turretBox;
    const m = [[t ? t.px : 0, 0], [0, 0], [f, 0], [-b, 0], [0, hw], [0, -hw], [f, hw], [f, -hw], [-b, hw], [-b, -hw]];
    return m.map(([lx, ly], i) => { const k = i > 1 ? 0.86 : 1; return [this.x + (lx * c - ly * s) * k, this.y + (lx * s + ly * c) * k]; });
  }

  /** Oriented hull box against everything solid nearby (separating-axis test). */
  _collides() {
    const w = this.world, pts = this.corners();
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [px, py] of pts) {
      if (w.offMap(px, py)) { return true; }
      minX = Math.min(minX, px); maxX = Math.max(maxX, px);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    }
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    const { f, b, hw } = this.box;
    const touches = (o) => !(maxX <= o.x0 || minX >= o.x1 || maxY <= o.y0 || minY >= o.y1)
      && this._hitsPoly(o.poly, pts, c, s, f, b, hw);
    for (let ty = Math.floor(minY / TILE); ty <= Math.floor(maxY / TILE); ty++) {
      for (let tx = Math.floor(minX / TILE); tx <= Math.floor(maxX / TILE); tx++) {
        const list = w.near(tx, ty);
        if (list && list.some(touches)) { return true; }
      }
    }
    return this.team === 'player' && w.parked.some(touches);
  }

  /** Separating-axis test of the hull against a convex outline. */
  _hitsPoly(poly, pts, c, s, f, b, hw) {
    // hull axes
    let lo1 = Infinity, hi1 = -Infinity, lo2 = Infinity, hi2 = -Infinity;
    for (const [qx, qy] of poly) {
      const dx = qx - this.x, dy = qy - this.y;
      const u = dx * c + dy * s, v = -dx * s + dy * c;
      lo1 = Math.min(lo1, u); hi1 = Math.max(hi1, u);
      lo2 = Math.min(lo2, v); hi2 = Math.max(hi2, v);
    }
    if (hi1 <= -b || lo1 >= f || hi2 <= -hw || lo2 >= hw) { return false; }
    // outline edge normals: the hull is clear if it sits wholly outside any edge
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
      const ex = bx - ax, ey = by - ay;
      if (ex === 0 && ey === 0) { continue; }
      if (pts.every(([px, py]) => ex * (py - ay) - ey * (px - ax) <= 0)) { return false; }
    }
    return true;
  }

  /** Is a world point on the hull (with `pad` px of slack)? */
  contains(px, py, pad = 0) {
    const dx = px - this.x, dy = py - this.y, c = Math.cos(this.angle), s = Math.sin(this.angle);
    const u = dx * c + dy * s, v = -dx * s + dy * c;
    return u < this.box.f + pad && u > -this.box.b - pad && Math.abs(v) < this.box.hw + pad;
  }

  /** Distance from a world point to the nearest bit of hull (0 inside it). */
  distTo(px, py) {
    const dx = px - this.x, dy = py - this.y, c = Math.cos(this.angle), s = Math.sin(this.angle);
    const u = dx * c + dy * s, v = -dx * s + dy * c;
    const eu = Math.max(0, u - this.box.f, -this.box.b - u), ev = Math.max(0, Math.abs(v) - this.box.hw);
    return Math.hypot(eu, ev);
  }

  /** Is a world point on the hull or the turret? Shells use this; walls only meet the hull. */
  meets(px, py, pad = 0) { return boxes(this).some((q) => inBox(q, px, py, pad)); }

  canFire() { return this.reload <= 0; }

  /** Seconds the current reload takes in total (clip gap or full reload). */
  get reloadSpan() {
    return this.spec && this.spec.clip && !this.clipRefill ? this.spec.clip.gap : this.reloadTime;
  }

  /** Seconds left, to a tenth, rounded up so it never reads zero early: "4.3s". */
  get reloadLeft() { return (Math.ceil(this.reload * 10 - 1e-6) / 10).toFixed(1) + 's'; }

  fire() {
    const clip = this.spec && this.spec.clip;
    if (clip) {
      this.clipLeft--;
      if (this.clipLeft > 0) { this.reload = clip.gap; } else { this.reload = this.reloadTime; this.clipRefill = true; }
    } else {
      this.reload = this.reloadTime;
    }
    this.recoil = 1;
    const mx = this.x + Math.cos(this.turret) * this.muzzle;
    const my = this.y + Math.sin(this.turret) * this.muzzle;
    // recoil shove
    this.speed -= 28 * Math.cos(angleDelta(this.angle, this.turret));
    return { x: mx, y: my, angle: this.turret };
  }
}
