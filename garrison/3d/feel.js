/** The small answers: what you hear and see at once when the crew does something. Quiet, and the same every time. */
import { Vector3 } from './vendor/three.js';

/** The breech shuts: you may fire. */
export function breech(a) { if (!a.ctx) { return; } const t = a.ctx.currentTime; a._noise(t, 0.04, 0.13, { type: 'bandpass', f0: 1300, f1: 800, q: 2, attack: 0.001 }); a._tone(t + 0.05, 0.12, 0.16, { type: 'triangle', f0: 190, f1: 120 }); a._noise(t + 0.05, 0.05, 0.1, { type: 'bandpass', f0: 2100, f1: 1500, q: 3, attack: 0.001 }); }

/** The trigger, with nothing in the breech. */
export function dry(a) { if (!a.ctx) { return; } a._noise(a.ctx.currentTime, 0.02, 0.12, { type: 'bandpass', f0: 2400, f1: 1900, q: 4, attack: 0.001 }); }

/** One more notch on the sight. */
export function notch(a) { if (!a.ctx) { return; } a._noise(a.ctx.currentTime, 0.018, 0.09, { type: 'bandpass', f0: 1900, f1: 1600, q: 4, attack: 0.001 }); }

/** Forty tonnes into something: `k` 0 to 1, how hard. `steel`: another tank, not masonry. */
export function crunch(a, k, steel) {
  if (!a.ctx) { return; } const t = a.ctx.currentTime, was = a.among('hits');
  a.thud(0.4 + k * 0.6); a._noise(t, 0.25 + k * 0.35, 0.1 + 0.25 * k, { type: 'bandpass', f0: steel ? 620 : 380, f1: steel ? 240 : 120, q: 0.9, attack: 0.002, send: 0.25 });
  if (steel) { a._tone(t, 0.5, 0.1 + 0.2 * k, { type: 'triangle', f0: 142, f1: 118, send: 0.35 }); }
  a.among(was);
}

/** What flies up where a hull met something, at `p`. */
export function debris(fx, p, k, steel) {
  fx.puff(p, 3 + Math.round(k * 6), { spread: 1.4 + k * 1.4, size: 0.5, grow: 1.8, life: 1.1, a: 0.3 + 0.15 * k, c: [0.6, 0.55, 0.47] });
  if (steel) { fx.sparks(p, new Vector3(0, 0.6, 0), 4 + Math.round(k * 14), 6 + k * 6); }
}

/** Dust off both tracks as they bite: pulling away, or on the brakes. `end`: 1 at the nose, -1 at the tail. */
export function bite(fx, tk, end, k) { for (const v of [-1.35, 1.35]) { const p = tk.model3.root.localToWorld(new Vector3(2.4 * end, 0.1, v)); fx.dust(p.x, p.y, p.z, k); } }
