import { load, save } from './storage.js';

/**
 * Procedural audio - no asset files. Everything is synthesised with WebAudio,
 * so new sounds are just new little functions on this class.
 *
 * Every sound is built from two parts, `_noise` (blasts, rumble, debris) and `_tone`
 * (thump, ring, whine), and goes two ways: straight to the mix, and by its `send` into
 * an echo made to sound like a street of tall ruins. A compressor at the end lets the
 * big guns push everything else down for a moment, which is most of what makes them big.
 */
const VOLUME = 0.72;
const SOUND = 2700;                   // px/s: a shot across the map is seen before it is heard
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = load('garrison.muted') === '1';
    this.started = false;
    this.engine = null;
    this.nextRumble = 0;
  }

  start() {
    if (this.started) { return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { return; }
    try {
      this.ctx = new AC();
      this._buildMix();
      this.started = true;
      this._buildEngine();
      this._ambience();
    } catch (e) {
      // Some browsers refuse a context outright. Play on in silence.
      console.warn('[garrison] audio unavailable', e);
      this.ctx = null;
      this.master = null;
      this.engine = null;
      this.started = true;
    }
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') { this.ctx.resume(); } }

  toggleMute() {
    this.muted = !this.muted;
    save('garrison.muted', this.muted ? '1' : '0');
    if (this.master) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.linearRampToValueAtTime(this.muted ? 0 : VOLUME, this.ctx.currentTime + 0.15);
    }
    return this.muted;
  }

  /* ------------------------------------------------------------------ the mix */

  _buildMix() {
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : VOLUME;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 5; comp.knee.value = 8;
    comp.attack.value = 0.012; comp.release.value = 0.28;
    comp.connect(this.master); this.master.connect(c.destination);
    this.mix = comp;

    // Blasts go through a soft clipper: it thickens them, and gives a low thump the
    // overtones a phone or laptop speaker needs to hint at it.
    this.blast = c.createWaveShaper();
    const curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { curve[i] = Math.tanh((i / 512 - 1) * 2.2); }
    this.blast.curve = curve;
    this.blast.connect(comp);

    this.echo = c.createConvolver();
    this.echo.buffer = this._streetEcho();
    const back = c.createGain(); back.gain.value = 0.9;
    this.echo.connect(back); back.connect(comp);

    this.white = this._noiseBuffer(3);
    this.brown = this._noiseBuffer(5, true);
  }

  _noiseBuffer(sec, brown = false) {
    const n = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else { d[i] = w; }
    }
    return buf;
  }

  /** An impulse response: a few slaps off house fronts, then a dark tail that rolls away. */
  _streetEcho() {
    const c = this.ctx, sr = c.sampleRate, len = Math.floor(sr * 3);
    const buf = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr, dull = 0.35 * Math.exp(-t * 2.2) + 0.035;           // the tail loses its top first
        lp += (Math.random() * 2 - 1 - lp) * dull;
        d[i] = lp * Math.exp(-t * 2.1) * (1 - Math.exp(-t * 60));
      }
      for (const [at, vol] of [[0.09, 0.5], [0.17, 0.36], [0.31, 0.26], [0.52, 0.16]]) {
        const from = Math.floor((at + ch * 0.013) * sr);
        for (let i = 0; i < sr * 0.02; i++) { d[from + i] += (Math.random() * 2 - 1) * vol * Math.exp(-i / (sr * 0.005)); }
      }
    }
    return buf;
  }

  /** A sound's own level control: up in `attack` s, down over `dur`, to `out` and by `send` to the echo. */
  _env(t, dur, vol, { attack = 0.003, send = 0, out = this.mix } = {}) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(out);
    if (send) { const s = this.ctx.createGain(); s.gain.value = send; g.connect(s); s.connect(this.echo); }
    return g;
  }

  /** Filtered noise, the filter sliding from f0 to f1. */
  _noise(t, dur, vol, { type = 'lowpass', f0 = 1000, f1 = f0, q = 0.7, buf = this.white, ...env } = {}) {
    const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter();
    src.buffer = buf; src.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    src.connect(f); f.connect(this._env(t, dur, vol, env));
    src.start(t, Math.random() * (buf.duration - 0.1)); src.stop(t + dur + 0.02);
  }

  /** One oscillator, its pitch sliding from f0 to f1 over `slide` of its length. */
  _tone(t, dur, vol, { type = 'sine', f0 = 440, f1 = f0, slide = 1, ...env } = {}) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * slide);
    o.connect(this._env(t, dur, vol, env));
    o.start(t); o.stop(t + dur + 0.02);
  }

  /* --------------------------------------------------------------- engine, air */

  _buildEngine() {
    const c = this.ctx;
    const osc = (type, freq) => { const o = c.createOscillator(); o.type = type; o.frequency.value = freq; o.start(); return o; };
    const amp = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const gain = amp(0, this.mix);
    // two rough low notes a hair apart, and a sine an octave down for the weight
    const filt = c.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 160; filt.Q.value = 2;
    const chug = amp(0.75, gain); filt.connect(chug);
    const a = osc('sawtooth', 30), b = osc('sawtooth', 30.4), sub = osc('sine', 15);
    a.connect(amp(0.5, filt)); b.connect(amp(0.5, filt)); sub.connect(amp(0.9, chug));
    // the cylinders: the whole thing throbs
    const beat = osc('triangle', 9); beat.connect(amp(0.3, chug.gain));
    // tracks
    const clatter = c.createBufferSource(); clatter.buffer = this.white; clatter.loop = true;
    const cf = c.createBiquadFilter(); cf.type = 'bandpass'; cf.frequency.value = 900; cf.Q.value = 0.8;
    const tracks = amp(0, this.mix), links = amp(0.5, tracks);
    clatter.connect(cf); cf.connect(links); clatter.start();
    const link = osc('square', 8); link.connect(amp(0.5, links.gain));
    // a gas turbine's whistle, for the tank that has one
    const whine = osc('triangle', 900), jet = amp(0, this.mix); whine.connect(jet);
    this.engine = { a, b, sub, beat, link, filt, gain, tracks, whine, jet };
  }

  /** speed01, throttle, boost: 0..1. The slower the tank, the lower its engine; boost sends any of them up. */
  engineState(speed01, throttle, spec = {}, boost = 0) {
    const e = this.engine;
    if (!e) { return; }
    const t = this.ctx.currentTime, set = (p, v, k = 0.15) => p.setTargetAtTime(v, t, k);
    const rev = 0.82 + clamp01(((spec.speed || 200) - 130) / 240) * 0.5;
    const push = boost * (0.35 + 0.65 * throttle);                    // off the throttle it only blips
    const f = (27 + speed01 * 27 + throttle * 9) * rev * (1 + push * 0.55);
    set(e.a.frequency, f); set(e.b.frequency, f * 1.012); set(e.sub.frequency, f);
    set(e.beat.frequency, f / 3.2); set(e.link.frequency, 5 + speed01 * 17 + push * 7);
    set(e.filt.frequency, 130 + speed01 * 230 + throttle * 110 + push * 330);
    set(e.gain.gain, 0.055 + speed01 * 0.035 + throttle * 0.02 + push * 0.022, 0.2);
    set(e.tracks.gain, speed01 * speed01 * (0.024 + push * 0.012));
    set(e.whine.frequency, 900 + speed01 * 1300 + throttle * 300 + push * 900, 0.5 - push * 0.25);
    set(e.jet.gain, spec.turbine ? 0.004 + speed01 * 0.007 + push * 0.004 : 0, 0.3);
    if (t > this.nextRumble) {
      if (this.nextRumble) { this._farGuns(t); }
      this.nextRumble = t + 5 + Math.random() * 11;
    }
  }

  /** Wind through empty windows: a low moan under a thin hiss, both slowly rising and falling. */
  _ambience() {
    const c = this.ctx;
    for (const [buf, type, freq, q, vol, sway, rate] of [
      [this.brown, 'lowpass', 170, 0.6, 0.075, 0.035, 0.05], [this.white, 'bandpass', 420, 1.6, 0.014, 0.009, 0.083],
    ]) {
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = vol;
      const lfo = c.createOscillator(); lfo.frequency.value = rate;
      const amt = c.createGain(); amt.gain.value = sway;
      lfo.connect(amt); amt.connect(g.gain);
      src.connect(f); f.connect(g); g.connect(this.mix);
      src.start(); lfo.start();
    }
  }

  /** Somebody else's battle, over the horizon. */
  _farGuns(t) {
    const n = 1 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const at = t + i * (0.25 + Math.random() * 0.5);
      this._noise(at, 1.6, 0.05 + Math.random() * 0.06, { buf: this.brown, f0: 190, f1: 50, attack: 0.05, send: 0.9 });
    }
  }

  /* -------------------------------------------------------------------- guns */

  /** Your gun, by caliber in mm: from the 75's hard bark to the 183, which is mostly thunder. */
  fire(mm = 100) {
    if (!this.ctx) { return; }
    const t = this.ctx.currentTime, k = clamp01((mm - 75) / 108), out = this.blast;
    this._noise(t, 0.05 + k * 0.05, 0.5, { type: 'highpass', f0: 2600 - k * 900, f1: 900, attack: 0.001, send: 0.15 });      // crack
    this._noise(t, 0.2 + k * 0.6, 0.55 + k * 0.45, { f0: 2600 - k * 700, f1: 90 - k * 40, attack: 0.002, send: 0.12 + k * 0.4, out });   // blast
    this._tone(t, 0.22 + k * 0.75, 0.6 + k * 0.4, { f0: 125 - k * 35, f1: 38 - k * 14, slide: 0.6, send: 0.1 + k * 0.2, out });           // thump
    if (k > 0.1) {
      this._noise(t + 0.05, 1 + k * 2.2, 0.35 + k * 0.6, { buf: this.brown, f0: 260, f1: 45, attack: 0.08, send: 0.4 });       // thunder
      this._tone(t + 0.16 + k * 0.1, 0.12, 0.09, { type: 'triangle', f0: 210, f1: 120, send: 0.3 });                             // breech
    }
  }

  /** Someone else's gun, `d` px away: later, duller and more echo the farther off it is. */
  enemyFire(mm = 88, d = 0) {
    if (!this.ctx) { return; }
    const near = Math.max(0.16, 1 - d / 950), t = this.ctx.currentTime + d / SOUND, k = clamp01((mm - 75) / 108), out = this.blast;
    this._noise(t, 0.3 + k * 0.5, 0.5 * near, { f0: 300 + 1500 * near * near, f1: 60, send: 0.65 - near * 0.3, out });
    this._tone(t, 0.35 + k * 0.4, 0.42 * near, { f0: 95 - k * 25, f1: 30, slide: 0.7, out });
    this._noise(t + 0.06, 1 + k * 1.2, 0.3 * near, { buf: this.brown, f0: 200, f1: 45, attack: 0.1, send: 0.5 });
  }

  /** A tank going up: two blasts, a long roll, bits raining after. */
  boom(d = 0) {
    if (!this.ctx) { return; }
    const near = Math.max(0.22, 1 - d / 1200), t = this.ctx.currentTime + d / SOUND, out = this.blast;
    this._noise(t, 0.09, 0.4 * near * near, { type: 'highpass', f0: 1800, f1: 700, attack: 0.001, send: 0.2 });
    this._noise(t, 1.1, 0.95 * near, { f0: 400 + 1500 * near, f1: 45, send: 0.5, out });
    this._tone(t, 1.2, near, { f0: 92, f1: 21, slide: 0.55, send: 0.2, out });
    this._noise(t + 0.13, 0.7, 0.6 * near, { f0: 900, f1: 60, send: 0.35, out });
    this._noise(t + 0.08, 3.2, 0.9 * near, { buf: this.brown, f0: 230, f1: 38, attack: 0.12, send: 0.5 });
    for (let i = 0; i < 7; i++) {
      const at = t + 0.35 + Math.random() * 1.3, f = 700 + Math.random() * 2200;
      this._noise(at, 0.05 + Math.random() * 0.08, 0.1 * near, { type: 'bandpass', f0: f, f1: f * 0.7, q: 5, send: 0.4 });
    }
  }

  /* -------------------------------------------------------------------- hits */

  /** A struck plate rings at pitches that don't make a chord. */
  _ring(t, base, dur, vol, send = 0.35) {
    [1, 1.59, 2.31, 3.42, 5.13].forEach((m, i) => {
      this._tone(t, dur / (1 + i * 0.45), vol / (1 + i * 0.6), { type: i < 2 ? 'triangle' : 'sine', f0: base * m * (0.98 + Math.random() * 0.04), send });
    });
  }

  /** A shell goes through: a hard knock, then tearing metal. */
  hit(near = 1) {
    if (!this.ctx) { return; }
    const t = this.ctx.currentTime;
    this._tone(t, 0.28, 0.6 * near, { f0: 150, f1: 42, slide: 0.6, out: this.blast });
    this._noise(t, 0.22, 0.5 * near, { type: 'bandpass', f0: 1900, f1: 300, q: 0.9, attack: 0.001, send: 0.25, out: this.blast });
    this._ring(t + 0.01, 150, 0.35, 0.09 * near);
  }

  /** A shell stops dead on the plate: the whole tank rings like a bell. */
  clang(near = 1) {
    if (!this.ctx) { return; }
    const t = this.ctx.currentTime;
    this._tone(t, 0.18, 0.5 * near, { f0: 110, f1: 50, out: this.blast });
    this._noise(t, 0.04, 0.4 * near, { type: 'highpass', f0: 2400, f1: 1500, attack: 0.001, send: 0.3 });
    this._ring(t, 196, 1.1, 0.2 * near, 0.45);
  }

  /**
   * A shell skips off: a hard knock, then the whirr of it tumbling away, a low buzz chopped
   * at the rate it turns over, slowing as it goes. `over`: thrown high, so longer and slower.
   * No two are quite alike: pitch, length, rate and tone each wander by a fifth or so.
   */
  ricochet(near = 1, over = false) {
    if (!this.ctx) { return; }
    const c = this.ctx, t = c.currentTime, vary = (v, by) => v * (1 - by + Math.random() * by * 2);
    const dur = vary(over ? 1.55 : 0.95, 0.18), f = vary(165, 0.24), rate = vary(1, 0.2), tint = vary(1, 0.2), fall = vary(0.52, 0.18);
    this._tone(t, 0.14, 0.42 * near, { f0: vary(130, 0.12), f1: 55, out: this.blast });
    this._noise(t, 0.035, 0.38 * near, { type: 'highpass', f0: 2600 * tint, f1: 1500, attack: 0.001, send: 0.25 });
    this._ring(t, vary(230, 0.2), vary(0.32, 0.25), 0.1 * near);
    // it holds its strength and then goes, where a blast would die away at once
    const away = c.createGain(); away.gain.setValueAtTime(1, t); away.gain.setValueAtTime(1, t + dur * 0.35); away.gain.linearRampToValueAtTime(0, t + dur);
    const chop = c.createGain(); chop.gain.value = 0.5; chop.connect(away); away.connect(this.mix);
    const tail = c.createGain(); tail.gain.value = 0.55; away.connect(tail); tail.connect(this.echo);
    const beat = c.createOscillator(), depth = c.createGain();
    beat.frequency.setValueAtTime((over ? 30 : 44) * rate, t); beat.frequency.exponentialRampToValueAtTime((over ? 11 : 21) * rate, t + dur);
    depth.gain.value = 0.5; beat.connect(depth); depth.connect(chop.gain); beat.start(t); beat.stop(t + dur + 0.05);
    const buzz = c.createBiquadFilter(); buzz.type = 'bandpass'; buzz.Q.value = 0.9;
    buzz.frequency.setValueAtTime(760 * tint, t); buzz.frequency.exponentialRampToValueAtTime(260 * tint, t + dur); buzz.connect(chop);
    for (const k of [1, 1.013]) { this._tone(t + 0.01, dur * 3, 0.34 * near, { type: 'sawtooth', f0: f * k, f1: f * k * fall, slide: 0.33, attack: 0.05, out: buzz }); }
    this._noise(t + 0.01, dur * 3, 0.5 * near, { type: 'bandpass', f0: 1150 * tint, f1: 40, q: 1.3, attack: 0.05, out: chop });
  }

  /** It came through yours. Heard from the inside. */
  hurt() {
    if (!this.ctx) { return; }
    const t = this.ctx.currentTime;
    this._tone(t, 0.6, 0.85, { f0: 100, f1: 27, slide: 0.5, send: 0.2, out: this.blast });
    this._noise(t, 0.35, 0.5, { f0: 1100, f1: 90, send: 0.2, out: this.blast });
    this._ring(t, 92, 0.9, 0.16, 0.4);
  }

  /* ----------------------------------------------------------- small sounds */

  /** A shell spent on masonry, or a hull against it. */
  thud(near = 1) {
    if (!this.ctx) { return; }
    const t = this.ctx.currentTime;
    this._tone(t, 0.2, 0.42 * near, { f0: 85, f1: 38 });
    this._noise(t, 0.3, 0.2 * near, { f0: 700, f1: 110, send: 0.2 });
  }

  /** A switch being thrown. */
  ui() {
    if (!this.ctx) { return; }
    const t = this.ctx.currentTime;
    this._noise(t, 0.025, 0.16, { type: 'bandpass', f0: 1700, f1: 1100, q: 2, attack: 0.001 });
    this._tone(t, 0.08, 0.13, { type: 'triangle', f0: 230, f1: 170 });
  }

  /** Low brass and a drum when a door opens. */
  fanfare() {
    if (!this.ctx) { return; }
    const c = this.ctx, t = c.currentTime + 0.02;
    const horn = (at, freq, dur, vol) => {
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.8;
      f.frequency.setValueAtTime(freq * 1.5, at); f.frequency.exponentialRampToValueAtTime(freq * 5, at + 0.12);
      f.frequency.exponentialRampToValueAtTime(freq * 2, at + dur);
      f.connect(this.mix);
      const s = c.createGain(); s.gain.value = 0.5; f.connect(s); s.connect(this.echo);
      for (const cents of [0.996, 1, 1.005]) { this._tone(at, dur, vol, { type: 'sawtooth', f0: freq * cents, attack: 0.045, out: f }); }
    };
    // D, A, then a full D chord on top of it
    horn(t, 73.42, 0.4, 0.11); horn(t + 0.2, 110, 0.4, 0.11);
    for (const [f, v] of [[73.42, 0.11], [110, 0.08], [146.83, 0.08], [185, 0.05], [220, 0.05]]) { horn(t + 0.42, f, 1.7, v); }
    for (const at of [0, 0.42]) { this._tone(t + at, 0.9, 0.5, { f0: 88, f1: 55, slide: 0.3, send: 0.4 }); }
  }

  /** The count on a pad: a dull click, each a little higher than the last. */
  tick(n = 0) {
    if (!this.ctx) { return; }
    const t = this.ctx.currentTime, f = 150 + n * 34;
    this._noise(t, 0.03, 0.2, { type: 'bandpass', f0: 1500, f1: 900, q: 2, attack: 0.001 });
    this._tone(t, 0.16, 0.3, { type: 'triangle', f0: f, f1: f * 0.8, send: 0.2 });
  }

  /** Two dull knocks: no. */
  denied() {
    if (!this.ctx) { return; }
    const t = this.ctx.currentTime;
    for (const at of [0, 0.13]) { this._tone(t + at, 0.16, 0.3, { type: 'triangle', f0: 105, f1: 70, send: 0.15 }); }
  }
}
