import { buildWorld, TILE } from './world/world.js';
import { buildTargets, markVisited } from './entities/target.js';
import { Tank } from './entities/tank.js';
import { buildEnemies } from './entities/enemy.js';
import { PLAYER_TANKS, DEFAULT_TANK, REPLACED, breachHits } from './content/tanks.js';
import { MOTOR_POOL } from './content/site.js';
import { load, save } from './core/storage.js';
import { Bullets } from './entities/bullet.js';
import { strike, blast, verdict, logLine } from './entities/armor.js';
import { Input } from './core/input.js';
import { Camera } from './core/camera.js';
import { Particles } from './core/particles.js';
import { Audio } from './core/audio.js';
import { Renderer } from './render/renderer.js';
import { hullBox } from './render/models.js';
import { rectPoly, bbox, insideConvex } from './world/geom.js';
import { Registry } from './modules/registry.js';
import MODULES from './modules/index.js';
import { HUD } from './ui/hud.js';
import { Minimap } from './ui/minimap.js';
import { Overlays } from './ui/overlays.js';
import { clamp, angleDelta } from './core/rng.js';
import { P, FONT } from './render/palette.js';
import { requireCanvas, el, showFallback, warnStale } from './core/dom.js';

const ZOOM = { min: 0.55, max: 2.2 };       // how far the wheel goes either way from the usual view

class Game {
  constructor() {
    const view = requireCanvas('game');
    this.canvas = view.canvas;
    this.g = view.ctx;
    this.world = buildWorld();
    this.world.enemies = buildEnemies(this.world);
    this.world.targets = buildTargets(this.world);

    this.tank = new Tank(this.world);
    const kept = load('garrison.tank'), saved = REPLACED[kept] || kept;
    const pick = PLAYER_TANKS[saved] ? saved : DEFAULT_TANK;
    this.tank.applySpec(pick, PLAYER_TANKS[pick]);
    // parking bays in the Motor Pool; the one matching your tank stands empty
    this.world.bays = MOTOR_POOL.filter((b) => PLAYER_TANKS[b.model]).map((b) => ({
      ...b, x: (b.x + 0.5) * TILE, y: (b.y + 0.5) * TILE, spec: PLAYER_TANKS[b.model],
    }));
    this._park();
    this.swapT = 0;
    this.look = { x: 0, y: 0 };    // how far the camera leans toward the mouse (spec.look)
    this.aimPoint = null;
    this.enemies = this.world.enemies;
    this.hurtT = 0;           // red flash after you take a hit
    this.bullets = new Bullets(this.world);
    this.particles = new Particles();
    this.camera = new Camera();
    this.input = new Input(this.canvas);
    this.audio = new Audio();
    this.renderer = new Renderer(this.world);
    this.hud = new HUD(this.world);
    const mapCanvas = el('minimap');
    this.minimap = mapCanvas && mapCanvas.getContext ? new Minimap(mapCanvas, this.world) : null;
    this.overlays = new Overlays(this);
    // Back button: the browser may restore this page from its cache, frozen on
    // the breach screen. Clear it and any keys that were held when we left.
    addEventListener('pageshow', (e) => {
      if (!e.persisted) { return; }
      this.overlays.reset();
      this.input.keys.clear(); this.input.fireHeld = false;
      // put back the sign you shot to leave
      for (const t of this.world.targets) {
        if (t.state === 'done') { t.state = 'idle'; t.hp = t.maxHp; t.shake = 0; t.openT = 0; }
      }
    });

    this.time = 0;
    this.paused = false;
    this.treadT = 0;
    this.stats = null;

    this.registry = new Registry(this);
    this.registry.addAll(MODULES);

    this.zoom = clamp(+load('garrison.zoom') || 1, ZOOM.min, ZOOM.max);
    this.camera.x = this.tank.x;
    this.camera.y = this.tank.y;
    this._resize();
    this.camera.zoom = this.camera.targetZoom = this.baseZoom * this.zoom;
    addEventListener('resize', () => this._resize());

    const muteBtn = el('muteBtn');
    const menuBtn = el('menuBtn');
    if (muteBtn) { muteBtn.addEventListener('click', () => this._toggleMute()); }
    if (menuBtn) { menuBtn.addEventListener('click', () => this.overlays.setPaused(true)); }

    const missing = ['ui', 'minimap', 'muteBtn', 'pauseScreen', 'transition'].filter((id) => !el(id));
    if (missing.length) { warnStale(missing); }

    if (muteBtn) {
      muteBtn.classList.toggle('off', this.audio.muted);
      muteBtn.setAttribute('aria-pressed', String(!this.audio.muted));
    }

    this._armAudio();
    this.registry.emit('start', null);
    this.hud.showToast('The Motor Pool', 'WASD to drive · shoot a tank to take it, a target to enter');

    this.last = performance.now();
    requestAnimationFrame((t) => this._frame(t));
  }

  /**
   * Browsers only allow audio after a real gesture, so the engine note starts
   * on whichever input the player gives first.
   */
  _armAudio() {
    const go = () => {
      this.audio.start();
      this.audio.resume();
      removeEventListener('keydown', go);
      removeEventListener('pointerdown', go);
      removeEventListener('touchstart', go);
    };
    addEventListener('keydown', go);
    addEventListener('pointerdown', go);
    addEventListener('touchstart', go);
  }

  _toggleMute() {
    const m = this.audio.toggleMute();
    const btn = el('muteBtn');
    if (!btn) { return; }
    btn.classList.toggle('off', m);
    btn.setAttribute('aria-pressed', String(!m));
  }

  _resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = innerWidth, h = innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.dpr = dpr;
    this.camera.viewW = w;
    this.camera.viewH = h;
    this.camera.bounds = { w: this.world.pxW, h: this.world.pxH };
    this.baseZoom = clamp(Math.min(w, h * 1.5) / 940, 0.7, 1.9);
  }

  _frame(now) {
    // Queue the next frame first: if anything below throws, the loop keeps
    // running instead of freezing the page on the last drawn frame.
    if (!this.stopped) { requestAnimationFrame((t) => this._frame(t)); }

    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;

    try {
      this._tick(dt);
    } catch (err) {
      this._onFrameError(err);
    }
    this.input.endFrame();
  }

  _tick(dt) {

    // pause + mute stay live while paused, so Esc toggles both ways
    if (this.input.hit('Escape') || this.input.hit('KeyP')) { this.overlays.setPaused(!this.paused); }
    if (this.input.hit('KeyM')) { this._toggleMute(); }
    if (this.input.hit('KeyH') && this.hud.toggleLog) { this.hud.toggleLog(); }
    if (!this.paused) { this._update(dt); }

    this._draw(dt);
  }

  /** A handful of bad frames is survivable; a broken game is not. */
  _onFrameError(err) {
    this._frameErrors = (this._frameErrors || 0) + 1;
    if (this._frameErrors <= 3) { console.error('[garrison] frame error', err); }
    if (this._frameErrors < 60) { return; }
    this.stopped = true;
    console.error('[garrison] giving up after repeated frame errors');
    showFallback(err);
  }

  /** The mouse wheel: smoothly closer or farther, remembered for next time. */
  _wheelZoom() {
    const input = this.input;
    if (!input.wheel) { return; }
    this.zoom = clamp(this.zoom * Math.exp(-input.wheel * 0.0015), ZOOM.min, ZOOM.max);
    if (Math.abs(this.zoom - 1) < 0.04) { this.zoom = 1; }
    input.wheel = 0;
    save('garrison.zoom', this.zoom.toFixed(3));
  }

  _update(dt) {
    const input = this.input;
    this._wheelZoom();

    const aim = input.aimMode === 'mouse'
      ? this.camera.screenToWorld(input.mouse.x, input.mouse.y)
      : null;

    const tank = this.tank;
    if (tank.dead) {
      tank.speed = 0; tank.vx = 0; tank.vy = 0;
      tank.respawnT -= dt;
      if (tank.respawnT <= 0) { this._respawn(); }
    } else {
      tank.update(dt, input, aim);
      this.aimPoint = this._aimPoint(aim);
      if (this._wantsFire(dt, aim) && tank.canFire() && this.swapT <= 0) { this._fire(); input.tapT = 0; }
      if (this.swapT > 0) { this.swapT -= dt; }
      if (tank.shield > 0) { tank.shield -= dt; }
      // armor creeps back once you have been out of trouble for a while
      tank.calm += dt;
      if (tank.calm > 5 && tank.hp < tank.maxHp) { tank.hp = Math.min(tank.maxHp, tank.hp + (tank.maxHp * dt) / 18); }
    }
    if (this.hurtT > 0) { this.hurtT -= dt; }
    if (tank.noteT > 0) { tank.noteT -= dt; }
    if (tank.exposedT > 0) { tank.exposedT -= dt; }

    for (const e of this.enemies) {
      const shot = e.think(dt, { player: tank, world: this.world, enemies: this.enemies });
      if (shot) { this._enemyFire(e, shot); }
    }
    this._separateTanks();

    this.bullets.update(dt, {
      tanks: [tank, ...this.enemies],
      onTank: (tk, b) => (tk === tank ? this._hurtPlayer(b) : this._hitEnemy(tk, b)),
      parked: tank.dead ? [] : this.world.parked,
      onParked: (p, b) => this._take(p.bay, b),
      onSplash: (b) => this._splash(b),
      onLand: (b) => {
        this.particles.burst(b.x, b.y, 6, { color: ['#a9a284', '#6f6d54'], speed: 70, life: 0.4, size: 3, drag: 0.85 });
        this.audio.thud(Math.max(0.1, 0.5 - Math.hypot(b.x - tank.x, b.y - tank.y) / 1200));
      },
      onWall: (x, y) => {
        this.particles.burst(x, y, 7, {
          color: ['#cfc6a6', '#a9a284', '#6f6d54'], speed: 150, life: 0.4, size: 3.4, drag: 0.85,
        });
        this.renderer.stamp(x, y, 7, 0.12);
        this.audio.thud(Math.max(0.12, 1 - Math.hypot(x - tank.x, y - tank.y) / 900));
        this.registry.emit('wall:hit', { x, y });
      },
      onTarget: (t, b) => this._hitTarget(t, b),
      onTrail: (b) => {
        this.particles.spawn({
          x: b.x, y: b.y - (b.h || 0) * 0.6, vx: 0, vy: 0, life: 0.35, max: 0.35, size: 3,
          color: b.team === 'enemy' ? 'rgba(200,83,45,0.45)' : '#ddd6c0', shape: 'smoke', drag: 0.9, fade: 0.6,
        });
      },
    });

    // tread marks
    this.treadT -= dt;
    // (enemies leave none: driving the same loop forever would wear a black groove)
    if (!this.tank.dead && Math.abs(this.tank.speed) > 25 && this.treadT <= 0) {
      this.treadT = 0.035;
      const a = this.tank.angle + Math.PI / 2;
      for (const side of [-1, 1]) {
        this.renderer.stamp(
          this.tank.x + Math.cos(a) * 15 * side,
          this.tank.y + Math.sin(a) * 15 * side, 6, 0.07);
      }
      if (Math.random() < 0.3) {
        this.particles.spawn({
          x: this.tank.x - Math.cos(this.tank.angle) * 20,
          y: this.tank.y - Math.sin(this.tank.angle) * 20,
          vx: (Math.random() - 0.5) * 20, vy: (Math.random() - 0.5) * 20,
          life: 0.7, max: 0.7, size: 5, color: 'rgba(200,194,170,0.55)', shape: 'smoke', drag: 0.94,
        });
      }
    }

    for (const t of this.world.targets) { if (t.shake > 0) { t.shake = Math.max(0, t.shake - dt * 3); } }

    this.particles.update(dt);
    this.registry.update(dt);

    const spd = this.tank.speed01;
    this.camera.targetZoom = this.baseZoom * this.zoom * (1 - spd * 0.06);
    const lead = this.tank.speed * 0.28;
    const look = this._lookAhead(dt);
    this.camera.follow(
      this.tank.x + Math.cos(this.tank.angle) * lead + look.x,
      this.tank.y + Math.sin(this.tank.angle) * lead + look.y, dt);

    this.audio.engineState(spd, Math.abs(this.tank.throttle), this.tank.spec);
    this.hud.update(dt, this);
  }

  /** Where a howitzer shell would land: the cursor, or ahead of the gun, within range. */
  _aimPoint(aim) {
    const t = this.tank, arty = t.spec && t.spec.arty;
    if (!arty) { return null; }
    let ax, ay;
    if (aim) { ax = aim.x; ay = aim.y; } else {
      ax = t.x + Math.cos(t.turret) * arty.range * 0.6;
      ay = t.y + Math.sin(t.turret) * arty.range * 0.6;
    }
    const d = Math.hypot(ax - t.x, ay - t.y) || 1;
    const k = clamp(d, 110, arty.range) / d;
    return { x: t.x + (ax - t.x) * k, y: t.y + (ay - t.y) * k };
  }

  /**
   * The S tank's long sight: the camera leans toward the mouse, up to `spec.look` px
   * and never so far that the tank leaves the screen or slides under the HUD.
   */
  _lookAhead(dt) {
    const max = (!this.tank.dead && this.tank.spec.look) || 0, c = this.camera, m = this.input.mouse;
    let wx = 0, wy = 0;
    if (max && this.input.aimMode === 'mouse' && !this.input.touchEnded) {
      const hw = c.viewW / 2, hh = c.viewH / 2;
      // nothing happens near the middle; full lean at the edge of the screen
      const ease = (v) => Math.sign(v) * clamp((Math.abs(v) - 0.12) / 0.78, 0, 1);
      // leaning right moves the tank left, and so on: keep it clear of the panels on that side
      const wide = c.viewW > 900, room = (half, panel) => Math.min(max, Math.max(0, (half - panel) / c.zoom));
      const ex = ease((m.x - hw) / hw), ey = ease((m.y - hh) / hh);
      wx = ex * room(hw, ex > 0 && wide ? 320 : 90);
      wy = ey * room(hh, ey < 0 ? (wide ? 190 : 150) : 120);
    }
    const k = 1 - Math.pow(0.02, dt);
    this.look.x += (wx - this.look.x) * k;
    this.look.y += (wy - this.look.y) * k;
    return this.look;
  }

  /** Stand every tank but yours in its bay: solid, and there to be shot at. */
  _park() {
    this.world.parked = this.world.bays.filter((b) => b.model !== this.tank.model).map((bay) => {
      const { f, b, hw } = hullBox(bay.model), c = Math.cos(bay.angle), s = Math.sin(bay.angle), o = (f - b) / 2;
      const poly = rectPoly(bay.x + c * o, bay.y + s * o, f + b, hw * 2, bay.angle);
      return { bay, poly, ...bbox(poly) };
    });
  }

  /** Motor Pool: you shot a parked tank, so it's yours. You take its place; your old one goes back to its bay. */
  _take(bay, b) {
    const t = this.tank;
    if (bay.model === t.model) { return; }
    this.particles.burst(t.x, t.y, 14, {
      color: 'rgba(120,116,104,0.55)', speed: 80, life: 0.9, size: 10, shape: 'smoke', drag: 0.92, fade: 0.4,
    });
    this.particles.burst(b.x, b.y, 14, {
      color: ['#fff3c4', '#ffd47a', '#c8532d'], speed: 220, life: 0.4, size: 4, drag: 0.85, shape: 'spark',
    });
    t.x = bay.x; t.y = bay.y; t.angle = bay.angle; t.turret = bay.angle;
    t.applySpec(bay.model, bay.spec);
    this._park();
    this.swapT = 0.3;
    this.letGo = true;                    // so a held trigger doesn't shoot you into the next one
    for (const q of this.bullets.list) { if (q.team === 'player' && q !== b && !q.arc) { q.life = 0; } }
    save('garrison.tank', bay.model);
    this.hud.showToast(bay.spec.name, bay.spec.tip);
    this.audio.hit(); this.audio.ui();
    this.registry.emit('tank:swap', bay.model);
  }

  /**
   * Mouse and keys fire when told to. A tap on a touch screen points and fires in one go,
   * so there the shell waits (briefly) for the gun to swing round to the finger.
   */
  _wantsFire(dt, aim) {
    const input = this.input, t = this.tank;
    if (this.letGo) {                     // just picked a tank: lift the trigger first
      if (input.fireHeld) { input.tapT = 0; return false; }
      this.letGo = false; input.tapT = 0;
    }
    if (!input.finger || !aim) { return input.fireHeld; }
    input.tapT = Math.max(0, input.tapT - dt);
    if (!input.fireHeld && !input.tapT) { return false; }
    const off = Math.abs(angleDelta(t.turret, Math.atan2(aim.y - t.y, aim.x - t.x)));
    return off < 0.06 || (input.fireHeld && !input.tapT);
  }

  _fire() {
    const t = this.tank;
    const m = t.fire();
    // a barrel poked through a thin wall doesn't shoot from the far side of it
    for (let d = 0; d < t.muzzle && !t.spec.arty; d += 5) {
      const x = t.x + Math.cos(m.angle) * d, y = t.y + Math.sin(m.angle) * d;
      if (this.world.isWallPx(x, y)) { m.x = x - Math.cos(m.angle) * 5; m.y = y - Math.sin(m.angle) * 5; break; }
    }
    if (t.spec.arty && this.aimPoint) {
      const a = t.spec.arty;
      this.bullets.spawnArc(m.x, m.y, this.aimPoint.x, this.aimPoint.y,
        { flight: a.flight, splash: a.splash, damage: t.damage, pen: t.pen });
    } else {
      this.bullets.spawn(m.x, m.y, m.angle, { damage: t.damage, pen: t.pen, hesh: t.spec.hesh, speed: t.spec.shell });
    }
    // a big gun kicks, an autocannon taps
    this.camera.kick(t.damage >= 20 ? 18 : t.damage >= 4 ? 8 : 2);
    this.audio.fire(t.spec.gun);
    const ca = Math.cos(m.angle), sa = Math.sin(m.angle);
    this.particles.burst(m.x + ca * 6, m.y + sa * 6, 14, {
      color: ['#fff3c4', '#ffd47a', '#ff9d4d'], speed: 260, life: 0.32, size: 5,
      vx: ca * 130, vy: sa * 130, drag: 0.82, glow: 12, shape: 'spark',
    });
    this.particles.burst(m.x, m.y, 8, {
      color: 'rgba(214,208,188,0.75)', speed: 70, life: 0.9, size: 6,
      vx: ca * 40, vy: sa * 40, shape: 'smoke', drag: 0.9, fade: 0.5,
    });
    this.registry.emit('fire', m);
  }

  _enemyFire(e, shot) {
    this.bullets.spawn(shot.x, shot.y, shot.angle, { team: 'enemy', speed: shot.speed, damage: shot.damage, pen: shot.pen, from: e.spec.name });
    const ca = Math.cos(shot.angle), sa = Math.sin(shot.angle);
    this.particles.burst(shot.x + ca * 4, shot.y + sa * 4, 8, {
      color: ['#fff3c4', '#ffd47a', '#ff9d4d'], speed: 200, life: 0.25, size: 4,
      vx: ca * 100, vy: sa * 100, drag: 0.82, shape: 'spark',
    });
    const d = Math.hypot(e.x - this.tank.x, e.y - this.tank.y);
    this.audio.enemyFire(e.spec.gun, d);
    this.registry.emit('enemy:fire', e);
  }

  /** Tanks push each other apart instead of driving through one another. */
  _separateTanks() {
    const all = [this.tank, ...this.enemies].filter((t) => !t.dead);
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy), min = a.r + b.r + 6;
        if (d >= min || d < 0.001) { continue; }
        const push = (min - d) / 2, nx = dx / d, ny = dy / d;
        a._move(-nx * push, -ny * push);
        b._move(nx * push, ny * push);
      }
    }
  }

  /** A shell meets an enemy; `hit` is given for a howitzer blast, otherwise worked out from the plate. */
  _hitEnemy(e, b, hit = strike(e, b)) {
    if (!hit) { return null; }
    const x = hit.x ?? b.x, y = hit.y ?? b.y, hurt = hit.damage > 0;
    this._plate(e, hit, x, y, b);
    this.camera.kick(hurt ? 5 : 3);
    if (hurt) {
      this.particles.burst(x, y, 12, {
        color: ['#efe9d6', '#c8532d', '#4a4e47'], speed: 200, life: 0.45, size: 4, drag: 0.86,
      });
    }
    this.registry.emit('enemy:hit', e);
    if (this.tank.y > this.world.frontY - 6) { this.tank.exposedT = 5; }
    const dead = e.hurt(hit.damage);
    this.hud.logHit('dealt', logLine(hit, e.spec.name, dead));
    if (dead) {
      this._explode(e.x, e.y);
      this.hud.showToast(`${e.spec.name} destroyed`, 'it will be back in a while');
      this.registry.emit('enemy:destroyed', e);
    }
    return hit;
  }

  /** The sound, sparks and note of a shell on plate, whoever's plate it is. */
  _plate(tk, hit, x, y, b) {
    const d = Math.hypot(x - this.tank.x, y - this.tank.y), near = Math.max(0.25, 1 - d / 1100);
    if (hit.result === 'ricochet') { this.audio.ricochet(near, hit.over); } else if (hit.damage > 0) { this.audio.hit(near); } else { this.audio.clang(near); }
    const note = verdict(hit);
    if (note) { tk.note = note; tk.noteT = 1.1; this._sparks(x, y, hit, b); }
  }

  /** A shell the plate kept out: bright sparks flying off it. */
  _sparks(x, y, hit, b) {
    const glance = hit.result === 'ricochet' ? 1 : -1;       // on along the plate, or straight back
    this.particles.burst(x, y, 14, {
      color: ['#ffffff', '#fff3c4', '#ffd47a'], speed: 170, life: 0.32, size: 3,
      vx: (hit.nx || 0) * 90 + Math.cos(b.angle) * 150 * glance, vy: (hit.ny || 0) * 90 + Math.sin(b.angle) * 150 * glance,
      drag: 0.84, shape: 'spark',
    });
  }

  _hurtPlayer(b) {
    const tank = this.tank;
    if (tank.shield > 0) { this.audio.clang(0.6); return null; }
    const hit = strike(tank, b);
    if (!hit) { return null; }
    const x = hit.x, y = hit.y;
    this._plate(tank, hit, x, y, b);
    tank.calm = 0;
    this.registry.emit('player:hit', tank);
    this.hud.logHit('taken', logLine(hit, b.from, tank.hp - hit.damage < 0.01));
    if (!hit.damage) { this.camera.kick(6); return hit; }
    this.particles.burst(x, y, 12, {
      color: ['#fff3c4', '#c8532d', '#5f6b3c'], speed: 200, life: 0.45, size: 4, drag: 0.86,
    });
    tank.hp -= hit.damage;
    this.hurtT = 0.35;
    this.camera.kick(10);
    this.audio.hurt();
    if (tank.hp < 0.01) {
      tank.hp = 0;
      tank.dead = true;
      tank.respawnT = 2.2;
      this._explode(tank.x, tank.y);
      this.hud.showToast('Knocked out', 'towing you back to the Motor Pool…');
      this.registry.emit('player:down', tank);
    }
    return hit;
  }

  _explode(x, y) {
    this.camera.kick(14);
    this.audio.boom(Math.hypot(x - this.tank.x, y - this.tank.y));
    this.renderer.stamp(x, y, 26, 0.22);
    this.particles.burst(x, y, 34, {
      color: ['#fff3c4', '#ffd47a', '#c8532d', '#262a1d'], speed: 300, life: 0.8, size: 6, drag: 0.88,
    });
    this.particles.burst(x, y, 16, {
      color: 'rgba(80,82,70,0.6)', speed: 110, life: 1.6, size: 12, shape: 'smoke', drag: 0.93, fade: 0.4,
    });
  }

  /** A howitzer shell lands: everything in the blast radius takes the hit. */
  _splash(b) {
    this.camera.kick(8);
    this.audio.boom(Math.hypot(b.x - this.tank.x, b.y - this.tank.y));
    this.renderer.stamp(b.x, b.y, 18, 0.16);
    this.particles.burst(b.x, b.y, 26, {
      color: ['#fff3c4', '#ffd47a', '#c8532d', '#6f6d54'], speed: 260, life: 0.6, size: 5, drag: 0.86,
    });
    this.particles.burst(b.x, b.y, 10, {
      color: 'rgba(120,118,100,0.55)', speed: 90, life: 1.2, size: 11, shape: 'smoke', drag: 0.92, fade: 0.4,
    });
    for (const e of this.enemies) {
      if (!e.dead && e.distTo(b.x, b.y) < b.splash) { this._hitEnemy(e, b, blast(e, b)); }
    }
    const bay = this.world.parked.find((p) => insideConvex(p.poly, b.x, b.y));
    if (bay && !this.tank.dead) { this._take(bay.bay, b); }
    for (const t of this.world.targets) {
      if (t.state !== 'done' && Math.hypot(t.x - b.x, t.y - b.y) < b.splash + t.r) { this._hitTarget(t, b); }
    }
  }

  _respawn() {
    const t = this.tank, s = this.world.spawn;
    t.x = s.x; t.y = s.y; t.angle = s.angle; t.turret = s.angle;
    t.applySpec(t.model, t.spec);           // full armor, fresh clip
    t.dead = false; t.shield = 2.5; t.calm = 0;
    // enemy shells still in the air would be unfair
    this.bullets.list = this.bullets.list.filter((b) => b.team !== 'enemy');
    this.registry.emit('player:respawn', t);
  }

  _hitTarget(t, b) {
    if (t.state === 'done') { return; }
    this.camera.kick(5);
    t.shake = 1;

    if (t.locked || !t.href) {
      this.audio.denied();
      this.particles.burst(b.x, b.y, 10, {
        color: ['#8a8a72', '#cfc6a6', '#5a5e4b'], speed: 150, life: 0.45, size: 4, drag: 0.86,
      });
      this.hud.showToast(t.label, t.locked || 'sealed');
      this.registry.emit('target:locked', t);
      return;
    }

    t.hp = Math.max(0, t.hp - breachHits(b.damage || 1));
    this.audio.hit();
    this.particles.burst(b.x, b.y, 16, {
      color: ['#efe9d6', '#c8532d', '#262a1d'], speed: 220, life: 0.5, size: 4.5, drag: 0.85,
    });
    this.registry.emit('target:hit', t);

    if (t.hp <= 0) {
      t.state = 'done';
      markVisited(t);
      this.hud.markOpen(t);
      this.camera.kick(14);
      this.audio.fanfare();
      this.particles.burst(t.x, t.y, 46, {
        color: ['#efe9d6', '#c8532d', '#262a1d', t.accent], speed: 340, life: 1.1, size: 6, drag: 0.9,
      });
      this.particles.burst(t.x, t.y, 20, {
        color: 'rgba(225,220,200,0.7)', speed: 120, life: 1.4, size: 10, shape: 'smoke', drag: 0.93, fade: 0.4,
      });
      this.registry.emit('target:destroyed', t);
      this.overlays.breach(t, () => { location.href = t.href; });
    } else {
      this.hud.showToast(t.label, `${t.hp} hit${t.hp > 1 ? 's' : ''} to breach`);
    }
  }

  /**
   * Seconds to the next shell, where you are looking: beside the crosshair, or under the
   * tank when there is no mouse. The autocannon's gap is too short to read, so it has none.
   */
  _drawReload(g) {
    const t = this.tank;
    if (t.dead || t.reload <= 0 || t.reloadSpan < 1) { return; }
    const m = this.input.mouse, c = this.camera, mouse = this.input.aimMode === 'mouse' && !this.input.finger;
    const x = mouse ? m.x + 16 : (t.x - c.x) * c.zoom + c.viewW / 2 - 24;
    const y = mouse ? m.y + 14 : (t.y - c.y) * c.zoom + c.viewH / 2 + 36 * c.zoom;
    const full = 48, k = 1 - t.reload / t.reloadSpan;
    g.save();
    g.globalAlpha = 0.9;
    g.fillStyle = P.ink; g.fillRect(x, y, full, 21);
    g.fillStyle = P.red; g.fillRect(x, y + 18, full * k, 3);
    g.fillStyle = P.cream; g.font = `600 13px ${FONT.body}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(t.reloadLeft, x + full / 2, y + 10);
    g.restore();
  }

  _draw(dt) {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.camera.viewW, this.camera.viewH);
    g.fillStyle = '#3f4630';
    g.fillRect(0, 0, this.camera.viewW, this.camera.viewH);

    g.save();
    this.camera.apply(g);
    const view = this.camera.view();

    this.renderer.drawGround(g, view, this.baseZoom * this.zoom * this.dpr);
    this.renderer.drawGarage(g, view, this.tank);
    this.renderer.drawEntities(g, this, this.time);
    this.renderer.drawLighting(g, this);
    this.registry.drawWorld(g);   // modules draw above the light pass
    g.restore();

    if (this.hurtT > 0) {
      g.fillStyle = `rgba(200,83,45,${(this.hurtT / 0.35) * 0.22})`;
      g.fillRect(0, 0, this.camera.viewW, this.camera.viewH);
    }

    this.registry.drawUI(g);
    this._drawReload(g);
    if (this.minimap) { this.minimap.draw(this, dt); }
  }
}

/**
 * Boot straight away. Canvas text is redrawn every frame, so if the pixel
 * fonts arrive late they simply appear - nothing needs to wait for them,
 * and a font CDN that never answers can no longer hold the game hostage.
 */
export const VERSION = '2026.12.29-4';

const boot = () => {
  try {
    console.info(
      `%c[garrison] ${VERSION}%c loaded from ${import.meta.url}`,
      'color:#e8b44a;font-weight:bold', 'color:inherit');
    window.__garrison = window.game = new Game();
  } catch (err) {
    console.error('[garrison] boot failed', err);
    showFallback(err);
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else { boot(); }
