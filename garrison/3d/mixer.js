/** The volume mixer on the start and pause card: five sliders, kept in the browser, each with something to hear it by. */
import { GROUPS } from './base/core/audio.js';

const NAMES = { all: 'Everything', engine: 'Engine', guns: 'Guns', hits: 'Hits and crashes', rest: 'Wind, clicks, signals' };
const AGAIN = { all: 900, engine: 900, guns: 900, hits: 800, rest: 520 };      // ms between two samples while a slider is pulled
const TAIL = 2600;                                                              // ms until the sound stops again after the last one

export class Mixer {
  constructor(game) {
    this.g = game; this.last = 0; this.box = document.getElementById('mixer'); this.off = document.getElementById('soundGo');
    this.box.append(...GROUPS.map((k) => this._row(k)));
    this.off.addEventListener('click', () => game.mute()); this.paint();
  }

  _row(k) {
    const row = document.createElement('label'), name = document.createElement('span'), say = document.createElement('output'), r = document.createElement('input');
    name.textContent = NAMES[k]; Object.assign(r, { type: 'range', min: 0, max: 100, step: 1, id: `vol-${k}`, value: Math.round(this.g.audio.volume[k] * 100) }); say.htmlFor = r.id; row.className = k;
    const show = () => { say.textContent = `${r.value}%`; r.style.setProperty('--at', `${r.value}%`); }; show();
    r.addEventListener('input', () => { show(); this._set(k, r.value / 100); this._sample(k); });
    r.addEventListener('keydown', (e) => { if (/^(Arrow|Home|End|Page)/.test(e.code)) { e.stopPropagation(); } });   // the arrows move the slider, not the tank
    row.append(name, r, say); return row;
  }

  _set(k, v) { const { audio } = this.g; audio.start(); if (audio.muted) { this.g.mute(); } audio.setVolume(k, v); }

  /** Let it be heard, not more often than makes sense, and hush again once the hand is off. In the game itself it is heard anyway. */
  _sample(k) {
    const { audio, me } = this.g, now = performance.now(); if (this.g.state === 'play' || !audio.ctx) { return; }
    clearTimeout(this.hush); this.hush = setTimeout(() => this.end(true), TAIL);
    if (now - this.last < AGAIN[k]) { clearTimeout(this.due); this.due = setTimeout(() => this._sample(k), AGAIN[k] - (now - this.last)); return; }
    this.last = now; audio.resume(); audio.sample(k, me.spec);
  }

  /** Done listening. `quiet`: nothing is being played, so stop all sound again. */
  end(quiet = false) {
    clearTimeout(this.hush); clearTimeout(this.due); if (!this.last) { return; } this.last = 0;
    const { audio, me } = this.g; audio.sampled(me.spec); if (quiet && this.g.state !== 'play') { audio.ctx?.suspend?.(); }
  }

  paint() { const { muted } = this.g.audio; this.off.textContent = muted ? 'SOUND: OFF' : 'SOUND: ON'; this.off.setAttribute('aria-pressed', `${!muted}`); this.box.classList.toggle('off', muted); }
}
