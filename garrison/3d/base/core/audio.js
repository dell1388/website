import { load, loadJSON, save, saveJSON } from './storage.js';
import { shot } from '../../guns.js';
import { Running, engineOf } from '../../motor.js';

/**
 * Procedural audio - no asset files. The guns are worked out sample by sample in ../../guns.js, the engine in ../../motor.js;
 * everything else is synthesised with WebAudio, so new sounds are just new little functions on this class.
 *
 * Every other sound is built from two parts, `_noise` (blasts, rumble, debris) and `_tone`
 * (thump, ring, whine), and goes two ways: straight to the mix, and by its `send` into
 * an echo made to sound like a street of tall ruins. A compressor at the end holds
 * the lot together.
 */
const VOLUME = 0.72, ENGINE = 0.78;    // ENGINE: about as loud flat out as the one before it
const SOUND = 2700;                   // px/s: a shot across the map is seen before it is heard
// somebody else's gun: how loud beside yours, and how it falls off. The deep ones carry anyway, so they get a little less
const aloof = (near, cal) => 0.95 * Math.pow(near, 0.25) * (1.2 - 0.4 * Math.min(1, cal / 183));
const TAU = Math.PI * 2;

/** The mixer's sliders, 0 to 1 each; 1 is as loud as it was made. */
export const GROUPS = ['all', 'engine', 'guns', 'hits', 'rest'];
/** What a slider does to the sound: an ear hears half the slider as about half as loud. */
const taper = (v) => v * v;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = load('garrison.muted') === '1';
    const kept = loadJSON('garrison3d.volumes', {}) || {};
    this.volume = Object.fromEntries(GROUPS.map((k) => [k, Number.isFinite(kept[k]) ? clamp01(kept[k]) : 1]));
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
    this._level();
    return this.muted;
  }

  /** One slider of the mixer, 0 to 1. */
  setVolume(group, v) { this.volume[group] = clamp01(v); saveJSON('garrison3d.volumes', this.volume); this._level(); }

  /** Put every fader where its slider is. */
  _level() {
    if (!this.master) { return; }
    const t = this.ctx.currentTime, v = this.volume, to = (g, x) => { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(x, t, 0.04); };
    to(this.master, this.muted ? 0 : VOLUME * taper(v.all)); to(this.gunsOut, taper(v.guns)); to(this.gunsEcho, taper(v.guns));
    for (const k of ['hits', 'rest']) { to(this.sides[k].level, taper(v[k])); to(this.sides[k].echo, taper(v[k])); }
    if (this.engine) { to(this.engine.out, this.lone ? 0 : ENGINE * taper(v.engine)); }
  }

  /** Something to hear a slider by: what it stands for, and nothing else running. `spec`: your tank. */
  sample(group, spec) {
    if (!this.ctx) { return; }
    const lone = group !== 'engine' && group !== 'all'; if (lone !== !!this.lone) { this.lone = lone; this._level(); }
    if (group === 'engine' || group === 'all') { this.engineState(0.55, 0.9, spec); } else { this.engineState(0, 0, spec); }
    if (group === 'guns' || group === 'all') { this.fire(spec); }
    if (group === 'hits') { this.hit(0.8); this.later = setTimeout(() => this.clang(0.8), 380); }
    if (group === 'rest') { this.ui(); this.tick(1); this.later = setTimeout(() => this.tick(3), 260); }
  }

  /** No more samples: the engine is part of the game again. */
  sampled(spec) { clearTimeout(this.later); this.engineState(0, 0, spec); if (this.lone) { this.lone = false; this._level(); } }

  /* ------------------------------------------------------------------ the mix */

  _buildMix() {
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : VOLUME * taper(this.volume.all);
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 5; comp.knee.value = 8;
    comp.attack.value = 0.012; comp.release.value = 0.28;
    // a gun ducks all the rest for a moment (_duck); that is most of what makes it big
    this.rest = c.createGain(); comp.connect(this.rest); this.rest.connect(this.master); this.master.connect(c.destination);

    // Two sides of the mixer share the compressor and the street: hits, and the rest. Each has its way in, its clipper and its
    // send. A sound goes to the rest, unless it is one of HITS, below.
    const side = (k) => { const level = c.createGain(), echo = c.createGain(); level.gain.value = echo.gain.value = taper(this.volume[k]); level.connect(comp); return { level, echo }; };
    this.sides = { hits: side('hits'), rest: side('rest') };

    // The guns come squeezed (guns.js), so they go past the compressor, through a stop that only bends what several at once pile up.
    this.guns = c.createGain(); this.guns.gain.value = 0.5;
    const stop = c.createWaveShaper(), bend = new Float32Array(2049), full = c.createGain(); full.gain.value = 2.6; this.gunsOut = c.createGain(); this.gunsOut.gain.value = taper(this.volume.guns); this.gunsEcho = c.createGain(); this.gunsEcho.gain.value = taper(this.volume.guns);
    for (let i = 0; i < 2049; i++) { const v = (i / 1024 - 1) * 2, a = Math.abs(v), top = 1; bend[i] = (a < 0.8 ? v : Math.sign(v) * (0.8 + (top - 0.8) * Math.tanh((a - 0.8) / (top - 0.8)))) / 2; }
    stop.curve = bend; this.guns.connect(stop); stop.connect(full); full.connect(this.gunsOut); this.gunsOut.connect(this.master);

    // Blasts go through a soft clipper: it thickens them, and gives a low thump the
    // overtones a phone or laptop speaker needs to hint at it.
    const curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { curve[i] = Math.tanh((i / 512 - 1) * 2.2); }
    const street = c.createConvolver(), back = c.createGain(); back.gain.value = 0.9;
    street.buffer = this._streetEcho(); street.connect(back); back.connect(comp); this.gunsEcho.connect(street);
    for (const o of Object.values(this.sides)) { o.blast = c.createWaveShaper(); o.blast.curve = curve; o.blast.connect(o.level); o.echo.connect(street); }
    this.among('rest');

    this.white = this._noiseBuffer(3);
    this.brown = this._noiseBuffer(5, true);
  }

  /** From here on sounds go to this side of the mixer. Gives the one before. */
  among(k) { const was = this.side, o = this.sides[k]; this.side = k; this.mix = o.level; this.blast = o.blast; this.echo = o.echo; return was; }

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

  /** The engine is worked out sample by sample (../../motor.js) on the browser's sound thread, or on this one where there is none. */
  _buildEngine() {
    const c = this.ctx, e = this.engine = { fitted: null, now: null, out: c.createGain(), node: null, speed: 0, throttle: 0 };
    e.out.gain.value = ENGINE * taper(this.volume.engine); e.out.connect(this.rest);
    const here = () => {
      const it = new Running(c.sampleRate), n = c.createScriptProcessor(1024, 0, 2); n.onaudioprocess = ({ outputBuffer: b }) => it.run(b.getChannelData(0), b.getChannelData(1), e.speed, e.throttle);
      n.connect(e.out); e.fit = (m) => it.fit(m); e.set = () => {}; e.node = n; if (e.now) { e.fit(e.now); }
    };
    if (!c.audioWorklet) { here(); return; }
    c.audioWorklet.addModule(new URL(`../../motor.js${new URL(import.meta.url).search}`, import.meta.url)).then(() => {
      const n = new AudioWorkletNode(c, 'garrison-motor', { numberOfInputs: 0, outputChannelCount: [2] }), [s, t] = ['speed', 'throttle'].map((k) => n.parameters.get(k));
      n.connect(e.out); e.fit = (m) => n.port.postMessage(m); e.set = () => { s.value = e.speed; t.value = e.throttle; }; e.node = n; if (e.now) { e.fit(e.now); }
    }).catch(here);
  }

  /** speed01, throttle: 0..1. `spec.engine` has its cylinders, revs and the rest. */
  engineState(speed01, throttle, spec = {}) {
    const e = this.engine, t = this.ctx ? this.ctx.currentTime : 0; if (!e) { return; }
    if (e.fitted !== spec) { e.fitted = spec; e.now = engineOf(spec); if (e.node) { e.fit(e.now); } }
    e.speed = clamp01(speed01); e.throttle = clamp01(throttle); if (e.node) { e.set(); }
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

  /** A gun as guns.js wants it, off a tank's own numbers, and the name its sound is kept under. */
  _gun(spec, seed) { const g = { cal: spec.gun, v: Math.round((spec.shell || 850) / 100) * 100, brake: spec.brake ? 1 : 0 }; return { g, seed, key: `${g.cal}/${g.v}/${g.brake}/${seed}` }; }

  /** Have the guns of these tanks worked out beforehand, off to the side, the first ones first. `takes`: how many different shots of each. */
  prepare(specs, takes = 1) {
    if (!this.ctx) { return; }
    const kept = this.kept ||= new Map(), sr = this.ctx.sampleRate;
    if (this.smith === undefined) {
      this.smith = null;
      try {
        this.smith = new Worker(new URL(`../../guns.js${new URL(import.meta.url).search}`, import.meta.url), { type: 'module' });
        this.smith.onmessage = ({ data: { key, l, r } }) => this._keep(key, l, r);
        this.smith.onerror = () => { this.smith = null; };                    // no matter: each is worked out when it is first fired
      } catch (e) { this.smith = null; }
    }
    if (!this.smith) { return; }
    for (let seed = 1; seed <= takes; seed++) { for (const spec of specs) { const { g, key } = this._gun(spec, seed); if (!kept.has(key)) { kept.set(key, null); this.smith.postMessage({ key, sr, g, seed }); } } }
  }

  _keep(key, l, r) { const b = this.ctx.createBuffer(2, l.length, this.ctx.sampleRate); b.copyToChannel(l, 0); b.copyToChannel(r, 1); this.kept.set(key, b); return b; }

  /** One shot of this tank's gun at time `t`, to `out`, a touch higher or lower each time. `loud` 0 to 1: how far it covers the shots still rolling. */
  _shot(t, spec, out, loud = 1) {
    this.rolling = (this.rolling || []).filter((o) => o.till > t);
    for (const o of this.rolling) { o.level *= 1 - 0.5 * Math.min(1, loud); o.gain.setTargetAtTime(o.level, t, 0.02); }
    const kept = this.kept ||= new Map(), takes = [1, 2, 3].map((n) => this._gun(spec, n)).filter((q) => kept.get(q.key));
    // not two of the same take running, if there is a choice
    const pick = takes[(this.took = (this.took || 0) + 1) % (takes.length || 1)] || this._gun(spec, 1), src = this.ctx.createBufferSource();
    src.buffer = kept.get(pick.key) || this._keep(pick.key, ...shot(this.ctx.sampleRate, pick.g, pick.seed));
    src.playbackRate.value = 0.98 + Math.random() * 0.04; const own = this.ctx.createGain(); src.connect(own); own.connect(out); src.start(t); this.rolling.push({ gain: own.gain, level: 1, till: t + src.buffer.duration });
  }

  /** Everything but the guns steps back for a moment, by `k`. */
  _duck(t, k) { k *= taper(this.volume.guns); const g = this.rest.gain; g.cancelScheduledValues(t); g.setTargetAtTime(1 - k, t, 0.008); g.setTargetAtTime(1, t + 0.12, 0.22); }

  /** Your gun. */
  fire(spec) {
    if (!this.ctx) { return; }
    this.prepare([spec], 3); const t = this.ctx.currentTime, g = this.ctx.createGain(); g.gain.value = spec.loud || 1; g.connect(this.guns);
    this._shot(t, spec, g, spec.loud || 1); this._duck(t, spec.loud ? 0.25 : 0.55);
  }

  /** Someone else's gun, `d` px away: later, duller and more echo the farther off it is. */
  enemyFire(spec, d = 0) {
    if (!this.ctx) { return; }
    const c = this.ctx, near = Math.max(0.2, 1 - d / 1300), t = c.currentTime + d / SOUND;
    const g = c.createGain(), dull = c.createBiquadFilter(), back = c.createGain();
    g.gain.value = aloof(near, spec.gun) * (spec.loud || 1); dull.type = 'lowpass'; dull.frequency.value = 300 + 4200 * near * near; back.gain.value = 0.5 - near * 0.35;
    g.connect(dull); dull.connect(this.guns); dull.connect(back); back.connect(this.gunsEcho);
    this._shot(t, spec, g, g.gain.value * near); if (near > 0.5) { this._duck(t, near * 0.4); }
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

/** What the mixer calls hits: shells striking, tanks going up, hulls running into things. */
const HITS = ['boom', 'hit', 'clang', 'ricochet', 'hurt', 'thud'];
for (const k of HITS) { const play = Audio.prototype[k]; Audio.prototype[k] = function (...a) { if (!this.ctx) { return; } const was = this.among('hits'); try { play.apply(this, a); } finally { this.among(was); } }; }
