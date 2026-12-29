/*
 * GARRISON 3D: A TEST
 * ===================
 * One tank, one enemy, one corner of the map, to find out whether the game is better seen from
 * behind the turret than from above. The 2D game's files are used as they are (map, numbers, rules,
 * crews, sound); nothing in them knows this page exists.
 *
 *   block.js     the map stood up: streets, ruins, what stops a shell
 *   tanks.js     the two models and their armor as shapes
 *   crews.js     driving, gun laying, the enemy, shell against plate
 *   fx.js        smoke, fire, sparks       controls.js   keys, mouse, touch
 *   vendor/three.js   the 3D library, cut down to what is used (see README.md)
 */
import { Scene, PerspectiveCamera, WebGLRenderer, DirectionalLight, HemisphereLight, Fog, Color, Vector3, Mesh, SphereGeometry, ShaderMaterial, BackSide, PCFShadowMap, ACESFilmicToneMapping, SRGBColorSpace } from './vendor/three.js';
import { PLAYER_TANKS } from '../content/tanks.js';
import { CITY } from '../content/site.js';
import { TILE } from '../world/world.js';
import { Audio } from '../core/audio.js';
import { verdict, logLine } from '../entities/armor.js';
import { clamp, angleDelta } from '../core/rng.js';
import { buildBlock, planOf, ray, M } from './block.js';
import { Player, Foe, flight, leg, odds, strike3, G } from './crews.js';
import { Fx } from './fx.js';
import { Controls } from './controls.js';

const $ = (id) => document.getElementById(id);
const tile = (x, y) => [x, y + CITY.y];                                  // the city's own tiles, as in content/site.js
const HAZE = '#c9c1b1', FOV = 60, ZOOMS = [3, 5, 8], BACK = [6, 15];

/** Where you start, and the Tiger's round: the square, the two cross streets and the block between them. */
const START = { x: 45.0 * TILE, y: (34.4 + CITY.y) * TILE, angle: -Math.PI / 2 };
const BEAT = { id: 'tiger', model: 'tiger2', mode: 'patrol', leash: 3000, ai: { range: 380 }, route: [tile(56, 25.6), tile(45.4, 27.6), tile(44, 21), tile(44, 15), tile(52, 14.2), tile(61, 15.4), tile(59, 20.6)] };

class Game {
  constructor() {
    const small = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 500;
    this.small = small;
    this.view = $('view');
    this.gl = new WebGLRenderer({ canvas: this.view, antialias: !small, stencil: true, powerPreference: 'high-performance' });
    this.gl.toneMapping = ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.12; this.gl.outputColorSpace = SRGBColorSpace;
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = PCFShadowMap;
    this.sharp = Math.min(devicePixelRatio || 1, small ? 1.5 : 2); this.sharpest = this.sharp;

    this.scene = new Scene(); this.scene.fog = new Fog(HAZE, 70, 340); this.scene.background = new Color(HAZE);
    this.cam = new PerspectiveCamera(FOV, 1, 0.25, 700);
    this._light(small);

    const most = Math.min(this.gl.capabilities.maxTextureSize, small ? 2048 : 4096);
    this.block = buildBlock({ sharp: Math.min(small ? 1 : 2, most / 2080) });
    this.scene.add(this.block.group);
    this.fx = new Fx(this.scene, this.block, HAZE);
    this.audio = new Audio();

    this.me = new Player(this.block, 'of40', PLAYER_TANKS.of40, START);
    this.foe = new Foe(this.block, BEAT);
    this.foe.reset(); this.foe.x = BEAT.route[0][0] * TILE; this.foe.y = BEAT.route[0][1] * TILE; this.foe.comeBack(this.me, (q) => this._hidden(q));
    this.tanks = [this.me, this.foe];
    this.scene.add(this.me.model3.root, this.foe.model3.root);

    this.shells = []; this.flying = []; this.look = { yaw: START.angle, pitch: -0.06 }; this.back = small ? 9.5 : 10.5; this.zoom = 0; this.inScope = false; this.shake = 0;
    this.aim = new Vector3(); this.time = 0; this.score = [0, 0]; this.state = 'ready'; this.seenT = -99; this.stats = { fired: 0, hit: 0 };
    this.plan = planOf(this.block, 200); this.map = $('map'); this.map.width = this.plan.width * 2; this.map.height = this.plan.height * 2;
    this.controls = new Controls(this.view, {
      playing: () => this.state === 'play', pause: () => this.pause(), mute: () => this.mute(), reset: () => { this.me.home(); this.look.yaw = START.angle; },
    });
    for (const id of ['go', 'curtain']) { $(id).addEventListener('click', (e) => { if (id === 'go' || e.target === $('curtain')) { e.stopPropagation(); this.play(); } }); }
    $('pause').addEventListener('click', () => this.pause()); $('mute').addEventListener('click', () => this.mute());
    addEventListener('keydown', (e) => { if (e.code === 'Enter' && this.state !== 'play') { this.play(); } });
    addEventListener('resize', () => this.fit());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') { this.pause(); } });
    $('mute').classList.toggle('off', this.audio.muted);
    this.fit(); this._camera(0.016, true);
    this.frames = []; this.last = performance.now();
    this.gl.setAnimationLoop((t) => this.frame(t));
  }

  /* ------------------------------------------------------------------ the scene */

  _light(small) {
    const sky = new HemisphereLight('#c3cfd6', '#94876f', 1.75), sun = this.sun = new DirectionalLight('#ffdcae', 3.0);
    this.sunAt = new Vector3(-0.62, 0.56, -0.66).normalize();                         // low in the north-west: shadows fall as they do on the map
    sun.castShadow = true; sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    const R = small ? 42 : 58; Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 220 }); sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.06; this.shadowR = R;
    const dome = new Mesh(new SphereGeometry(600, 24, 12), new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false, uniforms: { low: { value: new Color(HAZE) }, high: { value: new Color('#8698a3') }, warm: { value: new Color('#ffdfae') }, sun: { value: this.sunAt } },
      vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 low, high, warm, sun; varying vec3 v;
        float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){ vec3 d = normalize(v); float y = max(d.y, 0.0); vec2 p = d.xz / (y + 0.18) * 1.3; float c = n(p) * 0.55 + n(p * 2.3 + 7.0) * 0.3 + n(p * 5.1) * 0.15;
          vec3 k = mix(low, high, smoothstep(0.02, 0.55, y)); k = mix(k, low * 1.08, smoothstep(0.45, 0.75, c) * 0.55 * smoothstep(0.0, 0.2, y));
          float s = max(dot(d, sun), 0.0); k += warm * (pow(s, 6.0) * 0.16 + pow(s, 60.0) * 0.35); gl_FragColor = vec4(k, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    dome.renderOrder = -1; dome.frustumCulled = false; this.dome = dome;
    this.scene.add(sky, sun, sun.target, dome);
  }

  fit() {
    const w = innerWidth, h = innerHeight;
    this.gl.setPixelRatio(this.sharp); this.gl.setSize(w, h, false);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    for (const t of this.tanks) { t.model3.rim.uniforms.size.value.set(w, h); }
  }

  /** Too slow? Draw fewer pixels, then softer shadows go. Never the other way within a visit, so it doesn't see-saw. */
  _pace(ms) {
    this.frames.push(ms); if (this.frames.length < 90) { return; }
    const f = this.frames.sort((a, b) => a - b), typical = f[45]; this.frames = [];
    $('fps').textContent = `${Math.round(1000 / typical)} fps`;
    if (typical < 21 || this.state !== 'play') { return; }
    if (this.sharp > this.sharpest * 0.56) { this.sharp = Math.max(this.sharpest * 0.55, this.sharp * (typical > 32 ? 0.7 : 0.85)); this.fit(); }
    else if (this.sun.castShadow && typical > 28) { this.sun.castShadow = false; }
  }

  /* ------------------------------------------------------------------ start, stop */

  play() {
    if (this.state === 'play') { return; }
    this.audio.start(); this.audio.resume(); this.controls.grab();
    this.controls.tap = false; this.state = 'play'; document.body.classList.add('playing'); $('go').textContent = 'BACK TO THE TANK'; this.last = performance.now();
  }

  pause() {
    if (this.state !== 'play') { return; }
    this.state = 'paused'; document.body.classList.remove('playing'); this.controls.release(); this.controls.firing = false;
    if (this.audio.engine) { this.audio.engineState(0, 0, this.me.spec); } this.audio.ctx?.suspend?.();
  }

  mute() { this.audio.start(); $('mute').classList.toggle('off', this.audio.toggleMute()); }

  frame(t) {
    const ms = t - this.last; this.last = t;
    if (ms <= 0) { return; }
    let dt = Math.min(0.1, ms / 1000);
    if (this.state === 'play') {
      this.time += dt; this._look(dt);
      const n = Math.ceil(dt / (1 / 60) - 0.15) || 1;
      for (let i = 0; i < n; i++) { this.update(dt / n); }
    } else if (this.state === 'ready') { this.look.yaw += dt * 0.05; }
    this._camera(dt);
    this.fx.lens(innerHeight * this.sharp, this.cam.fov); this.fx.step(this.state === 'paused' ? 0 : dt, this.cam.position);
    this._shadow();
    this._hud(dt);
    this.gl.render(this.scene, this.cam);
    if (ms < 400) { this._pace(ms); }
  }

  /** The shadow map follows you, a whole texel at a time so edges don't crawl. */
  _shadow() {
    const s = this.sun, step = (this.shadowR * 2) / s.shadow.mapSize.x * 4, f = this.dir ? 26 : 0, x = Math.round((this.me.x / M + (this.dir?.x || 0) * f) / step) * step, z = Math.round((this.me.y / M + (this.dir?.z || 0) * f) / step) * step;
    s.target.position.set(x, 0, z); s.position.set(x + this.sunAt.x * 110, this.sunAt.y * 110, z + this.sunAt.z * 110);
    this.dome.position.copy(this.cam.position);
  }

  /* ------------------------------------------------------------------ looking */

  _look(dt) {
    const [dx, dy] = this.controls.takeLook(dt), k = 0.0021 * (this.cam.fov / FOV) * (this.inScope ? 1.15 : 1), w = this.controls.takeWheel();
    this.look.yaw += dx * k; this.look.pitch = clamp(this.look.pitch - dy * k, -0.75, 0.42);
    const scope = this.controls.scoped && !this.me.dead;
    if (w) { if (this.inScope) { this.zoom = clamp(this.zoom - w, 0, ZOOMS.length - 1); } else { this.back = clamp(this.back + w * 1.2, ...BACK); } }
    if (scope !== this.inScope) {
      // go on looking at the same spot from the other eye
      this.inScope = scope; document.body.classList.toggle('scoped', scope);
      const from = this._eye(), d = this.aim.clone().sub(from).normalize();
      this.look.yaw = Math.atan2(d.z, d.x); this.look.pitch = clamp(Math.asin(d.y), -0.75, 0.42);
      this.audio.ui();
    }
    this.scopeK = scope;
  }

  get dirNow() { const { yaw, pitch } = this.look, c = Math.cos(pitch); return new Vector3(Math.cos(yaw) * c, Math.sin(pitch), Math.sin(yaw) * c); }

  _eye(dt = 0) {
    const me = this.me, d = this.dirNow;
    if (this.inScope) { return me.model3.point('turret', me.model3.d.sight); }
    const p = new Vector3(me.x / M, (me.high || 0) + 3.7, me.y / M), back = d.clone().negate(), far = this.back + (d.y > 0 ? d.y * 4 : 0);
    const block = ray(this.block, p, back, far + 0.6, { ground: false });
    let l = block ? Math.max(1.6, block.t - 0.6) : far;
    const floor = 0.9; if (p.y + back.y * l < floor) { l = Math.min(l, (floor - p.y) / back.y); }
    // out at once when something is behind you, back again gently
    this.reach = this.reach === undefined || l < this.reach ? l : this.reach + (l - this.reach) * (1 - Math.exp(-5 * dt));
    return p.addScaledVector(back, Math.min(l, this.reach));
  }

  _camera(dt) {
    const d = this.dir = this.dirNow, eye = this._eye(dt);
    this.shake *= Math.exp(-7 * dt);
    const s = this.shake * (this.inScope ? 0.35 : 1), w = this.time * 47;
    this.cam.position.copy(eye); this.cam.up.set(0, 1, 0);
    this.cam.lookAt(eye.x + d.x, eye.y + d.y + Math.sin(w) * s * 0.008, eye.z + d.z + Math.cos(w * 1.3) * s * 0.008);
    const fov = this.inScope ? FOV / ZOOMS[this.zoom] : FOV;
    if (this.cam.fov !== fov) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
    this.cam.updateMatrixWorld();
    this.me.model3.root.visible = !this.inScope;
  }

  /** The spot under the crosshair. */
  _findAim() {
    const d = this.dirNow, eye = this._eye(), skip = this.inScope ? 0.5 : Math.max(0, eye.distanceTo(new Vector3(this.me.x / M, eye.y, this.me.y / M)) - 1);
    const o = eye.addScaledVector(d, skip), h = ray(this.block, o, d, 300), f = this.foe.dead ? null : this.foe.model3.plateAt(o, d);
    const t = Math.min(h ? h.t : 300, f ? f.t : 300);
    this.aim.copy(o).addScaledVector(d, Math.max(4, t)); this.onFoe = !!f && f.t <= t + 1e-6;
  }

  _hidden(q) {
    const a = new Vector3(q.x / M, 2.2, q.y / M), b = new Vector3(this.me.x / M, 3.2, this.me.y / M), d = b.sub(a), l = d.length();
    return !!ray(this.block, a, d.normalize(), l, { ground: false });
  }

  /* ------------------------------------------------------------------ a tick */

  update(dt) {
    const { me, foe, controls: c, fx } = this;
    this._findAim();
    if (me.dead) {
      me.speed = 0; me.vx = me.vy = 0; me.pose(dt); me.backT -= dt;
      if (me.backT <= 0) { me.home(); this.look.yaw = START.angle; this.look.pitch = -0.06; this.shells = this.shells.filter((b) => b.team !== 'enemy'); }
    } else {
      me.step(dt, c.drive, c.turn, this.aim);
      if (me.thump > 0.15) { this.shake += me.thump * 3; this.audio.thud(me.thump); }
      if (c.takeFire() && me.reload <= 0) { this._fire(me); }
      this._dust(me, dt);
    }
    this.audio.engineState(me.speed01, me.dead ? 0 : Math.abs(me.throttle), me.spec);

    if (foe.dead) {
      foe.pose(dt); foe.backT -= dt;
      if (foe.backT <= 0) { fx.puff(foe.model3.point('body', [0, 1, 0]), 14, { spread: 3, size: 3, grow: 3, life: 2.5, c: [0.3, 0.28, 0.26], a: 0.5 }); foe.comeBack(me, (q) => this._hidden(q)); this.say(`Another ${foe.spec.name}`, 'somewhere round the block'); }
    } else {
      const shot = foe.live(dt, me);
      if (shot) { this.shells.push(shot); fx.muzzle(shot.p, shot.v.clone().normalize(), shot.gun); this.audio.enemyFire(foe.spec, this._px(shot.p)); this.warnT = 0.7; this.shake += 0.5; }
      this._dust(foe, dt);
    }
    if (!me.dead) { this._shove(me, foe); }
    this._shells(dt); this._turrets(dt);
    if (this.warnT > 0) { this.warnT -= dt; }

    this.lookT = (this.lookT || 0) - dt;
    if (this.lookT <= 0) { this.lookT = 0.1; this.visible = !foe.dead && this._sees(); if (this.visible) { this.seenT = this.time; this.seenAt = { x: foe.x, y: foe.y }; } }
    foe.model3.outline(this.visible ? '#e2521f' : '#262a1d', this.visible ? 2.4 : 1.3);
    // where a shell fired now would end up
    if (!me.dead) { const { o, d } = me.bore(); this.lands = flight(this.block, o, d.multiplyScalar(me.shellSpeed3), foe.dead ? [] : [foe], 0.62, 0.06); this.lands.odds = this.lands.tank ? odds(foe.spec, this.lands.plate, me.spec) : null; }
  }

  /** Metres to the 2D game's px, for how far off a sound is. */
  _px(p) { return Math.hypot(p.x * M - this.me.x, p.z * M - this.me.y); }

  _fire(tk) {
    const s = tk.shoot(); tk.reload = tk.reloadTime;
    this.shells.push(s); this.stats.fired++; this.shake += 2.6 * (this.inScope ? 1.6 : 1);
    this.fx.muzzle(s.p, s.v.clone().normalize(), s.gun); this.audio.fire(tk.spec);
  }

  /** Can you see any of it from where you are looking? */
  _sees() {
    const eye = this.cam.position, m = this.foe.model3;
    return [['turret', [0, 0.5, 0]], ['turret', [0, 0.9, 0]], ['body', [3, 1.3, 0]], ['body', [-3, 1.3, 0]], ['body', [0, 1.4, 1.4]], ['body', [0, 1.4, -1.4]]].some(([p, q]) => {
      const a = m.point(p, q), d = a.sub(eye), l = d.length(); return !ray(this.block, eye, d.normalize(), l, { ground: false });
    });
  }

  _shove(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r + 10;
    if (d >= min || d < 0.01) { return; }
    const p = min - d, nx = dx / d, ny = dy / d;
    const k = b.dead ? 1 : 0.8; a._move(-nx * p * k, -ny * p * k); if (!b.dead) { b._move(nx * p * 0.2, ny * p * 0.2); }
    if (Math.abs(a.speed) > 40) { this.audio.thud(0.7); this.shake += 1.5; } a.speed *= 0.7;
  }

  _dust(tk, dt) {
    tk.dustT = (tk.dustT || 0) - dt * (Math.abs(tk.speed) / M + Math.abs(tk.turnedBy || 0) / Math.max(dt, 1e-4) * 2);
    if (tk.dustT < 0) { tk.dustT = 1.1; const k = Math.random() < 0.5 ? -1 : 1, s = Math.sign(tk.speed) || 1, u = -3 * s, v = 1.4 * k, c = Math.cos(tk.angle), n = Math.sin(tk.angle); this.fx.dust(tk.x / M + u * c - v * n, tk.high || 0, tk.y / M + u * n + v * c, clamp(Math.abs(tk.speed) / tk.maxSpeed + 0.3, 0, 1)); }
    tk.puffT = (tk.puffT || 0) - dt;
    if (tk.puffT < 0 && !(tk === this.me && this.inScope)) { const w = Math.abs(tk.throttle || 0); tk.puffT = 0.24 - w * 0.12; this.fx.exhaust(tk.model3.point('body', [-3.4, 1.7, Math.random() < 0.5 ? 1.1 : -1.1]), w); }
  }

  /* ------------------------------------------------------------------ shells */

  _shells(dt) {
    const { me, foe, fx } = this;
    this.shells = this.shells.filter((b) => {
      const against = b.team === 'player' ? (foe.dead ? [] : [foe]) : (me.dead ? [] : [me]);
      const hit = leg(this.block, b.p, b.v, b.spent ? [] : against, dt);
      b.life -= dt;
      if (!hit) { b.p.addScaledVector(b.v, dt); b.p.y -= 0.5 * G * dt * dt; b.v.y -= G * dt; return b.life > 0; }
      if (hit.tank) {
        const r = this._strike(hit.tank, hit, b);
        if (r.result !== 'ricochet') { return false; }
        // off it goes, tumbling, with nothing left to hurt anybody
        const n = hit.plate.n; b.p.copy(hit.p).addScaledVector(n, 0.1); b.v.addScaledVector(n, -2 * b.v.dot(n)).multiplyScalar(0.42); b.v.x += (Math.random() - 0.5) * 18; b.v.y += Math.random() * 14; b.v.z += (Math.random() - 0.5) * 18; b.spent = true; b.life = 0.9;
        return true;
      }
      const w = hit.wall, col = w.prism ? (w.prism.kind === 'bags' ? [0.55, 0.47, 0.32] : [0.52, 0.44, 0.38]) : [0.5, 0.46, 0.39];
      if (!b.spent) {
        fx.wall(w, hit.d, b.gun, col);
        const d = this._px(hit.p); this.audio.thud(clamp(1 - d / 1100, 0.15, 1) * 1.4); this.shake += clamp(1.6 - d / 200, 0, 1.6);
        if (b.team === 'player') { foe.rouse(me); } 
      }
      return false;
    });
    for (let i = 0; i < 6; i++) { const b = this.shells[i]; fx.tracer(i, b && b.p, b && b.v); }
  }

  _strike(tk, hit, b) {
    const { fx, me, foe } = this, mine = tk === foe;
    let r = strike3(tk.spec, hit.plate, b);
    if (!mine && me.shield > 0) { r = { ...r, result: 'stopped', damage: 0 }; }
    fx.plate(hit.p, hit.plate.n, hit.d, r.result, b.gun); tk.model3.mark(hit.plate.part, hit.p, hit.plate.n, r.damage > 0);
    const near = clamp(1 - this._px(hit.p) / 1100, 0.3, 1);
    if (r.result === 'ricochet') { this.audio.ricochet(near, r.over); } else if (r.damage) { this.audio.hit(near); } else { this.audio.clang(near); }
    // the whole tank takes the blow
    const side = angleDelta(tk.angle, Math.atan2(hit.d.z, hit.d.x)); tk.rockV[0] -= Math.cos(side) * 0.45; tk.rockV[1] -= Math.sin(side) * 0.45;
    if (r.damage) { tk.hitFlash3 = 1; }
    const dead = tk.hp - r.damage < 1;
    this._log(mine ? 'dealt' : 'taken', logLine(r, mine ? foe.spec.name : b.spec.name, dead));
    if (mine) {
      if (r.damage) { this.stats.hit++; }
      foe.rouse(me);
      this._note(r.damage ? `−${r.damage}` : verdict(r), r.damage ? (dead ? 'kill' : 'good') : 'bad');
      foe.hurt(r.damage);
      if (dead) { this.score[0]++; foe.dead = true; foe.backT = 9; this._wreck(foe, hit.d); this.say(`${foe.spec.name} destroyed`, 'the next one is on its way'); }
    } else {
      me.calm = 0; this.shake += r.damage ? 6 : 3.5; this.struck = { a: Math.atan2(b.from.z - me.y / M, b.from.x - me.x / M), t: 2.2, bad: !!r.damage };
      if (r.damage) { me.hp -= r.damage; this.audio.hurt(); this.redT = 0.5; } else { this._note(verdict(r), 'saved'); }
      if (dead) { me.hp = 0; me.dead = true; me.backT = 4.5; this.score[1]++; this._wreck(me, hit.d); this.controls.toggled = this.controls.hold = false; this.say('Knocked out', 'back to the south street in a moment'); }
    }
    return r;
  }

  /** It burns, and the turret goes where it likes. */
  _wreck(tk, d) {
    const m = tk.model3, p = m.point('body', [0, 1.6, 0]);
    this.fx.blow(p); this.audio.boom(this._px(p)); this.shake += clamp(9 - this._px(p) / 120, 2, 9);
    m.look.char.value = 0.93; tk.speed = 0;
    tk.blown = { v: new Vector3(d.x * 1.6 + (Math.random() - 0.5) * 2, 8.5, d.z * 1.6 + (Math.random() - 0.5) * 2), w: new Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4) };
    this.fx.burn(() => m.point('body', [-0.4, 1.7, 0]), tk === this.me ? 4.4 : 8.8, 1.1);
  }

  _turrets(dt) {
    for (const tk of this.tanks) {
      const b = tk.blown, t = tk.model3.turret;
      if (!b || b.still) { continue; }
      // thrown in the hull's own axes: near enough, for something that lands beside it
      const v = b.v.clone().applyAxisAngle(new Vector3(0, 1, 0), tk.angle);
      b.v.y -= G * 1.5 * dt; t.position.addScaledVector(v, dt); t.rotation.x += b.w.x * dt; t.rotation.y += b.w.y * dt; t.rotation.z += b.w.z * dt;
      const out = Math.hypot(t.position.x / 3.6, t.position.z / 1.9) > 1, floor = out ? 0.5 : 1.75;
      if (b.v.y < 0 && t.position.y < floor) { t.position.y = floor; if (b.v.y < -3.5) { b.v.y *= -0.22; b.v.x *= 0.5; b.v.z *= 0.5; b.w.multiplyScalar(0.4); this.audio.thud(clamp(1 - this._px(tk.model3.point('body', [0, 0, 0])) / 900, 0.2, 1)); } else { b.still = true; } }
    }
  }

  /* ------------------------------------------------------------------ what you are told */

  say(a, b) { $('toast').innerHTML = `<b>${a}</b><span>${b}</span>`; $('toast').classList.add('on'); clearTimeout(this.toastT); this.toastT = setTimeout(() => $('toast').classList.remove('on'), 3200); }

  _note(text, tone) { const n = $('note'); n.textContent = text; n.className = `note ${tone}`; void n.offsetWidth; n.classList.add('on'); }

  _log(which, l) {
    const ul = $('log'), li = document.createElement('li'); li.className = `${which} ${l.tone}`;
    li.innerHTML = `<b>${which === 'dealt' ? 'you hit' : 'you were hit'}: ${l.outcome}</b><span>${l.why}</span>`;
    ul.prepend(li); while (ul.children.length > 4) { ul.lastChild.remove(); }
  }

  /** A point in the scene to the screen: [x, y] in CSS px, or null behind you. */
  _screen(p) { const q = p.clone().project(this.cam); return q.z > 1 || q.z < -1 ? null : [(q.x * 0.5 + 0.5) * innerWidth, (-q.y * 0.5 + 0.5) * innerHeight]; }

  _hud(dt) {
    const { me, foe } = this, put = (el, p) => { if (!p) { el.style.opacity = 0; return; } el.style.opacity = 1; el.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`; };
    const playing = this.state === 'play';
    // the gun's own mark: where it points now, against where you are looking
    const mark = $('gun'), l = this.lands;
    put(mark, playing && l && !me.dead ? this._screen(l.p) : null);
    const o = l && l.odds, plate = $('plate');
    mark.dataset.odds = o ? o.say : ''; mark.dataset.ready = me.reload <= 0 ? '1' : '';
    const short = l && !l.tank && !l.sky && this.aim.distanceTo(me.model3.point('gun', [0, 0, 0])) - l.p.distanceTo(me.model3.point('gun', [0, 0, 0])) > 6 && me.off < 0.03;
    mark.classList.toggle('short', !!short);
    if (o) { const p = l.plate; plate.textContent = `${p.part} ${p.face} · ${Math.round(o.worth)} mm · ${{ through: 'goes through', maybe: 'might go through', no: 'too thick', skip: 'will skip off' }[o.say]}`; plate.dataset.odds = o.say; } else { plate.textContent = short ? 'something in the way' : ''; plate.dataset.odds = short ? 'no' : ''; }
    $('ring').style.strokeDashoffset = me.reload > 0 ? (me.reload / me.reloadTime).toFixed(3) : 0;
    $('load').textContent = me.reload > 0 ? me.reloadLeft : 'READY'; $('load').classList.toggle('ready', me.reload <= 0);
    $('hp').style.transform = `scaleX(${clamp(me.hp / me.maxHp, 0, 1)})`; $('hpn').textContent = Math.ceil(me.hp);
    $('kmh').textContent = Math.round(Math.abs(me.speed) * 0.45); $('score').textContent = `${this.score[0]} : ${this.score[1]}`;
    $('range').textContent = this.aim ? `${Math.round(this.aim.distanceTo(new Vector3(me.x / M, 2, me.y / M)))} m` : ''; $('power').textContent = `${ZOOMS[this.zoom]}×`;
    // the Tiger's tag
    const tag = $('tag'); let at = null;
    if (playing && this.visible && !foe.dead) { at = this._screen(foe.model3.point('body', [0, 3.9, 0])); if (at && (at[0] < -60 || at[0] > innerWidth + 60)) { at = null; } if (at) { at[1] = Math.max(at[1], 78); } }
    put(tag, at);
    if (at) { $('tagBar').style.transform = `scaleX(${clamp(foe.hp / foe.maxHp, 0, 1)})`; $('tagInfo').textContent = `${Math.round(Math.hypot(foe.x - me.x, foe.y - me.y) / M)} m`; }
    // does it see you?
    const eyes = !me.dead && !foe.dead && foe.seen; $('seen').classList.toggle('on', playing && eyes); $('seen').textContent = foe.reload <= 0.8 && eyes ? 'IT SEES YOU · LOADED' : 'IT SEES YOU';
    // where that came from
    const s = this.struck; if (s) { s.t -= dt; $('from').style.opacity = clamp(s.t, 0, 1); $('from').style.transform = `rotate(${angleDelta(this.look.yaw, s.a)}rad)`; $('from').classList.toggle('bad', s.bad); if (s.t <= 0) { this.struck = null; } }
    this.redT = Math.max(0, (this.redT || 0) - dt); $('red').style.opacity = me.dead ? 0.35 : this.redT * 1.1 + (me.hp < me.maxHp * 0.3 ? 0.16 : 0);
    this.planT = (this.planT || 0) - dt; if (this.planT <= 0) { this.planT = 0.06; this._plan(); }
  }

  _plan() {
    const g = this.map.getContext('2d'), p = this.plan, { me, foe } = this;
    const X = (x) => (x / M - p.ox) * p.k, Y = (y) => (y / M - p.oz) * p.k;
    g.setTransform(2, 0, 0, 2, 0, 0); g.drawImage(p, 0, 0);
    const x = X(me.x), y = Y(me.y), half = Math.atan(Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect);
    g.fillStyle = 'rgba(200,83,45,0.20)'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 70, this.look.yaw - half, this.look.yaw + half); g.fill();
    const tank = (tk, c, a) => { g.save(); g.globalAlpha = a; g.translate(X(tk.x), Y(tk.y)); g.rotate(tk.angle ?? 0); g.fillStyle = c; g.strokeStyle = '#262a1d'; g.lineWidth = 1; g.beginPath(); g.rect(-5.5, -3.4, 11, 6.8); g.fill(); g.stroke(); g.restore(); if (tk.turret !== undefined) { g.globalAlpha = a; g.strokeStyle = '#262a1d'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(X(tk.x), Y(tk.y)); g.lineTo(X(tk.x) + Math.cos(tk.turret) * 10, Y(tk.y) + Math.sin(tk.turret) * 10); g.stroke(); g.globalAlpha = 1; } };
    const ago = this.time - this.seenT;
    if (!foe.dead && ago < 8) { if (this.visible) { tank(foe, '#c8532d', 1); } else { g.globalAlpha = 1 - ago / 8; g.strokeStyle = '#c8532d'; g.lineWidth = 2; g.beginPath(); g.arc(X(this.seenAt.x), Y(this.seenAt.y), 6, 0, 7); g.stroke(); g.globalAlpha = 1; } }
    tank(me, '#5f6b3c', 1);
  }
}

function start() {
  const wait = $('wait');
  try {
    window.__g3 = new Game();
    wait.remove(); $('go').disabled = false; $('go').textContent = 'TAKE THE TANK';
  } catch (e) {
    console.error(e);
    const able = !!document.createElement('canvas').getContext('webgl2');
    wait.textContent = able ? `It didn't start: ${e.message}` : 'No 3D graphics (WebGL 2) in this browser. Turning on hardware acceleration in its settings may help; the 2D game is on the front page.';
  }
}
// let the page paint its curtain before the city is built
requestAnimationFrame(() => setTimeout(start, 30));
