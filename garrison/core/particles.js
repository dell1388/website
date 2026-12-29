import { TAU } from './rng.js';

/** Flat-array-free but pooled-ish particle system. Cheap and cheerful. */
export class Particles {
  constructor(limit = 900) { this.list = []; this.limit = limit; }

  spawn(o) {
    if (this.list.length >= this.limit) { this.list.shift(); }
    this.list.push({
      x: 0, y: 0, vx: 0, vy: 0, life: 0.6, max: 0.6, size: 4, drag: 0.9,
      color: '#fff', shape: 'square', spin: 0, rot: 0, grav: 0, fade: 1, ...o,
    });
  }

  burst(x, y, n, opts = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU;
      const sp = (opts.speed || 120) * (0.35 + Math.random() * 0.9);
      const life = (opts.life || 0.6) * (0.6 + Math.random() * 0.8);
      this.spawn({
        ...opts,
        x, y,
        vx: Math.cos(a) * sp + (opts.vx || 0),
        vy: Math.sin(a) * sp + (opts.vy || 0),
        life, max: life,
        size: (opts.size || 4) * (0.6 + Math.random() * 0.9),
        rot: Math.random() * TAU,
        spin: (Math.random() * 2 - 1) * 8,
        color: Array.isArray(opts.color) ? opts.color[(Math.random() * opts.color.length) | 0] : opts.color,
      });
    }
  }

  update(dt) {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const p = l[i];
      p.life -= dt;
      if (p.life <= 0) { l.splice(i, 1); continue; }
      const d = Math.pow(p.drag, dt * 60);
      p.vx *= d; p.vy *= d;
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
  }

  /**
   * Shapes: 'square' (chips), 'spark' (a tumbling sliver), 'smoke', 'streak' (a spark drawn along
   * its flight), 'fire' (cools from white to smoke as it goes) and 'flash' (a burst of
   * flame along `rot`, there for a frame or three).
   */
  draw(g, view = null) {
    for (const p of this.list) {
      if (view && (p.x < view.x0 - 40 || p.x > view.x1 + 40 || p.y < view.y0 - 40 || p.y > view.y1 + 40)) { continue; }
      const t = p.life / p.max;
      if (p.shape === 'fire') {
        const s = p.size * (1.5 - t * 0.7), i = Math.min(HEAT.length - 1, Math.floor((1 - t) * HEAT.length));
        g.globalAlpha = Math.min(1, t * 1.7);
        g.drawImage(heat(i), p.x - s, p.y - s, s * 2, s * 2);
        continue;
      }
      g.globalAlpha = Math.min(1, t * p.fade + (1 - p.fade));
      if (p.shape === 'streak') {
        const v = Math.hypot(p.vx, p.vy) || 1, l = Math.min(15, 1.5 + v * 0.026), c = p.vx / v, s = p.vy / v, w = p.size * (0.5 + t * 0.5);
        // a dark red edge keeps it in sight against snow
        for (const [color, wide] of [['#a33416', w * 1.9], [p.color, w]]) {
          g.strokeStyle = color; g.lineWidth = wide; g.lineCap = 'round';
          g.beginPath(); g.moveTo(p.x - c * l, p.y - s * l); g.lineTo(p.x, p.y); g.stroke();
        }
        continue;
      }
      const s = p.size * (p.shape === 'smoke' ? (2 - t) : t * 0.6 + 0.4);
      g.save();
      g.translate(p.x, p.y);
      g.fillStyle = p.color;
      if (p.shape === 'flash') {
        g.rotate(p.rot);
        for (const [color, k] of [['#e8541f', 1], ['#ffb03a', 0.72], ['#fff6d2', 0.42]]) { flash(g, p.size * k * (0.7 + t * 0.4)); g.fillStyle = color; g.fill(); }
      } else if (p.shape === 'square') {
        g.rotate(p.rot);
        g.fillRect(-s / 2, -s / 2, s, s);
      } else if (p.shape === 'spark') {
        g.rotate(p.rot);
        g.fillRect(-s * 1.6, -s * 0.28, s * 3.2, s * 0.56);
      } else {
        g.beginPath(); g.arc(0, 0, s, 0, TAU); g.fill();
      }
      g.restore();
    }
    g.globalAlpha = 1;
  }
}

/** A tongue of flame `s` long either side of nothing, with a ragged star at its root. */
function flash(g, s) {
  g.beginPath(); g.moveTo(s * 1.9, 0);
  for (const [x, y] of [[0.55, 0.3], [0.5, 0.85], [0.05, 0.4], [-0.5, 0.55], [-0.35, 0.1]]) { g.lineTo(x * s, y * s); }
  for (const [x, y] of [[-0.35, -0.1], [-0.5, -0.55], [0.05, -0.4], [0.5, -0.85], [0.55, -0.3]]) { g.lineTo(x * s, y * s); }
  g.closePath();
}

/* Flame, hottest first: middle, body, rim. Each is painted once and stamped from then on. */
const HEAT = [
  ['255,255,240', '255,226,130', '255,150,40'], ['255,246,190', '255,190,70', '244,104,32'], ['255,214,110', '250,128,40', '206,60,24'],
  ['250,150,60', '214,74,28', '130,44,26'], ['170,74,40', '96,62,50', '70,64,58'],
];
const painted = [];
function heat(i) {
  if (!painted[i]) {
    const c = document.createElement('canvas'), R = 24; c.width = c.height = R * 2;
    const g = c.getContext('2d'), f = g.createRadialGradient(R, R, 0, R, R, R), [mid, body, rim] = HEAT[i];
    f.addColorStop(0, `rgba(${mid},1)`); f.addColorStop(0.3, `rgba(${body},0.95)`); f.addColorStop(0.68, `rgba(${rim},0.6)`); f.addColorStop(1, `rgba(${rim},0)`);
    g.fillStyle = f; g.fillRect(0, 0, R * 2, R * 2);
    painted[i] = c;
  }
  return painted[i];
}
/** A round glow of flame, for whatever else is on fire: 0 is white hot, 4 nearly out. */
export { heat };
