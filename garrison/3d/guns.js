/**
 * Gun sounds worked out sample by sample, one buffer a gun, instead of a few oscillators.
 * A shot is built the way a real one is heard:
 *   front   the pressure wave leaving the muzzle: up at once, down through zero in a few thousandths of a second
 *   gas     the same wave again and again, small and late, as the gas behind the shell tears apart: the crackle
 *   roar    the plume itself, noise that starts bright and goes dark
 *   push    the slow heave under it, what you feel more than hear
 *   land    the shot coming back off houses, woods and hills, each time later and duller
 * then squeezed the way a microphone or an ear is by something this loud.
 */
const TAU = Math.PI * 2;
const mix = (a, b, k) => a + (b - a) * k;
export function dice(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** A filter whose corner may move: gives low, band and high at once. */
function svf(sr) {
  let a = 0, b = 0;
  const o = { lo: 0, bp: 0, hi: 0, step(x, f, q = 0.7) { const g = Math.tan(Math.PI * Math.min(f, sr * 0.45) / sr), k = 1 / q, h = 1 / (1 + g * (g + k)), v = x - b, v1 = h * (a + g * v), v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b; o.lo = v2; o.bp = v1 * k; o.hi = x - k * v1 - v2; return o; } };
  return o;
}
const through = (d, sr, f, kind = 'lo', q = 0.7) => { const s = svf(sr), out = new Float32Array(d.length); for (let i = 0; i < d.length; i++) { out[i] = s.step(d[i], typeof f === 'function' ? f(i / sr) : f, q)[kind]; } return out; };
const add = (to, d, at, k = 1) => { at |= 0; const n = Math.min(d.length, to.length - at); for (let i = Math.max(0, -at); i < n; i++) { to[at + i] += d[i] * k; } };

/** The wave off the muzzle, `T` s from the front to the zero, over the numbers in `d`. */
function wave(d, sr, at, T, k) { const n = Math.ceil(T * 7 * sr), i0 = at * sr; for (let i = Math.ceil(i0); i < i0 + n && i < d.length; i++) { const x = (i - i0) / sr / T; d[i] += k * (1 - x) * Math.exp(-x * 1.05); } }

/** What comes back: `reach` s of it. Few and clear at first, many and dull later. */
function land(dry, out, sr, rnd, { from = 0.09, reach = 2.5, level = 0.5, bright = 2600, dark = 240, count = 90, width = 1, clear = 0.6 } = {}) {
  const BANDS = 5, sorts = [];
  for (let b = 0; b < BANDS; b++) { sorts.push(through(through(dry, sr, bright * Math.pow(dark / bright, b / (BANDS - 1))), sr, 45, 'hi')); }
  for (let i = 0; i < count; i++) {
    const u = (i + rnd()) / count, at = from + reach * Math.pow(u, 1.7), far = at / (from + reach);
    const a = level * Math.pow(1 + at * 5, -1.15) * Math.pow(1 - far, 0.6) * (rnd() < 0.12 ? 1 + clear : 0.35 + rnd() * 0.45) * (rnd() < 0.5 ? -1 : 1);
    const src = sorts[Math.min(BANDS - 1, Math.floor(Math.pow(far, 0.55) * BANDS))], side = (rnd() * 2 - 1) * width;
    add(out[0], src, at * sr, a * Math.sqrt(0.5 - side * 0.45)); add(out[1], src, (at + side * 0.0006) * sr, a * Math.sqrt(0.5 + side * 0.45));
  }
}

/** More of what lies above `f`, so that a small speaker has something to play. */
const lift = (d, sr, f, k) => { const h = through(d, sr, f, 'hi', 0.6); for (let i = 0; i < d.length; i++) { d[i] += h[i] * k; } };
const squeeze = (d, drive, bias = 0) => { const z = Math.tanh(bias * drive); for (let i = 0; i < d.length; i++) { d[i] = Math.tanh((d[i] + bias) * drive) - z; } };
const peak = (...ds) => { let p = 1e-9; for (const d of ds) { for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > p) { p = v; } } } return p; };

/**
 * How big (0 to 1: a 37 to a 183) and how sharp a gun is. `v`: how fast its shell leaves, m/s. A slow shell behind
 * little powder (the Sheridan's) booms and hardly cracks.
 */
const size = (cal) => Math.log(cal / 37) / Math.log(183 / 37);
const keen = (v) => Math.max(0, Math.min(1, (v - 500) / 900));

/** The muzzle, up close and with nothing round it. */
function muzzle(sr, rnd, g, { len = 1.6, front = 1, gas = 1, roar = 1, push = 1, bright = 1, hold = 1, low = 1 } = {}) {
  const s = size(g.cal), k = keen(g.v), N = Math.floor(sr * len), d = new Float32Array(N);
  const T = mix(0.0011, 0.0062, s) * mix(1.3, 0.85, k), body = mix(0.055, 0.17, s) * hold;
  // front, and off the ground under the barrel a moment later
  wave(d, sr, 0.001, T, 1.5 * front); wave(d, sr, 0.001 + mix(0.007, 0.012, s), T * 1.2, 0.75 * front);
  // a muzzle brake throws the gas back at you: a second front
  if (g.brake) { wave(d, sr, 0.0035 + T, T * 0.7, 0.8 * front); }
  const bits = Math.round(mix(70, 170, s) * gas);
  for (let i = 0; i < bits; i++) { const at = -Math.log(1 - rnd() * 0.985) * body * 0.42; wave(d, sr, 0.002 + at, T * (0.12 + rnd() * rnd() * 0.9), (rnd() < 0.4 ? -1 : 1) * 0.85 * gas * Math.pow(rnd(), 1.6) * Math.exp(-at / body)); }
  const f = svf(sr), f2 = svf(sr), slow = svf(sr), top = mix(9000, 4200, s) * bright * mix(0.55, 1.15, k), end = mix(330, 110, s);
  for (let i = 0; i < N; i++) {
    const t = i / sr, away = Math.pow(1 + t / body, -2.6), torn = 1 + 1.3 * slow.step(rnd() * 2 - 1, mix(70, 34, s), 0.7).lo * 9;
    const n = f.step(rnd() * 2 - 1, end + (top - end) * Math.exp(-t / (body * 0.75)), 0.6).lo;
    d[i] += roar * (n * 1.7 * away * torn * (1 - Math.exp(-t * 900)) + 3.2 * f2.step(rnd() * 2 - 1, mix(210, 75, s), 0.7).lo * Math.pow(1 + t / (body * 1.8), -2.4));
  }
  const f0 = mix(150, 62, s) * low, f1 = mix(62, 27, s) * low, fall = mix(0.05, 0.13, s), last = mix(0.07, 0.17, s) * hold; let ph = 0;
  for (let i = 0; i < N; i++) { const t = i / sr; ph += (f1 + (f0 - f1) * Math.exp(-t / fall)) / sr; d[i] += push * 1.25 * Math.sin(TAU * ph) * (1 - Math.exp(-t * 500)) * Math.exp(-t / last); }
  return d;
}

/** How deep to go: the user wanted the big guns deeper. 0 up to a 75, 0.2 at a 90, 0.4 at a 105, 0.55 at a 122, 0.8 at a 152, 1 at a 183. */
const deep = (cal) => Math.max(0, (size(cal) - size(75)) / (1 - size(75)));

/** Out in the open: a hard crack, and the echo rolling off the hills. The bigger the gun, the less crack and the more weight under it. */
function field(sr, rnd, g) {
  const s = size(g.cal), k = deep(g.cal);
  const dry = muzzle(sr, rnd, g, { front: 1.5, gas: mix(1.5, 1.35, k), roar: mix(0.95, 1.05, k), push: mix(0.55, 0.95, k), bright: mix(1.25, 0.8, k), hold: mix(0.85, 1.05, k), low: mix(1, 1.45, k) });
  lift(dry, sr, 320, mix(1.5, 1.05, k)); lift(dry, sr, 1400, mix(0.7, 0.3, k)); squeeze(dry, 1.7, 0.12);
  const N = Math.floor(sr * mix(2.4, 5, s)), out = [new Float32Array(N), new Float32Array(N)];
  add(out[0], dry, 0, 0.78); add(out[1], dry, sr * 0.0003, 0.78);
  land(dry, out, sr, rnd, { from: 0.13, reach: mix(1.9, 4.4, s), level: 0.3, bright: mix(3800, 2700, k), dark: mix(260, 200, k), count: 110, clear: 1.6 });
  return out;
}

/** How loud it is over its loudest 0.4 s, about as an ear weighs it, in dB. */
function loudness(sr, [l, r]) {
  const w = [l, r].map((d) => { const a = through(d, sr, 45, 'hi', 0.5), h = through(a, sr, 1500, 'hi', 0.7); for (let i = 0; i < a.length; i++) { a[i] += h[i] * 0.58; } return a; });
  const n = Math.floor(sr * 0.4), hop = Math.floor(sr * 0.05); let best = 0;
  for (let at = 0; at < l.length; at += hop) { let e = 0; for (const d of w) { for (let i = at; i < Math.min(d.length, at + n); i++) { e += d[i] * d[i]; } } best = Math.max(best, e / n); }
  return 10 * Math.log10(best + 1e-12) - 0.7;
}

/** One shot of gun `g`: `cal` mm, `v` m/s, `brake` if it has a muzzle brake. [left, right], every gun about as loud as the last, the big ones a little more. */
export function shot(sr, g, seed = 1) {
  // worked out as if for a faster clock and played at the common one: all of it lower and slower
  const out = field(sr * mix(1, 1.14, deep(g.cal)), dice(seed * 7919 + g.cal * 31), g);
  for (let c = 0; c < 2; c++) { out[c] = through(out[c], sr, 26, 'hi'); const n = out[c].length, fade = Math.floor(Math.min(sr * 0.5, n * 0.3)); for (let i = 0; i < fade; i++) { out[c][n - 1 - i] *= i / fade; } }
  const k = Math.pow(10, (-13.2 + 3 * size(g.cal) - loudness(sr, out)) / 20); for (const d of out) { for (let i = 0; i < d.length; i++) { d[i] *= k; } }
  // the very top bent over, not cut off
  if (peak(...out) > 0.97) { for (const d of out) { for (let i = 0; i < d.length; i++) { const v = d[i] / 0.97, a = Math.abs(v); if (a > 0.6) { d[i] = 0.97 * Math.sign(v) * (0.6 + 0.4 * Math.tanh((a - 0.6) / 0.4)); } } } }
  return out;
}

/* Run as a worker of its own, so that working a gun out (a tenth of a second or two) never holds up the game. */
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data: { key, sr, g, seed } }) => { const [l, r] = shot(sr, g, seed); self.postMessage({ key, l, r }, [l.buffer, r.buffer]); };
}
