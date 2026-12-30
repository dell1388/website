/** Keys, mouse and touch, boiled down to: drive, turn, look, fire, scope, map. */
import { clamp } from './base/core/rng.js';

export class Controls {
  constructor(view, on) {
    this.view = view; this.on = on;
    this.keys = new Set(); this.look = [0, 0]; this.wheel = 0;
    this.firing = false; this.hold = false; this.toggled = false;
    this.stick = [0, 0]; this.touch = false; this.locked = false; this.drag = null; this.noLock = false; this.loose = false;
    const keys = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Space: 1, ShiftLeft: 1, ShiftRight: 1, Tab: 1 };
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) { return; }
      if (keys[e.code] && on.playing()) { e.preventDefault(); }
      if (e.repeat) { return; }
      this.keys.add(e.code); if (e.code === 'Space') { this.tap = true; }
      if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && on.playing()) { this.toggled = !this.toggled; }
      if (e.code === 'Tab' && on.playing()) { on.chart(); }
      if (e.code === 'KeyX' && on.playing() && !this.touch) { this.free(); }
      if (e.code === 'KeyB') { on.beasts(); }
      if (e.code === 'KeyT') { on.tree(); }
      if (e.code === 'KeyH' && on.playing()) { on.log(); }
      if (e.code === 'KeyF' && on.playing()) { on.mend(); }
      if (/^Digit[1-4]$/.test(e.code) && on.playing()) { on.shell(+e.code[5] - 1); }
      if (e.code === 'KeyQ' && on.playing()) { on.shell(-1); }
      if (e.code === 'KeyM') { on.mute(); }
      if (e.code === 'KeyR' && on.playing()) { on.reset(); }
      if ((e.code === 'Escape' || e.code === 'KeyP') && !this.locked) { on.pause(); }
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyX' && this.loose) { this.take(); } });
    addEventListener('blur', () => { this.keys.clear(); this.firing = this.hold = false; if (this.loose) { this.setLoose(false); on.pause(); } });

    view.addEventListener('mousedown', (e) => {
      if (this.touch || !on.playing() || this.loose) { return; }
      if (!this.locked && !this.noLock) { this.grab(); }
      if (e.button === 0) { this.firing = this.tap = true; }
      if (e.button === 2) { this.hold = true; }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) { this.firing = false; } if (e.button === 2) { this.hold = false; } });
    addEventListener('mousemove', (e) => {
      if (this.touch || !on.playing() || this.loose) { return; }
      if (this.locked) { if (Math.abs(e.movementX) < 400) { this.look[0] += e.movementX; this.look[1] += e.movementY; } }
      else if (this.noLock) { const x = e.clientX, y = e.clientY; if (this.last) { this.look[0] += x - this.last[0]; this.look[1] += y - this.last[1]; } this.last = [x, y]; this.edge = [x / innerWidth, y / innerHeight]; }
    });
    view.addEventListener('contextmenu', (e) => e.preventDefault());
    view.addEventListener('wheel', (e) => { e.preventDefault(); this.wheel += Math.sign(e.deltaY); }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked; this.locked = document.pointerLockElement === view;
      if (was && !this.locked && !this.loose) { this.firing = this.hold = false; on.pause(); }
    });
    document.addEventListener('pointerlockerror', () => { if (!this.back) { this.noLock = true; } });
    this._touches();
  }

  /** Take the mouse. Where a browser won't give it, plain movement and the screen's edges steer instead. */
  grab() {
    if (this.touch) { return; }
    try { const p = this.view.requestPointerLock?.(); p?.catch?.(() => { this.noLock = !this.locked; }); if (!this.view.requestPointerLock) { this.noLock = true; } } catch (e) { this.noLock = true; }
  }

  release() { this.setLoose(false); if (document.pointerLockElement) { document.exitPointerLock(); } }

  setLoose(on) { if (this.loose !== on) { this.loose = on; this.last = this.edge = null; this.on.loose(on); } }

  /** The pointer is yours for as long as the key is down. The game goes on. */
  free() { this.setLoose(true); this.firing = this.hold = false; this.look = [0, 0]; if (document.pointerLockElement) { document.exitPointerLock(); } }

  /** And back into the game. A browser may refuse for a moment after letting go: ask again, and after that the next click takes it. */
  take(tries = 12) {
    this.setLoose(false); if (this.touch || this.noLock || this.locked || !this.on.playing()) { this.back = false; return; }
    this.back = true; const again = () => { if (!this.back) { return; } if (tries > 1 && !this.loose) { setTimeout(() => { if (!this.loose) { this.take(tries - 1); } }, 130); } else { this.back = false; } };
    try { const p = this.view.requestPointerLock(); if (p && p.then) { p.then(() => { this.back = false; }, again); } else { setTimeout(() => { if (this.locked) { this.back = false; } else { again(); } }, 60); } } catch (e) { again(); }
  }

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
    document.getElementById('tMend').addEventListener('touchstart', (e) => { e.preventDefault(); this.on.mend(); }, { passive: false });
    document.getElementById('tShell').addEventListener('touchstart', (e) => { e.preventDefault(); this.on.shell(-1); }, { passive: false });
    scope.addEventListener('touchstart', (e) => { e.preventDefault(); this.toggled = !this.toggled; }, { passive: false });
  }

  get scoped() { return this.hold || this.toggled; }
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
