import { TILE, FLOOR } from '../world/world.js';
import { FLOORS, WALL_C, P, FONT } from './palette.js';
import { TAU } from '../core/rng.js';

import { drawDecor, drawTarget, roundRect } from './sprites.js';
import { drawModel } from './models.js';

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
        if (w.grid[i] !== FLOOR && !w.shapes.has(i)) { continue; }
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

  /** Motor Pool: a painted pad and name under every bay. */
  drawGarage(g, view, tank) {
    const bays = this.world.bays || [];
    if (!bays.length) { return; }
    g.save();
    for (const b of bays) {
      if (b.x < view.x0 - 100 || b.x > view.x1 + 100 || b.y < view.y0 - 100 || b.y > view.y1 + 100) { continue; }
      const mine = b.model === tank.model;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.angle);
      g.setLineDash([7, 5]);
      g.strokeStyle = mine ? 'rgba(200,83,45,0.7)' : 'rgba(38,42,29,0.35)';
      g.lineWidth = 2;
      g.strokeRect(-36, -26, 72, 52);
      g.restore();
      // label past the gun on the open side of the bay: name, then nation under it
      const ny = Math.sin(b.angle) > 0 ? b.y + 72 : b.y - 85;   // clear of the gun
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `600 11px ${FONT.label}`;
      if ('letterSpacing' in g) { g.letterSpacing = '1px'; }
      g.fillStyle = mine ? P.red : 'rgba(38,42,29,0.7)';
      g.fillText(mine ? `${b.spec.name.toUpperCase()} · YOURS` : b.spec.name.toUpperCase(), b.x, ny);
      g.font = `500 10px ${FONT.body}`;
      if ('letterSpacing' in g) { g.letterSpacing = '0px'; }
      g.fillStyle = 'rgba(38,42,29,0.5)';
      g.fillText(b.spec.nation, b.x, ny + 13);
    }
    // one painted instruction on the floor
    const hub = this.world.hub;
    g.font = `600 12px ${FONT.label}`;
    if ('letterSpacing' in g) { g.letterSpacing = '3px'; }
    g.fillStyle = 'rgba(38,42,29,0.35)';
    g.fillText('DRIVE INTO A TANK TO TAKE IT', (hub.x + hub.w / 2) * TILE, (hub.y + 10) * TILE);
    g.restore();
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
        const poly = w.shape(tx, ty);
        if (poly) {
          g.beginPath();
          for (const [qx, qy] of poly) { g.lineTo(qx + 4, qy + 6); }
          g.fill();
          continue;
        }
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
        const poly = w.shape(tx, ty);
        if (poly) { roundedWall(g, w, poly, tx, ty); continue; }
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
      sortable.push({ y: e.y, draw: (gg) => { drawModel(gg, e.model, e); enemyTag(gg, e); } });
    }
    for (const b of world.bays || []) {
      if (b.model === tank.model || !near(b, 80)) { continue; }
      const still = { x: b.x, y: b.y, angle: b.angle, turret: b.angle };
      sortable.push({ y: b.y, draw: (gg) => drawModel(gg, b.model, still) });
    }
    for (const t of world.targets) {
      if (t.state === 'done') { continue; }
      sortable.push({ y: t.y, draw: (gg) => drawTarget(gg, t, time) });
    }
    // after a respawn your tank blinks while it cannot be hurt
    const blink = tank.shield > 0 && Math.floor(time * 10) % 2 === 0;
    if (!tank.dead && !blink) { sortable.push({ y: tank.y, draw: (gg) => drawModel(gg, tank.model, tank) }); }
    sortable.sort((a, b) => a.y - b.y);
    for (const s of sortable) { s.draw(g); }

    // howitzer: where the next shell will land
    if (state.aimPoint && !tank.dead) {
      const a = state.aimPoint, sp = tank.spec.arty.splash;
      g.save();
      g.strokeStyle = tank.reload > 0 ? 'rgba(38,42,29,0.35)' : P.red;
      g.lineWidth = 2; g.setLineDash([6, 5]);
      g.beginPath(); g.arc(a.x, a.y, sp, 0, TAU); g.stroke();
      g.setLineDash([]);
      g.beginPath(); g.moveTo(a.x - 8, a.y); g.lineTo(a.x + 8, a.y); g.moveTo(a.x, a.y - 8); g.lineTo(a.x, a.y + 8); g.stroke();
      g.restore();
    }

    // shells: yours ink, theirs signal orange; howitzer shells fly high, shadow below
    for (const b of bullets.list) {
      if (b.arc) {
        g.save();
        g.globalAlpha = 0.25; g.fillStyle = P.ink;
        g.beginPath(); g.ellipse(b.x, b.y, 5, 3, 0, 0, TAU); g.fill();
        g.globalAlpha = 1;
        const s = 1 + b.h / 160;
        g.translate(b.x, b.y - b.h * 0.6); g.rotate(b.angle); g.scale(s, s);
        g.fillStyle = P.ink; roundRect(g, -7, -3.5, 14, 7, 3.5); g.fill();
        g.restore();
        continue;
      }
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

/** Small ink tag with the enemy's name in signal orange, plus damage pips once hurt. */
function enemyTag(g, e) {
  const name = e.spec.name.toUpperCase();
  g.save();
  g.font = `600 10px ${FONT.label}`;
  if ('letterSpacing' in g) { g.letterSpacing = '1px'; }
  const w = g.measureText(name).width + 12;
  const y = e.y - 44;
  g.fillStyle = 'rgba(38,42,29,0.85)';
  g.fillRect(e.x - w / 2, y - 8, w, 15);
  g.fillStyle = P.red;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, e.x, y);
  if (e.hp < e.maxHp) {
    const pw = Math.min(10, (w - 4) / e.maxHp);
    for (let i = 0; i < e.maxHp; i++) {
      g.fillStyle = i < e.hp ? P.red : 'rgba(38,42,29,0.35)';
      g.fillRect(e.x - (e.maxHp * pw) / 2 + i * pw + 1, y + 10, pw - 2, 4);
    }
  }
  g.restore();
}

/** A wall tile with rounded corners: fill, then ink only the edges that face open ground. */
function roundedWall(g, w, poly, tx, ty) {
  const px = tx * TILE, py = ty * TILE;
  g.fillStyle = WALL_C.face;
  g.beginPath();
  for (const [qx, qy] of poly) { g.lineTo(qx, qy); }
  g.closePath();
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = WALL_C.edge;
  g.lineWidth = 4;                       // half of it lands inside the clip: a 2px line
  g.beginPath();
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    // an edge lying on the tile's own side borders a wall only if that neighbour is solid
    const n = ax === bx && ax === px ? [-1, 0] : ax === bx && ax === px + TILE ? [1, 0]
      : ay === by && ay === py ? [0, -1] : ay === by && ay === py + TILE ? [0, 1] : null;
    if (n && w.isWall(tx + n[0], ty + n[1])) { continue; }
    g.moveTo(ax, ay); g.lineTo(bx, by);
  }
  g.stroke();
  g.restore();
}
