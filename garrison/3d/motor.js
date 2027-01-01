/**
 * A tank on the move, worked out sample by sample from what turns in it, not from loops: every cylinder that fires,
 * the pipe it blows down, the knock in the block, the fan, the gears, the tracks. So the sound follows the crank at any revs.
 */
const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
export function dice(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Two-pole filter, low, band and high at once. */
class Filter {
  constructor(sr, f, q = 0.7) { this.sr = sr; this.a = this.b = this.lo = this.bp = this.hi = 0; this.at(f, q); }
  at(f, q = this.q) { this.q = q; const g = Math.tan((Math.PI * Math.min(f, this.sr * 0.45)) / this.sr); this.g = g; this.k = 1 / q; this.h = 1 / (1 + g * (g + this.k)); }
  step(x) { const v = x - this.b, v1 = this.h * (this.a + this.g * v), v2 = this.b + this.g * v1; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; this.lo = v2; this.bp = v1 * this.k; this.hi = x - this.k * v1 - v2; return this; }
}

/** In which order the two banks fire, and how evenly: the gallop of a V8 or a V10 comes from here. */
const ORDER = { 8: [0, 1, 0, 0, 1, 0, 1, 1], 4: [0, 0, 1, 1] };

/**
 * Heard behind the tank, pipes bare (the user's pick of four): how much of each part. The edge was taken off it a little
 * (`drive`, `top`, `air`, `knock`) when the user found it a bit buzzy. `edge`: how much of each thud's slow swell
 * is left out, as the open end of a pipe does. `still`: how much it is brought up when it only ticks over.
 */
const W = { ex: 1, pipe: 0.66, air: 0.28, top: 2450, low: 0.5, knock: 0.24, fan: 0.14, gear: 0.05, track: 0.17, ground: 0.16, drive: 1.75, edge: 0.03, still: 1.3 };

/**
 * `e`: cyl, idle and max turns a minute, rough, and if it differs: diesel, two (two-stroke: it fires every turn), flat (boxer),
 * pipe (m of exhaust), blow (a blower's whistle, 0 to 1), cogs (how loud its gears are), turbine, wheels (no tracks),
 * links (how fast its tracks clatter, 1 for most).
 */
export class Motor {
  constructor(sr, e, seed = 1) {
    this.sr = sr; this.e = { cyl: 12, idle: 650, max: 2100, rough: 1, pipe: 2.1, blow: 0, cogs: 1, links: 1, ...e }; const w = W, r = this.rnd = dice(seed), E = this.e;
    const n = E.cyl, order = ORDER[n], gap = n === 10 ? 0.3 : 0;
    this.fires = Array.from({ length: n }, (_, i) => ({ at: clamp((i + (i % 2 ? gap : 0) + (r() - 0.5) * 0.16 * E.rough) / n, 0, 0.9999), bank: order ? order[i] : i % 2, force: 1 + (r() - 0.5) * 0.75 * E.rough, tone: Math.floor(r() * 3) }));
    this.turn = r(); this.next = this.fires.findIndex((f) => f.at > this.turn); if (this.next < 0) { this.next = 0; this.wait = true; }
    this.revs = E.idle; this.load = 0; this.speed = 0; this.spool = 0.3;
    this.banks = [0, 1].map((b) => ({ up: 0, down: 0, gas: 0, line: new Float32Array(Math.ceil(sr * 0.03)), at: 0, len: Math.round((sr * (E.pipe * (b ? 1.07 : 1))) / 240), back: 0, out: 0, air: new Filter(sr, 1500, 0.6), top: new Filter(sr, w.top, 0.6) }));
    const k = E.diesel ? 1 : 0.8;
    this.block = [[820, 9], [1480, 10], [2650, 11]].map(([f, q]) => new Filter(sr, f * k * (0.94 + r() * 0.12), q)); this.hit = [0, 0, 0]; this.tick = 0; this.valves = new Filter(sr, 3900, 3);
    this.fan = new Filter(sr, 700, 0.8); this.blade = 0; this.g1 = 0; this.g2 = 0; this.w1 = 0; this.w2 = 0; this.sway = 0; this.swayTo = 0; this.noise = 0;
    this.sides = [0, 1].map((b) => ({ at: r(), rate: b ? 1.013 : 1, a: 0, steel: [[290, 5], [690, 7], [1540, 8], [3100, 7]].map(([f, q]) => new Filter(sr, f * (0.93 + r() * 0.14), q)), squeal: new Filter(sr, 1900 + 500 * b, 45), sq: 0, sqTo: 0 }));
    this.earth = new Filter(sr, 85, 0.8); this.tyre = new Filter(sr, 260, 0.7); this.sub = new Filter(sr, 58, 0.7); this.hp = [new Filter(sr, 32, 0.7), new Filter(sr, 32, 0.7)];
    this.roar = new Filter(sr, 420, 0.6); this.burn = new Filter(sr, 130, 0.9);
    this.calm = 0;
  }

  /** `n` more samples into L and R from `from`, the crank going to `revs` a minute, `load` and `speed` 0 to 1. */
  run(L, R, from, n, revs, load, speed) {
    const w = W, { sr, e, rnd, banks, fires, block, hit, sides } = this, span = e.max - e.idle, dR = (revs - this.revs) / n, dL = (load - this.load) / n, dS = (speed - this.speed) / n;
    const r01 = clamp((revs - e.idle) / span, 0, 1.1), perCycle = e.two ? 1 : 2, turbine = !!e.turbine;
    // what needs setting only now and then
    const beat = (revs / 60 / perCycle) * e.cyl * 0.5, fall = Math.exp(-1 / (sr * clamp(0.3 / beat, 0.0013, 0.0065))), rise = Math.exp(-1 / (sr * 0.00045)), gasOff = Math.exp(-1 / (sr * clamp(0.22 / beat, 0.001, 0.005))), hitOff = Math.exp(-1 / (sr * 0.0011));
    for (const b of banks) { b.air.at(1100 + 900 * r01 + 900 * load); b.top.at(w.top * (0.55 + 0.25 * r01 + 0.35 * load)); }
    this.fan.at(420 + 900 * r01); this.tyre.at(160 + 420 * speed);
    if (rnd() < n / sr / 0.35) { this.swayTo = rnd() * 2 - 1; for (const s of sides) { s.sqTo = Math.pow(rnd(), 5); s.squeal.at(1500 + rnd() * 1500, 45); } }
    const spoolTo = 0.3 + 0.7 * (0.72 * speed + 0.28 * load); this.roar.at(300 + 420 * this.spool); const chink = Math.exp(-1 / (sr * 0.0016)), petrolPop = !e.diesel && load < 0.15 && r01 > 0.35;
    const out = turbine ? 1 : 1.2, lift = turbine ? 0.5 : mix(w.still, 1, clamp(Math.max(r01, load) * 1.6)), dG = (lift - (this.gain ??= lift)) / n;
    for (let i = 0; i < n; i++) {
      this.gain += dG; this.revs += dR; this.load += dL; this.speed += dS; const rps = this.revs / 60, ld = this.load, sp = this.speed, white = rnd() * 2 - 1;
      this.noise += (white - this.noise) * 0.02; this.sway += (this.swayTo - this.sway) * 0.00004;
      let l = 0, r = 0, mid = 0;
      if (!turbine) {
        this.turn += rps / perCycle / sr; if (this.turn >= 1) { this.turn -= 1; this.wait = false; this.next = 0; this.calm = rnd() * 2 - 1; }
        while (!this.wait && this.next < fires.length && this.turn >= fires[this.next].at) {
          const f = fires[this.next++], b = banks[f.bank], a = f.force * (0.84 + rnd() * 0.32) * (1 + this.calm * 0.08) * (0.34 + 0.66 * ld);
          b.up += a; b.down += a; b.gas += a * (0.5 + 0.5 * ld);
          if (petrolPop && rnd() < 0.02) { b.up += 1.6; b.down += 1.6; b.gas += 2.4; }
          hit[f.tone] += (e.diesel ? 1 : 0.22) * (0.6 + rnd() * 0.8) * (0.75 + 0.5 * ld); this.tick += e.diesel ? 0.3 : 0.45;
        }
        for (let k = 0; k < 2; k++) {
          const b = banks[k]; b.up *= fall; b.down *= rise; b.gas *= gasOff;
          const x = b.up - b.down + b.air.step(white).bp * b.gas * w.air * 1.6;
          // down the pipe and back, upside down and duller each time
          const old = b.line[(b.at + b.line.length - b.len) % b.line.length]; b.back += (old - b.back) * 0.45; const y = x - b.back * w.pipe; b.line[b.at] = y; b.at = (b.at + 1) % b.line.length;
          const o = b.top.step(Math.tanh((y - b.out) * w.drive * 0.8)).lo; b.out += (y - b.out) * w.edge; if (k) { r += o; } else { l += o; }
        }
        mid = (l + r) * 0.5; const deep = this.sub.step(mid).lo * w.low; l = (l * 0.8 + r * 0.35) * w.ex + deep; r = (r * 0.8 + l * 0.1 + mid * 0.25) * w.ex + deep;
        let kn = 0; for (let k = 0; k < 3; k++) { kn += block[k].step(hit[k] * (white + 0.6)).bp; hit[k] *= hitOff; }
        kn += this.valves.step(this.tick * white).bp * 0.7; this.tick *= hitOff; kn *= w.knock * 1.5; l += kn * 0.9; r += kn * 1.1;
        this.blade += (rps * 11) / sr; const air = this.fan.step(white).bp * r01 * r01 * (1 + 0.35 * Math.sin(TAU * this.blade)) * w.fan * 1.3; l += air; r += air * 0.85;
        this.g1 += (rps * 11) / sr; this.g2 += (sp * 470) / sr; const cog = (Math.sin(TAU * this.g1) * (0.15 + 0.5 * ld) * r01 + (Math.sin(TAU * this.g2) + 0.45 * Math.sin(TAU * this.g2 * 2.01)) * sp * (0.35 + 0.5 * ld)) * (1 + 0.35 * this.sway + 6 * this.noise * 0.3) * w.gear * e.cogs * 0.55; l += cog; r += cog;
        if (e.blow) { this.spool += ((0.15 + 0.85 * r01 * (0.4 + 0.6 * ld)) - this.spool) / (sr * 0.5); this.w1 += (1500 + 4200 * this.spool) / sr; const s = Math.sin(TAU * this.w1) * this.spool * this.spool * e.blow * 0.05; l += s; r += s; }
      } else {
        this.spool += (spoolTo - this.spool) / (sr * 0.7); const s = this.spool, f = 620 + 1750 * s; this.w1 += (f * (1 + 0.0015 * this.sway)) / sr; this.w2 += (f * 1.51) / sr;
        const body = this.roar.step(white).bp * 0.9 * 0.69 + this.burn.step(this.noise * 9).bp * 1.1 * w.low + (Math.sin(TAU * this.w1) * 0.05 + Math.sin(TAU * this.w2) * 0.022) * (1 + 0.3 * this.sway);
        l += body * (0.16 + 0.6 * s); r += body * (0.16 + 0.6 * s); this.g2 += (sp * 900) / sr; const cog = Math.sin(TAU * this.g2) * sp * w.gear * 0.3; l += cog; r += cog;
      }
      if (e.wheels) { const t = this.tyre.step(white).bp * sp * 0.5 * (w.track + 0.3); l += t; r += t; } else {
        for (let k = 0; k < 2; k++) {
          const s = sides[k]; s.at += (sp * 30 * s.rate * e.links) / sr; if (s.at >= 1) { s.at -= 1; s.a += (0.3 + rnd() * rnd() * 1.1) * (0.35 + 0.65 * sp); }
          const x = s.a * (white + 0.5); s.a *= chink; let c = 0; for (let m = 0; m < 4; m++) { c += s.steel[m].step(x).bp * (m === 0 ? 1.3 : 1 / (1 + m * 0.35)); }
          s.sq += (s.sqTo - s.sq) * 0.00006; c += s.squeal.step(white).bp * s.sq * sp * 2.2; c *= w.track * 0.9; if (k) { r += c; l += c * 0.35; } else { l += c; r += c * 0.35; }
        }
      }
      const g = this.earth.step(this.noise * 5).lo * sp * w.ground * 1.5; l += g; r += g;
      L[from + i] = this.hp[0].step(Math.tanh(l * 0.8 * this.gain)).hi * out; R[from + i] = this.hp[1].step(Math.tanh(r * 0.8 * this.gain)).hi * out;
    }
  }
}

/** The box between the crank and the tracks: says what the revs are, given speed and throttle 0 to 1. Shifts up and down by itself. */
export class Box {
  constructor(e) { this.e = { idle: 650, max: 2100, ...e }; this.tops = [0.2, 0.38, 0.64, 1.02]; this.gear = 0; this.shift = 0; this.r = 0; this.ld = 0; }
  step(dt, speed, throttle) {
    const t = this.tops, top = t[this.gear], at = speed / top;
    this.shift = Math.max(0, this.shift - dt);
    if (!this.shift) { if (at > 0.94 && this.gear < 3) { this.gear++; this.shift = 0.42; } else if (this.gear && speed / t[this.gear - 1] < (throttle > 0.5 ? 0.72 : 0.6)) { this.gear--; this.shift = 0.3; } }
    const off = this.shift > 0.12, want = Math.max(off ? 0 : throttle * (this.gear ? 0 : 0.42), (speed / t[this.gear]) * 0.97), load = off ? 0 : throttle;
    this.r += (want - this.r) * (1 - Math.exp(-dt / (want > this.r ? 0.16 : 0.2))); this.ld += (load - this.ld) * (1 - Math.exp(-dt / 0.07));
    return { revs: this.e.idle + (this.e.max - this.e.idle) * clamp(this.r, 0, 1.04), load: this.ld };
  }
}

/** What an engine is to this file, off a tank's numbers. */
export const engineOf = (spec) => ({ ...(spec.engine || {}), turbine: !!spec.turbine });

/** An engine and its gearbox, running on as long as it is asked for samples. Another tank: another engine, faded in. */
export class Running {
  constructor(sr) { this.sr = sr; this.motor = null; this.up = 0; }
  fit(e) { this.motor = new Motor(this.sr, e); this.box = new Box(e); this.up = 0; }
  run(L, R, speed, throttle) {
    const n = L.length; if (!this.motor) { L.fill(0); R.fill(0); return; }
    const q = this.box.step(n / this.sr, speed, throttle); this.motor.run(L, R, 0, n, q.revs, q.load, speed);
    if (this.up < 1) { const d = 1 / (this.sr * 0.3); for (let i = 0; i < n; i++) { this.up = Math.min(1, this.up + d); L[i] *= this.up; R[i] *= this.up; } }
  }
}

/* On the browser's sound thread, where a busy frame can't make it stutter. */
if (typeof AudioWorkletProcessor !== 'undefined') {
  registerProcessor('garrison-motor', class extends AudioWorkletProcessor {
    static get parameterDescriptors() { return ['speed', 'throttle'].map((name) => ({ name, defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' })); }
    constructor() { super(); this.it = new Running(sampleRate); this.port.onmessage = ({ data }) => this.it.fit(data); }
    process(_, [[L, R]], { speed, throttle }) { this.it.run(L, R, speed[0], throttle[0]); return true; }
  });
}
