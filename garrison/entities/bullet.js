import { insideConvex } from '../world/geom.js';

const SPEED = 880;
const LIFE = 2.2;

/**
 * Shells. Each belongs to a team: yours ('player') hit targets and enemy
 * tanks; theirs ('enemy') only hit you, so an enemy can never open a door.
 */
export class Bullets {
  constructor(world) { this.world = world; this.list = []; }

  spawn(x, y, angle, { team = 'player', speed = SPEED, damage = 1 } = {}) {
    this.list.push({
      x, y, px: x, py: y,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      angle, life: LIFE, trail: 0, team, damage,
    });
  }

  /**
   * Howitzer shell: flies over everything and bursts at (x1, y1).
   * `h` is its height above the ground (for drawing), 0 at both ends.
   */
  spawnArc(x0, y0, x1, y1, { team = 'player', flight = 1, splash = 70, damage = 1 } = {}) {
    this.list.push({
      arc: true, x: x0, y: y0, x0, y0, x1, y1, k: 0, h: 0, flight, splash, damage, team,
      angle: Math.atan2(y1 - y0, x1 - x0), trail: 0,
    });
  }

  /** tanks: [{x, y, r, team, dead}] · onWall(x,y) / onTank(tank,b) / onTarget(target,b) / onParked(p, b) / onTrail(b) */
  update(dt, { tanks = [], parked = [], onWall, onTank, onTarget, onTrail, onSplash, onParked }) {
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
      b.life -= dt;
      if (b.life <= 0) { this.list.splice(i, 1); continue; }
      b.px = b.x; b.py = b.y;
      // sub-step so fast shells cannot tunnel through a thin ruined wall
      const steps = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 6));
      let removed = false;
      const done = () => { this.list.splice(i, 1); removed = true; };
      for (let s = 0; s < steps && !removed; s++) {
        b.x += (b.vx * dt) / steps;
        b.y += (b.vy * dt) / steps;

        if (b.team === 'player') {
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
          if (tk.dead || tk.team === b.team) { continue; }
          if (tk.contains(b.x, b.y, 4)) { onTank && onTank(tk, b); done(); break; }
        }
        if (removed) { break; }

        if (w.isWallPx(b.x, b.y)) { onWall && onWall(b.x, b.y, b); done(); break; }
      }
      if (!removed) {
        b.trail -= dt;
        if (b.trail <= 0) { b.trail = 0.02; onTrail && onTrail(b); }
      }
    }
  }
}

export { SPEED as BULLET_SPEED };
