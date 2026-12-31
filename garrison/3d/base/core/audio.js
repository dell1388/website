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
const TAU = Math.PI * 2;

/*
 * The guns, one voice for every caliber in the game. Each part is [seconds, level, pitch...] (see _shot).
 * The seconds are to silence: a part is down to a tenth after a quarter of them.
 * The 183 is the measure of the rest: they are up to twice as sharp, never half as big. What sets
 * them apart, small to big: the bark falls from 800 Hz to nothing, the roll grows from one second
 * to four, and each has a habit of its own: the 88 and the
 * 105 ring down the barrel (ring), the Strv cracks twice off the houses (slap), the 120 rams its next round (clack), and from 122 up a second,
 * deeper blow follows the first (beat), later the bigger the gun.
 */
const VOICES = {
  75: { crack: [0.05, 0.75, 3900, 1900], bark: [0.68, 1.35, 800], blast: [0.72, 0.85, 3200, 120, 0.22], thump: [0.62, 0.95, 172, 58, 0.14], roll: [1.2, 0.8, 420] },
  88: { crack: [0.08, 0.9, 3300, 1400], bark: [0.74, 1.15, 560], ring: [340, 0.6, 0.15], blast: [0.76, 0.85, 2500, 86, 0.36], thump: [0.74, 0.92, 138, 42, 0.18], roll: [1.8, 0.8, 320] },
  105: { crack: [0.07, 0.55, 2700, 1200], bark: [0.7, 1.1, 470], ring: [205, 0.75, 0.13], blast: [0.8, 0.95, 2300, 72, 0.36], thump: [0.84, 1, 120, 36, 0.22], roll: [2.3, 0.9, 290] },
  120: { crack: [0.06, 0.4, 2200, 1000], bark: [0.62, 1.05, 350], blast: [0.7, 1, 1900, 62, 0.34], thump: [0.76, 1, 108, 34, 0.22], roll: [2.2, 0.95, 270], clack: [0.13, 0.32] },
  122: { crack: [0.1, 0.42, 1900, 900], bark: [0.85, 0.9, 300], blast: [0.9, 0.95, 1800, 56, 0.5], thump: [0.9, 0.95, 102, 30, 0.28], beat: [0.075, 0.55, 74, 30], roll: [2.9, 0.95, 260] },
  130: { crack: [0.09, 0.6, 2300, 1000], bark: [0.8, 1.1, 330], blast: [0.86, 1, 2100, 60, 0.5], thump: [0.9, 1, 106, 34, 0.26], beat: [0.11, 0.85, 88, 36], roll: [2.8, 0.95, 290] },
  152: { crack: [0.07, 0.24, 1300, 700], bark: [0.9, 0.5, 190], blast: [1, 1, 1300, 42, 0.6], thump: [1.15, 1, 80, 21, 0.34], beat: [0.14, 0.9, 54, 21], roll: [4, 1.1, 210] },
  183: { crack: [0.1, 0.5, 1700, 900], blast: [0.8, 1, 1900, 50, 0.52], thump: [0.97, 1, 90, 24, 0.3], roll: [3.2, 0.95, 260], breech: [0.26, 0.09] },
  // the Strv 103's long barrel: a whip-crack that comes back off the houses
  long105: { crack: [0.1, 1.05, 4200, 2000], slap: [0.095, 0.95, 2300], bark: [0.56, 1.2, 680], blast: [0.7, 0.85, 3200, 84, 0.46], thump: [0.7, 0.92, 132, 40, 0.2], roll: [2.2, 0.8, 320] },
};
const voice = (spec) => VOICES[spec.voice] || VOICES[Object.keys(VOICES).map(Number).filter((k) => k).reduce((a, b) => (Math.abs(b - spec.gun) < Math.abs(a - spec.gun) ? b : a))];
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

  /**
   * A piston engine heard at its exhaust: a loop of `turns` turns of the crank, one thud for
   * every cylinder that fires, `hz` of them a second. No two cylinders are quite as strong and
   * none is quite on time, the same way each turn; that lope, not the note, is what makes it a
   * big engine and not a hum.
   */
  _cylinders(cyl, hz, rough = 1) {
    const sr = this.ctx.sampleRate, turns = Math.max(4, Math.round((hz * 1.8) / cyl)), count = cyl * turns;
    const n = Math.round((count / hz) * sr), buf = this.ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    const force = Array.from({ length: cyl }, () => 1 + (Math.random() - 0.5) * 1.05 * rough), late = Array.from({ length: cyl }, () => (Math.random() - 0.5) * 0.26 * rough);
    const len = Math.floor(sr * Math.min(0.05, 2.6 / hz));
    for (let i = 0; i < count; i++) {
      const c = i % cyl, at = Math.round(((i + late[c] + (Math.random() - 0.5) * 0.05) / hz) * sr);
      const a = force[c] * (0.88 + Math.random() * 0.24), f = 74 + 26 * force[c];
      let lp = 0;
      for (let k = 0; k < len; k++) {
        const t = k / sr;
        lp += (Math.random() * 2 - 1 - lp) * 0.42;                                         // the gas behind the thud
        const v = a * ((1 - Math.exp(-t * 2400)) * Math.exp(-t * 88) * Math.sin(TAU * f * t * (1 - t * 3)) + lp * 1.5 * Math.exp(-t * 105));
        d[(((at + k) % n) + n) % n] += v;
      }
    }
    let top = 0; for (let i = 0; i < n; i++) { top = Math.max(top, Math.abs(d[i])); }
    for (let i = 0; i < n; i++) { d[i] /= top; }
    return buf;
  }

  /** Track links coming down on the road wheels, ten to the second: steel on steel, dull. */
  _links() {
    const sr = this.ctx.sampleRate, n = sr * 2, buf = this.ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    for (let i = 0; i < 20; i++) {
      const at = Math.floor(((i + Math.random() * 0.24) / 10) * sr), a = 0.5 + Math.random() * 0.5, f = 260 + Math.random() * 190;
      let lp = 0;
      for (let k = 0; k < sr * 0.07; k++) {
        const t = k / sr;
        lp += (Math.random() * 2 - 1 - lp) * 0.4;
        d[(at + k) % n] += a * (lp * Math.exp(-t * 95) + 0.4 * Math.exp(-t * 60) * Math.sin(TAU * f * t) + 0.14 * Math.exp(-t * 80) * Math.sin(TAU * f * 2.7 * t));
      }
    }
    return buf;
  }

  _buildEngine() {
    const c = this.ctx;
    const amp = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const filter = (type, f, q, to, db = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; b.connect(to); return b; };
    const loop = (buf, to) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, Math.random() * buf.duration); return s; };
    // exhaust: the pipe and the hull give it its hollow places, whatever the revs
    const gain = amp(0, filter('highpass', 30, 0.6, this.mix));
    const soft = c.createWaveShaper(), curve = new Float32Array(513);
    for (let i = 0; i < 513; i++) { curve[i] = Math.tanh((i / 256 - 1) * 1.8); }
    soft.curve = curve;
    const tone = filter('lowpass', 500, 0.5, gain);
    soft.connect(filter('peaking', 64, 1.1, filter('peaking', 150, 1.2, filter('peaking', 430, 0.8, tone, 12), 1), 6));
    const low = amp(1, soft), high = amp(0, soft);
    // gears, fan, intake
    const works = amp(0, this.mix), hiss = filter('bandpass', 900, 0.7, works); loop(this.white, hiss);
    const tracks = amp(0, this.mix), links = loop(this._links(), filter('lowpass', 2200, 0.5, tracks));
    // a gas turbine has no beat at all: a roar, and two whistles that take their time to wind up
    const jet = amp(0, this.mix), roar = filter('bandpass', 420, 0.55, amp(1, jet)); loop(this.brown, amp(2.4, roar)); loop(this.white, amp(0.35, roar));
    const whine = [1, 1.51].map((k) => { const o = c.createOscillator(); o.type = 'sine'; o.connect(amp(k === 1 ? 0.07 : 0.027, jet)); o.start(); return [o, k]; });
    this.engine = { gain, tone, low, high, works, hiss, tracks, links, jet, roar, whine, kind: '', runs: [] };
  }

  /** Put this tank's own engine in: its cylinders, turning over slowly and fast. */
  _fitEngine(e, spec) {
    const m = spec.engine || {}, kind = `${m.cyl || 12}/${m.rough || 1}`;
    if (e.kind === kind) { return; }
    e.kind = kind;
    for (const r of e.runs) { r.src.stop(); r.src.disconnect(); }
    e.runs = [[36, e.low], [92, e.high]].map(([hz, to]) => {
      const src = this.ctx.createBufferSource();
      src.buffer = (this.blocks ||= {})[`${kind}/${hz}`] ||= this._cylinders(m.cyl || 12, hz, m.rough || 1);
      src.loop = true; src.connect(to); src.start();
      return { src, hz };
    });
  }

  /** speed01, throttle: 0..1. `spec.engine` has its cylinders and revs. */
  engineState(speed01, throttle, spec = {}) {
    const e = this.engine;
    if (!e) { return; }
    const t = this.ctx.currentTime, set = (p, v, k = 0.12) => p.setTargetAtTime(v, t, k);
    const m = { cyl: 12, idle: 650, max: 2100, ...(spec.engine || {}) };
    if (!spec.turbine) { this._fitEngine(e, spec); }
    const load = throttle * 0.75, revs = clamp01(speed01 * 0.72 + throttle * 0.28);
    const rpm = m.idle + (m.max - m.idle) * revs;
    // A four-stroke fires each cylinder every other turn, and each bank of the V has a pipe of
    // its own, so the beat you hear is half the engine's: a V12 at 1850 turns gives 92 a second.
    const hz = (rpm / 240) * m.cyl, mix = clamp01((hz - 48) / 44);
    const piston = spec.turbine ? 0 : 1, jet = 1 - piston;
    for (const r of e.runs) { set(r.src.playbackRate, hz / r.hz, 0.14); }
    set(e.low.gain, Math.cos((mix * Math.PI) / 2)); set(e.high.gain, Math.sin((mix * Math.PI) / 2));
    set(e.tone.frequency, 480 + revs * 700 + load * 900);
    set(e.gain.gain, piston * (0.075 + revs * 0.03 + load * 0.035), 0.18);
    set(e.hiss.frequency, 600 + revs * 700); set(e.works.gain, piston * (0.004 + revs * revs * 0.018 + load * 0.008));
    set(e.links.playbackRate, 0.4 + speed01 * 1.9); set(e.tracks.gain, speed01 * (0.03 + speed01 * 0.05));
    const spool = 0.3 + revs * 0.65;
    for (const [o, k] of e.whine) { set(o.frequency, (700 + spool * 1900) * k, 0.55); }
    set(e.roar.frequency, 260 + spool * 560, 0.4); set(e.jet.gain, jet * (0.012 + spool * 0.16), 0.35);     // steady, so it is kept under the pistons, which beat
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

  /**
   * One shot. A gun this size is never small: what tells a 75 from a 183 is how sharp it is, how
   * high it barks and what follows the bang, not how soon it is over. So every voice keeps its
   * body for a third of a second at least and its thunder after that (VOICES).
   */
  _shot(t, v, vol, { out = this.blast, air = 1 } = {}) {
    const part = (p, f) => { if (p) { f(...p); } };
    part(v.crack, (dur, a, f0, f1) => this._noise(t, dur, a * vol * air, { type: 'highpass', f0, f1, attack: 0.001, send: 0.15 }));
    part(v.slap, (at, a, f) => this._noise(t + at, 0.09, a * vol * air, { type: 'bandpass', f0: f, f1: f * 0.6, q: 0.8, attack: 0.001, send: 0.5 }));   // the crack coming back off the houses
    part(v.bark, (dur, a, f) => this._noise(t, dur, a * vol, { type: 'bandpass', f0: f * 1.5, f1: f * 0.55, q: 0.75, attack: 0.002, send: 0.25, out }));
    part(v.blast, (dur, a, f0, f1, send) => this._noise(t, dur, a * vol, { f0, f1, attack: 0.002, send, out }));
    part(v.thump, (dur, a, f0, f1, send) => this._tone(t, dur, a * vol, { f0, f1, slide: 0.6, send, out }));
    part(v.roll, (dur, a, f) => this._noise(t + 0.05, dur, a * vol, { buf: this.brown, f0: f, f1: 45, attack: 0.08, send: 0.4 }));
    part(v.ring, (f, dur, a) => this._ring(t + 0.012, f, dur, a * vol * air));
    part(v.beat, (at, a, f0, f1) => { this._tone(t + at, 0.8, a * vol, { f0, f1, slide: 0.5, attack: 0.012, send: 0.3, out }); this._noise(t + at, 0.7, a * vol * 0.7, { f0: 620, f1: 48, attack: 0.012, send: 0.35, out }); });
    part(v.clack, (at, a) => { for (const [d, f, k] of [[0, 520, 1], [0.055, 340, 0.8]]) { this._noise(t + at + d, 0.07, a * k * vol * air, { type: 'bandpass', f0: f * 2.4, f1: f, q: 1.6, attack: 0.001, send: 0.2 }); this._tone(t + at + d, 0.09, a * 0.6 * k * vol * air, { type: 'triangle', f0: f, f1: f * 0.7 }); } });
    part(v.breech, (at, a) => this._tone(t + at, 0.12, a * vol * air, { type: 'triangle', f0: 210, f1: 120, send: 0.3 }));
  }

  /** Your gun: `spec.voice` if the tank has one of its own, or the voice for its caliber. */
  fire(spec) {
    if (!this.ctx) { return; }
    this._shot(this.ctx.currentTime, voice(spec), spec.loud || 1);
  }

  /** Someone else's gun, `d` px away: later, duller and more echo the farther off it is. */
  enemyFire(spec, d = 0) {
    if (!this.ctx) { return; }
    const near = Math.max(0.2, 1 - d / 1300), t = this.ctx.currentTime + d / SOUND;
    const dull = this.ctx.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 300 + 4200 * near * near;
    dull.connect(this.blast);
    const s = this.ctx.createGain(); s.gain.value = 0.5 - near * 0.35; dull.connect(s); s.connect(this.echo);
    this._shot(t, voice(spec), 0.66 * near * (spec.loud || 1), { out: dull, air: near * near });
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
    this._noise(t, 0.5, 0.45 * near, { f0: 900, f1: 80, send: 0.3, out: this.blast });
    this._ring(t + 0.01, 128, 0.3, 0.06 * near);
  }

  /** A shell stops dead on the plate: the whole tank rings like a bell. */
  clang(near = 1) {
    if (!this.ctx) { return; }
    const t = this.ctx.currentTime;
    this._tone(t, 0.4, 0.62 * near, { f0: 118, f1: 46, out: this.blast });
    this._noise(t, 0.3, 0.4 * near, { type: 'bandpass', f0: 900, f1: 260, q: 0.8, attack: 0.001, send: 0.3, out: this.blast });
    this._ring(t, 146, 0.9, 0.17 * near, 0.45);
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
