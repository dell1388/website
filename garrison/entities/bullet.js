import { insideConvex } from '../world/geom.js';
import { PAD } from './armor.js';

const SPEED = 1800;
const LIFE = 1.3;

/**
 * Shells. Each belongs to a team: yours ('player') hit targets and enemy
 * tanks; theirs ('enemy') only hit you, so an enemy can never open a door.
 */
export class Bullets {
  constructor(world) { this.world = world; this.list = []; }

  spawn(x, y, angle, { team = 'player', speed = SPEED, damage = 1, pen = 100, hesh = false, from = '' } = {}) {
    this.list.push({
      x, y, px: x, py: y,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      angle, life: LIFE, trail: 0, team, damage, pen, hesh, from,
    });
  }

  /**
   * Howitzer shell: flies over everything and bursts at (x1, y1).
   * `h` is its height above the ground (for drawing), 0 at both ends.
   */
  spawnArc(x0, y0, x1, y1, { team = 'player', flight = 1, splash = 70, damage = 1, pen = 60 } = {}) {
    this.list.push({
      arc: true, x: x0, y: y0, x0, y0, x1, y1, k: 0, h: 0, flight, splash, damage, pen, team,
      angle: Math.atan2(y1 - y0, x1 - x0), trail: 0,
    });
  }

  /** onTank returns the strike (entities/armor.js), so a ricochet can fly on. Others: onWall(x,y) / onTank(tank,b) / onTarget(target,b) / onParked(p, b) / onTrail(b) */
  update(dt, { tanks = [], parked = [], onWall, onTank, onTarget, onTrail, onSplash, onParked, onLand }) {
    const w = this.world;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      if (b.arc) {
        b.k = Math.min(1, b.k + dt / b.flight);
        b.x = b.x0 + (b.x1 - b.x0) * b.k;
        b.y = b.y0 + (b.y1 - b.y0) * b.k;
        b.h = Math.sin(Math.PI * b.k) * Math.min(160, 40 + Math.hypot(b.x1 - b.x0, b.y1 - b.y0) * 0.3);
        if (b.k >= 1) { this.list.splice(i, 1); onSplash && onSplash(b); continue; }
        b.trail -= dt;
        if (b.trail <= 0) { b.trail = 0.03; onTrail && onTrail(b); }
        continue;
      }
      if (b.tumble) {
        // thrown up off a sloped nose: end over end above everything, then down behind
        b.k = Math.min(1, b.k + dt / b.flight);
        b.x += b.vx * dt; b.y += b.vy * dt;
        b.h = 4 * b.k * (1 - b.k) * 105;
        b.angle += b.spin * dt;
        if (b.k >= 1) { this.list.splice(i, 1); onLand && onLand(b); }
        continue;
      }
      b.life -= dt;
      if (b.life <= 0) { this.list.splice(i, 1); continue; }
      b.px = b.x; b.py = b.y;
      // sub-step so fast shells cannot tunnel through a thin ruined wall
      const steps = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 6));
      let removed = false, bounced = false;
      const done = () => { this.list.splice(i, 1); removed = true; };
      for (let s = 0; s < steps && !removed; s++) {
        b.x += (b.vx * dt) / steps;
        b.y += (b.vy * dt) / steps;

        if (b.team === 'player' && !b.spent) {
          for (const t of w.targets) {
            if (t.state === 'done' || t.dead) { continue; }
            if (Math.hypot(b.x - t.x, b.y - t.y) < t.r) { onTarget && onTarget(t, b); done(); break; }
          }
          for (const p of removed ? [] : parked) {
            if (insideConvex(p.poly, b.x, b.y)) { onParked && onParked(p, b); done(); break; }
          }
          if (removed) { break; }
        }

        for (const tk of tanks) {
          if (tk.dead || tk.team === b.team || tk === b.off) { continue; }
          if (!tk.meets(b.x, b.y, PAD)) { continue; }
          const hit = onTank && onTank(tk, b);
          if (hit && hit.result === 'ricochet') { skip(b, tk, hit); bounced = true; } else { done(); }
          break;
        }
        if (removed || bounced) { break; }

        if (w.isWallPx(b.x, b.y)) { onWall && onWall(b.x, b.y, b); done(); break; }
      }
      if (!removed) {
        b.trail -= dt;
        if (b.trail <= 0) { b.trail = 0.02; onTrail && onTrail(b); }
      }
    }
  }
}

/**
 * A shell the plate turned away. Off a turned side it glances on, mirrored, slower and
 * weaker, and harmless to signs and parked tanks. Off a nose that leans back it goes up
 * and over instead, slowly, and can't hit anything on the way (it lands spent).
 */
function skip(b, tank, hit) {
  b.x = hit.x + hit.nx * 4; b.y = hit.y + hit.ny * 4;
  if (hit.over) {
    const v = Math.hypot(b.vx, b.vy) || 1;
    Object.assign(b, { tumble: true, k: 0, h: 0, flight: 1.5, vx: (b.vx / v) * 165, vy: (b.vy / v) * 165, spin: Math.random() < 0.5 ? -7 : 7 });
    return;
  }
  const dot = b.vx * hit.nx + b.vy * hit.ny;
  b.vx = (b.vx - 2 * dot * hit.nx) * 0.6; b.vy = (b.vy - 2 * dot * hit.ny) * 0.6;
  b.angle = Math.atan2(b.vy, b.vx);
  b.off = tank; b.spent = true;
  b.pen *= 0.75; b.life = Math.min(b.life, 0.35);
}

export { SPEED as BULLET_SPEED };
