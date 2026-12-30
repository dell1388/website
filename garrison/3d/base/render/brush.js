import { P } from './palette.js';
import { TAU } from '../core/rng.js';

/*
 * What the tank drawings are made of (render/models.js, render/models-enemy.js): outlines,
 * plates, guns, grilles, hatches, stowage and national markings. Everything is in METRES,
 * except line widths, which are in px at the usual zoom.
 */

export const S = 8;               // px per metre

export const INK = P.ink;
export const DARK = '#2b2f23';
export const GLASS = '#9cc0c4';
const TREAD = '#2f3326';
export const LINE = 'rgba(38,42,29,0.45)';

export function path(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) { g.lineTo(pts[i][0], pts[i][1]); }
  g.closePath();
}

/** Closed curve through the midpoints of `pts` (corners rounded). Repeat a point to keep a sharp corner. */
export function smooth(g, pts) {
  const n = pts.length;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(pts[n - 1], pts[0]);
  g.beginPath();
  g.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i], m = mid(p, pts[(i + 1) % n]);
    g.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  g.closePath();
}

/** Mirror a half outline [[x, halfWidth], ...] (front → rear) into a full, symmetric outline. */
export function sym(half) {
  const right = half.map(([x, w]) => [x, w]);
  const left = half.slice().reverse().map(([x, w]) => [x, -w]);
  return right.concat(left);
}

export function stroke(g, line = 1.6, c = INK) { g.strokeStyle = c; g.lineWidth = line / S; g.stroke(); }

export function fillStroke(g, fill, line = 1.6) { g.fillStyle = fill; g.fill(); stroke(g, line); }

export function rect(g, x, y, w, h) { g.beginPath(); g.rect(x, y, w, h); }

export function ellipse(g, x, y, rx, ry, rot = 0) { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); }

export function seg(g, x0, y0, x1, y1, line = 1, c = LINE) {
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); stroke(g, line, c);
}

/**
 * Track runs: dark bands along both sides, clipped to the hull outline so they
 * never change its shape. The cross-lines slide backwards as each track rolls.
 */
export function tracks(g, t, outline, { x0, x1, w, half }) {
  g.save();
  path(g, outline); g.clip();
  const pitch = 0.75;
  for (const side of [-1, 1]) {
    const yIn = side < 0 ? -half : half - w;
    g.fillStyle = TREAD;
    g.fillRect(x0, yIn, x1 - x0, w);
    const run = side < 0 ? (t.treadL || 0) : (t.treadR || 0);
    const off = (((-run / S) % pitch) + pitch) % pitch;
    g.fillStyle = 'rgba(239,233,214,0.16)';
    for (let lx = x0 + off; lx < x1; lx += pitch) { g.fillRect(lx, yIn + 0.08, 0.17, w - 0.16); }
  }
  g.restore();
}

/** Hull body: fill, tracks, outline. */
export function hull(g, t, outline, fill, opts) {
  path(g, outline); g.fillStyle = fill; g.fill();
  if (opts.tracks) { tracks(g, t, outline, opts.tracks); }
  path(g, outline); stroke(g, 1.6);
}

/**
 * Camouflage over what is already drawn: `patches` are [colour, points], rounded blobs, kept
 * inside `outline` and thin enough that the plates under them still show.
 */
export function camo(g, t, outline, patches, hard = false) {
  if (t.hitFlash > 0) { return; }
  g.save();
  path(g, outline); g.clip();
  g.globalAlpha = 0.8;
  for (const [c, pts] of patches) { (hard ? path : smooth)(g, pts); g.fillStyle = c; g.fill(); }
  g.restore();
}

/** Gun tube from `from` to `to` (metres along the bore), diameter `d`. */
export function tube(g, from, to, d, fill, line = 1.2) {
  rect(g, from, -d / 2, to - from, d); fillStroke(g, fill, line);
}

/** Muzzle brake; `baffles` 2 marks the German double-baffle. */
export function brake(g, at, len, w, fill, baffles = 1) {
  rect(g, at, -w / 2, len, w); fillStroke(g, fill, 1.2);
  if (baffles > 1) { g.fillStyle = INK; g.fillRect(at + len / 2 - 0.05, -w / 2, 0.1, w); }
}

/* the small parts: thin lines, so that they stay readable at the size they are seen */

/** Both sides: k is 1 on the right, -1 on the left. */
export function two(draw) { draw(1); draw(-1); }

export function pane(g, pts, fill, line = 0.7) { path(g, pts); fillStroke(g, fill, line); }

/** A box between two x and two y, whichever way round they come. */
export function slab(g, x0, x1, y0, y1, fill, line = 0.7) {
  rect(g, Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); fillStroke(g, fill, line);
}

export function disc(g, x, y, r, fill, line = 0.8) { ellipse(g, x, y, r, r); fillStroke(g, fill, line); }

export function dot(g, x, y, r = 0.05, c = INK) { ellipse(g, x, y, r, r); g.fillStyle = c; g.fill(); }

export function rivets(g, x0, y0, x1, y1, n, r = 0.032) {
  for (let i = 0; i < n; i++) { const k = n > 1 ? i / (n - 1) : 0.5; dot(g, x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, r, 'rgba(38,42,29,0.7)'); }
}

/** A framed opening with `n` slats, along the hull or (`across`) over it. */
export function louvre(g, x0, x1, y0, y1, n, fill, across = false) {
  slab(g, x0, x1, y0, y1, fill, 0.7);
  const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), e = 0.06;
  g.fillStyle = INK;
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    if (across) { g.fillRect(x + w * k - w / n / 4, y + e, w / n / 2, h - e * 2); } else { g.fillRect(x + e, y + h * k - h / n / 4, w - e * 2, h / n / 2); }
  }
}

/** Wire mesh over a dark opening. */
export function mesh(g, x0, x1, y0, y1, fill, step = 0.16) {
  slab(g, x0, x1, y0, y1, DARK, 0.7);
  const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
  g.fillStyle = fill;
  for (let u = step / 2; u < w - 0.03; u += step) { g.fillRect(x + u, y + 0.04, 0.035, h - 0.08); }
  for (let v = step / 2; v < h - 0.03; v += step) { g.fillRect(x + 0.04, y + v, w - 0.08, 0.035); }
}

/** A round fan under its guard: dark, with spokes and a hub. */
export function fan(g, x, y, r, fill, spokes = 10) {
  disc(g, x, y, r, fill, 0.8); dot(g, x, y, r * 0.8, DARK);
  g.beginPath();
  for (let i = 0; i < spokes; i++) { const a = (i / spokes) * TAU; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8); }
  stroke(g, 0.5, fill);
  disc(g, x, y, r * 0.3, fill, 0.6);
}

/** A cupola: ring, `n` vision blocks round it, and the lid. */
export function cupola(g, x, y, r, ring, lid, n = 8, glass = GLASS) {
  disc(g, x, y, r, ring, 0.9);
  g.fillStyle = glass;
  for (let i = 0; i < n; i++) {
    g.save(); g.translate(x, y); g.rotate(((i + 0.5) * TAU) / n); g.fillRect(r * 0.72, -0.065, r * 0.17, 0.13); g.restore();
  }
  disc(g, x, y, r * 0.6, lid, 0.8);
}

/** A plain round lid with its hinge at angle `a`. */
export function hatch(g, x, y, r, fill, a = Math.PI) {
  disc(g, x, y, r, fill, 0.8);
  const c = Math.cos(a), s = Math.sin(a);
  seg(g, x + c * r - s * r * 0.45, y + s * r + c * r * 0.45, x + c * r + s * r * 0.45, y + s * r - c * r * 0.45, 1.4, INK);
}

/** A periscope: a small hood with glass on its front. */
export function scope(g, x, y, fill, w = 0.2) { slab(g, x - 0.07, x + 0.07, y - w / 2, y + w / 2, fill, 0.6); g.fillStyle = GLASS; g.fillRect(x + 0.02, y - w / 2 + 0.03, 0.05, w - 0.06); }

export function lamp(g, x, y, fill, r = 0.1) { disc(g, x, y, r, fill, 0.7); g.fillStyle = '#efe6bf'; g.fillRect(x + r * 0.15, y - r * 0.6, r * 0.5, r * 1.2); }

/** A grab rail: a thin bar standing on its two feet. */
export function rail(g, x0, y0, x1, y1) { seg(g, x0, y0, x1, y1, 0.8, INK); dot(g, x0, y0, 0.05); dot(g, x1, y1, 0.05); }

/** A steel tow cable. */
export function rope(g, pts) {
  for (const [w, c] of [[1.5, INK], [0.6, '#8b8772']]) {
    g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) { g.lineTo(pts[i][0], pts[i][1]); }
    stroke(g, w, c);
  }
}

/** Pioneer tools strapped down lengthways: a shaft with a head on it. */
export function tool(g, x0, x1, y, head = 0.16) { seg(g, x0, y, x1, y, 1, '#7d6240'); slab(g, x0, x0 + head * 1.3, y - head / 2, y + head / 2, '#54564c', 0.5); }

/** A machine gun on its mount. */
export function mg(g, x, y, len, a = 0) {
  g.save(); g.translate(x, y); g.rotate(a);
  seg(g, 0, 0, len, 0, 1.2, INK); slab(g, -0.32, 0.14, -0.08, 0.08, '#4a4b40', 0.6); slab(g, -0.12, 0.08, 0.08, 0.26, '#5b5a43', 0.5);
  g.restore();
}

/** A row of smoke launchers pointing out to side k. */
export function smokes(g, x0, x1, y, n, k = 1) {
  for (let i = 0; i < n; i++) { const x = x0 + ((x1 - x0) * i) / Math.max(1, n - 1); disc(g, x, y, 0.075, '#4a4b40', 0.6); dot(g, x + 0.02, y + 0.02 * k, 0.03); }
}

export function hook(g, x, y) { disc(g, x, y, 0.09, '#54564c', 0.7); dot(g, x, y, 0.035); }

export function mast(g, x, y) { disc(g, x, y, 0.09, '#4a4b40', 0.6); dot(g, x, y, 0.035); }

/** Spare track links, `n` in a row along the hull. */
export function links(g, x0, x1, y0, y1, n) {
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) { slab(g, x0 + i * w, x0 + (i + 0.86) * w, y0, y1, '#4d4e42', 0.5); }
  seg(g, x0, (y0 + y1) / 2, x1, (y0 + y1) / 2, 0.5, INK);
}

/** Balkenkreuz: black cross, white edging. */
export function balkenkreuz(g, x, y, s) {
  g.fillStyle = '#f4f1e6';
  g.fillRect(x - s, y - s * 0.38, s * 2, s * 0.76);
  g.fillRect(x - s * 0.38, y - s, s * 0.76, s * 2);
  g.fillStyle = '#16170f';
  g.fillRect(x - s * 0.82, y - s * 0.2, s * 1.64, s * 0.4);
  g.fillRect(x - s * 0.2, y - s * 0.82, s * 0.4, s * 1.64);
}

export function star(g, x, y, r, fill) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.42 : r;
    g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  g.closePath();
  g.fillStyle = fill; g.fill();
}

export function roundel(g, x, y, r) {
  // French cocarde: red outside, blue centre
  for (const [c, k] of [['#c8322d', 1], ['#f4f1e6', 0.66], ['#24408e', 0.33]]) {
    ellipse(g, x, y, r * k, r * k); g.fillStyle = c; g.fill();
  }
}

/** Soviet red star, edged so it reads on green. */
export function redStar(g, x, y, r) { star(g, x, y, r * 1.28, '#f4f1e6'); star(g, x, y, r, '#c8322d'); }

/** Swedish Air Force: three gold crowns, two over one, on blue ringed with yellow. "Up" is forward. */
export function sweden(g, x, y, r) {
  g.save();
  g.translate(x, y); g.rotate(Math.PI / 2); g.scale(r, r);
  ellipse(g, 0, 0, 1, 1); g.fillStyle = '#f2c230'; g.fill();
  ellipse(g, 0, 0, 0.84, 0.84); g.fillStyle = '#1f5a96'; g.fill();
  g.fillStyle = '#f2c230';
  for (const [cx, cy] of [[-0.36, -0.2], [0.36, -0.2], [0, 0.42]]) {
    path(g, [[-0.2, 0.17], [-0.3, -0.17], [-0.13, -0.02], [0, -0.26], [0.13, -0.02], [0.3, -0.17], [0.2, 0.17]].map(([u, v]) => [cx + u, cy + v]));
    g.fill();
  }
  g.restore();
}

/** Italian roundel: red outside, white, green centre. */
export function italy(g, x, y, r) {
  for (const [c, k] of [['#c8322d', 1], ['#f4f1e6', 0.68], ['#2f7d4a', 0.36]]) { ellipse(g, x, y, r * k, r * k); g.fillStyle = c; g.fill(); }
}

/** Union Jack, `w` across the turret by half that along it; its top edge faces forward. */
export function unionJack(g, x, y, w) {
  g.save();
  g.translate(x, y); g.rotate(Math.PI / 2); g.scale(w / 60, w / 60);      // 60 x 30, as the flag is drawn
  g.beginPath(); g.rect(-30, -15, 60, 30); g.save(); g.clip();
  g.fillStyle = '#24408e'; g.fillRect(-30, -15, 60, 30);
  const bar = (x0, y0, x1, y1, lw, c) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = lw; g.strokeStyle = c; g.stroke(); };
  const W = '#f4f1e6', R = '#c8322d';
  bar(-30, -15, 30, 15, 6, W); bar(-30, 15, 30, -15, 6, W);
  // the red saltire is pinwheeled: each arm hugs one side of its white one
  for (const [ex, ey] of [[-30, -15], [30, 15], [30, -15], [-30, 15]]) {
    const n = Math.hypot(ex, ey), ox = ey / n, oy = -ex / n;
    bar(ox, oy, ex + ox, ey + oy, 2, R);
  }
  bar(-30, 0, 30, 0, 10, W); bar(0, -15, 0, 15, 10, W);
  bar(-30, 0, 30, 0, 6, R); bar(0, -15, 0, 15, 6, R);
  g.restore();
  g.beginPath(); g.rect(-30, -15, 60, 30); g.lineWidth = (0.9 / S) * (60 / w); g.strokeStyle = INK; g.stroke();
  g.restore();
}

/** Turret group: rotate about (px, 0) by the turret's angle relative to the hull. */
export function turret(g, t, px, draw) {
  g.save();
  g.translate(px, 0);
  g.rotate((t.turret ?? t.angle) - t.angle);
  draw(-(t.recoil || 0) * 0.7);
  g.restore();
}

export const lit = (t, c) => (t.hitFlash > 0 ? '#efe9d6' : c);
