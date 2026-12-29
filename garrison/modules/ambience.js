import { makeRng, TAU } from '../core/rng.js';

/** Ash and snow on the wind, and smoke standing over whatever still burns. Pure decoration, safe to delete. */
const rng = makeRng(4242);

export default {
  id: 'ambience',
  motes: [],
  plumes: [],

  init(ctx) {
    const w = ctx.world;
    for (let i = 0; i < 46; i++) {                     // only ever the ones on screen (see draw)
      this.motes.push({
        x: rng.range(0, 4000), y: rng.range(0, 4000), z: rng.range(0.4, 1), phase: rng.range(0, TAU),
        speed: rng.range(8, 24), size: rng.range(1.2, 2.8), ash: rng.chance(0.45),
      });
    }
    this.plumes = w.fires.map((f) => ({ ...f, t: rng.range(0, 9), puffs: Array.from({ length: 9 }, (_, i) => ({ i, o: rng.range(-1, 1) })) }));
  },

  update(dt) {
    for (const m of this.motes) {
      m.phase += dt * (0.6 + m.z);
      m.x += Math.cos(m.phase * 0.7) * m.speed * dt + 16 * dt * m.z;
      m.y += (Math.sin(m.phase) * 0.4 + 0.8) * m.speed * dt * 0.7;
    }
    for (const p of this.plumes) { p.t += dt; }
  },

  drawWorld(g, ctx) {
    const v = ctx.camera.view(), vw = v.x1 - v.x0 + 16, vh = v.y1 - v.y0 + 16;
    for (const p of this.plumes) {
      if (p.x < v.x0 - 260 || p.x > v.x1 + 120 || p.y < v.y0 - 80 || p.y > v.y1 + 240) { continue; }
      // the fire itself
      for (let i = 0; i < 4; i++) {
        const f = 0.6 + Math.sin(p.t * (7 + i * 2.3) + i * 2) * 0.4;
        g.globalAlpha = 0.55;
        g.fillStyle = i % 2 ? '#ffcf6b' : '#e0702f';
        g.beginPath(); g.arc(p.x + Math.cos(i * 2.4) * 8 * p.k, p.y + Math.sin(i * 2.4) * 6 * p.k - f * 3, (3 + f * 4) * p.k, 0, TAU); g.fill();
      }
      // smoke leans with the wind and thins out; faint enough to fight through
      g.fillStyle = '#38352f';
      for (const q of p.puffs) {
        const k = (p.t * 0.11 + q.i / p.puffs.length) % 1;
        g.globalAlpha = 0.2 * Math.sin(Math.PI * Math.min(1, k * 1.05)) ;
        g.beginPath(); g.arc(p.x + k * 150 * p.k + q.o * 12, p.y - k * 170 * p.k + q.o * 7, (9 + k * 40) * p.k, 0, TAU); g.fill();
      }
    }
    for (const m of this.motes) {
      // one that drifts out on one side comes in on the other, wherever you are on the map
      const x = v.x0 - 8 + (((m.x - v.x0) % vw) + vw) % vw, y = v.y0 - 8 + (((m.y - v.y0) % vh) + vh) % vh;
      g.globalAlpha = (m.ash ? 0.35 : 0.75) * m.z;
      g.fillStyle = m.ash ? '#3a372f' : '#ffffff';
      g.beginPath(); g.arc(x, y, m.size * m.z, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  },
};
