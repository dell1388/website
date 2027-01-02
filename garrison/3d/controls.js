/** Keys, mouse and touch, boiled down to: drive, turn, look, fire, scope, map. */
import { clamp } from './base/core/rng.js';

const PATIENCE = 2200;                                                  // ms to go on asking for the mouse

/**
 * The wheel, in steps: 1 towards you, -1 away. A notch is a step, whatever mouse, browser, page zoom or scaling it comes through:
 *
 *   whole notches      most mice. A busy page gets several of them as one event, and they all count.
 *   parts of a notch   a fine wheel. The first part is the step, the next comes a full notch on.
 *   no notches at all  a touchpad, and most mice on a Mac. Pieces that come quicker than `stream` ms are one push: a step at once, then one for every `px`.
 *
 * A wheel that springs back a little when you let go has not been turned back: that takes `back`, a share of a notch.
 */
const WHEEL = { px: 100, stream: 45, rest: 400, back: 0.4 };
export class Wheel {
  constructor() { this.at = -1e9; this.way = 0; this.sum = 0; this.undo = 0; }
  turn(e) {
    // with Shift held most browsers turn the wheel sideways. What it counts in has to be read first: Firefox goes by that
    const lines = e.deltaMode, side = !e.deltaY && e.shiftKey, d = side ? e.deltaX : e.deltaY, raw = Math.abs(side ? e.wheelDeltaX : e.wheelDeltaY) || 0, way = Math.sign(d), size = Math.abs(d); if (!way) { return 0; }
    const gap = e.timeStamp - this.at; this.at = e.timeStamp;
    if (lines && size >= 1) { return this._new(way) * Math.max(1, Math.round(size / 3)); }
    const pad = !lines && raw && Math.abs(raw / size - 3) < 0.01;                          // three to the px: a touchpad, a Mac, or Firefox
    if (!pad && !lines && raw && raw % 120 === 0) { return this._new(way) * (raw / 120); }
    const part = lines ? size / 3 : pad ? size / WHEEL.px : raw ? raw / 120 : size / WHEEL.px, one = pad ? gap >= WHEEL.stream : part > 0.6 || gap >= WHEEL.rest;
    if (way !== this.way && gap < (pad ? WHEEL.stream : WHEEL.rest) && part < 0.6) { this.undo += part; return this.undo < WHEEL.back ? 0 : this._new(way); }
    this.undo = 0; if (one || way !== this.way) { this._new(way); this.sum = pad ? 0 : part > 0.6 ? 0 : part; return way; }
    this.sum += part; if (this.sum < (pad ? 1 : 1.01)) { return 0; } this.sum = pad ? 0 : this.sum - 1; return way;
  }
  _new(way) { this.way = way; this.sum = this.undo = 0; return way; }
}

export class Controls {
  constructor(view, on) {
    this.view = view; this.on = on;
    this.keys = new Set(); this.look = [0, 0]; this.wheel = 0; this.roll = new Wheel(); this.heard = {};
    this.firing = false; this.hold = false; this.toggled = false;
    this.stick = [0, 0]; this.touch = false; this.locked = false; this.drag = null; this.noLock = false; this.loose = false; this.raw = true; this.had = false; this.waiting = false; this.asking = null;
    const keys = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1, ShiftLeft: 1, ShiftRight: 1, Tab: 1 };
    addEventListener('keydown', (e) => {
      // the sight first: not to be lost to another key that is held, or to a browser that missed this one coming up and takes the next press for a repeat
      if (/^(Shift(Left|Right)|KeyZ)$/.test(e.code) && on.playing() && !(e.repeat && this.keys.has(e.code))) { this.keys.add(e.code); this.heard.key = e.timeStamp; if (e.code === 'KeyZ') { this.hold = true; } else { on.sight(); } }
      if (e.ctrlKey || e.metaKey || e.altKey) { if (on.playing() && (e.key === 'Alt' || /^Key[ASDF]$/.test(e.code))) { e.preventDefault(); } return; }       // not the browser's menu, or its save, bookmark and search, by a slip while driving
      if (keys[e.code] && on.playing()) { e.preventDefault(); }
      if (e.repeat) { return; }
      this.keys.add(e.code); if (e.code === 'Space') { this.tap = true; }
      if (e.code === 'Tab' && on.playing()) { on.teams(true); }
      if (e.code === 'KeyM' && on.playing()) { on.chart(); }
      if (e.code === 'KeyX' && on.playing() && !this.touch) { this.free(); }
      if (e.code === 'KeyB') { on.beasts(); }
      if (e.code === 'KeyT') { on.tree(); }
      if (e.code === 'KeyH' && on.playing()) { on.log(); }
      if (e.code === 'KeyE' && on.playing()) { on.take(); }
      if (e.code === 'KeyG' && on.playing()) { on.same(); }
      if (/^Digit[1-4]$/.test(e.code) && on.playing()) { on.shell(+e.code[5] - 1); }
      if (e.code === 'KeyQ' && on.playing()) { on.shell(-1); }
      if (e.code === 'KeyN') { on.mute(); }
      if (e.code === 'KeyY' && on.playing()) { on.reset(); }
      if (e.code === 'KeyV' && on.playing()) { on.zero(); }
      if (e.code === 'KeyR' && on.playing()) { on.gear(1); }
      if (e.code === 'KeyF' && on.playing()) { on.gear(-1); }
      if ((e.code === 'KeyW' || e.code === 'KeyS') && on.playing()) { on.throttle(); }
      if ((e.code === 'Escape' || e.code === 'KeyP') && !this.locked) { on.pause(); }
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyZ') { this.hold = false; } if (e.code === 'Tab') { on.teams(false); } if (e.code === 'KeyX' && this.loose) { this.take(); } });
    addEventListener('blur', () => { this.keys.clear(); this.firing = this.hold = false; if (!this.touch && on.playing()) { this.setLoose(false); on.pause(); } });
    // while you play the mouse is the gun's: no menu, no selecting, dragging or scrolling by the middle button, and its side buttons don't leave the page
    const mute = (e) => { if (on.playing()) { e.preventDefault(); } }; for (const k of ['contextmenu', 'selectstart', 'dragstart', 'auxclick']) { document.addEventListener(k, mute); }
    for (const k of ['mousedown', 'mouseup', 'pointerdown', 'pointerup']) { document.addEventListener(k, (e) => { if (e.button === 1 || e.button > 2) { mute(e); } }); }

    view.addEventListener('mousedown', (e) => {
      if (this.touch || !on.playing() || this.loose) { return; }
      if (!this.locked && !this.noLock) { this.grab(); return; }                          // this click only takes the mouse
      if (this.noLock) { this._ask(); }                  // perhaps it does by now
      if (e.button === 0) { this.firing = this.tap = true; }
      if (e.button === 2) { on.find(); }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) { this.firing = false; } });
    addEventListener('mousemove', (e) => {
      if (this.touch || !on.playing() || this.loose) { return; }
      if (this.locked) { if (Math.abs(e.movementX) < 400) { this.look[0] += e.movementX; this.look[1] += e.movementY; } }
      else if (this.noLock) { const x = e.clientX, y = e.clientY; if (this.last) { this.look[0] += x - this.last[0]; this.look[1] += y - this.last[1]; } this.last = [x, y]; this.edge = [x / innerWidth, y / innerHeight]; }
    });
    view.addEventListener('contextmenu', (e) => e.preventDefault());
    // while the game has the mouse the wheel is the game's too, whatever lies under the hidden pointer
    addEventListener('wheel', (e) => { if (e.target !== view && !((this.locked || this.noLock) && on.playing())) { return; } e.preventDefault(); this.heard.wheel = e.timeStamp; this.heard.way = e.deltaY || e.deltaX; this.wheel += this.roll.turn(e); }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked; this.locked = document.pointerLockElement === view;
      if (this.locked) { this.asking = null; this.waiting = this.noLock = false; this.had = true; this.look = [0, 0]; if (!on.playing() || this.loose) { this.locked = false; document.exitPointerLock(); } return; }
      if (was && !this.locked && !this.loose) { this.firing = this.hold = false; on.pause(); }
    });
    document.addEventListener('pointerlockerror', () => { setTimeout(() => this.no?.()); });                       // after the promise, where there is one: that one says why
    this._touches();
  }

  /**
   * Take the mouse, for as long as you play. A browser may refuse for a second or so after Esc: it is asked again until it gives in, and the game stands still
   * meanwhile (`still`). One that has given it before and now won't stops the game; one that never does gets plain movement and the screen's edges to steer by.
   */
  grab() {
    if (this.touch || this.locked) { return; }
    if (!this.view.requestPointerLock) { this.noLock = true; return; }
    if (!this.waiting) { this.waiting = true; this.since = performance.now(); } this._ask();
  }

  _ask() {
    if (this.asking) { return; } const mine = this.asking = {};
    const no = this.no = (e) => {
      if (this.asking !== mine) { return; } this.asking = null; const plain = this.raw && e?.name === 'NotSupportedError'; if (plain) { this.raw = false; }
      if (!this.waiting) { return; } if (plain) { this._ask(); return; }                    // no raw movement here: the plain kind, then
      if (performance.now() - this.since < PATIENCE) { setTimeout(() => { if (this.waiting) { this._ask(); } }, 110); return; }
      this.waiting = false; if (this.had) { this.on.pause(); } else { this.noLock = true; }
    };
    // `unadjustedMovement`: as the hand moves it, without the pointer's acceleration
    try { const p = this.view.requestPointerLock(this.raw ? { unadjustedMovement: true } : undefined); if (p && p.then) { p.then(() => { if (this.asking === mine) { this.asking = null; } }, no); } else { setTimeout(no, 600); } } catch (e) { no(e); }
  }

  /** Every frame of play. True: the mouse isn't in the game's hands yet, stand still. */
  still() { if (this.touch || this.locked || this.noLock || this.loose) { return false; } if (!this.waiting) { this.grab(); } return this.waiting; }

  release() { this.setLoose(false); this.waiting = false; if (document.pointerLockElement) { document.exitPointerLock(); } }

  setLoose(on) { if (this.loose !== on) { this.loose = on; this.last = this.edge = null; this.on.loose(on); } }

  /** The pointer is yours for as long as the key is down. The game goes on. */
  free() { this.setLoose(true); this.waiting = false; this.firing = this.hold = false; this.look = [0, 0]; if (document.pointerLockElement) { document.exitPointerLock(); } }

  /** And back into the game. */
  take() { this.setLoose(false); if (this.on.playing() && !this.noLock) { this.grab(); } }

  _touches() {
    const pad = document.getElementById('pad'), nub = document.getElementById('nub'), fire = document.getElementById('tFire'), scope = document.getElementById('tScope');
    let drive = null, look = null;
    const start = (e) => {
      if (!this.touch) { this.touch = true; document.body.classList.add('touch'); }
      if (!this.on.playing()) { return; }
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth * 0.42 && drive === null) { drive = { id: t.identifier, x: t.clientX, y: t.clientY }; pad.style.left = `${t.clientX}px`; pad.style.top = `${t.clientY}px`; pad.classList.add('on'); }
        else if (look === null) { look = { id: t.identifier, x: t.clientX, y: t.clientY }; }
      }
    };
    const move = (e) => {
      if (!this.on.playing()) { return; }
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (drive && t.identifier === drive.id) {
          let dx = (t.clientX - drive.x) / 52, dy = (t.clientY - drive.y) / 52; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
          nub.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`;
          const dead = (v) => (Math.abs(v) < 0.18 ? 0 : clamp((v - Math.sign(v) * 0.18) / 0.7, -1, 1));
          this.stick = [dead(dx), -dead(dy)];
        }
        if (look && t.identifier === look.id) { this.look[0] += (t.clientX - look.x) * 1.7; this.look[1] += (t.clientY - look.y) * 1.7; look.x = t.clientX; look.y = t.clientY; }
      }
    };
    const end = (e) => { for (const t of e.changedTouches) { if (drive && t.identifier === drive.id) { drive = null; this.stick = [0, 0]; pad.classList.remove('on'); nub.style.transform = ''; } if (look && t.identifier === look.id) { look = null; } } };
    this.view.addEventListener('touchstart', start, { passive: false }); this.view.addEventListener('touchmove', move, { passive: false });
    this.view.addEventListener('touchend', end); this.view.addEventListener('touchcancel', end);
    // the fire button is also something to aim with: slide on it
    let slide = null;
    fire.addEventListener('touchstart', (e) => { e.preventDefault(); this.touch = true; this.firing = this.tap = true; const t = e.changedTouches[0]; slide = { x: t.clientX, y: t.clientY }; }, { passive: false });
    fire.addEventListener('touchmove', (e) => { e.preventDefault(); const t = e.changedTouches[0]; if (slide) { this.look[0] += (t.clientX - slide.x) * 1.7; this.look[1] += (t.clientY - slide.y) * 1.7; slide = { x: t.clientX, y: t.clientY }; } }, { passive: false });
    for (const k of ['touchend', 'touchcancel']) { fire.addEventListener(k, () => { this.firing = false; slide = null; }); }
    for (const id of ['map', 'chart']) { document.getElementById(id).addEventListener('touchstart', (e) => { e.preventDefault(); this.touch = true; this.on.chart(); }, { passive: false }); }
    document.getElementById('fight').addEventListener('touchstart', (e) => { e.preventDefault(); this.touch = true; this.on.teams(); }, { passive: false });
    for (const [id, f] of Object.entries({ tMend: () => this.on.mend(), tShell: () => this.on.shell(-1), tRange: () => this.on.find(), tZero: () => this.on.zero(), tUp: () => this.on.gear(1), tDown: () => this.on.gear(-1) })) { document.getElementById(id).addEventListener('touchstart', (e) => { e.preventDefault(); f(); }, { passive: false }); }
    scope.addEventListener('touchstart', (e) => { e.preventDefault(); this.on.sight(); }, { passive: false });
  }

  /** Hands off. */
  rest() { this.keys.clear(); this.firing = this.tap = this.hold = false; this.stick = [0, 0]; this.look = [0, 0]; }

  get scoped() { return this.hold || this.toggled; }
  /** What was last heard of the wheel and the sight's keys, for when somebody says that the sight won't zoom. */
  get said() { const now = performance.now(), ago = (t) => (t === undefined ? 'never' : `${((now - t) / 1000).toFixed(1)} s ago`), h = this.heard; return `wheel ${ago(h.wheel)}${h.wheel === undefined ? '' : h.way < 0 ? ', in' : ', out'} · Shift or Z ${ago(h.key)} · mouse ${this.locked ? 'taken' : this.noLock ? 'not given' : 'free'}${this.keys.size ? ` · held: ${[...this.keys].map((k) => k.replace('Key', '')).join(' ')}` : ''}`; }
  down(...c) { return c.some((k) => this.keys.has(k)); }
  get drive() { return clamp((this.down('KeyW') ? 1 : 0) - (this.down('KeyS') ? 1 : 0) + this.stick[1], -1, 1); }
  get turn() { return clamp((this.down('KeyD') ? 1 : 0) - (this.down('KeyA') ? 1 : 0) + this.stick[0], -1, 1); }
  /** Held, or tapped since the last tick: a quick tap must not fall between two frames. */
  takeFire() { const f = this.firing || this.tap || this.down('Space'); this.tap = false; return f; }

  /** How far to turn the view since last asked, in mouse pixels. */
  takeLook(dt) {
    const l = this.look; this.look = [0, 0];
    const k = 620 * dt; l[0] += ((this.down('ArrowRight') ? 1 : 0) - (this.down('ArrowLeft') ? 1 : 0)) * k; l[1] += ((this.down('ArrowDown') ? 1 : 0) - (this.down('ArrowUp') ? 1 : 0)) * k * 0.6;
    if (this.noLock && this.edge && !this.touch) { const [x, y] = this.edge, e = (v) => (v < 0.06 ? -1 : v > 0.94 ? 1 : 0); l[0] += e(x) * k; l[1] += e(y) * k * 0.6; }
    return l;
  }

  takeWheel() { const w = this.wheel; this.wheel = 0; return w; }
}
