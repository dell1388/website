import { P, FONT } from './palette.js';
import { TAU } from '../core/rng.js';

/* Field-map look: flat fills, one ink outline weight, no gloss or glow. */

const rr = (g, x, y, w, h, r) => {
  g.beginPath();
  if (g.roundRect) { g.roundRect(x, y, w, h, r); }
  else {
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
};

const LINE = 2;

function shape(g, fill, line = LINE) {
  g.fillStyle = fill; g.fill();
  g.strokeStyle = P.ink; g.lineWidth = line; g.stroke();
}

export function shadow(g, x, y, rx, ry = rx * 0.6, alpha = 0.14) {
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = P.ink;
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
  g.restore();
}

/* ---------------------------------------------------------------- target */
const logos = new Map();

/** Logo images load once and draw once ready; until then a dark disc stands in. */
function logoImage(src) {
  let im = logos.get(src);
  if (!im) {
    im = new Image();
    im.src = src;
    logos.set(src, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}

function cracks(g, t, color) {
  const hurt = 1 - t.hp / t.maxHp;
  if (hurt <= 0) { return; }
  g.strokeStyle = color; g.lineWidth = 2;
  const n = Math.round(hurt * 3) + 1;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + t.bob;
    g.beginPath();
    g.moveTo(Math.cos(a) * 4, Math.sin(a) * 4);
    g.lineTo(Math.cos(a + 0.4) * 24, Math.sin(a + 0.4) * 24);
    g.stroke();
  }
}

function visitedTick(g) {
  g.beginPath(); g.arc(21, -21, 8, 0, TAU); shape(g, P.green, 1.5);
  g.strokeStyle = P.cream; g.lineWidth = 2.2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(17.5, -21); g.lineTo(20, -18); g.lineTo(24.5, -24.5); g.stroke();
}

export function drawTarget(g, t, time) {
  const sx = t.shake > 0 ? (Math.random() * 2 - 1) * t.shake * 4 : 0;
  const locked = !!t.locked;
  if (!locked) { shadow(g, t.x, t.y + 4, 30, 30, 0.08); }

  g.save();
  g.translate(t.x + sx, t.y);

  // a slowly turning dashed ring marks something you can shoot
  if (!locked) {
    g.save();
    g.rotate(time * 0.4 + t.bob);
    g.setLineDash([6, 6]);
    g.strokeStyle = t.accent; g.lineWidth = 2;
    g.globalAlpha = 0.55 + Math.sin(time * 2.4 + t.bob) * 0.25;
    g.beginPath(); g.arc(0, 0, 37, 0, TAU); g.stroke();
    g.restore();
  }

  if (locked) {
    rr(g, -24, -18, 48, 36, 3); shape(g, '#bdb69c');
    g.strokeStyle = P.inkSoft; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-18, -12); g.lineTo(18, 12); g.moveTo(18, -12); g.lineTo(-18, 12); g.stroke();
  } else if (t.logo) {
    g.beginPath(); g.arc(0, 0, 27, 0, TAU); g.fillStyle = P.ink; g.fill();
    g.save();
    g.beginPath(); g.arc(0, 0, 25, 0, TAU); g.clip();
    const im = logoImage(t.logo);
    if (im) { g.drawImage(im, -25, -25, 50, 50); } else { g.fillStyle = '#111'; g.fill(); }
    cracks(g, t, 'rgba(255,255,255,0.7)');
    g.restore();
    if (t.visited) { visitedTick(g); }
  } else {
    // map-style target: paper disc, ink ring, signal-orange centre
    g.beginPath(); g.arc(0, 0, 26, 0, TAU); shape(g, P.cream);
    g.strokeStyle = P.ink; g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, 17, 0, TAU); g.stroke();
    g.beginPath(); g.arc(0, 0, 9, 0, TAU); g.fillStyle = P.red; g.fill();
    g.fillStyle = P.ink;
    g.fillRect(-26, -0.75, 7, 1.5); g.fillRect(19, -0.75, 7, 1.5);
    g.fillRect(-0.75, -26, 1.5, 7); g.fillRect(-0.75, 19, 1.5, 7);
    cracks(g, t, 'rgba(38,42,29,0.7)');
    if (t.visited) { visitedTick(g); }
  }
  g.restore();

  drawSign(g, t.x + sx, t.y - 50, t.label.toUpperCase(), locked ? P.inkSoft : t.accent);
}

export function drawSign(g, x, y, text, accent) {
  g.save();
  g.translate(x, y);
  g.font = `600 14px ${FONT.label}`;
  if ('letterSpacing' in g) { g.letterSpacing = '1.5px'; }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.max(80, g.measureText(text).width + 24);
  const h = 26;
  // tag line down to the target
  g.fillStyle = P.ink;
  g.fillRect(-1, h / 2, 2, 10);
  g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = accent;
  g.fillRect(-w / 2, h / 2 - 3, w, 3);
  g.fillStyle = P.cream;
  g.fillText(text, 0, -1);
  g.restore();
}

/* ----------------------------------------------------------------- decor */
/** Only the road chevrons survive the clean-up; flowers, tufts and pebbles draw nothing. */
export function drawDecor(g, d) {
  if (d.kind === 'frontline') {
    g.save();
    g.fillStyle = P.red;
    for (let x = d.x - d.w / 2; x < d.x + d.w / 2; x += 20) { g.fillRect(x, d.y - 3, 12, 6); }
    g.restore();
    return;
  }
  if (d.kind === 'border') {
    g.save();
    g.fillStyle = '#c8102e';
    for (let y = d.y - d.w / 2; y < d.y + d.w / 2; y += 20) { g.fillRect(d.x - 3, y, 6, 12); }
    g.restore();
    return;
  }
  if (d.kind === 'paint') {
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 13px ${FONT.label}`;
    if ('letterSpacing' in g) { g.letterSpacing = '3px'; }
    g.globalAlpha = 0.6;
    g.fillStyle = d.c || P.ink;
    g.fillText(d.text, d.x, d.y);
    g.restore();
    return;
  }
  if (d.kind !== 'chevron') { return; }
  g.save();
  g.translate(d.x, d.y);
  g.rotate(d.a);
  g.globalAlpha = 0.5;
  g.fillStyle = d.c || P.ink;
  for (let i = 0; i < 2; i++) {
    const o = i * 11 - 6;
    g.beginPath();
    g.moveTo(o, -11); g.lineTo(o + 9, 0); g.lineTo(o, 11);
    g.lineTo(o - 4, 11); g.lineTo(o + 5, 0); g.lineTo(o - 4, -11);
    g.closePath();
    g.fill();
  }
  g.restore();
}

export { rr as roundRect };
