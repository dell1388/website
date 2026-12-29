import { insideConvex } from '../world/geom.js';
import { PAD } from './armor.js';

const SPEED = 1800;
const LIFE = 1.3;
export const TRAIL = 0.5;            // s a shell's trail hangs in the air

/**
 * Shells. Each belongs to a team: yours ('player') hit enemy tanks and the ones parked
 * in the Motor Pool; theirs ('enemy') only hit you.
 *
 * Each draws a trail: the corners of its path and when it passed them, so the trail is one
 * unbroken streak however fast the shell goes (render/sprites.js drawTrail). It outlives the
 * shell by TRAIL seconds.
 */
export class Bullets {
  constructor(world) { this.world = world; this.list = []; this.trails = []; this.t = 0; }

  spawn(x, y, angle, { team = 'player', speed = SPEED, damage = 1, pen = 100, hesh = false, gun = 88, from = '', life = LIFE } = {}) {
    const tr = { team, gun, pts: [{ x, y, t: this.t }], head: { x, y, t: this.t } };
    this.trails.push(tr);
    this.list.push({
      x, y, x0: x, y0: y, tr, cover: null,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      angle, life, team, damage, pen, hesh, from, gun,
    });
  }

  /** onTank returns the strike (entities/armor.js), so a ricochet can fly on. Others: onWall(x, y) / onParked(p, b) / onLand(b) */
  update(dt, { tanks = [], parked = [], onWall, onTank, onParked, onLand }) {
    const w = this.world;
    this.t += dt;
    this.trails = this.trails.filter((q) => this.t - q.head.t < TRAIL);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      if (b.tumble) {
        // thrown up off a sloped nose: end over end above everything, then down behind
        b.k = Math.min(1, b.k + dt / b.flight);
        b.x += b.vx * dt; b.y += b.vy * dt;
        b.h = 4 * b.k * (1 - b.k) * 105;
        b.spin *= 1 - 0.35 * dt;
        b.angle += b.spin * dt;
        b.tr.pts.push(b.tr.head); b.tr.head = { x: b.x, y: b.y - b.h * 0.6, t: this.t };
        if (b.k >= 1) { this.list.splice(i, 1); onLand && onLand(b); }
        continue;
      }
      b.life -= dt;
      if (b.life <= 0) { this.list.splice(i, 1); continue; }
      if (b.spin) { b.twirl = (b.twirl || 0) + b.spin * dt; }          // off a plate: it flies on, whirling end over end
      // sub-step so fast shells cannot tunnel through a thin ruined wall
      const steps = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / 6));
      let removed = false, bounced = false;
      const done = () => { this.list.splice(i, 1); removed = true; };
      for (let s = 0; s < steps && !removed; s++) {
        b.x += (b.vx * dt) / steps;
        b.y += (b.vy * dt) / steps;

        if (b.team === 'player' && !b.spent) {
          for (const p of parked) {
            if (insideConvex(p.poly, b.x, b.y)) { onParked && onParked(p, b); done(); break; }
          }
          if (removed) { break; }
        }

        for (const tk of tanks) {
          if (tk.dead || tk.team === b.team || tk === b.off || tk === b.above) { continue; }
          if (!tk.meets(b.x, b.y, PAD)) { continue; }
          const hit = onTank && onTank(tk, b);
          if (!hit || hit.result === 'over') { b.above = tk; continue; }       // clean over it, and on
          if (hit.result === 'ricochet') { b.tr.pts.push({ x: hit.x, y: hit.y, t: this.t }); skip(b, tk, hit); bounced = true; } else { done(); }
          break;
        }
        if (removed || bounced) { break; }

        if (w.isWallPx(b.x, b.y)) { onWall && onWall(b.x, b.y, b); done(); break; }
        if (w.isCoverPx(b.x, b.y)) { b.cover = { x: b.x, y: b.y }; }
      }
      b.tr.head = { x: b.x, y: b.y, t: this.t };
    }
  }
}

/**
 * A shell the plate turned away. Off a turned side it glances on, mirrored, slower and
 * weaker, and harmless to parked tanks. Off a nose that leans back it goes up
 * and over instead, slowly, and can't hit anything on the way (it lands spent). Either way
 * it leaves the plate spinning six to nine times a second.
 */
function skip(b, tank, hit) {
  b.spin = (Math.random() < 0.5 ? -1 : 1) * (38 + Math.random() * 18);
  b.x = hit.x + hit.nx * 4; b.y = hit.y + hit.ny * 4;
  if (hit.over) {
    const v = Math.hypot(b.vx, b.vy) || 1;
    Object.assign(b, { tumble: true, k: 0, h: 0, flight: 1.5, vx: (b.vx / v) * 165, vy: (b.vy / v) * 165 });
    return;
  }
  const dot = b.vx * hit.nx + b.vy * hit.ny;
  b.vx = (b.vx - 2 * dot * hit.nx) * 0.6; b.vy = (b.vy - 2 * dot * hit.ny) * 0.6;
  b.angle = Math.atan2(b.vy, b.vx);
  b.off = tank; b.spent = true;
  b.pen *= 0.75; b.life = Math.min(b.life, 0.35);
}

export { SPEED as BULLET_SPEED };
