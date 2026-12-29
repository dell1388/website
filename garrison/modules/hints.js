import { P, FONT } from '../render/palette.js';
import { load, save } from '../core/storage.js';

/** Contextual floating hint above the nearest target, plus first-run coaching. */
export default {
  id: 'hints',
  shotFired: false,
  moved: false,
  t: 0,

  init() { this.seen = load('garrison.seenHints') === '1'; },

  update(dt, ctx) {
    this.t += dt;
    if (Math.abs(ctx.tank.speed) > 40) { this.moved = true; }
    if (this.moved && this.shotFired && !this.seen) {
      this.seen = true;
      save('garrison.seenHints', '1');
    }
  },

  on(ev) { if (ev === 'fire') { this.shotFired = true; } },

  drawWorld(g, ctx) {
    const { tank, world } = ctx;
    let best = null, bestD = 260;
    for (const t of world.targets) {
      if (t.state === 'done') { continue; }
      const d = Math.hypot(t.x - tank.x, t.y - tank.y);
      if (d < bestD) { bestD = d; best = t; }
    }
    if (!best || best.wait > 0) { return; }               // the count has the floor
    const alpha = Math.max(0, Math.min(1, (260 - bestD) / 90));
    g.globalAlpha = alpha * 0.95;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const msg = best.locked ? best.locked : (best.blurb || best.label);
    const sub = best.locked ? 'sealed for now' : best.external ? 'park here 3 s to visit' : 'park here 3 s to enter';

    const y = best.y + 54;
    g.font = `500 13px ${FONT.body}`;
    const w = Math.max(g.measureText(msg).width, g.measureText(sub).width) + 28;
    g.fillStyle = 'rgba(38,42,29,0.88)';
    g.fillRect(best.x - w / 2, y, w, 44);
    g.fillStyle = P.cream;
    g.fillText(msg, best.x, y + 15);
    g.fillStyle = best.locked ? '#d9a441' : '#b9c48f';
    g.font = `500 11px ${FONT.label}`;
    if ('letterSpacing' in g) { g.letterSpacing = '1.5px'; }
    g.fillText(sub.toUpperCase(), best.x, y + 32);
    g.globalAlpha = 1;
    if ('letterSpacing' in g) { g.letterSpacing = '0px'; }
  },
};
