const SPEED = 880;
const LIFE = 2.2;

/**
 * Shells. Each belongs to a team: yours ('player') hit targets and enemy
 * tanks; theirs ('enemy') only hit you, so an enemy can never open a door.
 */
export class Bullets {
  constructor(world) { this.world = world; this.list = []; }

  spawn(x, y, angle, { team = 'player', speed = SPEED } = {}) {
    this.list.push({
      x, y, px: x, py: y,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      angle, life: LIFE, trail: 0, team,
    });
  }

  /** tanks: [{x, y, r, team, dead}] · onWall(x,y) / onTank(tank,b) / onTarget(target,b) / onTrail(b) */
  update(dt, { tanks = [], onWall, onTank, onTarget, onTrail }) {
    const w = this.world;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      b.life -= dt;
      if (b.life <= 0) { this.list.splice(i, 1); continue; }
      b.px = b.x; b.py = b.y;
      // sub-step so fast shells cannot tunnel through a 40px wall
      const steps = 3;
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
          if (removed) { break; }
        }

        for (const tk of tanks) {
          if (tk.dead || tk.team === b.team) { continue; }
          if (Math.hypot(b.x - tk.x, b.y - tk.y) < tk.r + 4) { onTank && onTank(tk, b); done(); break; }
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
