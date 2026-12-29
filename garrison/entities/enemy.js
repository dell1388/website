import { TILE } from '../world/world.js';
import { buildNav } from '../world/nav.js';
import { ENEMIES, CHASE_LINE } from '../content/site.js';
import { ENEMY_TANKS } from '../content/tanks.js';
import { Tank } from './tank.js';
import { clamp, angleDelta, TAU } from '../core/rng.js';

const SIGHT = 560;          // px an enemy can spot you from (with a clear line); destroyers have their own
const RADIO = 820;          // px a spotting report reaches other crews
const FORGET = 3;           // s it keeps tracking after losing sight
const RESPAWN = 30;         // s before a destroyed enemy comes back
const REPLAN = 0.7;         // s between path refreshes
const PATCH = 4;            // s between repairs, an eighth of its health each, once things are quiet
const POST_SHOTS = 2;       // a tank destroyer's shots from one position before it moves
const POST_MIN = 420;       // px: closer than this is no place to snipe from

/**
 * AI tanks from content/site.js ENEMIES.
 *
 * Every crew runs the same loop: do its job (drive a route, or sit on a
 * guard post) until it sees you or hears about you on the radio, then
 *   engage  - hold its preferred range (spec.ai.range): close in, back off or
 *             slide sideways; lead its shots and never fire through a friend;
 *   hunt    - lost sight: drive to where you were last seen (pathfinding);
 *   search  - look round there for a bit, then go back to its job;
 *   retreat - badly hurt: break line of sight behind cover, then come back
 *             round for another go (crews patch up when it's quiet).
 * Guards keep to a leash round their post; hunters have none. Tank destroyers don't hunt:
 * they shoot from one of their positions and shift to the next (see _shift). Nobody drives
 * south of the chase line or fires into the rear, unless you have just hit somebody. Nor do
 * crews cross the river: Germans keep west of it, Soviets east.
 * A gun with no turret (spec.fixedTurret) is aimed by turning the hull.
 *
 * A crew sees you when it can see any part of your tank, a corner round a wall included, and
 * shoots at that part. No crew shoots perfectly straight: every shot goes off by a random
 * angle, small most of the time (spec.ai.spread).
 */
export class Enemy extends Tank {
  constructor(world, def) {
    super(world);
    this.def = def;
    this.team = 'enemy';
    this.id = def.id;
    this.mode = def.mode;
    this.posts = (def.posts || []).map(([tx, ty, a]) => ({ x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE, angle: a }));
    this.route = (def.route || [def.at || def.posts[0]]).map(([tx, ty]) => ({ x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE }));
    this.home = this.posts[0] || { ...this.route[0], angle: def.facing ?? 0 };
    const id = ENEMY_TANKS[def.model] ? def.model : 'panther';
    this.applySpec(id, ENEMY_TANKS[id]);
    this.ai = { sight: SIGHT, range: 300, retreat: 0.34, spread: 0.04, strafe: false, ...(this.spec.ai || {}), ...(def.ai || {}) };
    this.east = ENEMY_TANKS[id].nation === 'USSR';     // which side of the border it keeps to
    this.leash = def.leash ?? (this.mode === 'guard' ? 280 : this.mode === 'hunter' ? Infinity : 900);
    this.shellSpeed = this.spec.shell || 540;   // slower than yours, so they can be dodged
    this.reset();
  }

  reset() {
    if (this.posts.length) { this.home = this.posts[Math.floor(Math.random() * this.posts.length)]; }
    this.postShots = 0; this.postT = 16 + Math.random() * 18; this.shiftT = 0;
    this.x = this.home.x; this.y = this.home.y;
    this.angle = this.home.angle; this.turret = this.home.angle;
    this.speed = 0;
    this.hp = this.maxHp;
    this.dead = false; this.respawnT = 0; this.blockT = 0;
    this.wp = this.route.length > 1 ? 1 : 0;
    this.state = 'route';
    this.stateT = 0;           // time in the current state
    this.alert = 0;            // > 0 while it knows where you are
    this.lkp = null;           // last known position {x, y, vx, vy}
    this.seen = false;
    this.path = null; this.pathGoal = null; this.replanT = 0;
    this.stuckT = 0; this.reverseT = 0; this.reverseTurn = 1;
    this.cover = null;
    this.calmT = 0; this.patchT = 0;
    this.strafeT = 0; this.strafeSide = Math.random() < 0.5 ? -1 : 1;
    this.fixedTurn = 0;
    this.spotT = 0;
    this.hurtPing = false;
    this.reload = 1 + Math.random();
    this.hitFlash = 0; this.noteT = 0;
    this.sweep = Math.random() * TAU;
  }

  setState(s) { if (this.state !== s) { this.state = s; this.stateT = 0; this.path = null; } }

  /** A spotting report from another crew. */
  hear(lkp) {
    if (this.dead || this.seen || this.state === 'retreat' || !this._mySide(lkp)) { return; }
    this.lkp = { ...lkp };
    this.alert = Math.max(this.alert, FORGET);
    if (this.state !== 'engage') { this.setState(this.mode === 'sniper' ? 'route' : 'hunt'); }
  }

  _radio(allies) {
    for (const a of allies) {
      if (a === this || a.dead) { continue; }
      if (Math.hypot(a.x - this.x, a.y - this.y) < RADIO) { a.hear(this.lkp); }
    }
  }

  /** Returns a shell {x, y, angle, speed, damage} when it fires this frame. */
  think(dt, ctx) {
    const { player, world } = ctx;
    const allies = ctx.enemies || [];
    if (this.dead) {
      this.respawnT -= dt;
      // only come back while you are not looking at the spot
      if (this.respawnT <= 0) {
        this.reset();
        if (Math.hypot(player.x - this.x, player.y - this.y) < 700) { this.dead = true; }        // try again next frame, elsewhere if it can
      }
      return null;
    }
    if (this.hitFlash > 0) { this.hitFlash -= dt; }
    if (this.noteT > 0) { this.noteT -= dt; }
    this.stateT += dt;
    this.replanT -= dt;

    // --- what does it know?
    const dx = player.x - this.x, dy = player.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    const safe = player.dead || (player.y > world.safeY && !(player.exposedT > 0));   // shoot from the rear and it's fair game
    const mark = !safe && dist < this.ai.sight + 40 ? this._spot(world, player) : null, sees = !!mark;
    if (sees || (this.hurtPing && !safe)) {
      this.lkp = { x: player.x, y: player.y, vx: player.vx || 0, vy: player.vy || 0 };
      this.alert = FORGET;
      if (!this.seen || this.hurtPing) { this._radio(allies); }
    } else if (this.alert > 0) { this.alert -= dt; }
    this.hurtPing = false;
    this.seen = sees;
    this.spotT = sees ? this.spotT + dt : 0;      // it takes a moment to lay the gun on a fresh target
    if (safe) { this.alert = 0; this.lkp = null; }

    // --- patch up once it's been quiet a while
    this.calmT = this.alert > 0 ? 0 : this.calmT + dt;
    if (this.calmT > 5 && this.hp < this.maxHp) {
      this.patchT += dt;
      if (this.patchT > PATCH) { this.patchT = 0; this.hp = Math.min(this.maxHp, this.hp + Math.max(1, Math.round(this.maxHp / 8))); }
    } else { this.patchT = 0; }

    // --- decide
    const low = this.hp <= this.maxHp * this.ai.retreat;
    const s = this.state;
    if (this.mode === 'sniper') {
      this._snipe(dt, world, player, sees);
    } else if (safe) {
      if (s !== 'route' && s !== 'return') { this.setState('return'); }
      else if (s === 'return' && this._atJob()) { this.setState('route'); }
    } else if (sees && low && s !== 'retreat') {
      this._startRetreat(world, player);
    } else if (sees && s !== 'retreat') {
      this.setState('engage');
    } else if (s === 'engage') {
      this.setState(this.lkp ? 'hunt' : 'return');
    } else if (s === 'hunt' && (!this.lkp || this._leashed(this.lkp) || Math.hypot(this.lkp.x - this.x, Math.min(this.lkp.y, world.chaseY - 60) - this.y) < 70)) {
      this.setState('search');
    } else if (s === 'hunt' && this.stateT > 14) {
      this.setState('search');                        // can't get there: give up
    } else if (s === 'search' && this.stateT > 3.5) {
      this.setState('return');
    } else if (s === 'retreat' && this.stateT > (sees ? 6 : 4.5)) {
      this.setState(this.lkp ? 'hunt' : 'return');    // come back round for another go
    } else if (s === 'return' && this._atJob()) {
      this.setState('route');
    }

    // --- drive
    this._applyDrive(dt, this._drive(dt, world, player, dist));

    // --- aim and fire
    return this._gun(dt, world, player, dist, mark, safe, allies);
  }

  /**
   * The part of you it can see, best first: turret, middle, sides, corners. Prefers one the
   * gun can reach too (`clear`). Null if you are hidden altogether.
   */
  _spot(world, player) {
    let seen = null;
    for (const [x, y] of player.marks()) {
      const d = Math.hypot(x - this.x, y - this.y) || 1;
      if (d > this.ai.sight || !clearLine(world, this.x, this.y, x, y)) { continue; }
      const m = Math.min(this.muzzle, d * 0.8) / d;
      if (clearLine(world, this.x + (x - this.x) * m, this.y + (y - this.y) * m, x, y)) { return { x, y, clear: true }; }
      seen ||= { x, y, clear: false };
    }
    return seen;
  }

  /**
   * A tank destroyer's day: wait at a post, shoot whoever comes into view, and shift to
   * another post after a couple of shots, a hit, or a quiet spell. When it knows where you
   * are but can't see you, it goes to a post that can.
   */
  _snipe(dt, world, player, sees) {
    const there = Math.hypot(this.home.x - this.x, this.home.y - this.y) < 30;
    this.shiftT -= dt;
    if (this.alert <= 0) { this.lkp = null; }
    if (this.state === 'shift') { if (there) { this.setState('route'); } return; }
    if (sees) {
      this.setState('engage');
      if (this.postShots >= POST_SHOTS || this.stung || Math.hypot(player.x - this.x, player.y - this.y) < POST_MIN * 0.6) { this._shift(world); }
      return;
    }
    this.setState(there ? 'route' : 'return');
    if (!there) { return; }
    this.postT -= dt;
    if (this.stung || this.postT <= 0 || (this.lkp && this.shiftT <= 0)) { this._shift(world); }
  }

  /** Pick the next post: one that covers where you were last seen, if it knows; not the one it is in. */
  _shift(world) {
    this.stung = false; this.shiftT = 7; this.postShots = 0; this.postT = 16 + Math.random() * 18;
    let best = null, top = -Infinity;
    for (const p of this.posts) {
      if (p === this.home) { continue; }
      let score = Math.random() * 300 - Math.hypot(p.x - this.x, p.y - this.y) * 0.25;
      if (this.lkp) {
        const d = Math.hypot(this.lkp.x - p.x, this.lkp.y - p.y);
        if (d > POST_MIN && d < this.ai.sight * 0.95 && clearLine(world, p.x, p.y, this.lkp.x, this.lkp.y)) { score += 1200; }
        if (d < POST_MIN) { score -= 900; }
      }
      if (score > top) { top = score; best = p; }
    }
    if (best) { this.home = best; this.setState('shift'); }
  }

  /** Is a point on this crew's side of the border? */
  _mySide(p) { return this.world.isEast(p) === this.east; }

  /** Whatever pushes it, a crew never rolls over the chase line or the river. */
  _step(dx, dy) {
    const x = this.x, y = this.y, was = this._allowed();
    const ok = super._step(dx, dy);
    if (ok && was && !this._allowed()) { this.x = x; this.y = y; return false; }
    return ok;
  }

  _allowed() { return this.y < this.world.chaseY && this._mySide(this); }

  _leashed(p) { return !this._mySide(p) || Math.hypot(p.x - this.home.x, p.y - this.home.y) > this.leash; }

  _atJob() {
    if (this.route.length < 2) { return Math.hypot(this.home.x - this.x, this.home.y - this.y) < 30; }
    return true;   // a patrol just picks its route back up
  }

  _startRetreat(world, player) {
    this.setState('retreat');
    const nav = world.nav;
    this.cover = nav && nav.nearest(this.x, this.y, 14, (px, py) =>
      this._mySide({ x: px, y: py }) && Math.hypot(px - player.x, py - player.y) > 220 && !clearLine(world, px, py, player.x, player.y));
  }

  /** Where to go this frame: {x, y, mode: 'go'|'back'|'hold', speed} or null to sit. */
  _drive(dt, world, player, dist) {
    switch (this.state) {
      case 'route': {
        if (this.route.length < 2) {
          return Math.hypot(this.home.x - this.x, this.home.y - this.y) > 24 ? { ...this.home, mode: 'go', speed: 0.6 } : { mode: 'hold', face: this.home.angle };
        }
        if (Math.hypot(this.route[this.wp].x - this.x, this.route[this.wp].y - this.y) < 50) {
          this.wp = (this.wp + 1) % this.route.length; this.path = null;
        }
        return { ...this.route[this.wp], mode: 'go', speed: 0.85 };
      }
      case 'return': {
        if (this.route.length < 2) { return { ...this.home, mode: 'go', speed: 0.8 }; }
        // rejoin the patrol at its nearest waypoint
        let best = 0, bd = Infinity;
        this.route.forEach((p, i) => { const d = Math.hypot(p.x - this.x, p.y - this.y); if (d < bd) { bd = d; best = i; } });
        this.wp = best;
        this.setState('route');
        return { ...this.route[best], mode: 'go', speed: 0.85 };
      }
      case 'shift': return { ...this.home, mode: 'go', speed: 1 };
      case 'engage': {
        if (this.mode === 'sniper') { return { mode: 'hold' }; }
        const r = this.blockT > 0.8 ? 130 : this.ai.range;         // it sees you but the gun can't reach: come round
        const face = Math.atan2(player.y - this.y, player.x - this.x);
        if (!this._mySide(this) || (this.mode === 'guard' && this._leashed(this))) { return { ...this.home, mode: 'go', speed: 0.7 }; }
        if (dist > r + 60 && this._mySide(player) && !(this.mode === 'guard' && this._leashed(player))) {
          const y = Math.min(player.y, world.chaseY - 60);          // you may be past the line it stops at
          if (Math.hypot(player.x - this.x, y - this.y) > 50) { return { x: player.x, y, mode: 'go', speed: 0.8 }; }
          return { mode: 'hold', face };
        }
        if (dist < r - 110) {
          // too close: back straight off, away from you
          const ax = this.x - (dx(player, this) / dist) * 90, ay = this.y - (dy(player, this) / dist) * 90;
          if (clearLine(world, this.x, this.y, ax, ay, 12)) { return { x: ax, y: ay, mode: 'back', speed: 0.7 }; }
        }
        if (this.ai.strafe && !this.spec.fixedTurret) {
          // quick tanks slide across your line of fire
          this.strafeT -= dt;
          if (this.strafeT <= 0) { this.strafeT = 1.4 + Math.random() * 1.4; this.strafeSide *= -1; }
          const nx = -dy(player, this) / dist, ny = dx(player, this) / dist;
          const sx = this.x + nx * 110 * this.strafeSide, sy = this.y + ny * 110 * this.strafeSide;
          if (clearLine(world, this.x, this.y, sx, sy, 14)) { return { x: sx, y: sy, mode: 'go', speed: 0.75, direct: true }; }
          this.strafeT = 0;
        }
        return { mode: 'hold', face };
      }
      case 'hunt': {
        const p = this.lkp;
        // head a little past where you were going
        const bx = this.world.riverX(p.y), x = p.x + clamp(p.vx, -300, 300) * 0.6;
        return { x: this.east ? Math.max(x, bx + 150) : Math.min(x, bx - 150), y: Math.min(p.y + clamp(p.vy, -300, 300) * 0.6, world.chaseY - 60), mode: 'go', speed: 0.95 };
      }
      case 'retreat': {
        if (!this.cover || Math.hypot(this.cover.x - this.x, this.cover.y - this.y) < 26) { return null; }
        return { ...this.cover, mode: 'go', speed: 1 };
      }
      default: return null;
    }
  }

  /** Turn the hull and work the throttle toward `drive`, along a path. */
  _applyDrive(dt, drive) {
    let turn = 0, throttle = 0;
    const nav = this.world.nav;
    if (this.reverseT > 0) {
      // unsticking: back off and twist, then replan
      this.reverseT -= dt;
      turn = this.reverseTurn * 0.8; throttle = -0.7;
    } else if (drive && drive.mode === 'back') {
      const want = Math.atan2(this.y - drive.y, this.x - drive.x);   // nose away from the spot, roll backwards
      turn = clamp(angleDelta(this.angle, want) * 3, -1, 1);
      throttle = -drive.speed;
    } else if (drive && drive.mode === 'hold') {
      // keep the thick front plate toward you
      turn = this.spec.fixedTurret ? this.fixedTurn : clamp(angleDelta(this.angle, drive.face) * 2, -0.5, 0.5);
    } else if (drive && drive.mode === 'go') {
      let tx = drive.x, ty = drive.y;
      if (!drive.direct && nav && !clearLine(this.world, this.x, this.y, tx, ty, 14)) {
        const moved = !this.pathGoal || Math.hypot(this.pathGoal.x - tx, this.pathGoal.y - ty) > 60;
        if (!this.path || moved || this.replanT <= 0) {
          this.path = nav.path(this.x, this.y, tx, ty);
          this.pathGoal = { x: tx, y: ty };
          this.replanT = REPLAN;
        }
        if (this.path && this.path.length) {
          while (this.path.length > 1 && Math.hypot(this.path[0].x - this.x, this.path[0].y - this.y) < 30) { this.path.shift(); }
          // look as far down the path as it can drive straight
          let k = 0;
          for (let i = Math.min(this.path.length - 1, 6); i > 0; i--) {
            if (clearLine(this.world, this.x, this.y, this.path[i].x, this.path[i].y, 14)) { k = i; break; }
          }
          tx = this.path[k].x; ty = this.path[k].y;
        }
      }
      const want = Math.atan2(ty - this.y, tx - this.x);
      const d = angleDelta(this.angle, want);
      const far = Math.hypot(tx - this.x, ty - this.y);
      turn = clamp(d * 3, -1, 1);
      throttle = Math.abs(d) < 0.45 ? drive.speed * clamp(far / 50, 0.35, 1) : Math.abs(d) < 0.9 ? 0.2 : 0;
    }

    const target = throttle * this.maxSpeed;
    this.speed += clamp(target - this.speed, -420 * dt, 320 * dt);
    const before = this.angle;
    this.angle = (this.angle + turn * 1.9 * this.turnMul * dt + TAU * 2) % TAU;
    this._unturnIfBlocked(before);
    const x0 = this.x, y0 = this.y;
    const hit = this._move(Math.cos(this.angle) * this.speed * dt, Math.sin(this.angle) * this.speed * dt);
    const moved = Math.hypot(this.x - x0, this.y - y0);
    if (Math.abs(throttle) > 0.15 && this.reverseT <= 0 && (hit || moved < Math.abs(target) * dt * 0.25)) {
      this.stuckT += dt;
      if (this.stuckT > 0.9) {
        this.stuckT = 0; this.reverseT = 0.6; this.reverseTurn = Math.random() < 0.5 ? -1 : 1;
        this.path = null;
        if (this.state === 'route' && this.route.length > 1) { this.wp = (this.wp + 1) % this.route.length; }
      }
    } else if (this.stuckT > 0) { this.stuckT = Math.max(0, this.stuckT - dt); }
    const spin = dt > 0 ? angleDelta(before, this.angle) / dt : 0;
    this.treadL += ((this.speed + spin * 30) * dt) / 6;
    this.treadR += ((this.speed - spin * 30) * dt) / 6;
    this.throttle = throttle;
  }

  /** Where to point the gun, and whether to shoot. */
  _gun(dt, world, player, dist, mark, safe, allies) {
    const sees = !!mark;
    this.blockT = sees && !mark.clear ? (this.blockT || 0) + dt : Math.max(0, (this.blockT || 0) - dt);
    let aim;
    if (sees) {
      // lead the shot: where you'll be when the shell gets there
      let t = dist / this.shellSpeed, ax = mark.x, ay = mark.y;
      for (let i = 0; i < 2; i++) {
        ax = mark.x + (player.vx || 0) * t * 0.8; ay = mark.y + (player.vy || 0) * t * 0.8;
        t = Math.hypot(ax - this.x, ay - this.y) / this.shellSpeed;
      }
      aim = Math.atan2(ay - this.y, ax - this.x);
    } else if (this.lkp && this.state === 'search') {
      this.sweep += dt * 1.4;
      aim = Math.atan2(this.lkp.y - this.y, this.lkp.x - this.x) + Math.sin(this.sweep) * 1.3;
    } else if (this.lkp && this.alert > 0 && !safe) {
      aim = Math.atan2(this.lkp.y - this.y, this.lkp.x - this.x);
    } else if (this.route.length < 2 && this.state === 'route') {
      this.sweep += dt * 0.5;
      aim = this.home.angle + Math.sin(this.sweep) * (this.mode === 'sniper' ? 0.16 : 0.9);
    } else {
      aim = this.angle;
    }

    let td;
    if (this.spec.fixedTurret) {
      td = angleDelta(this.angle, aim);
      this.fixedTurn = clamp(td * 4, -1, 1);
      this.turret = this.angle;
    } else {
      td = angleDelta(this.turret, aim);
      const step = (this.alert > 0 ? 2.8 : 1.2) * dt;
      this.turret = (this.turret + clamp(td, -step, step) + TAU * 2) % TAU;
      td = angleDelta(this.turret, aim);
    }

    if (this.reload > 0) { this.reload -= dt; }
    this.recoil *= Math.pow(0.0006, dt);

    if (!sees || this.spotT < 0.6 || this.reload > 0 || Math.abs(td) > 0.07) { return null; }
    const mx = this.x + Math.cos(this.turret) * this.muzzle, my = this.y + Math.sin(this.turret) * this.muzzle;
    if (!clearLine(world, mx, my, mark.x, mark.y)) { return null; }
    // never through a friend
    for (const a of allies) {
      if (a === this || a.dead) { continue; }
      if (Math.hypot(a.x - this.x, a.y - this.y) > dist) { continue; }
      if (segDist(a.x, a.y, mx, my, player.x, player.y) < a.r + 10) { return null; }
    }
    this.reload = this.reloadTime + Math.random() * 0.6;
    this.postShots++;
    this.recoil = 1;
    const a = this.turret + clamp(gauss(), -2.4, 2.4) * this.ai.spread;
    return { x: mx, y: my, angle: a, speed: this.shellSpeed, damage: this.damage, pen: this.pen };
  }

  hurt(n = 1) {
    this.hp -= n;
    if (n > 0) { this.hitFlash = 0.1; }
    this.alert = FORGET * 2;      // shooting it gives your position away
    this.hurtPing = true;
    this.stung = this.mode === 'sniper';
    this.calmT = 0;
    if (this.hp < 1) {
      this.dead = true;
      this.respawnT = RESPAWN;
      return true;
    }
    if (this.mode !== 'sniper' && this.state !== 'engage' && this.state !== 'retreat') { this.setState('hunt'); }
    return false;
  }
}

/** A random number spread like a bell round zero: two in three within 1. */
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(TAU * Math.random());

const dx = (a, b) => a.x - b.x;
const dy = (a, b) => a.y - b.y;

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy || 1;
  const t = clamp(((px - ax) * vx + (py - ay) * vy) / l2, 0, 1);
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

/** Is there a straight, wall-free line between two points (`half` px clear either side)? */
export function clearLine(world, x0, y0, x1, y1, half = 0) {
  const d = Math.hypot(x1 - x0, y1 - y0) || 1;
  const n = Math.ceil(d / 8);                          // finer than the thinnest wall
  const hit = half ? world.isBlockedPx : world.isWallPx;     // a hull also stops at water; a shell doesn't
  const ox = (-(y1 - y0) / d) * half, oy = ((x1 - x0) / d) * half;
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
    if (hit(x, y)) { return false; }
    if (half && (hit(x + ox, y + oy) || hit(x - ox, y - oy))) { return false; }
  }
  return true;
}

export function buildEnemies(world) {
  world.nav = buildNav(world, CHASE_LINE - 1);
  return (ENEMIES || []).map((def) => new Enemy(world, def));
}
