import { TILE } from '../world/world.js';
import { P, FONT } from './palette.js';
import { TAU, clamp } from '../core/rng.js';

import { Ground } from './ground.js';
import { drawPad, drawPadSign, drawCount, drawTrail, roundRect } from './sprites.js';
import { drawModel } from './models.js';

const MARK = 640, MARK_RES = 0.25, MARK_TILES = 40;       // px of world per tile of marks, its sharpness, how many to keep

export class Renderer {
  constructor(world) {
    this.world = world;
    this.ground = new Ground(world);
    this.marks = new Map();                  // tread marks and scorches, in tiles made where they are needed
    this.noMarks = false;
  }

  /** The tile of the marks layer at a place; made if `make`. A device short of memory simply goes without. */
  _markTile(tx, ty, make) {
    const key = ty * 1000 + tx;
    let t = this.marks.get(key);
    if (!t && make && !this.noMarks) {
      try {
        const c = document.createElement('canvas'); c.width = c.height = MARK * MARK_RES;
        t = { c, g: c.getContext('2d') };
        if (!t.g) { throw new Error('no 2D context'); }
        t.g.scale(MARK_RES, MARK_RES); t.g.translate(-tx * MARK, -ty * MARK);
        this.marks.set(key, t);
        if (this.marks.size > MARK_TILES) { this.marks.delete(this.marks.keys().next().value); }     // the oldest ground forgets
      } catch (e) { console.warn('[garrison] marks layer unavailable', e); this.noMarks = true; return null; }
    }
    return t;
  }

  /** Tread mark / scorch stamped into the ground layer. */
  stamp(x, y, r, alpha = 0.16, color = '40,44,30') {
    for (let ty = Math.floor((y - r) / MARK); ty <= Math.floor((y + r) / MARK); ty++) {
      for (let tx = Math.floor((x - r) / MARK); tx <= Math.floor((x + r) / MARK); tx++) {
        const t = this._markTile(tx, ty, true);
        if (!t) { return; }
        t.g.globalAlpha = alpha;
        t.g.fillStyle = `rgb(${color})`;
        t.g.beginPath(); t.g.arc(x, y, r, 0, TAU); t.g.fill();
      }
    }
  }

  /** The city, then the tread marks and scorches on top of it. */
  drawGround(g, view, res) {
    this.ground.draw(g, view, res);
    g.save();
    g.globalAlpha = 0.85;
    for (let ty = Math.floor(view.y0 / MARK); ty <= Math.floor(view.y1 / MARK); ty++) {
      for (let tx = Math.floor(view.x0 / MARK); tx <= Math.floor(view.x1 / MARK); tx++) {
        const t = this._markTile(tx, ty, false);
        if (t) { g.drawImage(t.c, tx * MARK, ty * MARK, MARK, MARK); }
      }
    }
    g.restore();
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
      g.fillText(`${b.spec.nation} · ${b.spec.kind}`, b.x, ny + 13);
      const sp = b.spec;
      g.fillText(`${sp.hp.toLocaleString('en-US')} HP`, b.x, ny + 26);
      g.fillText(`${sp.damage.toLocaleString('en-US')} damage`, b.x, ny + 38);
      g.fillText(`pierces ${sp.pen} mm${sp.hesh ? ' at any angle' : ''}`, b.x, ny + 50);
    }
    // one painted instruction on the floor
    const hub = this.world.hub;
    g.font = `600 12px ${FONT.label}`;
    if ('letterSpacing' in g) { g.letterSpacing = '3px'; }
    g.fillStyle = 'rgba(38,42,29,0.35)';
    g.fillText('SHOOT A TANK TO TAKE IT', (hub.x + hub.w / 2) * TILE, (hub.y + 10) * TILE);
    g.restore();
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
    const pads = world.targets.filter((t) => near(t, 140));
    for (const t of pads) { drawPad(g, t, time); }             // on the ground, under everybody
    // after a respawn your tank blinks while it cannot be hurt
    const blink = tank.shield > 0 && Math.floor(time * 10) % 2 === 0;
    if (!tank.dead && !blink) { sortable.push({ y: tank.y, draw: (gg) => drawModel(gg, tank.model, tank) }); }
    sortable.sort((a, b) => a.y - b.y);
    for (const s of sortable) { s.draw(g); }
    for (const t of pads) { drawPadSign(g, t); if (t.wait > 0) { drawCount(g, t); } }

    for (const q of bullets.trails) { drawTrail(g, q, bullets.t, view); }
    // shells: yours ink, theirs signal orange; one thrown up off a plate has its shadow below
    for (const b of bullets.list) {
      if (b.tumble) {
        g.save();
        g.globalAlpha = 0.25; g.fillStyle = P.ink;
        g.beginPath(); g.ellipse(b.x, b.y, 5, 3, 0, 0, TAU); g.fill();
        g.globalAlpha = 1;
        const s = 1 + b.h / 110;
        g.translate(b.x, b.y - b.h * 0.6); g.rotate(b.angle); g.scale(s, s);
        g.fillStyle = P.ink; roundRect(g, -7, -3.5, 14, 7, 3.5); g.fill();
        g.fillStyle = '#e0a84f'; roundRect(g, -5.5, -2.2, 11, 4.4, 2); g.fill(); g.fillStyle = P.ink; g.fillRect(1.5, -2.4, 1.2, 4.8);
        blur(g, b.spin);
        g.restore();
        continue;
      }
      const c = b.team === 'enemy' ? P.red : P.ink;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.angle);
      if (b.spin) { g.rotate(b.twirl || 0); blur(g, b.spin); }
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

/** The smear a shell leaves when it whirls: an arc trailing each end. */
function blur(g, spin) {
  const back = spin > 0 ? -1 : 1;
  g.save(); g.strokeStyle = P.ink; g.lineWidth = 3;
  for (const [from, to, a] of [[0, 0.8, 0.45], [0.8, 1.7, 0.2]]) {
    g.globalAlpha = a;
    for (const end of [0, Math.PI]) { g.beginPath(); g.arc(0, 0, 6.5, end + back * from, end + back * to, back < 0); g.stroke(); }
  }
  g.restore();
}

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
    const bw = clamp(e.maxHp / 30, 26, 74);
    g.fillStyle = 'rgba(38,42,29,0.75)';
    g.fillRect(e.x - bw / 2 - 1, y + 9, bw + 2, 6);
    g.fillStyle = P.red;
    g.fillRect(e.x - bw / 2, y + 10, (bw * Math.max(0, e.hp)) / e.maxHp, 4);
  }
  if (e.noteT > 0) {
    // what the plate did to your last shell
    g.globalAlpha = Math.min(1, e.noteT * 3);
    g.font = `600 9px ${FONT.label}`;
    g.fillStyle = P.ink;
    g.fillText(e.note, e.x, y - 15);
  }
  g.restore();
}
