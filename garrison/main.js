import { buildWorld, TILE } from './world/world.js';
import { buildTargets, markVisited, onPad, PAD_WAIT } from './entities/target.js';
import { Tank } from './entities/tank.js';
import { buildEnemies, clearLine } from './entities/enemy.js';
import { PLAYER_TANKS, DEFAULT_TANK, REPLACED, KMH } from './content/tanks.js';
import { MOTOR_POOL } from './content/site.js';
import { load, save } from './core/storage.js';
import { Bullets } from './entities/bullet.js';
import { strike, verdict } from './entities/armor.js';
import { Rams, touch, closing } from './entities/ram.js';
import { Input } from './core/input.js';
import { Camera } from './core/camera.js';
import { Particles } from './core/particles.js';
import * as fx from './core/effects.js';
import { Audio } from './core/audio.js';
import { Renderer } from './render/renderer.js';
import { hullBox } from './render/models.js';
import { rectPoly, bbox } from './world/geom.js';
import { Registry } from './modules/registry.js';
import MODULES from './modules/index.js';
import { HUD } from './ui/hud.js';
import { Minimap } from './ui/minimap.js';
import { Overlays } from './ui/overlays.js';
import { Bestiary } from './ui/bestiary.js';
import { clamp, angleDelta, TAU } from './core/rng.js';
import { P, FONT } from './render/palette.js';
import { requireCanvas, el, showFallback, warnStale } from './core/dom.js';

const ZOOM = { min: 0.55, max: 2.2 };       // how far the wheel goes either way from the usual view
const LOOK = 480;                           // px the camera leans toward the mouse, at most
const FAR = 2000;                           // px: farther than this from you, crews are run at a lower rate
const EXPOSED = 8;                          // s after hitting an enemy that they will fire into the rear at you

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
    this.look = { x: 0, y: 0 };    // how far the camera leans toward the mouse
    this.fires = [];               // where a tank went up and still burns: { x, y, t }
    this.enemies = this.world.enemies;
    this.hurtT = 0;           // red flash after you take a hit
    this.bullets = new Bullets(this.world);
    this.rams = new Rams();
    this.particles = new Particles();
    this.camera = new Camera();
    this.input = new Input(this.canvas);
    this.audio = new Audio();
    this.renderer = new Renderer(this.world);
    this.hud = new HUD(this.world);
    const mapCanvas = el('minimap');
    this.minimap = mapCanvas && mapCanvas.getContext ? new Minimap(mapCanvas, this.world) : null;
    this.overlays = new Overlays(this);
    this.bestiary = new Bestiary(this);
    // Back button: the browser may restore this page from its cache, frozen on
    // the way out. Clear that and any keys that were held when we left.
    addEventListener('pageshow', (e) => {
      if (!e.persisted) { return; }
      this.overlays.reset();
      this.input.keys.clear(); this.input.fireHeld = false;
      // the tank is still on the pad it left by: it has to drive off before that counts again
      for (const t of this.world.targets) {
        if (t.state === 'done') { t.state = 'idle'; t.wait = 0; t.spent = true; }
      }
    });

    this.time = 0;
    this.paused = false;
    this.still = 0;                // frames drawn since the pause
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
    this.hud.showToast('The Motor Pool', 'WASD to drive · shoot a tank to take it · park on a pad to open its page');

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
    this.still = 0;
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
    if (this.input.hit('KeyB')) { this.bestiary.toggle(!this.bestiary.open); }
    if (this.input.hit('Escape') || this.input.hit('KeyP')) { if (this.bestiary.open) { this.bestiary.toggle(false); } else { this.overlays.setPaused(!this.paused); } }
    this.input.menu = this.paused;                        // Tab, Space and the arrows work the menus then
    if (this.input.hit('KeyM')) { this._toggleMute(); }
    if (this.input.hit('KeyH') && this.hud.toggleLog) { this.hud.toggleLog(); }
    if (!this.paused) { this._update(dt); this.still = 0; } else { this.still++; }
    // behind a menu nothing moves: a few frames to settle, then the picture can stand
    if (this.still < 30) { this._draw(dt); }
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
      // a crew far off that knows nothing of you thinks a few times a second, not every frame
      const idle = e.alert <= 0 && Math.max(Math.abs(e.x - tank.x), Math.abs(e.y - tank.y)) > FAR;
      e.owed = (e.owed || 0) + dt;
      if (idle && e.owed < 0.08) { continue; }
      const shot = e.think(Math.min(0.1, e.owed), { player: tank, world: this.world, enemies: this.enemies });
      e.owed = 0;
      if (shot) { this._enemyFire(e, shot); }
    }
    this._ram();
    this._separateTanks();

    this.bullets.update(dt, {
      tanks: [tank, ...this.enemies],
      onTank: (tk, b) => (tk === tank ? this._hurtPlayer(b) : this._hitEnemy(tk, b)),
      parked: tank.dead ? [] : this.world.parked,
      onParked: (p, b) => this._take(p.bay, b),
      onLand: (b) => {
        this.particles.burst(b.x, b.y, 6, { color: ['#a9a284', '#6f6d54'], speed: 70, life: 0.4, size: 3, drag: 0.85 });
        this.audio.thud(Math.max(0.1, 0.5 - Math.hypot(b.x - tank.x, b.y - tank.y) / 1200));
      },
      onWall: (x, y, b) => {
        fx.wall(this.particles, x, y, b.angle, b.gun);
        this.renderer.stamp(x, y, 7, 0.12);
        this.audio.thud(Math.max(0.12, 1 - Math.hypot(x - tank.x, y - tank.y) / 900));
        this.registry.emit('wall:hit', { x, y });
      },
    });

    const seen = this.camera.view();
    for (const b of this.bullets.list) {
      if (!b.tumble && b.x > seen.x0 && b.x < seen.x1 && b.y > seen.y0 && b.y < seen.y1) { fx.shed(this.particles, b, Math.hypot(b.vx, b.vy) * dt); }
    }
    for (const f of this.fires) { f.t -= dt; fx.burn(this.particles, f.x, f.y, dt, clamp(f.t / 3, 0, 1)); }
    this.fires = this.fires.filter((f) => f.t > 0);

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

    this._pads(dt);

    this.particles.update(dt);
    this.registry.update(dt);

    const spd = this.tank.speed01;
    this.camera.targetZoom = this.baseZoom * this.zoom * (1 - spd * 0.06);
    const lead = this.tank.speed * 0.28;
    const look = this._lookAhead(dt, Math.cos(this.tank.angle) * lead, Math.sin(this.tank.angle) * lead);
    this.camera.follow(this.tank.x + look.x, this.tank.y + look.y, dt);

    this.audio.engineState(spd, Math.abs(this.tank.throttle), this.tank.spec);
    this.hud.update(dt, this);
  }

  /**
   * How far ahead of the tank the camera stands: a little the way it is driving (dx, dy), and up to
   * LOOK px toward the mouse, but never so far that the tank leaves the screen or slides under a panel.
   */
  _lookAhead(dt, dx, dy) {
    const c = this.camera, m = this.input.mouse, hw = c.viewW / 2, hh = c.viewH / 2;
    let wx = 0, wy = 0;
    if (!this.tank.dead && this.input.aimMode === 'mouse' && !this.input.touchEnded) {
      // nothing happens near the middle; full lean toward the edge of the screen
      const ease = (v) => Math.sign(v) * clamp((Math.abs(v) - 0.1) / 0.75, 0, 1);
      wx = ease((m.x - hw) / hw) * LOOK; wy = ease((m.y - hh) / hh) * LOOK;
    }
    const k = 1 - Math.pow(0.02, dt);
    this.look.x += (wx - this.look.x) * k;
    this.look.y += (wy - this.look.y) * k;
    // Leaning right moves the tank left, and so on: with its way on added, keep it on the screen...
    const z = c.zoom, wide = c.viewW > 900, edge = (v, near, half) => clamp(v, -(half - near) / z, (half - near) / z);
    let x = edge(this.look.x + dx, 90, hw), y = edge(this.look.y + dy, wide ? 90 : 150, hh);
    if (wide) {
      // ...and out from under the panels in the corners
      const px = hw - x * z, py = () => hh - y * z;                      // where that puts the tank
      if ((px < 330 || px > c.viewW - 330) && py() > c.viewH - 245) { y = (245 - hh) / z; }
      if (px < 350 && py() < 140) { y = (hh - 140) / z; }
      if (px > c.viewW - 315 && py() < 95) { x = (315 - hw) / z; }                    // the buttons
      if (px > c.viewW - 200 && py() < this.hud.logFoot + 35) { x = (200 - hw) / z; }  // the hit log
    }
    return { x, y };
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
    for (const q of this.bullets.list) { if (q.team === 'player' && q !== b) { q.life = 0; } }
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
    for (let d = 0; d < t.muzzle; d += 5) {
      const x = t.x + Math.cos(m.angle) * d, y = t.y + Math.sin(m.angle) * d;
      if (this.world.isWallPx(x, y)) { m.x = x - Math.cos(m.angle) * 5; m.y = y - Math.sin(m.angle) * 5; break; }
    }
    this.bullets.spawn(m.x, m.y, m.angle, { damage: t.damage, pen: t.pen, hesh: t.spec.hesh, speed: t.spec.shell, gun: t.spec.gun, by: t });
    // a big gun kicks, an autocannon taps
    this.camera.kick(t.spec.gun > 150 ? 18 : t.spec.gun > 90 ? 8 : 2);
    this.audio.fire(t.spec);
    fx.muzzle(this.particles, m.x, m.y, m.angle, t.spec.gun);
    this.registry.emit('fire', m);
  }

  _enemyFire(e, shot) {
    this.bullets.spawn(shot.x, shot.y, shot.angle, { team: 'enemy', speed: shot.speed, damage: shot.damage, pen: shot.pen, gun: e.spec.gun, by: e, life: shot.life });
    fx.muzzle(this.particles, shot.x, shot.y, shot.angle, e.spec.gun);
    const d = Math.hypot(e.x - this.tank.x, e.y - this.tank.y);
    this.audio.enemyFire(e.spec, d);
    this.registry.emit('enemy:fire', e);
  }

  /** You and an enemy run into each other: entities/ram.js has what that costs either. Friends of each other don't mind. */
  _ram() {
    const t = this.tank, PX = 3.6 / KMH;
    if (t.dead || t.shield > 0) { return; }
    for (const e of this.enemies) {
      if (e.dead || Math.abs(e.x - t.x) > 200 || Math.abs(e.y - t.y) > 200) { continue; }
      const c = touch(t, e), r = this.rams.meet(t, e, c.gap / PX, closing(t, e, c) / PX, this.time);
      if (r) { this._crash(e, r, Math.atan2(c.ny, c.nx)); }
      if (t.dead) { return; }
    }
  }

  _crash(e, r, a) {
    const t = this.tank, x = (t.x + e.x) / 2, y = (t.y + e.y) / 2, hard = Math.min(1, r.speed / 90);
    t.exposedT = EXPOSED;
    this._alarm(e);
    this.audio.clang(0.5 + hard / 2); this.audio.thud(1);
    for (const side of [1, -1]) { fx.glance(this.particles, x, y, a + (side * Math.PI) / 2, 90 + 60 * hard, true); }
    this.camera.kick(5 + 9 * hard);
    // both leave the crash at the speed the two of them have together, as far as their tracks let them
    const [mt, me] = r.tons, lost = ((r.speed / KMH) / (mt + me));
    t.speed -= lost * me * Math.cos(t.angle - a); e.speed += lost * mt * Math.cos(e.angle - a);
    const entry = (damage, dead) => ({ ram: true, result: 'through', damage, dead, speed: r.speed });
    t.calm = 0;
    const down = t.hp - r.a < 1, gone = e.hurt(r.b);
    this.hud.logHit('dealt', e, { ...entry(r.b, gone), tons: [mt, me] });
    this.hud.logHit('taken', e, { ...entry(r.a, down), tons: [me, mt] });
    if (gone) { this._wreck(e); }
    this._wound(r.a);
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

  /** A shell of yours meets an enemy. */
  _hitEnemy(e, b) {
    const hit = strike(e, b);
    if (!hit) { return null; }
    this.tank.exposedT = EXPOSED;                       // from here on the rear is no shelter for a while
    this._alarm(e);
    if (hit.result === 'over') { e.note = verdict(hit); e.noteT = 1.1; return hit; }
    const x = hit.x, y = hit.y, hurt = hit.damage > 0;
    this._plate(e, hit, x, y, b);
    this.camera.kick(hurt ? 5 : 3);
    if (hurt) { fx.pierce(this.particles, x, y, b.angle, b.gun); }
    this.registry.emit('enemy:hit', e);
    const dead = e.hurt(hit.damage);
    this.hud.logHit('dealt', e, this._entry(hit, b, dead));
    if (dead) { this._wreck(e); }
    return hit;
  }

  _wreck(e) {
    this._explode(e.x, e.y);
    this.hud.showToast(`${e.spec.name} destroyed`, `back in ${Math.round(e.away / 60)} minutes`);
    this.registry.emit('enemy:destroyed', e);
  }

  /** A hit as the hit log keeps it: what the shell met, whose it was and from how far. */
  _entry(hit, b, dead) {
    const s = b.by.spec;
    return { ...hit, dead, pen: b.pen, gun: `${s.gun} mm ${s.round}`, far: (Math.hypot(hit.x - b.x0, hit.y - b.y0) * KMH) / 3.6 };
  }

  /** You shot at `e`: it knows where from, however far that is, and so does every crew that can see it. */
  _alarm(e) {
    for (const a of this.enemies) {
      if (a === e || (!a.dead && Math.hypot(a.x - e.x, a.y - e.y) < a.ai.sight && clearLine(this.world, a.x, a.y, e.x, e.y))) { a.rouse(this.tank); }
    }
  }

  /** The sound, sparks and note of a shell on plate, whoever's plate it is. */
  _plate(tk, hit, x, y, b) {
    const d = Math.hypot(x - this.tank.x, y - this.tank.y), near = Math.max(0.25, 1 - d / 1100);
    if (hit.result === 'ricochet') { this.audio.ricochet(near, hit.over); } else if (hit.damage > 0) { this.audio.hit(near); } else { this.audio.clang(near); }
    const note = verdict(hit);
    if (note) { tk.note = note; tk.noteT = 1.1; this._sparks(x, y, hit, b); }
  }

  /** A shell the plate kept out: sparks on along the plate, or straight back off it. */
  _sparks(x, y, hit, b) {
    const on = hit.result === 'ricochet' ? 1 : -1;
    const away = Math.atan2((hit.ny || 0) * 0.6 + Math.sin(b.angle) * on, (hit.nx || 0) * 0.6 + Math.cos(b.angle) * on);
    fx.glance(this.particles, x, y, away, b.gun, on < 0);
  }

  _hurtPlayer(b) {
    const tank = this.tank;
    if (tank.shield > 0) { this.audio.clang(0.6); return { result: 'stopped', damage: 0 }; }
    const hit = strike(tank, b);
    if (!hit) { return null; }
    if (hit.result === 'over') { tank.note = 'SHELL PASSED OVER YOUR COVER'; tank.noteT = 1.1; return hit; }
    const x = hit.x, y = hit.y;
    this._plate(tank, hit, x, y, b);
    tank.calm = 0;
    this.registry.emit('player:hit', tank);
    this.hud.logHit('taken', b.by, this._entry(hit, b, tank.hp - hit.damage < 1));
    if (!hit.damage) { this.camera.kick(6); return hit; }
    fx.pierce(this.particles, x, y, b.angle, b.gun);
    this.camera.kick(10);
    this._wound(hit.damage);
    return hit;
  }

  /** You lose `n` health, and with the last of it the tank. */
  _wound(n) {
    const tank = this.tank;
    tank.hp -= n;
    this.hurtT = 0.35;
    this.audio.hurt();
    if (tank.hp < 1) {
      tank.hp = 0;
      tank.dead = true;
      tank.respawnT = 2.2;
      this._explode(tank.x, tank.y);
      this.hud.showToast('Knocked out', 'towing you back to the Motor Pool…');
      this.registry.emit('player:down', tank);
    }
  }

  _explode(x, y) {
    this.camera.kick(14);
    this.audio.boom(Math.hypot(x - this.tank.x, y - this.tank.y));
    this.renderer.stamp(x, y, 26, 0.22);
    fx.blow(this.particles, x, y);
    this.fires.push({ x, y, t: 6 });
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

  /** The pads: three seconds on one opens its page. Off it, the count is gone. */
  _pads(dt) {
    for (const t of this.world.targets) {
      if (t.state === 'done') { continue; }
      if (!onPad(t, this.tank)) { t.wait = 0; t.spent = false; continue; }
      if (t.spent) { continue; }
      if (t.locked || !t.href) {
        t.spent = true;
        this.audio.denied();
        this.hud.showToast(t.label, t.locked || 'sealed');
        this.registry.emit('page:locked', t);
        continue;
      }
      const left = Math.ceil(PAD_WAIT - t.wait);
      t.wait += dt;
      if (t.wait >= PAD_WAIT) { this._open(t); } else if (Math.ceil(PAD_WAIT - t.wait) < left || t.wait === dt) { this.audio.tick(PAD_WAIT - left); }
    }
  }

  _open(t) {
    t.state = 'done'; t.spent = true;
    markVisited(t);
    this.camera.kick(8);
    this.audio.fanfare();
    this.particles.burst(t.x, t.y, 40, {
      color: ['#efe9d6', '#c8532d', '#262a1d', t.accent], speed: 300, life: 1, size: 5, drag: 0.9,
    });
    this.registry.emit('page:open', t);
    this.overlays.leave(t, () => { location.href = t.href; });
  }

  /**
   * The ring round the reticle: full when there is a shell in, filling up while there isn't, with the
   * seconds left under it. An autoloader's ring is cut into one piece a round. The mouse has a
   * cross of its own; aiming by keys or touch, one is drawn out along the gun.
   */
  _drawReticle(g) {
    const t = this.tank, c = this.camera, i = this.input;
    if (t.dead || this.paused) { return; }
    const mouse = i.aimMode === 'mouse' && !i.finger, touch = i.finger && !i.touchEnded;
    const out = Math.min(230, Math.min(c.viewW, c.viewH) * 0.34 / c.zoom);
    const x = mouse || touch ? i.mouse.x : (t.x + Math.cos(t.turret) * out - c.x) * c.zoom + c.viewW / 2;
    const y = mouse || touch ? i.mouse.y : (t.y + Math.sin(t.turret) * out - c.y) * c.zoom + c.viewH / 2;
    const R = touch ? 40 : 19, top = -Math.PI / 2, clip = t.spec.clip, ready = t.reload <= 0;
    const arc = (from, to, color, width) => { if (to - from < 0.01) { return; } g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.arc(x, y, R, from, to); g.stroke(); };
    g.save();
    g.lineCap = 'butt';
    if (!mouse) {
      for (const [w, color] of [[3.4, P.ink], [1.4, P.cream]]) {
        g.strokeStyle = color; g.lineWidth = w; g.beginPath();
        g.moveTo(x - 7, y); g.lineTo(x + 7, y); g.moveTo(x, y - 7); g.lineTo(x, y + 7); g.stroke();
      }
    }
    const k = clamp(1 - t.reload / t.reloadSpan, 0, 1), LIVE = '#f3ecd6', BUSY = '#ff8a3c';
    if (clip) {
      const n = clip.size, gap = 0.16, step = TAU / n;
      for (let q = 0; q < n; q++) {
        const a = top + q * step + gap / 2, b = a + step - gap;
        arc(a - 0.04, b + 0.04, 'rgba(38,42,29,0.72)', 6.5);
        if (t.clipRefill) { arc(a, a + (b - a) * clamp(k * n - q, 0, 1), BUSY, 3.2); } else if (q < t.clipLeft) { arc(a, b, LIVE, 3.2); }
      }
    } else {
      arc(top, top + TAU, 'rgba(38,42,29,0.72)', 6.5);
      arc(top, top + TAU * k, ready ? LIVE : BUSY, 3.2);
    }
    if (!ready && t.reloadSpan >= 1) {
      g.font = `600 12px ${FONT.body}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(38,42,29,0.8)'; g.fillRect(x - 19, y + R + 7, 38, 16);
      g.fillStyle = P.cream; g.fillText(t.reloadLeft, x, y + R + 15.5);
    }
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
    this._drawReticle(g);
    if (this.minimap) { this.minimap.draw(this, dt); }
  }
}

/**
 * Boot straight away. Canvas text is redrawn every frame, so if the pixel
 * fonts arrive late they simply appear - nothing needs to wait for them,
 * and a font CDN that never answers can no longer hold the game hostage.
 */
export const VERSION = '2026.12.30-3';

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
