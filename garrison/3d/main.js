/*
 * GARRISON
 * ========
 * The page at /garrison/ (garrison/index.html). The whole map of the main page, its crews and its page pads, seen
 * from behind the turret instead of from above. What it once shared with the main page (map, numbers,
 * rules, crews, sound) are copies of its own in base/: the two games have no file in common.
 *
 *   block.js     the map stood up: streets, ruins, rooms, river, and what stops a shell
 *   tanks.js     the models and their armor as shapes
 *   garage.js    your tanks in the Motor Pool    quests.js, tree.js  the tech tree: what is yours, and its screen
 *   pads.js      the pads that open pages       beasts.js    the bestiary
 *   trace.js     tracks, scorch marks, trails, snow
 *   crews.js     driving, gun laying, the enemy      gunnery.js   how true guns shoot, zeroing and shell drop, the marks of the sight, rangefinder, cruise control: every number
 *   shells.js    the kinds of shell, and shell against plate
 *   battle.js    five against five: the bots, the line-ups, who has won    live.js  the same against players: the queue, and the other side's tanks
 *   maps.js      the grounds that is fought on: field.js, steppe.js  the steppe, its plan and its looks    valley.js, winter.js  the valley    vineyard.js, summer.js  the vineyard    plot.js, stage.js  what both are made with
 *   spotting.js  the rules of spotting, with every number    spotted.js  who looks at what    ghosts.js  a tank that is only half seen
 *   scars.js     what shells leave on the armor (its pictures: scarart.js)    hits.js      the hit markers    pile.js  the tanks' markers, one over another: what a hit did, at a glance
 *   fx.js        smoke, fire, sparks       controls.js   keys, mouse, touch
 *   vendor/three.js   the 3D library, cut down to what is used (see README.md)
 */
import { Scene, PerspectiveCamera, WebGLRenderer, DirectionalLight, HemisphereLight, Fog, Color, Vector3, Mesh, SphereGeometry, ShaderMaterial, BackSide, PCFShadowMap, ACESFilmicToneMapping, SRGBColorSpace } from './vendor/three.js';
import { ENEMY_TANKS, PLAYER_TANKS } from './base/content/tanks.js';
import { ENEMIES } from './base/content/site.js';
import { TILE } from './base/world/world.js';
import { Audio } from './base/core/audio.js';
import { Mixer } from './mixer.js';
import { clamp, angleDelta } from './base/core/rng.js';
import { buildBlock, planOf, ray, M } from './block.js';
import { Player, Foe, leg, BACK as BACK_SHARE } from './crews.js';
import { KINDS, GLANCE, rounds, odds, strike3, blast, reach } from './shells.js';
import { BREAK } from './modules.js';
import { press } from './hulls.js';
import { Rams, touch } from './base/entities/ram.js';
import { breech, dry, notch, crunch, debris, bite } from './feel.js';
import { RANGE, RIDES, BACK as BACK_IN, inRange, buildTargetsOn, paintRange } from './range.js';
import { Pads, PAD_WAIT } from './pads.js';
import { Garage, lastTank } from './garage.js';
import { Beasts } from './beasts.js';
import { Quests, QUESTS } from './quests.js';
import { TreeScreen, tally } from './tree.js';
import { Marks, Trails, Snow } from './trace.js';
import { SEE, haze, PLAIN } from './far.js';
import { Battle } from './battle.js';
import { names, groundOf, raze } from './stage.js';
import { clearView } from './country.js';
import { MAPS, picked, pick, next } from './maps.js';
import { Live } from './live.js';
import { load, save, loadJSON, saveJSON } from './base/core/storage.js';
import { Fx } from './fx.js';
import { Spotted } from './spotted.js';
import { G, RANGEFINDER, CRUISE, STOP, step as geared, pace, rounded, zeroed, sighted, marks } from './gunnery.js';
import { SPOT, CLASSES, ROUND_MARK } from './spotting.js';
import { Hits, CRIT } from './hits.js';
import { Pile } from './pile.js';
import { paintings } from './scars.js';
import { Controls } from './controls.js';

const $ = (id) => document.getElementById(id);
/** What is running, as index.html asks for it. */
const VERSION = new URL(import.meta.url).searchParams.get('v') || '?';
const HAZE = '#c9c1b1', FOV = 60, ZOOMS = [2, 4, 8, 16, 25], BACK = [6, 15];
/** What a thing in the city is made of, for the dust it gives. */
const STUFF = { bags: 'bags', tent: 'bags', wreck: 'steel', trap: 'steel', press: 'steel', wagon: 'tree', crate: 'tree', bench: 'tree', shelf: 'tree', post: 'tree' };
const NEAR = 24;                               // m: from behind the turret, for a spot closer than this the gun climbs no further toward your line of sight
/** The marks of spotting.js, for the map. */
const MARK = Object.fromEntries([['', ROUND_MARK], ...Object.entries(CLASSES).map(([k, c]) => [k, c.path])].map(([k, d]) => [k, new Path2D(d)]));
const AWAY = 30;                                                         // s before a crew you knocked out has a new tank, as in 2D
const DROWN = 5;                                                         // s a tank lasts in water deeper than it can ford: the site owner's number
const EXPOSED = 8;                                                       // s after hitting somebody that the rear is no shelter, as in 2D
const TICK = 1 / 60;                                                     // s: the sums are done at this pace and no other, whatever the screen does
/** The aiming circle is the true spread at every zoom, bloom and all: any shell lands inside it. Only where that would be too small to see is it this many px from the middle instead. */
const CIRCLE = 4;
const RAM = 1.5;                        // what a crash costs against the main page's rule, whose tanks go nearly twice as fast: the same share of health at full speed
/** How the eye behind the tank rides: m/s² it follows at once, how stiffly it catches up with the rest, how slowly bumps reach it, m it may trail. */
const RIDE = { hold: 26, stiff: 13, bumps: 5, far: 1.1 };

/** A picture, smaller. */
const shrunk = (from, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, w, h); return c; };

/** What a blow of `n` really takes off a tank: no more than it has left. Whatever is shown or counted goes by this (the owner, December 2026). */
const taken = (tk, n) => { const left = Math.max(0, Math.ceil(tk.hp)); return n && tk.hp - n < 1 ? left : n; };

class Game {
  constructor() {
    const small = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 500;
    this.small = small;
    this.view = $('view');
    this.gl = new WebGLRenderer({ canvas: this.view, antialias: !small, stencil: true, powerPreference: 'high-performance' });
    this.gl.toneMapping = ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.12; this.gl.outputColorSpace = SRGBColorSpace;
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = PCFShadowMap;
    this.sharp = Math.min(devicePixelRatio || 1, small ? 1.5 : 2); this.sharpest = this.sharp;

    this.scene = new Scene(); this.scene.fog = new Fog(HAZE, 1, 2); this.scene.background = new Color(HAZE);
    this.cam = new PerspectiveCamera(FOV, 1, 0.4, 2200);
    this._light(small);

    this.block = buildBlock({ sharp: small ? 0.6 : 1 }); this.start = this.block.world.spawn;
    this.scene.add(this.block.group);
    this.fx = new Fx(this.scene, this.block, HAZE);
    this.audio = new Audio(); this.hits = new Hits(); this.pile = new Pile(); paintings();

    this.quests = new Quests({ won: (id) => this._won(id), moved: () => this._quest() }); const mine = lastTank(this.quests); this.garage = new Garage(this.block, this.scene, $('signs'), mine, this.quests);
    this.me = new Player(this.block, mine, PLAYER_TANKS[mine], this.start, this.garage.models[mine]);
    this.foes = ENEMIES.map((def, i) => Object.assign(new Foe(this.block, def), { tag: this._tag() }));
    this.foes.push(...buildTargetsOn(this.block).map((f, i) => Object.assign(f, { tag: this._tag() }))); paintRange(this.scene, this.block.ground);
    this.tanks = [this.me, ...this.foes]; this.allies = []; this.battle = null;                            // the last two: battle.js
    for (const f of this.foes) { this.scene.add(f.model3.root); }
    this.spots = new Spotted(this);
    for (const f of this.foes) { f.tag.name.textContent = f.spec.name; }
    this.marks = new Marks(this.scene, this.block.ground); this.trails = new Trails(this.scene); this.snow = new Snow(this.scene, small ? 260 : 620);
    this.pads = new Pads(this.block, this.scene, $('signs'), RIDES.map((r) => ({ ...r, go: r.go || [this.start.x / TILE, this.start.y / TILE, this.start.angle] })));

    this.shells = []; this.flying = []; this.look = { yaw: this.start.angle, pitch: -0.06 }; this.side = { yaw: 0, pitch: 0 }; this.back = clamp(+load('garrison3d.back') || (small ? 9.5 : 10.5), ...BACK); this.zoom = this.opens = ZOOMS.indexOf(matchMedia('(pointer: coarse)').matches ? 4 : 2); this.inScope = false; this.shake = 0; this.sway = { x: [0, 0, 0], v: [0, 0, 0], ride: 0 };
    this.rams = new Rams(RAM); this.aim = new Vector3(); this.layTo = this.dirNow; this.time = 0; const was = loadJSON('garrison3d.score'); this.score = [0, 1].map((i) => (was && was[i] > 0 ? Math.floor(was[i]) : 0)); this.state = 'ready'; this.reachM = small ? SEE.small : SEE.reach; haze(this.scene, this.reachM); this.showT = 0; this.stats = { fired: 0, hit: 0, px: 0, opened: 0, ...loadJSON('garrison3d.stats') }; this.logs = { dealt: [], taken: [] }; this.swapT = 0;
    this.plan = planOf(this.block, small ? 1.5 : 2); this.map = $('map'); this.chart = $('chart');
    this.controls = new Controls(this.view, {
      playing: () => this.state === 'play', pause: () => this.pause(), mute: () => this.mute(), reset: () => { if (this.battle) { this.say('No way back', 'in a 5v5 you fight on from where you are'); return; } this.me.home(); this.look.yaw = this.start.angle; }, chart: () => this.unfold(), teams: (on) => this.list(on), loose: (on) => document.body.classList.toggle('loose', on), beasts: () => { if (!this.tree.open) { this.beasts.toggle(!this.beasts.open); } }, tree: () => { if (!this.beasts.open) { this.tree.toggle(); } }, log: () => $('log').classList.toggle('shut'), gear: (by) => this._gear(by), throttle: () => { this.me.cruise = STOP; }, sight: () => this._sight(), find: () => this._find(), zero: () => this._zero(), same: () => { if (this.live.waiting) { this.live.only(); } }, take: () => { if (this.battle && this.me.dead) { this.battle.ask(); } else if (this.live.asks) { this.live.now(); } else { this._mend(); } }, mend: () => this._mend(), shell: (i) => this._arm(i),
    });
    for (const id of ['go', 'curtain']) { $(id).addEventListener('click', (e) => { if (id === 'go' || e.target === $('curtain')) { e.stopPropagation(); this.play(); } }); }
    this.beasts = new Beasts(this); $('beastsGo').addEventListener('click', (e) => { e.stopPropagation(); this.beasts.toggle(true); }); $('logGo').addEventListener('click', () => $('log').classList.toggle('shut'));
    this.tree = new TreeScreen(this, this.quests); for (const id of ['treeGo', 'treeEnd', 'tTree', 'quest']) { $(id).addEventListener('click', (e) => { e.stopPropagation(); this.tree.toggle(true); }); } this._quest();
    $('fightGo').addEventListener('click', (e) => { e.stopPropagation(); if (this.battle) { this.leave(); } else { this.fight(); } }); $('again').addEventListener('click', () => { const live = this.battle && this.battle.net; this.leave(); if (live) { this.live.join(); this.play(); } else { this.fight(); } });
    this.fielded = new Set(); this.live = new Live(this); $('duelGo').addEventListener('click', (e) => { e.stopPropagation(); this.live.toggle(); if (this.live.waiting) { this.play(); } }); $('enough').addEventListener('click', () => { this.leave(); this.play(); }); $('loadBack').addEventListener('click', () => { $('loading').className = ''; });
    for (const k of ['click', 'touchstart']) { $('startNow').addEventListener(k, (e) => { e.preventDefault(); this.live.now(); }, { passive: false }); $('sameNow').addEventListener(k, (e) => { e.preventDefault(); this.live.only(); }, { passive: false }); $('take').addEventListener(k, (e) => { e.preventDefault(); if (this.battle) { this.battle.ask(); } }, { passive: false }); }
    $('sameGo').addEventListener('click', (e) => { e.stopPropagation(); this.live.only(); });
    this._named(); this._maps();
    $('pause').addEventListener('click', () => this.pause()); $('mute').addEventListener('click', () => this.mute());
    addEventListener('keydown', (e) => { if (this.beasts.open) { if (e.code === 'Escape') { this.beasts.toggle(false); } return; } if (this.tree.open) { if (e.code === 'Escape') { this.tree.toggle(false); } return; } if (this.battle && this.battle.phase === 'done') { if (e.code === 'Escape') { this.leave(); } return; } if (e.code === 'Enter' && this.state !== 'play' && e.target === document.body) { this.play(); } });
    addEventListener('resize', () => this.fit());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play') { this.pause(); } });
    $('mute').classList.toggle('off', this.audio.muted); this.mixer = new Mixer(this);
    this.fit(); this._camera(0.016, true);
    addEventListener('pageshow', (e) => { if (e.persisted && this.state === 'left') { this.state = 'paused'; document.body.classList.remove('left'); this.controls.keys.clear(); this.pads.back(); } });
    this.frames = [];
  }

  /** Build the map behind the curtain, a slice at a time, so nothing is left to be made while you play. A phone starts with what is near, and builds the rest while you read, or as you come to it. */
  async ready(tell) {
    const { x, y } = this.start, near = this.small ? 150 : Infinity, all = this.block.jobs.filter((j) => Math.hypot(j.x - x / M, j.z - y / M) < near).length;
    for (let n = 0; this.block.work(x / M, y / M, 60, near); n++) { tell(1 - this.block.jobs.filter((j) => Math.hypot(j.x - x / M, j.z - y / M) < near).length / all); await new Promise((r) => setTimeout(r)); }
    // the crews learn every way through now, not on the first chase
    for (const f of this.foes) { this.block.world.nav.nearest(f.x, f.y, 1e4, () => false); this.block.world.nav.path(f.x, f.y, x, y - 400); } await new Promise((r) => setTimeout(r));
    this._show(1); this._camera(0.016, true); await this._warm(); this.last = performance.now();
    this.gl.setAnimationLoop((t) => this.frame(t));
  }

  /** Every crew that is about: the enemy's, and in a 5v5 your own. */
  get crews() { return this.allies.length ? [...this.foes, ...this.allies] : this.foes; }
  /** Whom the picture follows: you, or once you are out of a 5v5 the friend you look on over. */
  get seat() { const b = this.battle; return b && this.me.dead && b.watch ? b.watch : this.me; }

  /** The page is loaded and the city is built. Until then there is no way into anything. */
  open5() { this.built = true; for (const id of ['go', 'fightGo', 'duelGo', 'treeGo', 'beastsGo']) { $(id).disabled = false; } this._entry(); this.live._paint(); }

  /**
   * The maps `ids` (maps.js), whole, down to the last stone and with the graphics card told of them, before anybody can move, shoot or be
   * shot on one; then `then`. Takes a few seconds the first time and nothing after that. A phone keeps only the last one.
   */
  async field5(ids, then) {
    const due = ids.filter((id) => !this.fielded.has(id)); if (!due.length) { then(); return; } if (this.loading || !this.built) { return; }
    const wait = () => new Promise((r) => (document.hidden ? setTimeout(r) : requestAnimationFrame(() => setTimeout(r)))), box = $('loading'), tell = (k) => { $('loadingHow').textContent = `${Math.round(((due.indexOf(on) + k) / due.length) * 100)}%`; }; let on = due[0];
    this.play(); this.loading = true; box.className = 'on'; tell(0);
    try {
      for (on of due) {
        await wait(); await wait(); const b = groundOf(this, MAPS[on]), { west, east } = b.starts, all = Math.max(1, b.jobs.length), at = b.world.pxW / 2 / M; tell(0.1);
        while (b.work(at, at, document.hidden ? 1e9 : 40)) { tell(0.1 + 0.7 * (1 - b.jobs.length / all)); await wait(); }
        b.world.nav.path(west[2][0] * TILE, west[2][1] * TILE, east[2][0] * TILE, east[2][1] * TILE); tell(0.85); await wait();
        const hid = b.group.visible; b.group.visible = true; this.gl.compile(this.scene, this.cam); let n = 0; for (const t of b.tiles) { if (t.near) { this.gl.initTexture(t.near.material.map); } if (++n % 8 === 0 && !document.hidden) { tell(0.85 + 0.15 * (n / b.tiles.length)); await wait(); } } b.group.visible = hid;
        this.fielded.add(on);
      }
    } catch (e) { console.error(e); this.loading = false; raze(this, on); box.className = 'on failed'; this.pause(); $('loadAgain').onclick = () => this.field5(ids, then); return; }
    this.loading = false; this.last = performance.now(); box.className = ''; then();
  }

  /** Into a 5v5, in the tank you are in; and out of it again, to the Motor Pool. */
  fight(map = next(), flip = Math.random() < 0.5) { if (this.battle || this.state === 'left') { return; } this.live.quit(); if (!this.fielded.has(map)) { this.field5([map], () => this.fight(map, flip)); return; } if (this.me.dead) { this.me.home(); } this.enter(new Battle(this, { map, flip })); this.say('Five against five', `${MAPS[map].name} · last side standing · nothing mends`); }
  enter(battle) { this.battle = battle; this.fit(); this.gl.compile(this.scene, this.cam); this._entry(); this.welcomed = true; this.play(); }
  leave() { if (this.battle) { this.pause(); this.battle.end(); this._entry(); this.room = 'hub'; const id = this.next; this.next = null; if (id) { this.drive(id); } } }
  /** Your tank outside a 5v5, whatever you fight in just now: the one you came in, or the one you have chosen since for the next game. */
  get own() { return (this.battle && (this.next || this._came)) || this.me.model; }
  get _came() { return this.live.own || this.battle.mine.model; }
  choose(id) { if (!this.battle || !this.quests.yours(id)) { return; } this.next = id === this._came ? null : id; this.garage.keep(id); this.audio.ui(); }
  /** Which ground the next 5v5 against bots is on: buttons on the card. */
  _maps() {
    const all = [['', 'any'], ...Object.values(MAPS).map((m) => [m.id, m.name.replace('the ', '')])];
    $('maps').replaceChildren(...all.map(([id, name]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name.toUpperCase(); b.setAttribute('aria-pressed', `${picked() === id}`); b.addEventListener('click', (e) => { e.stopPropagation(); pick(id); this._maps(); this.audio.ui?.(); }); return b; }));
  }
  _entry() { if (this.built) { $('fightGo').textContent = this.battle ? 'LEAVE THE 5v5' : '5v5'; } }

  /** Everything the graphics card has to be told once, told now: else the first look at each thing would hold a picture up. */
  async _warm() {
    this.gl.compile(this.scene, this.cam); let n = 0; { const q = paintings(); await q.done; this.gl.initTexture(q.color); this.gl.initTexture(q.lie); }
    for (const t of this.block.tiles) { this.gl.initTexture(t.near.material.map); if (++n % 12 === 0) { await new Promise((r) => setTimeout(r)); } }
  }

  /** What is worth drawing from here: near things, and only the crews inside the haze. */
  _show(dt) {
    this.showT -= dt; if (this.showT > 0) { return; } this.showT = 0.2;
    const { x, z } = this.cam.position, zoom = this.inScope ? ZOOMS[this.zoom] : 1, fine = Math.min(this.reachM, (this.small ? 55 : 80) * (this.lean ? 0.6 : 1) * zoom);
    // the more it magnifies the less it takes in: whole trees far off, but only where it points
    this.block.show(x, z, this.reachM, fine, zoom > 2 ? { x: this.dir.x, z: this.dir.z, near: 50, wide: Math.cos(0.12 + Math.atan(Math.tan((this.cam.fov * Math.PI) / 360) * Math.max(1, this.cam.aspect))) } : null);
    for (const f of this.crews) { const d = Math.hypot(f.x / M - x, f.y / M - z); f.near = d < this.reachM; const k = f.fine ? 1.1 : 1, j = f.links ? 1.1 : 1; f.fine = d < 75 * zoom * k; f.links = d < 42 * zoom * j; f.model3.fineLines(f.fine, f.links); f.far3 = d > PLAIN * zoom; f.model3.cast.visible = !f.far3; }
    if (!this.battle) { this.garage.show(x, z, zoom, this.reachM); }
  }

  /* ------------------------------------------------------------------ the scene */

  _light(small) {
    const sky = this.sky = new HemisphereLight('#c3cfd6', '#94876f', 1.75), sun = this.sun = new DirectionalLight('#ffdcae', 3.0);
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
    for (const m of [this.me.model3, ...this.crews.map((f) => f.model3), ...Object.values(this.garage.models)]) { m.rim.uniforms.size.value.set(w, h); }
  }

  /** Too slow? Draw fewer pixels, then plainer trees and no grass, then less of the distance (far.js), then no shadows. Never the other way within a visit, so it doesn't see-saw. */
  _pace(ms) {
    this.frames.push(ms); if (this.frames.length < 90) { return; }
    const f = this.frames.sort((a, b) => a - b), typical = f[45]; this.frames = [];
    $('fps').textContent = `${Math.round(1000 / typical)} fps`;
    if (typical < 21 || this.state !== 'play') { return; }
    if (this.sharp > this.sharpest * 0.56) { this.sharp = Math.max(this.sharpest * 0.55, this.sharp * (typical > 32 ? 0.7 : 0.85)); this.fit(); }
    else if (!this.lean) { this.lean = true; this.block.grass.off(); }
    else if (this.reachM > SEE.least) { this._reach(SEE.least); }
    else if (this.sun.castShadow && typical > 28) { this.sun.castShadow = false; }
    else if (this.small && typical > 34 && this.reachM > SEE.last) { this._reach(SEE.last); }
  }

  /** See less far, a step at a time. */
  _reach(to) { this.reachM = Math.max(to, this.reachM - 200); haze(this.scene, this.reachM); this.showT = 0; }

  /* ------------------------------------------------------------------ start, stop */

  play() {
    if (!this.built || this.state === 'play' || this.state === 'left' || (this.battle && this.battle.phase === 'done')) { return; }
    this.mixer.end(); this.audio.start(); this.audio.resume(); this.audio.prepare([this.me.spec], 3); this.audio.prepare([...Object.values(ENEMY_TANKS), ...Object.values(PLAYER_TANKS)]); this.state = 'play'; document.activeElement?.blur?.(); this.controls.grab();
    this.controls.tap = false; document.body.classList.add('playing'); $('go').textContent = 'BACK TO THE TANK'; this.last = performance.now();
    if (!this.welcomed) { this.welcomed = true; this.say('The Motor Pool', 'shoot a tank to take it · stand on a pad to open its page'); this.room = 'hub'; }
  }

  /** The bestiary opens over a stopped game, and shuts back into it if that is where it was opened from. */
  beastsOpen(on) { if (on) { this.resumeTo = this.wasPlaying; } else if (this.resumeTo) { this.play(); } this.wasPlaying = false; document.body.classList.toggle('beasts', on); }

  pause() {
    if (this.state !== 'play') { return; }
    saveJSON('garrison3d.stats', this.stats); this.quests.save(); save('garrison3d.back', this.back.toFixed(2));
    $('heard').textContent = `Version ${VERSION} · sight ${this.inScope ? `open at ${this.power}×` : 'shut'} · ${this.controls.said}`;
    this.state = 'paused'; document.body.classList.remove('playing'); this.unfold(false); this.list(false); this.controls.release(); this.controls.firing = false;
    if (this.audio.engine) { this.audio.engineState(0, 0, this.me.spec); } this.audio.ctx?.suspend?.();
  }

  /** The big map. */
  unfold(on = !this.open) { this.open = on; document.body.classList.toggle('chart', on); if (on) { this._chart(); } }

  /** Both teams of the 5v5: who is in what, and what they have done. Up while Tab is held; on a phone, until the next tap. */
  list(on = !this.listed) {
    if (on && !this.battle) { this.say('Team lists are for the 5v5', 'M shows the map'); return; }
    this.listed = on; document.body.classList.toggle('listed', on); if (on) { this.battle.list('usNow', 'themNow'); }
  }

  /** Standing on a pad long enough: off to its page. */
  _leave(t) {
    this.audio.fanfare(); this.fx.sparks(new Vector3(t.x / M, 1, t.y / M), new Vector3(0, 1, 0), 60, 16, [0.95, 0.75, 0.4]);
    this.stats.opened++; saveJSON('garrison3d.stats', this.stats);
    this.say(t.label, t.blurb || ''); this.state = 'left'; document.body.classList.add('left'); this.controls.release(); this.audio.engineState(0, 0, this.me.spec);
    setTimeout(() => { location.href = t.href; }, 650);
  }

  /** A pad that sets you down somewhere else on the map. */
  _ride({ go: [x, y, a], fight }) {
    if (fight) { this.fight(); return; }
    const { me } = this;
    this.fx.puff(me.model3.point('body', [0, 1, 0]), 10, { spread: 3, size: 2, grow: 3, life: 1.4, a: 0.4 });
    me.x = x * TILE; me.y = y * TILE; me.angle = me.turret = me.wasA = a; me.yaw = 0; me.cruise = STOP; me.speed = me.spin = me.vx = me.vy = 0; me.high = undefined; me.pose(0);
    this.look.yaw = a; this.look.pitch = -0.06; this.reach = undefined; this.marks.lift(); this.swapT = 0.3; this.letGo = true; this.audio.ui();
  }

  mute() { this.audio.start(); $('mute').classList.toggle('off', this.audio.toggleMute()); this.mixer.paint(); }

  frame(t) {
    const ms = t - this.last; this.last = t;
    if (ms <= 0 || this.loading) { return; }
    // against a player nothing waits: not for the mouse, nor behind the pause card
    const net = this.battle && this.battle.net && this.battle.phase !== 'done', on = this.state === 'play' || (net && this.state === 'paused'), rest = this.state === 'paused' && !net;
    let dt = Math.min(0.1, ms / 1000);
    const still = this.state === 'play' && this.controls.still() && !net; if (still && !this.stillT) { this.stillT = t; } else if (!still) { this.stillT = 0; }
    if (still && t - this.stillT > 400 && this.stillT > 0) { this.stillT = -1; this.say('One moment', 'the browser is giving the mouse back'); }
    if (on && !still) {
      if (this.state === 'play') { this._look(dt); } else { this.controls.rest(); }
      // whole ticks only; what is left over says how far between the last two of them this picture is
      if (net) { this._catchUp(ms / 1000); } else {
        this.spare = (this.spare || 0) + dt; let n = 0;
        while (this.spare > TICK * 0.999 && n < 7) { this.spare -= TICK; n++; this.time += TICK; this.update(TICK); }
        this.spare = clamp(this.spare, 0, TICK);
      }
      this._between(this.spare / TICK);
    } else if (this.state === 'ready') { this.look.yaw += dt * 0.05; }
    for (const k of this.tanks) { k.model3.wind(); }
    this._camera(dt); this._show(dt);
    { const p = this.seat.model3.root.position; this.block.trees.draw(this.cam.position, p); clearView(this.inScope, p.x, p.z, dt); }
    this.block.work(this.seat.x / M, this.seat.y / M, this.state === 'play' && !(this.battle && this.battle.held) ? 3 : 14);
    this.fx.lens(innerHeight * this.sharp, this.cam.fov, this.inScope ? Math.min(16, ZOOMS[this.zoom] * 2) : 0, this.scene.fog); this.fx.step(rest ? 0 : dt, this.cam.position);
    this._shadow(); this.snow.step(rest ? 0 : dt, this.cam, innerHeight * this.sharp); this.trails.step(on ? dt : 0, this.shells);
    for (let i = 0; i < this.fx.streaks.length; i++) { const b = this.shells[i], out = b && b.inside <= 0; this.fx.tracer(i, out && (b.at || b.p), out && b.v); }
    this._hud(dt);
    if (this.beasts.open) { this.beasts.step(dt); } this.tree.step(dt);
    this.spots.paint(rest ? 0 : dt); this.gl.render(this.scene, this.cam);
    if (ms < 400) { this._pace(ms); }
  }

  /** Against a player every tick counts: as many as it takes, up to what this machine can do; what it can't is told to the battle. */
  _catchUp(s) {
    this.spare = (this.spare || 0) + Math.min(s, 1); const t0 = performance.now(), { battle } = this; if (s > 1) { battle.skip(s - 1); }
    while (this.spare > TICK * 0.999 && this.battle === battle) { this.spare -= TICK; this.time += TICK; this.update(TICK); if (performance.now() - t0 > 60) { break; } }
    if (this.spare > TICK) { const n = Math.floor(this.spare / TICK); battle.skip(n * TICK); this.spare -= n * TICK; }
    this.spare = clamp(this.spare, 0, TICK);
  }

  /** News from the server while no pictures are drawn, as in a tab behind another: the battle goes on all the same. */
  unseen() {
    const b = this.battle, t = performance.now(), ms = t - this.last; if (!b || !b.net || this.loading || b.phase === 'done' || ms < 120 || !['play', 'paused'].includes(this.state)) { return; }
    this.last = t; if (document.hidden) { this.controls.rest(); } this._catchUp(ms / 1000); this.fx.step(Math.min(0.1, ms / 1000), this.cam.position); this.trails.step(ms / 1000, this.shells);
  }

  /** Show everything `k` of the way from the tick before to the last one. */
  _between(k) {
    this.k = k; for (const t of this.tanks) { if (t === this.me || t.near) { t.model3.blend(k); } }
    for (const b of this.shells) { b.at = b.was ? (b.at || new Vector3()).lerpVectors(b.was, b.p, k) : null; }
  }

  /** The shadow map follows you, a whole texel at a time so edges don't crawl. */
  _shadow() {
    // a strong sight looks past the shadows round your own tank: they go where it looks
    const out = this.inScope && ZOOMS[this.zoom] >= 8 ? clamp(this.aim.distanceTo(this.cam.position) - 12, 26, this.reachM) : 26; this.shadeAt = this.shadeAt === undefined || Math.abs(out - this.shadeAt) > 25 ? out : this.shadeAt;
    // moved by whole texels across the light's own picture: any other step makes every edge shimmer
    const s = this.sun, step = (this.shadowR * 2) / s.shadow.mapSize.x * 4, f = this.dir ? this.shadeAt : 0, at = this.seat.model3.root.position, x = at.x + (this.dir?.x || 0) * f, z = at.z + (this.dir?.z || 0) * f, A = this.shadeAxes ||= (() => { const n = this.sunAt, u = new Vector3(0, 1, 0).cross(n).normalize(); return [u, n.clone().cross(u)]; })();
    const p = new Vector3(x, this.block.ground.hill(x, z), z); for (const a of A) { const q = p.dot(a); p.addScaledVector(a, Math.round(q / step) * step - q); }
    s.target.position.copy(p); s.position.copy(p).addScaledVector(this.sunAt, 110);
    this.dome.position.copy(this.cam.position);
  }

  /* ------------------------------------------------------------------ looking */

  _look(dt) {
    const [dx, dy] = this.controls.takeLook(dt), k = 0.0021 * (this.cam.fov / FOV) * (this.inScope ? 1.15 : 1), w = this.controls.takeWheel();
    // held for a look round: only the eye turns, the gun stays on what it was sent to; let go, and the view swings back
    const free = this.controls.down('KeyC') && !this.me.dead, side = this.side;
    if (free) { side.yaw += dx * k; side.pitch = clamp(this.look.pitch + side.pitch - dy * k, -0.75, 0.6) - this.look.pitch; }
    else {
      this.look.yaw += dx * k; this.look.pitch = clamp(this.look.pitch - dy * k, -0.75, this.inScope ? 0.8 : 0.42);
      if (side.yaw || side.pitch) { side.yaw = angleDelta(0, side.yaw) * Math.exp(-16 * dt); side.pitch *= Math.exp(-16 * dt); if (Math.abs(side.yaw) + Math.abs(side.pitch) < 0.004 || this.controls.scoped) { side.yaw = side.pitch = 0; } }
    }
    if (free !== this.wasFree) { this.wasFree = free; document.body.classList.toggle('free', free); }
    const scope = this.controls.scoped && !this.me.dead && !free;
    // put down, or in another tank, the sight goes back to its first step (the owner's wish); a look round doesn't put it down
    if (!this.controls.scoped || this.me.dead || this.zoomOf !== this.me.model) { this.zoom = this.opens; this.zoomOf = this.me.model; }
    if (w) { if (scope) { const was = this.zoom; this.zoom = clamp(this.zoom - w, 0, ZOOMS.length - 1); if (this.zoom !== was) { notch(this.audio); } } else { this.back = clamp(this.back + w * 1.2, ...BACK); } }
    if (scope !== this.inScope) {
      // go on looking at the same spot from the other eye
      this.inScope = scope; document.body.classList.toggle('scoped', scope);
      const from = this._from(), d = this.aim.clone().sub(from).normalize(); this.far = null;
      this.look.yaw = Math.atan2(d.z, d.x); this.look.pitch = clamp(Math.asin(d.y), -0.75, scope ? 0.8 : 0.42);
      this.audio.ui();
    }
    this.scopeK = scope;
  }

  /** Shift, or the button on a phone: the sight up or down. Knocked out you have none; asked for just as you climb into another tank, it is up there (Battle.take). */
  _sight() {
    const { controls: c, me } = this; if (me.dead) { this.sightT = performance.now(); return; }
    // by what you see: if it isn't up, it goes up, and a look round that is still on ends
    const up = c.scoped && !c.down('KeyC'); c.keys.delete('KeyC'); c.toggled = !up; if (up) { c.hold = false; }
  }

  /** Where you aim, and where you look: the same but for a look round. */
  get dirNow() { return this._dir(this.look.yaw, this.look.pitch); }
  get viewNow() { return this._dir(this.facing, this.look.pitch + this.side.pitch); }
  get facing() { return this.look.yaw + this.side.yaw; }
  _dir(yaw, pitch) { const c = Math.cos(pitch); return new Vector3(Math.cos(yaw) * c, Math.sin(pitch), Math.sin(yaw) * c); }

  /** The middle the eye behind the tank swings round: over the turret, and a little behind when the tank is stopped short or thrown. */
  _pivot() {
    const seat = this.seat, at = seat.model3.root.position, s = this.sway, k = s.p ? this.k ?? 1 : 1, on = (i) => (s.p ? s.p[i] + (s.x[i] - s.p[i]) * k : s.x[i]);
    return new Vector3(at.x + on(0), at.y + on(1) + Math.max(3.4, seat.model3.d.roof + 1.34), at.z + on(2));
  }

  /** A point on the line you look along, near the tank: down the gun itself in the scope, so what it sees a shell can reach. */
  _from() { if (this.inScope) { return this.me.model3.point('gun', [0, 0, 0]); } const p = this._pivot(); p.y += this.raised || 0; return p; }

  /** Where the eye is. */
  _eye(dt) {
    const me = this.seat; if (this.inScope) { return this._from(); }
    const d = this.viewNow, p = this._pivot(), back = d.clone().negate(), far = this.back + Math.max(0, me.model3.d.roof - 2.45) * 3 + (d.y > 0 ? d.y * 4 : 0), g = this.block.ground;
    const [wall, soon] = this._room(p, back, far); let l = Math.min(wall, soon);
    // never under the ground: nearer when you look up from it, higher where there is a hill behind you
    const floor = me.model3.root.position.y + 0.9; if (p.y + back.y * l < floor) { l = Math.max(1, Math.min(l, (floor - p.y) / back.y)); }
    // drawn in as something comes up behind you, at once only if it is there already; out again when it has been clear for a moment
    if (this.reach === undefined) { this.reach = l; } this.held = (this.held || 0) - dt;
    if (l < this.reach) { this.reach = Math.min(wall, this.reach + (l - this.reach) * (1 - Math.exp(-20 * dt))); this.held = 0.3; } else if (this.held <= 0) { this.reach += (l - this.reach) * (1 - Math.exp(-4 * dt)); }
    p.addScaledVector(back, this.reach); this.raised = Math.max(0, g.hill(p.x, p.z) + 0.9 - p.y); p.y += this.raised; return p;
  }

  /**
   * How far back the eye has room for: [what is right behind it, what is about to be]. The first is a line down the middle and
   * four round it, too wide apart to slip through a window together. The second looks further out to the sides, and the
   * further out a wall is the more room it leaves.
   */
  _room(p, back, far) {
    const h = Math.hypot(back.x, back.z) || 1, r = { x: -back.z / h, z: back.x / h }; let wall = far, soon = far;
    const look = (u, v) => { const w = ray(this.block, { x: p.x + r.x * u, y: p.y + v, z: p.z + r.z * u }, back, far + 0.6, { ground: false }); return w && w.kind !== 'post' ? Math.max(1.6, w.t - 0.6) : far; };
    for (const [u, v] of [[0, 0], [0.75, 0], [-0.75, 0], [0, 0.55], [0, -0.55]]) { wall = Math.min(wall, look(u, v)); }
    for (const u of [1.05, 1.4, 1.8, 2.3, 2.9]) { for (const s of [u, -u]) { soon = Math.min(soon, look(s, 0) + (u - 0.75) * 3.6); } }
    return [wall, soon];
  }

  /** The eye keeps some of its way when the tank is stopped, rammed or thrown up, and catches up in a third of a second. */
  _sway(dt) {
    const s = this.sway, me = this.seat, at = me.model3.root.position, bump = me.bumps ? me.bumps[0] : 0; s.p = [...s.x];
    const now = [at.x, at.y - bump, at.z], v = s.at ? now.map((q, i) => (q - s.at[i]) / dt) : null; s.at = now;
    if (!v || Math.hypot(...v) > 60) { s.v = [0, 0, 0]; s.w = null; s.x = [0, 0, 0]; s.p = null; s.ride = bump; s.y = 0; return; }
    if (s.w) { const a = v.map((q, i) => q - s.w[i]), n = Math.hypot(...a), over = Math.max(0, n - RIDE.hold * dt) / (n || 1); for (let i = 0; i < 3; i++) { s.v[i] -= a[i] * over; } } s.w = v;
    s.ride += (bump - s.ride) * (1 - Math.exp(-RIDE.bumps * dt)); const y = s.ride - bump; s.x[1] -= s.y || 0; s.y = y;
    for (let i = 0; i < 3; i++) { s.v[i] += (-RIDE.stiff * RIDE.stiff * s.x[i] - 2 * RIDE.stiff * s.v[i]) * dt; s.x[i] = clamp(s.x[i] + s.v[i] * dt, -RIDE.far, RIDE.far); }
    s.x[1] += y;
  }

  _camera(dt) {
    const d = this.dir = this.viewNow, eye = this._eye(dt);
    this.shake *= Math.exp(-7 * dt);
    // a blow moves the eye and tips the picture round its middle, but never turns it: the crosshair stays where you put it
    const s = Math.min(9, this.shake), w = performance.now() * 0.047, side = this.inScope ? 0 : Math.sin(w * 1.3) * s * 0.016, up = this.inScope ? 0 : Math.sin(w) * s * 0.016, roll = Math.sin(w * 0.8) * s * (this.inScope ? 0.0018 : 0.0012), h = Math.hypot(d.x, d.z) || 1;
    this.cam.position.set(eye.x - (d.z / h) * side, eye.y + up, eye.z + (d.x / h) * side); this.cam.up.set(-(d.z / h) * roll, 1, (d.x / h) * roll);
    this.cam.lookAt(this.cam.position.x + d.x, this.cam.position.y + d.y, this.cam.position.z + d.z);
    const fov = this.inScope ? (Math.atan(Math.tan((FOV * Math.PI) / 360) / ZOOMS[this.zoom]) * 360) / Math.PI : FOV, close = this.inScope ? 1 : 0.4;
    if (this.cam.fov !== fov) { this.cam.fov = fov; this.cam.near = close; this.cam.updateProjectionMatrix(); this.showT = 0; }
    this.cam.updateMatrixWorld();
    this.me.model3.root.visible = !this.inScope;
  }

  /**
   * A distance that follows another without leaping: it glides along with small changes, waits a moment before it believes a big one
   * (a trunk, a gap, the edge of a wall going by) and then goes there quickly. `sure`: no need to wait.
   */
  _glide(s, to, sure, dt) {
    if (!s) { return { d: to, p: to, wait: 0 }; } s.p = s.d;
    const r = Math.log(to / s.d);
    if (Math.abs(r) < 0.05) { s.wait = 0; s.d += (to - s.d) * (1 - Math.exp(-25 * dt)); } else { s.wait += dt; if (sure || s.wait > 0.065) { s.d *= Math.exp(r * (1 - Math.exp(-15 * dt))); } }
    return s;
  }

  /** What the line under the crosshair meets, as far as `far` m: { o, d, t, tank, over }, `t` Infinity for nothing but sky. A tank your side hasn't noticed isn't there. */
  _under(far) {
    const d = this.dirNow, o = this._from().addScaledVector(d, this.inScope ? 0.5 : -1), h = ray(this.block, o, d, far);
    let t = h ? h.t : Infinity, tank = false, over = null;
    for (const f of this.crews) { if (!f.near || f === this.seat || !this.spots.shows(f)) { continue; } const p = f.model3.root.position, u = (p.x - o.x) * d.x + (p.y + 1.4 - o.y) * d.y + (p.z - o.z) * d.z; if (u < -6 || u > Math.min(t, far) + 6 || Math.hypot(o.x + d.x * u - p.x, o.y + d.y * u - p.y - 1.4, o.z + d.z * u - p.z) > 7) { continue; } const q = f.model3.plateAt(o, d); if (q && q.t < t) { t = q.t; tank = true; over = f; } }
    for (const f of this.garage.list) { if (f.near) { const q = f.model3.plateAt(o, d); if (q && q.t < t) { t = q.t; tank = true; } } }
    return { o, d, t, tank, over };
  }

  /** The spot under the crosshair, and where that sends the gun. */
  _findAim(dt = TICK) {
    const far = Math.max(SEE.reach, this.reachM), { o, d, t, tank, over } = this._under(far); this.over = over;
    this.far = this._glide(this.far, clamp(t, 4, far), tank, dt);
    this.aim.copy(o).addScaledVector(d, this.far.d);
    this._layTo(o, d, tank);
  }

  /**
   * The direction the gun is sent in: its own line of sight, and above that what its zero asks for. How far it is to the spot under the crosshair never lifts the gun for the
   * shell's drop: that is yours to range. In the sight you look from inside the gun, so the two lines are one. From behind the turret you look from a couple of
   * metres above it, and there its line runs to the spot you look at. (Laid level with your line instead, or to meet it where the gun is zeroed, it shot into the ground
   * short of near targets, and metres over far ones after something close had been ranged: the owner, December 31, 2026.)
   * But a spot right in front of the tank is above the gun, and to hit it the gun would have to point at the sky: it goes no further up from your line of sight than it needs to for a
   * spot NEAR away. Closer than that it strikes the wall lower, where its own mark is.
   */
  _layTo(o, d, tank) {
    const { me } = this, to = this.layTo.copy(d);
    if (!this.inScope) {
      const g = me.model3.point('gun', [0, 0, 0]), level = Math.hypot(d.x, d.z) || 1e-6; to.copy(this.aim).sub(g); let flat = Math.hypot(to.x, to.z);
      if (flat < 3) { to.x = (d.x / level) * 3; to.z = (d.z / level) * 3; flat = 3; }
      const over = Math.max(0, o.y + (d.y / level) * Math.hypot(g.x - o.x, g.z - o.z) - g.y), up = Math.asin(clamp(d.y, -1, 1)) + Math.atan(over / (tank ? NEAR / 5 : NEAR));
      to.y = Math.min(to.y, Math.tan(up) * flat); to.normalize();
    }
    zeroed(to, me.zero, me.shellSpeed3);
  }

  /* ------------------------------------------------------------------ rangefinder, cruise control */

  /** Right click: how far is what is under the crosshair now? The answer takes a moment, whatever you do meanwhile, and zeroes the gun. */
  _find() {
    const { me } = this; if (me.dead || this.lase) { return; }
    const { o, d, t } = this._under(this.reachM), m = t < Infinity ? o.addScaledVector(d, t).distanceTo(me.model3.point('gun', [0, 0, 0])) : null;
    this.lase = { by: me, t: RANGEFINDER.delay, m: m && rounded(m) }; this.found = null; notch(this.audio);
  }

  /** The rangefinder at work. */
  _finds(dt) {
    if (this.found && (this.found.t -= dt) <= 0) { this.found = null; } const q = this.lase; if (!q) { return; }
    if (q.by !== this.me || this.me.dead) { this.lase = null; return; } q.t -= dt; if (q.t > 0) { return; }
    this.lase = null; this.found = { m: q.m, t: RANGEFINDER.shows }; if (q.m) { this.me.zero = q.m; this.audio.ui(); } else { dry(this.audio); }
  }

  /** V: the gun back to 0. */
  _zero() { if (this.me.zero) { this.me.zero = 0; notch(this.audio); } this.found = null; }

  /** R and F: a step up or down. */
  _gear(by) { const { me } = this, was = me.cruise; if (me.dead) { return; } me.cruise = geared(was, by); if (me.cruise !== was) { notch(this.audio); } }

  /** m/s the cruise control asks for. */
  get cruising() { const { me } = this, top = me.maxSpeed / M; return this.state === 'play' ? pace(me.cruise, top, top * BACK_SHARE) : 0; }

  _hidden(q) {
    const a = new Vector3(q.x / M, this.block.ground.hill(q.x / M, q.y / M) + 2.2, q.y / M), b = new Vector3(this.me.x / M, (this.me.high || 0) + 3.2, this.me.y / M), d = b.sub(a), l = d.length();
    return !!ray(this.block, a, d.normalize(), l);
  }

  /* ------------------------------------------------------------------ a tick */

  update(dt) {
    const { me, crews: foes, controls: c, fx, battle } = this;
    for (const t of this.tanks) { t.model3.back(); if (t === me || t.near) { t.model3.keep(); } } for (const b of this.shells) { b.was = b.p.clone(); }
    this.k = 1;
    if (me.exposedT > 0) { me.exposedT -= dt; } if (this.swapT > 0) { this.swapT -= dt; }
    if (this.letGo && !c.firing && !c.down('Space')) { this.letGo = false; }                       // just picked a tank: lift the trigger first
    if (me.dead) {
      me.speed = 0; me.vx = me.vy = 0; me.backT -= dt;
      if (me.backT <= 0 && !battle) { me.home(); this.look.yaw = this.start.angle; this.look.pitch = -0.06; this.reach = undefined; this.shells = this.shells.filter((b) => b.team !== 'enemy'); }
    } else {
      this._within(me, dt);
      if (!me.dead) { if (battle && battle.held) { me.step(dt, 0, 0, null); } else { me.step(dt, this._throttle(), c.turn, this.layTo, this.cruising); } if (battle) { me.calm = 0; } }
      if (me.knock > 1.5) { this._bump(me, me.knock, me.model3.point('body', [me.speed < 0 ? -3.2 : 3.2, 0.8, 0]), false); } me.knock = 0;
      this._dust(me, dt); this._fell(me, true); this._drown(dt); this.stats.px += Math.abs(me.speed) * dt; this.quests.tell('km', (Math.abs(me.speed) * dt) / M / 1000);
      if (Math.abs(me.speed) > 20 || Math.abs(me.turnedBy) > 0.004) { this.marks.tread(me.x / M, me.y / M, me.angle, me.model3.d); }
      if (!battle) { this.pads.step(dt, me, { tick: (n) => this.audio.tick(n), shut: (t) => { this.audio.denied(); this.say(t.label, (t.locked || 'sealed').toLowerCase()); }, open: (t) => this._leave(t), go: (t) => this._ride(t) }); }
    }
    this.audio.engineState(me.speed01, me.dead ? 0 : Math.abs(me.throttle), me.spec);
    this.block.trees.step(dt); if (this.battle !== battle) { return; }                                       // off to a 5v5 just now

    for (const foe of foes) { this._crew(foe, dt); }
    for (let i = 0; i < foes.length; i++) { const a = foes[i]; if (!me.dead) { this._shove(me, a); } if (!a.dead) { for (let k = i + 1; k < foes.length; k++) { this._shove(a, foes[k]); } } else if (battle) { for (let k = i + 1; k < foes.length; k++) { if (!foes[k].dead) { this._shove(foes[k], a); } } } }
    // now that everybody stands where they will stand: your hull, your eye, the spot you look at, and only then the gun
    for (const f of foes) { f.resettle(); }
    if (me.dead) { me.pose(dt); } else { me.lie(dt); } me.moved = false;
    this._sway(dt); this._findAim(dt);
    if (!me.dead) { me.lay(dt, this.layTo); if (c.tap && me.reload > 0.15 && me.reloadSpan > 1) { dry(this.audio); } if (c.takeFire() && !this.letGo && this.swapT <= 0 && me.reload <= 0 && !(battle && battle.held)) { this._fire(me); } }
    if (this.wasLoading && me.reload <= 0 && !me.dead) { breech(this.audio); } this.wasLoading = me.reload > 0 && me.reloadSpan > 1; this._bites(me, dt);
    this._shells(dt); this._turrets(dt); if (battle) { battle.step(dt); }
    this._finds(dt);
    if (!me.dead) { this.lands = this._sees(); this.lands.odds = SPOT.calculator && this.lands.tank && this.lands.tank.lvl === 4 && !this.lands.tank.parked && !this.lands.tank.dead && !this.lands.tank.ally ? odds(this.lands.plate, me.round) : null; }
    this._reads(dt); this.spots.step(dt);
  }

  /** What the throttle is at. On a phone a thumb that only steers doesn't take over from the cruise control, one that pushes does. */
  _throttle() { const { me, controls: c } = this; if (me.cruise !== STOP && !c.down('KeyW', 'KeyS')) { if (Math.abs(c.stick[1]) < 0.5) { return 0; } me.cruise = STOP; } return c.drive; }

  /**
   * What the gun's own line of sight is on: straight on from the gun, at the range it is zeroed to where the shell will be, and elsewhere above or below it. It says
   * nothing of how far that is, nor whether a shell gets there: that is for the rangefinder and the marks of the sight.
   */
  _sees() {
    const { me } = this, far = Math.max(SEE.reach, this.reachM), { o, d } = me.bore(), w = ray(this.block, o, sighted(d, me.zero, me.shellSpeed3), far); let t = w ? w.t : far, tank = null, plate = null;
    for (const f of [...this.crews.filter((f) => f.near && this.spots.shows(f)), ...this.garage.list.filter((f) => f.near)]) { const h = f.model3.plateAt(o, d); if (h && h.t < t) { t = h.t; tank = f; plate = h; } }
    return { p: o.addScaledVector(d, t), tank, plate, wall: tank ? null : w, sky: !tank && !w };
  }

  /** What the sight magnifies. */
  get power() { return ZOOMS[this.zoom]; }

  /** A crew's turn. */
  _crew(foe, dt) {
    const { me, fx } = this;
    if (foe.dead) {
      if (foe.near) { foe.pose(dt); } foe.backT -= dt;
      if (foe.backT <= 0 && !foe.comeBack(me, (q) => this._hidden(q))) { foe.backT = 1; } else if (!foe.dead) { this.spots.forget(foe); }
    } else {
      this._within(foe, dt); if (foe.dead) { return; }
      const held = this.battle && this.battle.held && !foe.remote; if (!held && !foe.remote && !foe.dummy) { this.spots.watch(foe, dt); } if (held) { foe.reload = Math.max(0, foe.reload - dt); foe.pose(dt); } const shot = this.battle ? (held ? null : foe.live(dt)) : foe.live(dt, me, this.foes, foe.near);
      if (shot) { this.shells.push(shot); this.spots.fired(foe); if (this.battle && this.battle.net) { this.battle.fired(shot); } fx.muzzle(shot.tip, shot.v.clone().normalize(), shot.gun); this.audio.enemyFire(foe.spec, this._px(shot.p)); this.shake += clamp(0.8 - this._px(shot.p) / 1200, 0, 0.5); }
      if (foe.near) { if (this._px(foe.model3.root.position) < 350 * M && this.spots.shows(foe)) { this._dust(foe, dt); } this._fell(foe); }
    }
  }

  /** Trees in the way go over. */
  _fell(tk, mine) {
    if (Math.abs(tk.speed) < 8 || (!mine && this.time < (tk.fellT || 0))) { return; } tk.fellT = this.time + 0.1;
    if (this.block.trees.push(tk.x / M, tk.y / M, tk.angle, tk.angle + (tk.speed < 0 ? Math.PI : 0))) { this.audio.thud(clamp(0.6 - this._px({ x: tk.x / M, z: tk.y / M }) / 900, 0, 0.5)); if (mine) { tk.speed *= 0.86; this.shake += 0.8; } }
  }

  /** Metres to the 2D game's px, for how far off a sound is. */
  _px(p) { return Math.hypot(p.x * M - this.seat.x, p.z * M - this.seat.y); }

  _fire(tk) {
    const s = tk.shoot(), gun = s.gun; tk.spend();
    this.shells.push(s); this.spots.fired(tk); if (this.battle && this.battle.net) { this.battle.fired(s); } this.stats.fired++; this.shake += (gun > 150 ? 5.5 : gun > 90 ? 2.6 : 0.8) * (this.inScope ? 1.6 : 1);
    this.fx.muzzle(s.tip, s.v.clone().normalize(), s.gun); this.audio.fire(tk.spec);
  }

  /** What the marks on the screen go by. They follow what is there, but don't flicker with it: see _glide(), and a color or a word has to hold for a moment. */
  _reads(dt) {
    const l = this.lands, me = this.me, g = me.model3.point('gun', [0, 0, 0]); if (me.dead || !l) { this.reach3 = null; this.word = null; return; }
    this.reach3 = this._glide(this.reach3, clamp(l.p.distanceTo(g), 1, Math.max(SEE.reach, this.reachM)), !!l.tank, dt);
    const o = l.odds, parked = l.tank && l.tank.parked, friend = l.tank && l.tank.ally && !l.tank.dead, short = !l.tank && !this.inScope && me.off < 0.03 && this._blocked(g);
    const foe = l.tank && !parked && !friend && !l.tank.dead ? l.tank : null, dim = this.over && !this.over.dead && !this.over.ally && this.over.lvl < 3;
    const now = { say: o ? o.say : foe && foe.lvl === 4 ? 'plain' : parked ? 'mine' : friend ? 'friend' : dim ? 'dim' : short ? 'short' : '', plate: o || (foe && foe.lvl === 4) ? l.plate.name : parked || friend ? l.tank.spec.name : '', mm: foe && !o ? Math.round(l.plate.mm) : o ? Math.round(o.say === 'burst' ? taken(l.tank, o.harm) : o.worth) : 0, off: o && o.off < 1 && o.say !== 'no' ? Math.round((o.off || 0) * 20) * 5 : 0 }, w = this.word ||= { ...now, t: 0, u: 0 };
    w.u -= dt;
    if (now.say === w.say && now.plate === w.plate) { w.t = 0; if ((now.mm !== w.mm || now.off !== w.off) && w.u <= 0) { w.mm = now.mm; w.off = now.off; w.u = 0.15; } }
    else { w.t += dt; if (w.t > (w.say && !now.say ? 0.12 : 0.06)) { Object.assign(w, now, { t: 0, u: 0.15 }); } }
  }

  /** Behind the turret you look over what the gun, lower down, looks into: is anything between it, at `g`, and the spot under the crosshair? */
  _blocked(g) { const d = this.aim.clone().sub(g), l = d.length(); return l > 8 && !!ray(this.block, g, d.normalize(), l - 6); }

  /** Where the gun's own mark goes: along its line of sight as it lies just now, on what that meets. In the sight that is the middle once the gun has caught up with you. */
  _mark() {
    const m = this.me.model3, g = m.point('gun', [0, 0, 0]), l = this.reach3.p + (this.reach3.d - this.reach3.p) * (this.k ?? 1), p = sighted(m.point('gun', [m.d.muzzle, 0, 0]).sub(g).normalize(), this.me.zero, this.me.shellSpeed3).multiplyScalar(l).add(g);
    return { p, l };
  }

  /** Two hulls that touch (hulls.js). The first touch in a while is a crash; what follows is pushing. */
  _shove(a, b) {
    const hit = press(a, b); if (a === this.me && !b.ally) { this._ram(b, hit); } if (!hit) { return; }
    const met = a.met ||= new Map(), last = met.get(b) ?? -9; met.set(b, this.time);
    if (this.time - last > 0.5 && hit.closing > 0.8) { this._crash(a, b, hit); }
  }

  /** You and an enemy, touching (`hit`, from press) or not: what a crash costs either, by the main page's rule. Wrecks and enemies among themselves don't count. */
  _ram(foe, hit) {
    const { me, battle } = this; if (me.dead || foe.dead || me.shield > 0) { return; }
    const far = Math.hypot(foe.x - me.x, foe.y - me.y) > 300, r = this.rams.meet(me, foe, hit ? 0 : far ? 99 : Math.max(0.01, touch(me, foe).gap / M), hit ? hit.closing : 0, this.time); if (!r) { return; }
    if (battle && battle.net) { battle.rammed(foe, r, hit); return; }
    r.a = taken(me, r.a); r.b = taken(foe, r.b);
    const [mine, its] = r.tons, down = me.hp - r.a < 1, gone = foe.hp - r.b < 1, row = (damage, dead, t) => ({ ram: true, damage, dead, speed: r.speed, tons: t, thin: [] });
    if (!foe.dummy) { me.exposedT = EXPOSED; foe.rouse(me); } me.calm = 0;
    this._told('dealt', foe, foe.spec.name, row(r.b, gone, [mine, its])); this._told('taken', foe, foe.spec.name, row(r.a, down, [its, mine]));
    foe.hitFlash3 = me.hitFlash3 = 1; const d = new Vector3(hit.nx, 0, hit.ny); this._harm(foe, r.b, d, me, 'ram'); this._harm(me, r.a, d.clone().negate(), battle ? foe : me, 'ram');
  }

  /** Two tanks ran into each other at `closing` m/s. */
  _crash(a, b, { closing, nx, ny }) {
    const p = new Vector3((a.x + b.x) / 2 / M, 0, (a.y + b.y) / 2 / M); p.y = this.block.ground.height(p.x, p.z) + 0.9;
    if (a === this.me) { this._bump(a, closing, p, true); } else if (a.near) { const k = clamp(closing / 14, 0.1, 1); this.audio.thud(k * clamp(1 - this._px(p) / 1100, 0, 1)); debris(this.fx, p, k, true); }
  }

  /** You ran into something at `v` m/s. */
  _bump(me, v, p, steel) { const k = clamp(v / 12, 0, 1); this.shake += k * 4; crunch(this.audio, k, steel); debris(this.fx, p, k, steel); }

  /** Pulling away and braking: the tracks throw up a little dust, at the end that bites. */
  _bites(me, dt) {
    const v = me.speed / M, a = (v - (this.wasV ?? v)) / dt; this.wasV = v; this.biteT = (this.biteT || 0) - dt; if (this.biteT > 0 || me.dead || me.wet) { return; }
    if (me.throttle && Math.abs(v) < 4 && Math.abs(a) > 1.5 && a * me.throttle > 0) { this.biteT = 0.12; bite(this.fx, me, -Math.sign(a), 0.7); } else if (Math.abs(v) > 3 && a * v < 0 && Math.abs(a) > 6) { this.biteT = 0.07; bite(this.fx, me, Math.sign(v), 0.9); }
  }

  _dust(tk, dt) {
    tk.dustT = (tk.dustT || 0) - dt * (Math.abs(tk.speed) / M + Math.abs(tk.turnedBy || 0) / Math.max(dt, 1e-4) * 2);
    if (tk.dustT < 0) { tk.dustT = 1.1; const k = Math.random() < 0.5 ? -1 : 1, s = Math.sign(tk.speed) || 1, u = -3 * s, v = 1.4 * k, c = Math.cos(tk.angle), n = Math.sin(tk.angle); const X = tk.x / M + u * c - v * n, Z = tk.y / M + u * n + v * c; if (this.block.ground.water(X, Z) > 0) { tk.dustT = 0.35; this.fx.spray(X, this.block.ground.top, Z, 0.7); } else { this.fx.dust(X, tk.high || 0, Z, clamp(Math.abs(tk.speed) / tk.maxSpeed + 0.3, 0, 1)); } }
    if (tk.skids > 24) {
      // the bare wheels plough and spark
      tk.skidT = (tk.skidT || 0) - dt; if (tk.skidT < 0) { tk.skidT = 0.045; const v = tk.inside.track[0] > 0 ? -1.4 : 1.4, u = Math.random() * 3.4 - 1.7, c = Math.cos(tk.angle), n = Math.sin(tk.angle), p = new Vector3(tk.x / M + u * c - v * n, (tk.high || 0) + 0.1, tk.y / M + u * n + v * c), k = clamp(tk.skids / 130, 0.2, 1); this.fx.dust(p.x, p.y, p.z, k); if (Math.random() < 0.5) { this.fx.sparks(p, new Vector3(tk.vx, 40, tk.vy).normalize(), 3, 7); } }
    }
    tk.puffT = (tk.puffT || 0) - dt;
    if (tk.puffT < 0 && !(tk === this.me && this.inScope)) { const w = Math.abs(tk.throttle || 0); tk.puffT = 0.24 - w * 0.12; this.fx.exhaust(tk.model3.point('body', [-3.4, 1.7, Math.random() < 0.5 ? 1.1 : -1.1]), w); }
  }

  /** You shot a parked tank, so it's yours. You take its place; your old one goes back to its bay. */
  _take(bay, hit) {
    const { me, fx } = this;
    if (bay.model === me.model || me.dead) { return; }
    fx.puff(me.model3.point('body', [0, 1, 0]), 12, { spread: 3, size: 2, grow: 3, life: 1.6, a: 0.4 }); fx.sparks(hit.p, new Vector3(0, 1, 0), 20, 9);
    me.take(bay, this.garage.model(bay.model)); this.garage.park(bay.model); this.garage.keep(bay.model);
    this.look.yaw = bay.angle; this.look.pitch = -0.1; this.reach = undefined; this.marks.lift(); this.swapT = 0.3; this.letGo = true; this.showT = 0;
    this.shells = this.shells.filter((b) => b.team !== 'player'); this._named();
    this.say(bay.spec.name, bay.spec.tip); this.audio.hit(); this.audio.ui();
  }

  /** Straight from the tree: it stands ready where you start. */
  drive(id) {
    const { me } = this, s = PLAYER_TANKS[id]; if (!this.quests.yours(id) || me.dead || this.battle) { return; }
    const old = me.model3; this.garage.park(id); if (old !== this.garage.models[id] && !this.garage.list.some((p) => p.model3 === old)) { old.root.visible = false; }
    me.become(id, s, this.garage.model(id)); me.model3.root.visible = true; me.home(); this.garage.keep(id);
    this.look.yaw = this.start.angle; this.look.pitch = -0.06; this.reach = undefined; this.marks.lift(); this.swapT = 0.3; this.letGo = true; this.showT = 0; this.shells = this.shells.filter((b) => b.team !== 'player'); this._named();
    this.say(s.name, s.tip); this.audio.ui();
  }

  /** A quest is done: the tank is yours. */
  _won(id) { const s = PLAYER_TANKS[id]; this.audio.ui(); this.audio.hit(); this.say(`${s.name} unlocked`, this.small ? 'TREE: drive it, or pick the next one' : 'T: drive it, or pick the next one'); }

  /** The line about it on the panel. */
  _quest() { const id = this.quests.now, el = $('quest'); el.classList.toggle('none', !id); el.innerHTML = '<b></b><span></span><i><i></i></i>'; el.children[0].textContent = id ? PLAYER_TANKS[id].name : 'Tech tree'; el.children[1].textContent = id ? (QUESTS[id].need === 1 ? QUESTS[id].text : tally(this.quests, id)) : this.quests.all ? 'every tank is yours' : 'pick a tank to research'; const [a, b] = id ? this.quests.far(id) : [0, 1]; el.children[2].firstChild.style.width = `${(a / b) * 100}%`; el.title = id ? QUESTS[id].text : ''; }

  /** The name on the panel, and a ring cut into as many pieces as there are rounds in the clip. */
  _named() { $('mine').textContent = this.me.spec.name; $('mine').title = this.me.spec.tip; this._armed(); }

  /* ------------------------------------------------------------------ shells */

  _shells(dt) {
    const { me, crews: foes, fx, battle } = this;
    const ends = (b, p) => { b.at = null; b.p.copy(p); if (!b.spent) { this.trails.end(b); } };       // it may have crossed the whole street in this one step
    this.shells = this.shells.filter((b) => {
      // everything with a hull is in its way; what it can't hurt (wrecks, its own side, your parked tanks for them) just stops it
      const against = [...foes.filter((f) => f !== b.by || b.glanced), ...(battle ? [] : this.garage.list), ...(b.by === me && !b.glanced ? [] : [me])], fair = (t) => !t.dead && t !== b.by && !(b.glanced && t.parked) && (battle ? battle.hostile(b.by, t) : b.team === 'player' ? true : t === me);
      const hit = leg(this.block, b.p, b.v, b.spent ? [] : against, dt, true, b.glanced);
      b.life -= dt;
      if (!b.spent && b.inside <= 0) { fx.shed(b, hit ? hit.l / b.v.length() : dt); }                                              // nothing to see until it is out of the barrel
      b.inside -= b.v.length() * dt;
      if (!hit) { b.p.addScaledVector(b.v, dt); b.p.y -= 0.5 * G * dt * dt; b.v.y -= G * dt; return b.life > 0; }
      if (hit.tank && !fair(hit.tank)) { hit.wall = { x: hit.p.x, y: hit.p.y, z: hit.p.z, nx: hit.plate.n.x, ny: hit.plate.n.y, nz: hit.plate.n.z, kind: 'wreck' }; hit.tank = null; }
      if (hit.tank && hit.tank.parked) { ends(b, hit.p); this._take(hit.tank.bay, hit); return false; }
      if (hit.tank && b.ghost) { ends(b, hit.p); return false; }                                                          // theirs: they say what it did (live.js)
      if (hit.tank) {
        const r = this._strike(hit.tank, hit, b);
        ends(b, hit.p); if (r.result !== 'ricochet') { return false; }
        const n = hit.plate.back || hit.plate.n; b.p.copy(hit.p).addScaledVector(hit.d, hit.plate.deep).addScaledVector(n, 0.02); b.v.addScaledVector(n, -2 * b.v.dot(n));
        // off it goes the way a ball would, and can hit once more
        if (!b.glanced) { b.glanced = hit.tank; if (KINDS[b.ammo].solid) { b.pen *= GLANCE.pen; } b.v.multiplyScalar(GLANCE.pace); b.tip = b.p.clone(); b.trail = null; return true; }
        // the second time tumbling, with nothing left to hurt anybody
        b.v.multiplyScalar(0.42); b.v.x += (Math.random() - 0.5) * 18; b.v.y += Math.random() * 14; b.v.z += (Math.random() - 0.5) * 18; b.spent = true; b.life = 2.2;
        return true;
      }
      const w = hit.wall, col = { bags: [0.55, 0.47, 0.32], steel: [0.36, 0.34, 0.32], tree: [0.36, 0.3, 0.24] }[STUFF[w.kind] || w.kind] || (w.kind ? [0.52, 0.44, 0.38] : [0.5, 0.46, 0.39]);
      if (w.tree) {
        // a trunk doesn't stop a tank shell: it goes over, and the shell goes on
        this.block.trees.fell(w.tree, Math.atan2(b.v.z, b.v.x)); fx.puff(hit.p, 4, { spread: 1.5, size: 0.3, grow: 1.6, life: 0.8, c: col, a: 0.5 }); for (let i = 0; i < 4; i++) { fx.bit(hit.p, new Vector3(hit.d.x * 5 + (Math.random() - 0.5) * 6, 1 + Math.random() * 4, hit.d.z * 5 + (Math.random() - 0.5) * 6), 0.08 + Math.random() * 0.12, '#8a6b48'); }
        this.audio.thud(clamp(0.7 - this._px(hit.p) / 1100, 0.05, 0.6));
        if (!b.spent) { b.p.copy(hit.p).addScaledVector(hit.d, 0.4); return b.life > 0; }
      }
      if (b.spent) { fx.puff(hit.p, 3, { spread: 1, size: 0.4, grow: 1.4, life: 0.8, c: [0.6, 0.55, 0.47], a: 0.35 }); this.audio.thud(Math.max(0.08, 0.4 - this._px(hit.p) / 1400)); return false; }
      if (!b.spent) {
        ends(b, hit.p); if (!hit.plate) { this.marks.scorch(hit.p, [w.nx, w.ny, w.nz], 0.5 + b.gun / 130); }
        fx.wall(w, hit.d, b.gun, col); if (b.ammo === 'he') { this._burst(hit.p, b); }
        const d = this._px(hit.p); this.audio.thud(clamp(1 - d / 1100, 0.15, 1) * 1.4); this.shake += clamp(1.6 - d / 200, 0, 1.6);
      }
      return false;
    });
  }

  /** `told`: { r, crit } from the other player's side, where it was worked out. */
  _strike(tk, hit, b, told) {
    const { fx, me } = this, foe = tk, mine = tk !== me, dealt = mine && b.by === me;                      // in a 5v5 most hits are neither yours nor on you
    let r = told ? told.r : strike3(hit.plate, b);
    if (!mine && me.shield > 0) { r = { ...r, result: 'stopped', damage: 0 }; }
    fx.plate(hit.p, hit.plate.n, hit.d, r.result, b.gun); if (b.ammo === 'he' && r.result !== 'ricochet') { this._burst(hit.p, b, tk); } if (r.mm || b.ammo === 'he') { tk.model3.mark(hit.p, hit.plate.n, hit.d, { result: r.result, ammo: b.ammo, gun: b.gun, sheets: hit.plate.thin.filter((q) => !/track/.test(q.name)).length }); }
    const near = clamp(1 - this._px(hit.p) / 1100, 0.3, 1);
    if (r.result === 'ricochet') { this.audio.ricochet(near, r.over); } else if (r.damage) { this.audio.hit(near); } else { this.audio.clang(near); }
    // the whole tank takes the blow
    const side = angleDelta(tk.angle, Math.atan2(hit.d.z, hit.d.x)); tk.kick(-Math.cos(side) * 0.45, -Math.sin(side) * 0.45);
    if (r.damage) { tk.hitFlash3 = 1; }
    // and what it broke in there
    const crit = told ? told.crit : me.shield > 0 && !mine ? { broke: [], more: 0 } : tk.inside.take(hit.plate, r, hit.p, hit.d, b);
    r = { ...r, damage: taken(tk, r.damage + (crit.more || 0)) };
    const dead = tk.hp - r.damage < 1; if (dealt || !mine) { this._tells(tk, hit, b, r); }
    if (dealt || !mine) { this._told(mine ? 'dealt' : 'taken', mine ? tk : b.by, mine ? tk.spec.name : b.spec.name, { ...r, broke: crit.broke, dead, glanced: !!b.glanced, pen: b.pen, gun: `${b.spec.gun} mm ${KINDS[b.ammo].name} ${b.round}`, far: Math.hypot(hit.p.x - b.from.x, hit.p.z - b.from.z) }); }
    if (!dead) { this._broke(tk, crit.broke, hit); }
    if (dealt) {
      if (r.damage) { this.stats.hit++; }
      if (!foe.dummy) { me.exposedT = EXPOSED; foe.rouse(me); }
    } else if (!mine) {
      me.calm = 0; this.shake += r.damage ? 6 : 3.5; this.struck = { a: Math.atan2(b.from.z - me.y / M, b.from.x - me.x / M), t: 2.2, bad: !!r.damage };
    }
    if (this.battle && b.by !== me) { tk.rouse?.(b.by); }
    if (this.battle && this.battle.net && this.battle.struck(tk, hit, b, r, crit)) { return r; }
    this._harm(tk, r.damage, hit.d, b.by);
    return r;
  }

  /** What a hit is worth to a quest. */
  _tells(tk, hit, b, r) {
    const q = this.quests;
    if (tk === this.me) { if (this.me.shield > 0 || r.damage) { return; } q.tell('blocked', b.damage); if (r.result === 'ricochet' && b.glanced !== tk) { q.tell('ricochet'); } return; }
    if (tk.dummy || tk.dead) { return; }
    q.tell('hit'); if (hit.plate.face === 'side' || hit.plate.face === 'rear') { q.tell('flank'); } this.cause = { b, whole: tk.hp >= tk.maxHp, far: Math.hypot(hit.p.x - b.from.x, hit.p.z - b.from.z) };
  }

  /** An HE shell goes off at `p`: a bang, and whoever stands close by feels it. `but`: the one it hit has had its share. */
  _burst(p, b, but) {
    const k = b.gun / 105; this.fx.light(p, 600 * k, '#ff9a3c'); this.fx.sparks(p, new Vector3(0, 1, 0), Math.round(26 * k), 15); this.fx.puff(p, Math.ceil(9 * k), { v: [0, 3, 0], spread: 3.4 * k, size: 1.1 * k, grow: 3 * k, life: 1.9, c: [0.2, 0.18, 0.16], a: 0.55, rise: 0.8 });
    if (!b.by.spec.tap) { this.audio.thud(clamp(1.3 - this._px(p) / 1200, 0.15, 1.3)); }
    if (b.ghost) { return; }
    const far = reach(b.gun);
    for (const t of this.battle ? this.battle.against(b.by) : b.team === 'player' ? this.foes : [this.me]) {
      if (t === but || t.dead || Math.hypot(t.x / M - p.x, t.y / M - p.z) > far + 6 || (t === this.me && t.shield > 0)) { continue; }
      const q = p.clone().applyMatrix4(t.model3.inv.hull), { f, b: r, hw } = t.model3.d.foot, d = Math.hypot(Math.max(0, q.x - f, -r - q.x), Math.max(0, Math.abs(q.z) - hw), Math.max(0, q.y - 2)), n = taken(t, blast(b, t, d)); if (n < 1) { continue; }
      const mine = t !== this.me, dealt = mine && b.by === this.me, dead = t.hp - n < 1, row = { blast: true, damage: n, dead, thin: [], gun: `${b.spec.gun} mm ${KINDS[b.ammo].name} ${b.round}`, far: Math.hypot(p.x - b.from.x, p.z - b.from.z) };
      if (dealt || !mine) { this._told(mine ? 'dealt' : 'taken', mine ? t : b.by, mine ? t.spec.name : b.spec.name, row); }
      if (dealt && !t.dummy) { this.me.exposedT = EXPOSED; t.rouse(this.me); this.cause = { b, whole: false, far: row.far }; } if (!(this.battle && this.battle.net && this.battle.blew(t, n, b))) { this._harm(t, n, new Vector3(0, 1, 0), b.by, 'blast'); }
    }
  }

  /** One more for you (0) or for them (1), in a 5v5 too. Kept from visit to visit. */
  _count(i) { this.score[i]++; saveJSON('garrison3d.score', this.score); }

  /** Take `n` off a tank, `by`'s doing; if that is the end of it, it goes up. `how`, for a 5v5's kill feed: HOW in battle.js. */
  _harm(tk, n, d, by = this.me, how = 'shot') {
    n = taken(tk, n); const { me, battle } = this, mine = !!by && by.team === 'player', dead = tk.hp - n < 1; if (battle && !tk.dead) { battle.tell(by, tk, n, dead); }
    if (tk !== me) {
      const why = this.cause; this.cause = null; if (mine && !tk.dummy) { this.quests.tell('damage', n); } tk.hurt(n);
      if (dead) { if (mine && !tk.dummy) { this._count(0); this.quests.killed(tk, { far: Math.hypot(tk.x - me.x, tk.y - me.y) / M, ...why, now: this.time, speed: me.speed }); } tk.dead = true; tk.backT = tk.dummy ? BACK_IN : AWAY; this._wreck(tk, d); if (battle) { battle.lost(tk, by, how); if (mine) { const n = battle.up(battle.them); this.say(`${tk.spec.name} destroyed`, n ? `${n} to go` : ''); } } else { this.say(`${tk.spec.name} destroyed`, tk.dummy ? `back in ${BACK_IN} seconds` : tk.spec.boss ? 'the lair is quiet, for now' : 'it will be back in a while'); } }
    } else {
      if (n) { me.hp -= n; this.audio.hurt(); this.redT = Math.max(this.redT || 0, n < me.maxHp * 0.03 ? 0.18 : 0.5); }
      if (dead) { me.hp = 0; me.dead = true; me.backT = 4.5; this._count(1); if (battle) { battle.lost(me, by, how); } this._wreck(me, d); this.controls.toggled = this.controls.hold = false; this.say('Knocked out', battle ? (battle.up(battle.us) ? 'your team fights on' : '') : 'back to the Motor Pool in a moment'); }
    }
  }

  /** In water deeper than it was made for, your tank has DROWN seconds to get out. The count starts afresh each time. */
  _drown(dt) {
    const { me } = this; if (!me.sunk) { me.airT = DROWN; return; }
    const was = me.airT ?? DROWN; me.airT = was - dt; if (Math.ceil(was) !== Math.ceil(me.airT) || was === DROWN) { this.audio.denied(); }
    if (me.airT > 0) { return; } if (this.battle && this.battle.net) { this.battle.sank(); return; }
    me.airT = DROWN; me.hp = 0; me.dead = true; me.backT = 4.5; me.speed = 0; me.blown = { still: true }; me.inside.clear(); this._count(1); if (this.battle) { this.battle.lost(me, null, 'drown'); } this.audio.hurt(); this.controls.toggled = this.controls.hold = false;
    this.say('Drowned', `The ${me.spec.name} can ford ${me.spec.ford} m. ${this.battle ? '' : 'Back to the Motor Pool in a moment.'}`);
  }

  /** What is seen and heard of it when something breaks. */
  _broke(tk, what, hit) {
    const near = clamp(1 - this._px(hit.p) / 1100, 0.25, 1);
    for (const q of what) {
      if (q === 'track') { this.audio.thud(near * 1.2); for (let i = 0; i < 7; i++) { this.fx.bit(hit.p, new Vector3((Math.random() - 0.5) * 7, 2 + Math.random() * 5, (Math.random() - 0.5) * 7), 0.12 + Math.random() * 0.14, '#4d483d'); } }
      if (q === 'rack') { tk.reload *= BREAK.rack.slow; if (tk.wait) { tk.wait *= BREAK.rack.slow; } this.audio.boom(this._px(hit.p) + 500); this.fx.sparks(hit.p, new Vector3(0, 1, 0), 40, 15); this.fx.light(hit.p, 500, '#ff8a30'); }
      if (q === 'fire') { tk.inside.flame = this.fx.burn(() => tk.inside.hearth(), BREAK.fire.time, 0.85, 0.06); }
    }
    if (tk === this.me && what.length && !this.toldKit) { this.toldKit = true; this.say(`${what.map((q) => CRIT[q].toLowerCase()).join(', ')}`.replace(/^./, (c) => c.toUpperCase()), `the crew is mending it · ${this.controls.touch ? 'FIX' : 'E'} uses a repair kit`); }
  }

  /** 1 to 4, or the next one round: what goes into the gun. */
  _arm(i) {
    const { me } = this, all = rounds(me.spec); if (me.dead) { return; } if (i < 0) { i = (all.indexOf(me.round) + 1) % all.length; }
    if (me.arm(i)) { const r = me.round, K = KINDS[r.ammo]; this.audio.ui(); if (!(this.toldShell ||= {})[r.ammo]) { this.toldShell[r.ammo] = true; this.say(`${K.name} ${r.round}`, K.say); } }
    this._armed();
  }

  /** The row of shells on the panel. */
  _armed() {
    const { me } = this, all = rounds(me.spec);
    $('shells').replaceChildren(...all.map((r, i) => { const b = document.createElement('button'), K = KINDS[r.ammo]; b.type = 'button'; b.innerHTML = `<kbd>${i + 1}</kbd> ${K.name}`; b.title = `${K.long}: ${K.say}`; b.classList.toggle('on', r === me.round); b.addEventListener('click', () => this._arm(i)); return b; }));
    const r = me.round; $('round').textContent = `${r.round} · ${r.pen} mm · ${r.damage.toLocaleString('en-US')} damage`; $('tShell').textContent = KINDS[r.ammo].name; $('tShell').classList.toggle('one', all.length < 2);
  }

  /** E: a repair kit. */
  _mend() {
    const { me } = this, slow = me.inside.load; if (me.dead) { return; }
    if (me.inside.mend()) { me.reload /= slow; if (me.wait) { me.wait /= slow; } this.audio.ui(); this.audio.clang(0.35); this.hits.tell('REPAIRED'); } else { this.audio.denied(); }
  }

  /** The crew mends and the fire eats: yours and theirs. */
  _within(tk, dt) {
    const n = tk.inside.step(dt); if (n && !(this.battle && this.battle.net && this.battle.burns(tk, n))) { this._burnt(tk, n); }
  }

  /** Fire took `n` off it. */
  _burnt(tk, n) {
    n = taken(tk, n);
    const m = tk.inside;
    if (this.battle && tk !== this.me && m.by?.team !== 'player') { this._harm(tk, n, new Vector3(0, 1, 0), m.by, 'fire'); return; }                  // set alight by a friend
    const mine = tk !== this.me, dead = tk.hp - n < 1, list = this.logs[mine ? 'dealt' : 'taken'], by = mine ? tk : m.by, last = list[0] && list[0].tank === by && list[0].hits[0], b = m.shell;
    if (last && last.fire) { last.damage += n; last.dead = dead; this._list(mine ? 'dealt' : 'taken'); } else { this._log(mine ? 'dealt' : 'taken', by, mine ? tk.spec.name : b.spec.name, { fire: true, damage: n, dead, thin: [], gun: `${b.spec.gun} mm ${KINDS[b.ammo].name} ${b.round}`, far: Math.hypot(tk.x - b.by.x, tk.y - b.by.y) / M }); }
    if (!mine) { this.me.calm = 0; } if (dead) { this.hits.show(mine ? 'dealt' : 'taken', by, { fire: true, damage: 0, dead }); }
    this.cause = mine ? { b } : null; this._harm(tk, n, new Vector3(0, 1, 0), m.by, 'fire');
  }

  /** It burns, and the turret goes where it likes. */
  _wreck(tk, d) {
    const m = tk.model3, p = m.point('body', [0, 1.6, 0]);
    this.fx.blow(p); this.audio.boom(this._px(p)); this.shake += clamp(9 - this._px(p) / 120, 2, 9);
    m.look.char.value = 0.93; tk.speed = 0; tk.inside.clear();
    // a casemate is part of the hull: it stays, with its gun on the ground
    if (m.d.fixed) { tk.blown = { still: true }; if (!m.d.tips) { m.gun.rotation.set(0, -tk.yaw, -0.16, 'YZX'); } } else { tk.blown = this._off(tk, d); }
    this.fx.burn(() => m.point('body', [-0.4, 1.7, 0]), this.battle ? 40 : tk === this.me ? 4.4 : (tk.dummy ? BACK_IN : AWAY) - 0.5, 1.1);
  }

  /**
   * How a turret comes off: up, round a little, and down flat, most often into its own ring and now and then beside the tank, where
   * there is room. One that lay on its edge on the hull looked like a live tank gone wrong (the owner, December 2026).
   */
  _off(tk, d) {
    const m = tk.model3, r = (k) => (Math.random() - 0.5) * 2 * k, side = d.clone().transformDirection(m.inv.hull).z < 0 ? -1 : 1, z = side * 3.8, s = Math.sin(tk.angle), c = Math.cos(tk.angle);
    const room = [-1.5, 0, 1.5].every((x) => [z - side * 1.2, z, z + side * 1.4].every((q) => !this.block.world.isBlockedPx(tk.x + (x * c - q * s) * M, tk.y + (x * s + q * c) * M))), aside = room && Math.random() < 0.3, g = m.turret.children.find((o) => o.isMesh).geometry;
    if (!g.boundingBox) { g.computeBoundingBox(); }
    return { v: new Vector3(aside ? 0 : r(0.15), 8.5, aside ? z / 1.3 : r(0.15)), spin: r(aside ? 1 : 0.5), rock: [r(0.35), r(0.35)], lean: [r(0.06), r(0.06)], floor: aside ? 0.03 - g.boundingBox.min.y : m.rest.ring.y };
  }

  _turrets(dt) {
    for (const tk of this.tanks) {
      const b = tk.blown, t = tk.model3.turret;
      if (!b || b.still) { continue; }
      b.v.y -= G * 1.5 * dt; t.position.addScaledVector(b.v, dt); t.rotation.y += b.spin * dt;
      // it rocks on the way up and down, and comes to rest flat, but for a hand's breadth
      const k = Math.sin(clamp((8.5 - b.v.y) / 17, 0, 1) * Math.PI); t.rotation.x = b.bounced ? b.lean[0] : b.rock[0] * k + b.lean[0]; t.rotation.z = b.bounced ? b.lean[1] : b.rock[1] * k + b.lean[1];
      if (b.v.y < 0 && t.position.y < b.floor) { t.position.y = b.floor; if (b.v.y < -3.5) { b.bounced = true; b.v.y *= -0.22; b.v.x = b.v.z = 0; b.spin *= 0.3; this.audio.thud(clamp(1 - this._px(tk.model3.point('body', [0, 0, 0])) / 900, 0.2, 1)); } else { b.still = true; } }
    }
  }

  /* ------------------------------------------------------------------ what you are told */

  say(a, b) { $('toast').innerHTML = `<b>${a}</b><span>${b}</span>`; $('toast').classList.add('on'); clearTimeout(this.toastT); this.toastT = setTimeout(() => $('toast').classList.remove('on'), 3200); }

  /** A hit into the log, and up in the middle of the picture. */
  _told(which, tank, name, hit) { this._log(which, tank, name, hit); this.hits.show(which, tank, hit); }

  /**
   * Newest first, five a side: a name and a number. Hits in a row on one tank (or from one) share a line, until
   * another comes between them or it is destroyed. Each hit, with what it met, shows with the mouse on the line.
   */
  _log(which, tank, name, hit) {
    const list = this.logs[which], last = list[0];
    if (last && last.tank === tank && !last.hits[0].dead) { last.hits.unshift(hit); } else { list.unshift({ tank, name, hits: [hit] }); list.length = Math.min(5, list.length); }
    this._list(which);
  }

  _list(which) {
    const list = this.logs[which];
    const el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) { e.className = cls; } return e; }, n = Math.round, num = (v) => n(v).toLocaleString('en-US');
    if (!list.length) { $(which).replaceChildren(el('li', 'none yet', 'none')); return; }
    $(which).replaceChildren(...list.map(({ name: who, hits }) => {
      const li = document.createElement('li'), more = el('div', '', 'more'), sum = hits.reduce((s, h) => s + h.damage, 0), b = el('b', who); li.className = hits[0].dead ? 'in dead' : sum ? 'in' : 'out';
      if (hits.length > 1) { b.append(el('small', `×${hits.length}`)); }
      for (const t of ['damage', 'hit', 'armor', 'angle', 'worth', 'shell']) { more.append(el('span', t)); }
      for (const h of hits.slice(0, 12)) {
        const skip = h.result === 'ricochet', c = h.damage ? 'in' : 'out', broke = (h.broke || []).map((q) => `, ${CRIT[q].toLowerCase()}`).join('');
        if (h.ram) { const wide = el('i', `rammed at ${n(h.speed)} km/h, ${n(h.tons[0])} t into ${n(h.tons[1])} t`, 'in wide'); more.append(el('i', `${num(h.damage)}${h.dead ? ', destroyed' : ''}`, 'in'), wide, ...[1, 2, 3, 4].map(() => el('i', '', 'gone'))); continue; }
        if (h.fire || h.blast) { for (const t of [`${num(h.damage)}${h.dead ? ', destroyed' : ''}`, h.fire ? 'fire' : 'blast beside it', '', '', '', '']) { more.append(el('i', t, 'in')); } continue; }
        for (const t of [h.damage ? `${num(h.damage)}${h.dead ? ', destroyed' : ''}` : skip ? 'ricochet' : 'blocked', (h.thin.length && h.mm ? `${h.name}, ${h.thin[0].name}` : h.name) + (h.glanced ? ', after a bounce' : '') + broke, h.spaced && h.mm ? `${n(h.mm)} + ${n(h.thin.reduce((q, t) => q + t.mm, 0))} mm` : `${n(h.mm || h.thin[0].mm)} mm`, `${n((h.slant * 180) / Math.PI)}°`, skip ? 'too steep' : `${num(h.worth)} mm`, `${n(h.roll || h.pen)} mm`]) { more.append(el('i', t, c)); }
      }
      const shell = hits.find((h) => h.gun); if (shell) { more.append(el('em', `${[...new Set(hits.map((h) => h.gun).filter(Boolean))].join(' and ')}`)); }
      if (hits[0].dead) { b.prepend(el('u', '✕')); }
      li.append(b, el('i', num(sum)), more); return li;
    }));
  }

  /** A point in the scene to the screen: [x, y] in CSS px, or null behind you. */
  _screen(p) { const q = p.clone().project(this.cam); return q.z > 1 || q.z < -1 ? null : [(q.x * 0.5 + 0.5) * innerWidth, (-q.y * 0.5 + 0.5) * innerHeight]; }

  /** The mark over it: round while only its shape is sure, its class once it is seen in full. A friend has the same marks as an enemy, in blue, and is always known. */
  _marked(f) { const k = !f.ally && f.lvl < 4 ? '' : f.spec.cls; if (f.tag.kind === k) { return; } f.tag.kind = k; f.tag.mark.firstChild.setAttribute('d', k ? CLASSES[k].path : ROUND_MARK); f.tag.el.classList.toggle('vague', !k); f.tag.el.title = k && CLASSES[k] ? CLASSES[k].name : ''; }

  /** Three rows to hang over a tank: its mark, large; its name; its health. */
  _tag() {
    const el = document.createElement('div'); el.className = 'tag'; el.innerHTML = '<svg class="mark" viewBox="-10 -10 20 20"><path /></svg><div><b></b> <span></span></div><div class="bar"><i></i><em></em></div>'; $('tags').append(el);
    const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); arrow.setAttribute('viewBox', '-150 -150 300 300'); arrow.innerHTML = '<path d="M-13 -112L0 -130L13 -112L0 -118Z" />'; $('eyes').append(arrow);
    return { el, mark: el.children[0], name: el.querySelector('b'), info: el.querySelector('span'), bar: el.querySelector('i'), hp: el.querySelector('em'), arrow };
  }

  _hud(dt) {
    const { me, crews: foes } = this, put = (el, p) => { if (!p) { el.style.opacity = 0; return; } el.style.opacity = 1; el.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px)`; };
    const playing = this.state === 'play', screen = (p) => this._screen(p);
    // the gun's own mark: where it points now, against where you are looking
    const mark = $('gun'), l = this.lands;
    const at3 = playing && l && !me.dead && this.reach3 ? this._mark() : null, at = at3 && this._screen(at3.p), w = this.word, plate = $('plate');
    put(mark, at);
    const say = at3 && w ? w.say : '', tint = say === 'friend' || say === 'plain' || say === 'dim' ? '' : say === 'mine' ? 'through' : say === 'burst' || (say === 'through' && w.off >= 25) ? 'maybe' : say;
    mark.dataset.odds = say === 'short' ? '' : tint; mark.dataset.ready = me.reload <= 0 ? '1' : '';
    // the circle every shell lands in, to scale
    this.bloom = me.dead ? 1 : (this.bloom || 1) + (me.bloom - (this.bloom || 1)) * (1 - Math.exp((me.bloom > this.bloom ? -30 : -22) * dt));
    const f = innerHeight / 2 / Math.tan((this.cam.fov * Math.PI) / 360), sp = $('spread'), wide = at ? Math.max(CIRCLE, (Math.tan((me.spread / me.bloom) * this.bloom) * at3.l * f) / Math.max(1, at3.p.distanceTo(this.cam.position))) : 0;
    put(sp, at && [at[0] - wide, at[1] - wide]); if (at) { sp.style.width = sp.style.height = `${(wide * 2).toFixed(1)}px`; }
    mark.classList.toggle('short', say === 'short');
    const text = say === 'dim' ? '?' : say === 'plain' ? `${w.plate}${w.mm ? ` · ${w.mm} mm` : ''}` : say === 'mine' ? `${w.plate} · shoot to take it` : say === 'friend' ? `${w.plate} · on your side` : say === 'short' ? 'something in the way' : say === 'burst' ? `${w.plate} · bursts on it · about ${w.mm} damage` : say ? `${w.plate} · ${w.mm} mm · ${{ track: 'nothing behind it', through: 'goes through', maybe: 'might go through', no: 'too thick', skip: 'will skip off' }[say]}${w.off ? ` · ${w.off}% skips off` : ''}` : ''; if (plate.textContent !== text) { plate.textContent = text; }
    plate.dataset.odds = say === 'short' ? 'no' : say === 'plain' || say === 'dim' ? 'plain' : tint;
    this._ring(); this._insides();
    const span = me.reloadSpan, clip = me.spec.clip, ready = me.reload <= 0 || (span < 1 && !me.clipRefill); $('load').textContent = ready ? (clip ? `${me.clipLeft} READY` : 'READY') : me.reloadLeft; $('load').classList.toggle('ready', ready);
    $('hp').style.transform = `scaleX(${clamp(me.hp / me.maxHp, 0, 1)})`; $('hpn').textContent = me.dead ? 'KNOCKED OUT' : `${Math.ceil(me.hp).toLocaleString('en-US')} / ${me.maxHp.toLocaleString('en-US')} HP`; $('hp').classList.toggle('low', me.hp <= me.maxHp * 0.4);
    $('kmh').textContent = Math.round(Math.abs(me.speed) * 0.45); $('score').textContent = `${this.score[0]} : ${this.score[1]}`;
    this._laid(at, f);
    // the crews: a tag over each one you can see, an arrow toward each that sees you and is not in the picture
    let eyes = 0, loaded = false; const touch = document.body.classList.contains('touch'), tall = touch ? 50 : 62, shown = [];                    // where two tags meet the nearer tank's lies on top: pile.js
    for (const f of foes) {
      f.eyesT = f.seen && (!f.quarry || f.quarry === me) ? 0.35 : (f.eyesT || 0) - dt; const sees = playing && !me.dead && !f.dead && f.eyesT > 0, seen = f.ally || f.visible; if (sees) { eyes++; loaded ||= f.reload <= 0.8; }
      let at = null;
      if (playing && seen && f.near && !f.dead) { at = this._screen(f.model3.point('body', [0, 3.9, 0])); if (at && (at[0] < -20 || at[0] > innerWidth + 20)) { at = null; } if (at) { at[1] = Math.max(at[1], tall + (touch && Math.abs(at[0] - innerWidth / 2) < 165 ? 80 : 38)); shown.push({ f, at }); } }
      put(f.tag.el, at); f.tag.el.classList.toggle('eyes', sees);
      if (at) { this._marked(f); }
      if (at && !f.ally && f.lvl < 4) { const k = clamp(f.hpSeen ?? 1, 0, 1), hp = `${Math.ceil(k * 100)}%`; f.tag.bar.style.transform = `scaleX(${k})`; if (f.tag.hp.textContent !== hp) { f.tag.hp.textContent = hp; } f.tag.info.textContent = ''; }
      else if (at) { f.tag.bar.style.transform = `scaleX(${clamp(f.hp / f.maxHp, 0, 1)})`; const q = f.inside, hp = `${Math.max(0, Math.ceil(f.hp)).toLocaleString('en-US')} / ${f.maxHp.toLocaleString('en-US')}`; if (f.tag.hp.textContent !== hp) { f.tag.hp.textContent = hp; } f.tag.info.textContent = [q.fire && 'burning', q.lame && 'tracked'].filter(Boolean).join(' · '); }
      f.tag.arrow.style.opacity = sees && seen && !at ? 1 : 0; if (sees) { f.tag.arrow.style.transform = `rotate(${angleDelta(this.facing, Math.atan2(f.y - me.y, f.x - me.x))}rad)`; }
    }
    this.pile.lay(shown, (f) => Math.hypot(f.x - this.seat.x, f.y - this.seat.y));
    $('seen').classList.toggle('on', eyes > 0); if (eyes) { $('seen').textContent = `${eyes > 1 ? `${eyes} SEE YOU` : 'SEEN'}${loaded ? ' · LOADED' : ''}`; }
    // the pads
    this.garage.label(me, screen, playing && !this.battle, this.lands && this.lands.tank); this.pads.label(me, this.dir, screen, playing && !this.battle, this.inScope); if (this.battle) { this.battle.paint(); }
    const pad = playing && !this.battle && this.pads.here, box = $('onpad'); box.classList.toggle('on', !!(pad && pad.state !== 'done'));
    if (pad) { box.firstChild.textContent = pad.label; box.children[1].textContent = pad.shut ? (pad.locked || 'sealed').toLowerCase() : pad.spent ? `drive off and back on to ${pad.go ? 'go' : 'open it'}` : `${pad.go ? 'leaving' : 'opening'} in ${Math.max(1, Math.ceil(PAD_WAIT - pad.wait))}`; box.children[2].firstChild.style.transform = `scaleX(${pad.shut || pad.spent ? 0 : pad.wait / PAD_WAIT})`; }
    // where that came from
    const s = this.struck; if (s) { s.t -= dt; $('from').style.opacity = clamp(s.t, 0, 1); $('from').style.transform = `rotate(${angleDelta(this.facing, s.a)}rad)`; $('from').classList.toggle('bad', s.bad); if (s.t <= 0) { this.struck = null; } }
    { const air = me.airT ?? DROWN, el = $('drown'), on = playing && !me.dead && air < DROWN; el.classList.toggle('on', on); if (on) { el.children[0].textContent = Math.max(0, air).toFixed(1); el.children[2].firstChild.style.width = `${(air / DROWN) * 100}%`; } }
    this.redT = Math.max(0, (this.redT || 0) - dt); $('red').style.opacity = this.seat !== me ? 0 : me.dead ? 0.35 : this.redT * 1.1 + (me.hp < me.maxHp * 0.3 ? 0.16 : 0);
    this.planT = (this.planT || 0) - dt; if (this.planT <= 0) { this.planT = 0.06; this._plan(); if (this.open) { this._chart(); } if (this.listed && this.battle) { this.battle.list('usNow', 'themNow'); } this._where(); const q = this.stats; const o = this.battle && this.battle.yours; $('tally').textContent = o ? `${o.kills} ${o.kills === 1 ? 'kill' : 'kills'} · ${Math.round(o.damage).toLocaleString('en-US')} damage` : `${q.fired ? Math.round((q.hit / q.fired) * 100) : 0}% hit · ${q.fired} fired · ${(q.px / 8000).toFixed(1)} km`; }
  }

  /** What you have set: the range the gun is zeroed to, the marks under the middle of the sight, what the rangefinder says, the step of the cruise control. `at`: the gun's mark; `f`: px to the rad. */
  _laid(at, f) {
    const { me } = this, put = (id, text) => { const e = $(id); if (e.textContent !== text) { e.textContent = text; } }, zero = `${me.zero} m`;
    put('range', zero); put('power', `${ZOOMS[this.zoom]}×`); put('zero', `ZERO ${zero.toUpperCase()}`);
    const q = this.lase, was = this.found, rf = $('found'); put('found', me.dead ? '' : q ? 'RANGING…' : was ? (was.m ? `${was.m} M` : 'NO RANGE') : ''); rf.classList.toggle('got', !!(was && was.m));
    const c = CRUISE[me.cruise], box = $('cruise'), on = !me.dead && me.cruise !== STOP; box.classList.toggle('on', on); if (on) { put('cruiseSay', c.say); [...box.querySelectorAll('i')].forEach((e, i) => e.classList.toggle('on', i === me.cruise)); }
    // the marks hang from the gun's mark, not from the middle of the picture: while the gun is still on its way they say where a shell would go now
    const el = $('ladder'), shown = this.inScope && at; el.style.opacity = shown ? 1 : 0; if (!shown) { return; } el.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`;
    const pitch = Math.round(this.look.pitch * 20) / 20, key = [me.zero, me.shellSpeed3, Math.round(f), pitch].join(); if (key === this.ladderWas) { return; } this.ladderWas = key;
    const all = marks(me.zero, me.shellSpeed3, f, innerHeight * 0.44, pitch), side = (x, y) => `M${-x - 12} ${y}H${-x}M${x} ${y}H${x + 12}`, y1 = (y) => y.toFixed(1);
    const d = all.map(({ y }) => (y > 21 ? `M-9 ${y1(y)}H9` : side(19, y1(y)))).join(''); el.innerHTML = `<path class="edge" d="${d}" /><path d="${d}" />${all.map(({ m, y }) => `<text x="${y > 21 ? 14 : 36}" y="${y1(y + 4)}">${m}</text>`).join('')}`;
  }

  /** What is broken on your tank and for how long, and the kits. */
  _insides() {
    const q = this.me.inside, n = (t) => Math.ceil(t), say = this.me.dead ? [] : [q.fire && ['fire', `Fire ${n(q.fire)}`], q.track[0] && ['bad', `Left track ${n(q.track[0])}`], q.track[1] && ['bad', `Right track ${n(q.track[1])}`], q.rack && ['bad', `Ammo rack ${n(q.rack)}`]].filter(Boolean), key = `${say.join()}|${q.kits}`;
    if (key === this.insideWas) { return; } this.insideWas = key; document.body.classList.toggle('broken', say.length > 0);
    $('crit').replaceChildren(...say.map(([c, t]) => { const e = document.createElement('b'); e.className = c; e.textContent = t; return e; }), Object.assign(document.createElement('span'), { textContent: `E · ${q.kits} repair kit${q.kits === 1 ? '' : 's'}`, className: q.kits ? '' : 'none' }));
    $('tMend').textContent = `FIX ${q.kits}`;
  }

  /** The ring round the gun's mark: full with a shell in, filling while there isn't; an autoloader's is cut into its rounds. */
  _ring() {
    const { me } = this, clip = me.spec.clip, n = clip ? clip.size : 1, gap = clip ? 0.05 : 0, k = clamp(1 - me.reload / me.reloadSpan, 0, 1), full = clip ? (me.clipRefill ? k * n : me.clipLeft) : k, d = [];
    for (let i = 0; i < n; i++) { const w = (1 / n - gap) * clamp(full - i, 0, 1); d.push(w, 1 / n - w); }
    const v = full <= 0 ? '0 2' : d.map((q) => q.toFixed(4)).join(' '); if (this.ringWas !== v) { this.ringWas = v; $('ring').style.strokeDasharray = v; }
  }

  /** Where you are; and a word about a room as you come into it. */
  _where() {
    if (this.battle) { return; } const w = this.block.world, { x, y } = this.me, r = w.roomAtPx(x, y);
    const land = r ? null : inRange(x, y) ? RANGE : w.inLair(this.me) ? { ...w.lair, id: 'lair' } : w.countryAt(x, y);
    $('place').textContent = r ? r.name : land ? land.name : Math.abs(x - w.riverX(y)) < w.river.hw + 14 ? 'The river' : w.isEast(this.me) ? 'The East Bank' : y > w.safeY ? 'The Rear' : y > w.frontY + 80 ? 'Between the lines' : 'The Ruins';
    const id = r ? r.id : land ? land.id : null; if (id !== this.room) { this.room = id; if ((r || land) && !this.me.dead) { this.say((r || land).name, (r || land).blurb || ''); } }
  }

  /** Tanks and pads on a map. X, Y: from px to its own. */
  _marks(g, X, Y, u) {
    const { me } = this;
    if (this.battle) { const e = this.block.world.edge; g.save(); g.strokeStyle = '#c8432d'; g.lineWidth = 2 * u; g.setLineDash([7 * u, 5 * u]); g.strokeRect(X(e.x0), Y(e.y0), X(e.x1) - X(e.x0), Y(e.y1) - Y(e.y0)); g.restore(); }
    for (const t of this.battle ? [] : this.pads.list) { g.fillStyle = t.shut ? '#8d8778' : t.accent; g.strokeStyle = '#262a1d'; g.lineWidth = 1.4 * u; g.beginPath(); g.arc(X(t.x), Y(t.y), 4.6 * u, 0, 7); g.fill(); g.stroke(); }
    const sign = (f, k, c) => { g.save(); g.translate(X(f.x), Y(f.y)); g.scale(0.85 * u, 0.85 * u); g.fillStyle = c; g.strokeStyle = '#262a1d'; g.lineWidth = 2.6; g.lineJoin = 'round'; g.stroke(MARK[k]); g.fill(MARK[k]); g.restore(); };
    for (const f of this.allies) { if (!f.dead) { sign(f, f.spec.cls, '#3fb0c4'); } }
    for (const f of this.foes) {
      const ago = this.time - f.seenT; if (f.dead || !(ago <= 10)) { continue; }
      if (f.visible) { sign(f, f.lvl === 4 ? f.spec.cls : '', '#c8532d'); } else { g.globalAlpha = 1 - ago / 10; g.strokeStyle = '#c8532d'; g.lineWidth = 2 * u; g.beginPath(); g.arc(X(f.seenAt.x), Y(f.seenAt.y), 6 * u, 0, 7); g.stroke(); g.globalAlpha = 1; }
    }
    // you, on a light patch so that you find yourself
    if (!me.dead || !this.battle) { g.fillStyle = 'rgba(255, 252, 238, 0.85)'; g.beginPath(); g.arc(X(me.x), Y(me.y), 9.5 * u, 0, 7); g.fill();
      const b = 1.3 * u; g.save(); g.translate(X(me.x), Y(me.y)); g.rotate(me.angle); g.fillStyle = '#4f7a1f'; g.strokeStyle = '#262a1d'; g.lineWidth = b; g.beginPath(); g.rect(-5.5 * b, -3.4 * b, 11 * b, 6.8 * b); g.fill(); g.stroke(); g.restore();
      g.lineWidth = 1.8 * b; g.beginPath(); g.moveTo(X(me.x), Y(me.y)); g.lineTo(X(me.x) + Math.cos(me.turret) * 10 * b, Y(me.y) + Math.sin(me.turret) * 10 * b); g.stroke(); }
  }

  /** The corner map: all of whatever map this is, north up. The ground is shrunk to its size once, the marks go on it anew each time. */
  _plan() {
    const c = this.map, p = this.plan, wide = p.width / p.height, touch = document.body.classList.contains('touch'), w = Math.round(touch ? Math.min(clamp(innerWidth * 0.2, 120, 170), Math.max(100, innerHeight * 0.3) * wide) : Math.min(300, innerWidth * 0.3, innerHeight * 0.34 * wide)), h = Math.round(w / wide), W = w * 2, H = h * 2;
    if (this.planOn?.of !== p || this.planOn.width !== W) {
      let from = p; for (let k = 0.5; p.width * k > W * 1.2; k /= 2) { from = shrunk(from, Math.round(p.width * k), Math.round(p.height * k)); }          // by halves: a thin street would fall through a bigger step
      this.planOn = shrunk(from, W, H); this.planOn.of = p; c.width = W; c.height = H; c.style.width = `${w}px`;
    }
    const g = c.getContext('2d'), k = (w / p.width) * p.k, X = (x) => (x / M - p.ox) * k, Y = (y) => (y / M - p.oz) * k, me = this.seat, u = touch ? 0.62 : clamp(w / 340, 0.62, 0.85);
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.planOn, 0, 0); g.setTransform(2, 0, 0, 2, 0, 0);
    this._cone(g, X(me.x), Y(me.y), 70 * u); this._marks(g, X, Y, u);
  }

  _cone(g, x, y, r) { const half = Math.atan(Math.tan((this.cam.fov * Math.PI) / 360) * this.cam.aspect); g.fillStyle = 'rgba(200,83,45,0.20)'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, this.facing - half, this.facing + half); g.fill(); }

  /** The whole map, with the names of its rooms and the country. */
  _chart() {
    const c = this.chart, p = this.plan, w = Math.min(innerWidth - 40, ((innerHeight - 90) * p.width) / p.height, 1180), h = (w * p.height) / p.width, d = Math.min(2, devicePixelRatio || 1), W = Math.round(w * d), H = Math.round(h * d);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; c.style.width = `${w}px`; }
    const g = c.getContext('2d'), k = (w / p.width) * p.k, X = (x) => (x / M - p.ox) * k, Y = (y) => (y / M - p.oz) * k, u = clamp(w / 900, 0.6, 1.1);
    g.setTransform(d, 0, 0, d, 0, 0); g.drawImage(p, 0, 0, w, h);
    this._cone(g, X(this.seat.x), Y(this.seat.y), 80 * u); this._marks(g, X, Y, u);
    if (this.battle) { names(this.block, g, X, Y, u); return; }
    g.textAlign = 'center'; g.lineJoin = 'round'; g.font = `600 ${Math.max(9, 14 * u)}px Oswald, sans-serif`;
    for (const { name, box: [bx, by, bw, bh] } of this.block.world.country) { g.fillStyle = 'rgba(38,42,29,0.5)'; g.fillText(name.toUpperCase(), clamp(X((bx + bw / 2) * TILE), 70, w - 70), clamp(Y((by + bh / 2) * TILE), 30, h - 20)); }
    { const l = this.block.world.lair; g.fillStyle = '#a83a1c'; g.fillText(l.name.toUpperCase(), Math.min(X(l.x * TILE), w - 40), Y((l.y + l.r) * TILE) + 14 * u); }
    { const [x, y] = RANGE.at; g.fillStyle = '#4c6639'; g.fillText(RANGE.name.toUpperCase(), X(x * TILE), Y(y * TILE)); }
    for (const r of this.block.world.rooms) { const x = X((r.x + r.w / 2) * TILE), y = Y((r.y + r.h) * TILE) - 5 * u; g.strokeStyle = '#efe9d6'; g.lineWidth = 4; g.strokeText(r.name, x, y); g.fillStyle = '#262a1d'; g.fillText(r.name, x, y); }
  }
}

async function start() {
  const wait = $('wait');
  try {
    await Promise.race([document.fonts?.load?.("20px 'Saira Stencil One'"), new Promise((r) => setTimeout(r, 1200))]).catch(() => {});       // the shop signs are lettered in it
    const g = window.__g3 = new Game();
    await g.ready((k) => { wait.textContent = `Building the city… ${Math.round(k * 100)}%`; });
    wait.remove(); g.open5(); $('go').textContent = 'TAKE THE TANK';
  } catch (e) {
    console.error(e);
    const able = !!document.createElement('canvas').getContext('webgl2');
    wait.textContent = able ? `It didn't start: ${e.message}` : 'No 3D graphics (WebGL 2) in this browser. Turning on hardware acceleration in its settings may help; the main page has the flat version.'; window.loadFailed?.(wait.textContent);
  }
}
// let the page paint its curtain before the city is built
requestAnimationFrame(() => setTimeout(start, 30));
