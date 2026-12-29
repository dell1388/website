import { TILE } from '../world/world.js';
import { TAU } from '../core/rng.js';

/** Small parchment map: static geometry pre-rendered once, markers live. */
export class Minimap {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.world = world;
    this.g = canvas.getContext('2d');
    this.scale = Math.min(canvas.width / world.W, canvas.height / world.H);
    this.ox = (canvas.width - world.W * this.scale) / 2;
    this.oy = (canvas.height - world.H * this.scale) / 2;
    this.base = document.createElement('canvas');
    this.base.width = canvas.width;
    this.base.height = canvas.height;
    this.ready = !!(this.g && this.base.getContext('2d'));
    if (this.ready) { this._renderBase(); }
    this.acc = 0;
  }

  _renderBase() {
    const g = this.base.getContext('2d');
    if (!g) { return; }
    const w = this.world, s = this.scale, k = s / TILE;
    g.clearRect(0, 0, this.base.width, this.base.height);
    g.save();
    g.beginPath(); g.rect(this.ox, this.oy, w.W * s, w.H * s); g.clip();
    g.translate(this.ox, this.oy); g.scale(k, k);
    g.lineJoin = 'round';
    const trace = (line) => { g.beginPath(); for (const p of line) { g.lineTo(p.x, p.y); } };
    g.fillStyle = '#c9c2b1'; g.fillRect(0, 0, w.pxW, w.pxH);
    const rl = w.river.line, end = rl[rl.length - 1];
    g.fillStyle = '#e6e4dc';
    trace(rl); g.lineTo(w.pxW + 400, end.y); g.lineTo(w.pxW + 400, -400); g.lineTo(rl[0].x, -400); g.fill();
    // fields, woods, then the roads through them
    for (const a of w.art) {
      if (a.kind === 'field') { g.fillStyle = '#b8b08f'; g.beginPath(); for (const [x, y] of a.poly) { g.lineTo(x, y); } g.fill(); }
      if (a.kind === 'pond') { g.fillStyle = '#9fb3b8'; g.beginPath(); g.arc(a.x, a.y, a.r, 0, TAU); g.fill(); }
      if (a.kind === 'pine') { g.fillStyle = '#7e917d'; g.beginPath(); g.arc(a.x, a.y, a.r * 1.1, 0, TAU); g.fill(); }
    }
    for (const r of w.roads) { g.strokeStyle = r.dirt ? '#d3c49f' : '#efe9d6'; g.lineWidth = r.hw * 2; trace(r.line); g.stroke(); }
    for (const r of w.rooms) {
      g.fillStyle = r.hub ? '#d8cfae' : '#efe9d6'; g.fillRect(r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE);
    }
    g.strokeStyle = '#6f8a96'; g.lineWidth = w.river.hw * 2; trace(rl); g.stroke();
    g.strokeStyle = '#efe9d6'; g.lineWidth = 70;
    for (const c of w.crossings) {
      const o = w.river.hw + 20, q = c.mid.a + Math.PI / 2;
      g.beginPath(); g.moveTo(c.mid.x - Math.cos(q) * o, c.mid.y - Math.sin(q) * o); g.lineTo(c.mid.x + Math.cos(q) * o, c.mid.y + Math.sin(q) * o); g.stroke();
    }
    // the ruins
    g.fillStyle = '#8d7f6c';
    for (const a of w.art) {
      if (a.kind !== 'house' && a.kind !== 'heap' && a.kind !== 'silos') { continue; }
      g.globalAlpha = a.open || a.kind === 'heap' ? 0.55 : 1;
      g.beginPath(); for (const [x, y] of a.poly) { g.lineTo(x, y); } g.fill();
    }
    g.globalAlpha = 1;
    for (const r of w.rooms) {
      g.strokeStyle = 'rgba(38,42,29,0.65)'; g.lineWidth = 1 / k;
      g.strokeRect(r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE);
    }
    g.strokeStyle = '#4a4438'; g.lineWidth = 1.6 / k; trace(w.rail.line); g.stroke();
    // the safe line
    g.strokeStyle = '#c8532d'; g.lineWidth = 1.5 / k; g.setLineDash([4 / k, 3 / k]);
    g.beginPath(); g.moveTo(0, w.safeY); g.lineTo(w.pxW, w.safeY); g.stroke();
    g.restore();
  }

  draw(state, dt) {
    if (!this.ready) { return; }
    this.acc += dt;
    if (this.acc < 1 / 20) { return; }
    this.acc = 0;
    const g = this.g, s = this.scale;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.base, 0, 0);

    for (const t of this.world.targets) {
      const x = this.ox + (t.x / TILE) * s, y = this.oy + (t.y / TILE) * s;
      if (t.state === 'done') {
        g.fillStyle = '#5f6b3c';
      } else if (t.locked) {
        g.fillStyle = '#8a8a72';
      } else {
        g.fillStyle = t.visited ? '#5f6b3c' : '#c8532d';
      }
      g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill();
      g.strokeStyle = '#262a1d'; g.lineWidth = 1; g.stroke();
    }

    // enemies: small dark squares with an orange core
    for (const e of this.world.enemies || []) {
      if (e.dead) { continue; }
      const ex = this.ox + (e.x / TILE) * s, ey = this.oy + (e.y / TILE) * s;
      const r = e.spec.boss ? 4.5 : 2.5;
      g.fillStyle = '#262a1d'; g.fillRect(ex - r, ey - r, r * 2, r * 2);
      g.fillStyle = '#c8532d'; g.fillRect(ex - r + 1, ey - r + 1, r * 2 - 2, r * 2 - 2);
    }

    const tk = state.tank;
    const x = this.ox + (tk.x / TILE) * s, y = this.oy + (tk.y / TILE) * s;
    g.save();
    g.translate(x, y);
    g.rotate(tk.angle);
    g.fillStyle = '#262a1d';
    g.beginPath(); g.moveTo(5, 0); g.lineTo(-3.5, 3.5); g.lineTo(-3.5, -3.5); g.closePath(); g.fill();
    g.fillStyle = '#efe9d6';
    g.beginPath(); g.moveTo(3.4, 0); g.lineTo(-2.2, 2.2); g.lineTo(-2.2, -2.2); g.closePath(); g.fill();
    g.restore();
  }
}
