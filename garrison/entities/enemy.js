import { TILE } from '../world/world.js';
import { ENEMIES } from '../content/site.js';
import { ENEMY_TANKS } from '../content/tanks.js';
import { Tank } from './tank.js';
import { clamp, angleDelta, TAU } from '../core/rng.js';

const SIGHT = 540;          // px an enemy can spot you from (with a clear line)
const FORGET = 2.2;         // s an enemy keeps tracking after losing sight
const RESPAWN = 28;         // s before a destroyed enemy comes back

/**
 * AI tanks from content/site.js ENEMIES.
 *   patrol: drives its route on a loop; the turret tracks and fires on its own.
 *   guard:  sits at its post, turret sweeping, and turns to fire when you show up.
 * Neither chases you out of its area, and none will fire into the hub (safe zone).
 */
export class Enemy extends Tank {
  constructor(world, def) {
    super(world);
    this.def = def;
    this.team = 'enemy';
    this.id = def.id;
    this.mode = def.mode;
    this.route = (def.route || [def.at]).map(([tx, ty]) => ({ x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE }));
    this.home = { ...this.route[0], angle: def.facing ?? 0 };
    const id = ENEMY_TANKS[def.model] ? def.model : 'panther';
    this.applySpec(id, ENEMY_TANKS[id]);
    this.shellSpeed = this.spec.shell || 540;   // slower than yours, so they can be dodged
    this.reset();
  }

  reset() {
    this.x = this.home.x; this.y = this.home.y;
    this.angle = this.home.angle; this.turret = this.home.angle;
    this.speed = 0;
    this.hp = this.maxHp;
    this.dead = false; this.respawnT = 0;
    this.wp = this.route.length > 1 ? 1 : 0;
    this.stuck = 0;
    this.alert = 0;            // > 0 while it knows where you are
    this.reload = 1 + Math.random();
    this.hitFlash = 0;
    this.sweep = Math.random() * TAU;
  }

  /** Returns a shell {x, y, angle, speed} when it fires this frame. */
  think(dt, ctx) {
    const { player, world } = ctx;
    if (this.dead) {
      this.respawnT -= dt;
      // only come back while you are not looking at the spot
      if (this.respawnT <= 0 && Math.hypot(player.x - this.home.x, player.y - this.home.y) > 700) { this.reset(); }
      return null;
    }
    if (this.hitFlash > 0) { this.hitFlash -= dt; }

    // --- can it see you?
    const dx = player.x - this.x, dy = player.y - this.y;
    const dist = Math.hypot(dx, dy);
    const playerRoom = world.roomAtPx(player.x, player.y);
    const safe = !!(playerRoom && playerRoom.hub) || player.dead;
    const sees = !safe && dist < SIGHT && clearLine(world, this.x, this.y, player.x, player.y);
    if (sees) { this.alert = FORGET; } else if (this.alert > 0) { this.alert -= dt; }
    if (safe) { this.alert = 0; }

    // --- hull: drive the route (patrol) or hold the post (guard)
    let turn = 0, throttle = 0;
    if (this.mode === 'patrol' && this.route.length > 1) {
      const wp = this.route[this.wp];
      const wd = Math.hypot(wp.x - this.x, wp.y - this.y);
      if (wd < 18) { this.wp = (this.wp + 1) % this.route.length; this.stuck = 0; }
      const want = Math.atan2(wp.y - this.y, wp.x - this.x);
      const d = angleDelta(this.angle, want);
      turn = clamp(d * 3, -1, 1);
      // slow down while it has you in its sights; stop to turn sharp corners
      throttle = Math.abs(d) < 0.6 ? (this.alert > 0 ? 0.45 : 1) : 0;
    } else if (this.alert > 0 && sees) {
      // guards swing the hull round to face you
      turn = clamp(angleDelta(this.angle, Math.atan2(dy, dx)) * 2, -0.6, 0.6);
    } else {
      // drift back to the post if pushed off it
      const hd = Math.hypot(this.home.x - this.x, this.home.y - this.y);
      if (hd > 10) {
        const want = Math.atan2(this.home.y - this.y, this.home.x - this.x);
        const d = angleDelta(this.angle, want);
        turn = clamp(d * 3, -1, 1);
        throttle = Math.abs(d) < 0.5 ? 0.6 : 0;
      }
    }

    const target = throttle * this.maxSpeed;
    this.speed += clamp(target - this.speed, -400 * dt, 300 * dt);
    const before = this.angle;
    this.angle = (this.angle + turn * 2.0 * dt + TAU * 2) % TAU;
    const hit = this._move(Math.cos(this.angle) * this.speed * dt, Math.sin(this.angle) * this.speed * dt);
    if (this.mode === 'patrol' && throttle > 0 && (hit || Math.abs(this.speed) < 8)) {
      this.stuck += dt;
      if (this.stuck > 1.6) { this.wp = (this.wp + 1) % this.route.length; this.stuck = 0; }
    }
    const spin = dt > 0 ? angleDelta(before, this.angle) / dt : 0;
    this.treadL += ((this.speed + spin * 30) * dt) / 6;
    this.treadR += ((this.speed - spin * 30) * dt) / 6;
    this.throttle = throttle;

    // --- turret: track you (with a little lead) or sweep
    let aim;
    if (this.alert > 0 && !safe) {
      const lead = (dist / this.shellSpeed) * 0.55;
      aim = Math.atan2(player.y + player.vy * lead - this.y, player.x + player.vx * lead - this.x);
    } else if (this.mode === 'guard') {
      this.sweep += dt * 0.5;
      aim = this.angle + Math.sin(this.sweep) * 0.9;
    } else {
      aim = this.angle;
    }
    const td = angleDelta(this.turret, aim);
    const step = (this.alert > 0 ? 2.6 : 1.2) * dt;
    this.turret = (this.turret + clamp(td, -step, step) + TAU * 2) % TAU;

    if (this.reload > 0) { this.reload -= dt; }
    this.recoil *= Math.pow(0.0006, dt);

    if (sees && this.reload <= 0 && Math.abs(td) < 0.09) {
      this.reload = this.reloadTime + Math.random() * 0.8;
      this.recoil = 1;
      const spread = (Math.random() - 0.5) * 0.09;
      const a = this.turret + spread;
      return { x: this.x + Math.cos(a) * this.muzzle, y: this.y + Math.sin(a) * this.muzzle, angle: a, speed: this.shellSpeed, damage: this.damage };
    }
    return null;
  }

  hurt(n = 1) {
    this.hp -= n;
    this.hitFlash = 0.1;
    this.alert = FORGET * 2;      // shooting it gives your position away
    if (this.hp <= 0) {
      this.dead = true;
      this.respawnT = RESPAWN;
      return true;
    }
    return false;
  }
}

/** Is there a straight, wall-free line between two points? */
export function clearLine(world, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.ceil(d / 12);
  for (let i = 1; i < n; i++) {
    if (world.isWallPx(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n)) { return false; }
  }
  return true;
}

export function buildEnemies(world) {
  return (ENEMIES || []).map((def) => new Enemy(world, def));
}
