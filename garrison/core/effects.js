/**
 * Fire and sparks: everything a shell does on its way out, through the air and at the far end.
 * Each function throws particles (core/particles.js) sized by the gun that fired, so an
 * autocannon spits and a 183 mm sets the street alight.
 */
const HOT = ['#fffdf0', '#fff0b8', '#ffd25e', '#ffab3d'], EMBER = ['#ffd25e', '#ff9a3c', '#f2602a', '#d63f1c'];
const SMOKE = 'rgba(84,80,72,0.5)', PALE = 'rgba(206,200,184,0.6)';
const rnd = (a, b) => a + Math.random() * (b - a);

/* Smoke goes first in each, so that the fire is drawn over it. */

/** How much of everything a gun makes: 0.7 for a 75, 1 for a 105, 1.75 for the 183. */
const heft = (gun = 100) => Math.max(0.6, gun / 105);

/** Sparks flung out within `spread` radians of `angle`; drawn as streaks along the way they fly. */
function sparks(p, x, y, angle, n, { spread = 0.6, speed = 420, life = 0.35, size = 1.5, color = HOT, drag = 0.9 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = angle + (Math.random() + Math.random() - 1) * spread, v = speed * rnd(0.3, 1.15), t = life * rnd(0.5, 1.4);
    p.spawn({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: t, max: t, size: size * rnd(0.6, 1.3), drag, shape: 'streak', color: color[(Math.random() * color.length) | 0] });
  }
}

/** Balls of flame rolling off along `angle`: white, then yellow, orange, and out in smoke. */
function flames(p, x, y, angle, n, { spread = 0.4, speed = 160, life = 0.28, size = 9, drag = 0.86, rise = 0 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = angle + (Math.random() * 2 - 1) * spread, v = speed * rnd(0.15, 1.1), t = life * rnd(0.6, 1.3);
    p.spawn({ x: x + rnd(-2, 2), y: y + rnd(-2, 2), vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: t, max: t, size: size * rnd(0.6, 1.25), drag, grav: rise, shape: 'fire' });
  }
}

const smoke = (p, x, y, n, o) => p.burst(x, y, n, { shape: 'smoke', color: SMOKE, speed: 45, life: 1, size: 7, drag: 0.92, fade: 0.5, ...o });

/** The gun goes off: a tongue of flame, sparks after the shell, smoke hanging at the barrel. */
export function muzzle(p, x, y, angle, gun, brake = true) {
  const k = heft(gun), c = Math.cos(angle), s = Math.sin(angle);
  smoke(p, x, y, Math.round(5 * k), { color: PALE, vx: c * 60, vy: s * 60, speed: 50 * k, life: 1.1 });
  p.spawn({ x: x + c * 9 * k, y: y + s * 9 * k, life: 0.07 + 0.02 * k, max: 0.07 + 0.02 * k, size: 17 * k, rot: angle, shape: 'flash', drag: 1 });
  flames(p, x + c * 5, y + s * 5, angle, Math.round(7 * k), { speed: 420 * k, size: 7.5 * k, spread: 0.2, life: 0.2 });
  if (brake && gun > 80) { for (const q of [-1.9, 1.9]) { flames(p, x, y, angle + q, Math.round(3 * k), { speed: 210 * k, size: 5.5 * k, spread: 0.25, life: 0.16 }); } }
  sparks(p, x, y, angle, Math.round(13 * k), { spread: 0.5, speed: 560, life: 0.32 });
}

/** A shell in flight sheds a few sparks. `dist`: px it flew this frame. */
export function shed(p, b, dist) {
  const n = dist * 0.02 * heft(b.gun);
  for (let i = Math.floor(n + Math.random()); i > 0; i--) {
    const back = Math.random() * dist, a = b.angle + Math.PI, t = rnd(0.12, 0.34);
    p.spawn({ x: b.x + Math.cos(a) * back, y: b.y + Math.sin(a) * back, vx: Math.cos(a) * -90 + rnd(-55, 55), vy: Math.sin(a) * -90 + rnd(-55, 55), life: t, max: t, size: rnd(0.8, 1.5), drag: 0.9, shape: 'streak', color: EMBER[(Math.random() * 4) | 0] });
  }
}

/** Into masonry or earth: a flash, sparks back the way it came, chips. */
export function wall(p, x, y, angle, gun) {
  const k = heft(gun);
  smoke(p, x, y, Math.round(3 * k), { color: PALE });
  flames(p, x, y, angle + Math.PI, Math.round(5 * k), { spread: 1.2, speed: 130, size: 8 * k, life: 0.24 });
  sparks(p, x, y, angle + Math.PI, Math.round(12 * k), { spread: 1.3, speed: 380 });
  p.burst(x, y, Math.round(6 * k), { color: ['#cfc6a6', '#a9a284', '#6f6d54'], speed: 150, life: 0.45, size: 3.4, drag: 0.85 });
}

/** Through the plate: fire out of the hole, a shower of sparks, bits of it left burning. */
export function pierce(p, x, y, angle, gun) {
  const k = heft(gun);
  smoke(p, x, y, Math.round(5 * k), {});
  p.spawn({ x, y, life: 0.09, max: 0.09, size: 14 * k, rot: angle + Math.PI, shape: 'flash', drag: 1 });
  flames(p, x, y, angle + Math.PI, Math.round(10 * k), { spread: 1.1, speed: 190, size: 10 * k, life: 0.34 });
  sparks(p, x, y, angle + Math.PI, Math.round(22 * k), { spread: 1.5, speed: 520, life: 0.45, size: 1.8 });
  sparks(p, x, y, angle, Math.round(8 * k), { spread: 1, speed: 260, life: 0.8, color: EMBER, drag: 0.93 });
}

/** Off the plate, or stopped on it: hardly any fire, a great many sparks. */
export function glance(p, x, y, away, gun, stopped) {
  const k = heft(gun);
  p.spawn({ x, y, life: 0.06, max: 0.06, size: 9 * k, rot: away, shape: 'flash', drag: 1 });
  sparks(p, x, y, away, Math.round(26 * k), { spread: stopped ? 1.5 : 0.55, speed: stopped ? 430 : 640, life: 0.42, size: 1.7 });
  sparks(p, x, y, away, Math.round(7 * k), { spread: 1.2, speed: 200, life: 0.75, color: EMBER, drag: 0.94 });
}

/** A tank goes up. */
export function blow(p, x, y) {
  smoke(p, x, y, 16, { color: 'rgba(60,58,52,0.6)', speed: 110, life: 1.8, size: 13, drag: 0.93, fade: 0.4 });
  p.spawn({ x, y, life: 0.13, max: 0.13, size: 46, rot: Math.random() * 6, shape: 'flash', drag: 1 });
  flames(p, x, y, 0, 26, { spread: Math.PI, speed: 260, size: 19, life: 0.6 });
  for (let i = 0; i < 4; i++) { sparks(p, x, y, i * 1.57, 15, { spread: 0.9, speed: 620, life: 0.75, size: 2 }); }
  sparks(p, x, y, 0, 26, { spread: Math.PI, speed: 300, life: 1.4, color: EMBER, drag: 0.95, size: 1.8 });
  p.burst(x, y, 16, { color: ['#262a1d', '#4a4e47', '#6a4630'], speed: 260, life: 1, size: 6, drag: 0.9 });
}

/** What is left keeps burning: call every frame with how strong it still is, 0..1. */
export function burn(p, x, y, dt, k) {
  if (Math.random() < dt * 34 * k) { flames(p, x + rnd(-13, 13), y + rnd(-9, 9), -Math.PI / 2, 1, { spread: 0.7, speed: 40, size: 6 + 8 * k, life: 0.55, drag: 0.98, rise: -30 }); }
  if (Math.random() < dt * 9 * k) { sparks(p, x + rnd(-10, 10), y, -Math.PI / 2, 1, { spread: 1, speed: 120, life: 1, color: EMBER, drag: 0.96 }); }
  if (Math.random() < dt * 8) { smoke(p, x + rnd(-8, 8), y - 6, 1, { color: 'rgba(60,58,52,0.4)', speed: 18, vy: -26, life: 1.6, size: 9, drag: 0.98 }); }
}
