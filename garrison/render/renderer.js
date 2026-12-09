import { TILE, FLOOR } from '../world/world.js';
import { FLOORS, WALL_C, P, FONT } from './palette.js';
import { TAU } from '../core/rng.js';

import { drawDecor, drawTarget, drawTank, roundRect } from './sprites.js';

export class Renderer {
  constructor(world) {
    this.world = world;
    this.decalScale = 0.25;
    this.decals = null;
    this.dg = null;
    // Tread marks are a nicety. A device that refuses the extra canvas
    // (low memory, mostly iOS) should still get the game.
    try {
      const c = document.createElement('canvas');
      c.width = Math.ceil(world.pxW * this.decalScale);
      c.height = Math.ceil(world.pxH * this.decalScale);
      const dg = c.getContext('2d');
      if (dg) {
        dg.fillStyle = 'rgba(40,44,30,0.5)';
        this.decals = c;
        this.dg = dg;
      } else {
        console.warn('[garrison] no 2D context for the decal layer; skipping tread marks');
      }
    } catch (e) {
      console.warn('[garrison] decal layer unavailable', e);
    }
  }

  /** Tread mark / scorch stamped into the ground layer. */
  stamp(x, y, r, alpha = 0.16, color = '40,44,30') {
    if (!this.dg) { return; }
    const s = this.decalScale;
    this.dg.globalAlpha = alpha;
    this.dg.fillStyle = `rgba(${color},1)`;
    this.dg.beginPath();
    this.dg.arc(x * s, y * s, r * s, 0, TAU);
    this.dg.fill();
    this.dg.globalAlpha = 1;
  }

  drawFloor(g, view) {
    const w = this.world;
    const x0 = Math.max(0, Math.floor(view.x0 / TILE) - 1);
    const x1 = Math.min(w.W - 1, Math.floor(view.x1 / TILE) + 1);
    const y0 = Math.max(0, Math.floor(view.y0 / TILE) - 1);
    const y1 = Math.min(w.H - 1, Math.floor(view.y1 / TILE) + 1);

    // flat map paper, a faint grid every tile and a firmer one every 4 (grid squares)
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const i = ty * w.W + tx;
        if (w.grid[i] !== FLOOR) { continue; }
        const f = FLOORS[w.style[i]] || FLOORS[0];
        const px = tx * TILE, py = ty * TILE;
        g.fillStyle = f.base;
        g.fillRect(px, py, TILE, TILE);
        g.fillStyle = tx % 4 === 0 ? 'rgba(38,42,29,0.13)' : 'rgba(38,42,29,0.055)';
        g.fillRect(px, py, 1, TILE);
        g.fillStyle = ty % 4 === 0 ? 'rgba(38,42,29,0.13)' : 'rgba(38,42,29,0.055)';
        g.fillRect(px, py, TILE, 1);
      }
    }

    // ground decals (tread marks, scorches) - blit only the visible slice
    const s = this.decalScale;
    if (!this.decals) { return; }
    const dx0 = Math.max(0, Math.floor(view.x0)), dy0 = Math.max(0, Math.floor(view.y0));
    const dx1 = Math.min(w.pxW, Math.ceil(view.x1)), dy1 = Math.min(w.pxH, Math.ceil(view.y1));
    if (dx1 > dx0 && dy1 > dy0) {
      g.save();
      g.globalAlpha = 0.85;
      g.drawImage(
        this.decals,
        dx0 * s, dy0 * s, (dx1 - dx0) * s, (dy1 - dy0) * s,
        dx0, dy0, dx1 - dx0, dy1 - dy0);
      g.restore();
    }
  }

  drawRoomBanners(g, view, time) {
    for (const r of this.world.rooms) {
      const cx = (r.x + r.w / 2) * TILE;
      const cy = (r.y + 0.9) * TILE;
      if (cx < view.x0 - 300 || cx > view.x1 + 300 || cy < view.y0 - 200 || cy > view.y1 + 200) { continue; }
      g.save();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `22px ${FONT.head}`;
      if ('letterSpacing' in g) { g.letterSpacing = '4px'; }
      g.fillStyle = 'rgba(38,42,29,0.32)';
      g.fillText(r.name.toUpperCase(), cx, cy);
      g.restore();
    }
  }

  drawWalls(g, view, time) {
    const w = this.world;
    const x0 = Math.max(0, Math.floor(view.x0 / TILE) - 1);
    const x1 = Math.min(w.W - 1, Math.floor(view.x1 / TILE) + 1);
    const y0 = Math.max(0, Math.floor(view.y0 / TILE) - 1);
    const y1 = Math.min(w.H - 1, Math.floor(view.y1 / TILE) + 2);

    // a thin shadow on the floor below and right of each wall
    g.fillStyle = 'rgba(38,42,29,0.10)';
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (!w.isWall(tx, ty)) { continue; }
        if (!w.isWall(tx, ty + 1)) { g.fillRect(tx * TILE, (ty + 1) * TILE, TILE, 6); }
        if (!w.isWall(tx + 1, ty)) { g.fillRect((tx + 1) * TILE, ty * TILE, 4, TILE); }
      }
    }

    // flat olive blocks; one ink line wherever a wall meets the floor
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (!w.isWall(tx, ty)) { continue; }
        const px = tx * TILE, py = ty * TILE;
        const mask = w.wallMask(tx, ty);
        g.fillStyle = mask === 15 ? WALL_C.top : WALL_C.face;
        g.fillRect(px, py, TILE + 0.5, TILE + 0.5);
        if (mask === 15) { continue; }
        g.fillStyle = WALL_C.edge;
        if (!(mask & 1)) { g.fillRect(px, py, TILE, 2); }
        if (!(mask & 4)) { g.fillRect(px, py + TILE - 2, TILE, 2); }
        if (!(mask & 8)) { g.fillRect(px, py, 2, TILE); }
        if (!(mask & 2)) { g.fillRect(px + TILE - 2, py, 2, TILE); }
      }
    }
  }

  drawEntities(g, state, time) {
    const { world, tank, particles, bullets } = state;
    const view = state.camera.view();
    const near = (o, m) => o.x > view.x0 - m && o.x < view.x1 + m && o.y > view.y0 - m && o.y < view.y1 + m;
    const sortable = [];
    for (const e of world.enemies || []) {
      if (e.dead || !near(e, 80)) { continue; }
      sortable.push({ y: e.y, draw: (gg) => drawTank(gg, e, time) });
    }
    for (const t of world.targets) {
      if (t.state === 'done') { continue; }
      sortable.push({ y: t.y, draw: (gg) => drawTarget(gg, t, time) });
    }
    // after a respawn your tank blinks while it cannot be hurt
    const blink = tank.shield > 0 && Math.floor(time * 10) % 2 === 0;
    if (!tank.dead && !blink) { sortable.push({ y: tank.y, draw: (gg) => drawTank(gg, tank, time) }); }
    sortable.sort((a, b) => a.y - b.y);
    for (const s of sortable) { s.draw(g); }

    // shells: yours ink, theirs signal orange
    for (const b of bullets.list) {
      const c = b.team === 'enemy' ? P.red : P.ink;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.angle);
      g.globalAlpha = 0.25;
      g.fillStyle = c;
      g.fillRect(-20, -1, 20, 2);
      g.globalAlpha = 1;
      g.fillStyle = c; roundRect(g, -6, -3, 12, 6, 3); g.fill();
      g.restore();
    }
    particles.draw(g);
  }

  /** A soft neutral vignette at the screen edges; nothing tinted. */
  drawLighting(g, state) {
    const { camera } = state;
    const view = camera.view();
    const w = view.x1 - view.x0, h = view.y1 - view.y0;
    const r = Math.max(w, h) * 0.75;
    const grad = g.createRadialGradient(camera.x, camera.y, r * 0.55, camera.x, camera.y, r);
    grad.addColorStop(0, 'rgba(38,42,29,0)');
    grad.addColorStop(1, 'rgba(38,42,29,0.28)');
    g.fillStyle = grad;
    g.fillRect(view.x0 - 2, view.y0 - 2, w + 4, h + 4);
  }
}

export { drawDecor };
