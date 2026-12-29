import { TRAIL } from '../entities/bullet.js';
import { heat } from '../core/particles.js';
import { P, FONT } from './palette.js';
import { TAU } from '../core/rng.js';
import { PAD_R, PAD_WAIT } from '../entities/target.js';

/* Field-map look: flat fills, one ink outline weight, no gloss. Only fire glows. */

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

/* ---------------------------------------------------------------- pads */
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

function visitedTick(g) {
  g.translate(9, -9);
  g.beginPath(); g.arc(21, -21, 8, 0, TAU); shape(g, P.green, 1.5);
  g.strokeStyle = P.cream; g.lineWidth = 2.2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(17.5, -21); g.lineTo(20, -18); g.lineTo(24.5, -24.5); g.stroke();
}

/** A pad painted on the ground: stand on it and its ring fills up (t.wait). */
export function drawPad(g, t, time) {
  const locked = !!t.locked, R = PAD_R;
  g.save();
  g.translate(t.x, t.y);
  g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fillStyle = 'rgba(38,42,29,0.2)'; g.fill();
  // hazard ring in the page's colour, turning slowly when it can be used
  g.save();
  if (!locked) { g.rotate(time * 0.25 + t.bob); }
  g.setLineDash([(R * TAU) / 24, (R * TAU) / 24]);
  g.lineWidth = 6; g.strokeStyle = locked ? P.inkSoft : t.accent; g.globalAlpha = locked ? 0.5 : 0.95;
  g.beginPath(); g.arc(0, 0, R - 3, 0, TAU); g.stroke();
  g.restore();
  g.strokeStyle = P.ink; g.lineWidth = 1.5;
  g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke();
  g.beginPath(); g.arc(0, 0, R - 6.5, 0, TAU); g.stroke();

  if (locked) {
    g.strokeStyle = '#8d8468'; g.lineWidth = 9;                              // boards across it
    for (const a of [0.7, -0.75]) { g.save(); g.rotate(a); g.beginPath(); g.moveTo(-30, 0); g.lineTo(30, 0); g.stroke(); g.restore(); }
  } else if (t.logo) {
    g.save();
    g.beginPath(); g.arc(0, 0, 27, 0, TAU); g.fillStyle = P.ink; g.fill();
    g.beginPath(); g.arc(0, 0, 25, 0, TAU); g.clip();
    const im = logoImage(t.logo);
    if (im) { g.drawImage(im, -25, -25, 50, 50); } else { g.fillStyle = '#111'; g.fill(); }
    g.restore();
  } else {
    g.beginPath(); g.arc(0, 0, 27, 0, TAU); g.fillStyle = 'rgba(239,233,214,0.9)'; g.fill();
    g.fillStyle = P.red;                                                         // drive in and stop
    g.beginPath(); g.moveTo(0, 14); g.lineTo(-13, -1); g.lineTo(-5, -1); g.lineTo(-5, -15); g.lineTo(5, -15); g.lineTo(5, -1); g.lineTo(13, -1); g.closePath(); g.fill();
    g.fillRect(-13, 17, 26, 3.5);
  }
  if (t.wait > 0) {
    g.strokeStyle = P.red; g.lineWidth = 7;
    g.beginPath(); g.arc(0, 0, R + 5, -Math.PI / 2, -Math.PI / 2 + (TAU * Math.min(t.wait, PAD_WAIT)) / PAD_WAIT); g.stroke();
  }
  if (t.visited) { g.save(); visitedTick(g); g.restore(); }
  g.restore();
}

/** Its name, over whatever stands on it. */
export function drawPadSign(g, t) { drawSign(g, t.x, t.y - 68, t.label.toUpperCase(), t.locked ? P.inkSoft : t.accent); }

/** The count, under the tank: seconds left, and how to call it off. */
export function drawCount(g, t) {
  const left = Math.max(1, Math.ceil(PAD_WAIT - t.wait));
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = P.ink; g.fillRect(t.x - 66, t.y + 56, 132, 44);
  g.fillStyle = P.red; g.fillRect(t.x - 66, t.y + 97, (132 * Math.min(t.wait, PAD_WAIT)) / PAD_WAIT, 3);
  g.fillStyle = P.cream; g.font = `600 17px ${FONT.label}`; g.fillText(`OPENING IN ${left}`, t.x, t.y + 71);
  g.font = `500 11px ${FONT.body}`; g.fillStyle = '#b9c48f'; g.fillText('drive off to stay', t.x, t.y + 88);
  g.restore();
}

export function drawSign(g, x, y, text, accent) {
  g.save();
  g.translate(x, y);
  g.font = `600 14px ${FONT.label}`;
  if ('letterSpacing' in g) { g.letterSpacing = '1.5px'; }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.max(80, g.measureText(text).width + 24);
  const h = 26;
  // tag line down to the pad
  g.fillStyle = P.ink;
  g.fillRect(-1, h / 2, 2, 10);
  g.fillRect(-w / 2, -h / 2, w, h);
  g.fillStyle = accent;
  g.fillRect(-w / 2, h / 2 - 3, w, 3);
  g.fillStyle = P.cream;
  g.fillText(text, 0, -1);
  g.restore();
}

export { rr as roundRect };

/* A trail as it cools, by age (0 fresh, 1 gone): colour, strength. Yours burns gold, theirs red. */
const BURNT = [84, 78, 70];
const COOL = {
  player: [[0, [255, 250, 222], 1], [0.07, [255, 205, 92], 0.95], [0.24, [246, 132, 40], 0.75], [0.5, [150, 84, 50], 0.42], [1, BURNT, 0]],
  enemy: [[0, [255, 226, 196], 1], [0.07, [255, 122, 58], 0.95], [0.24, [214, 48, 26], 0.8], [0.5, [126, 52, 42], 0.45], [1, BURNT, 0]],
};
function cooled(ramp, age) {
  const v = Math.max(0, Math.min(1, age));
  let i = 1; while (i < ramp.length - 1 && ramp[i][0] < v) { i++; }
  const [a, ca, sa] = ramp[i - 1], [b, cb, sb] = ramp[i], k = (v - a) / (b - a);
  return `rgba(${ca.map((c, j) => Math.round(c + (cb[j] - c) * k)).join()},${(sa + (sb - sa) * k).toFixed(3)})`;
}

/**
 * A shell's trail (entities/bullet.js): every straight leg of its path is one tapered strip,
 * white hot and thin at the shell, then burning, then a smear of smoke, so there is
 * nothing in it to break up at speed.
 */
export function drawTrail(g, q, now, view) {
  const pts = [...q.pts, q.head], w0 = 1.1 + q.gun / 80, ramp = COOL[q.team] || COOL.player;
  for (let i = 1; i < pts.length; i++) {
    let a = pts[i - 1];
    const b = pts[i];
    if (now - b.t >= TRAIL) { continue; }
    if (now - a.t > TRAIL) {                                  // its far end has faded: start where it hasn't
      const k = (now - TRAIL - a.t) / (b.t - a.t || 1);
      a = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, t: now - TRAIL };
    }
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    if (l < 0.5 || Math.max(a.x, b.x) < view.x0 - 20 || Math.min(a.x, b.x) > view.x1 + 20 || Math.max(a.y, b.y) < view.y0 - 20 || Math.min(a.y, b.y) > view.y1 + 20) { continue; }
    const nx = -dy / l, ny = dx / l;
    const age = (k) => (now - a.t - (b.t - a.t) * k) / TRAIL;         // 0 fresh, 1 gone
    // a dark edge first, or the hot end would be lost against the snow
    for (const [edge, more] of [[true, 1.5], [false, 0]]) {
      const fill = g.createLinearGradient(a.x, a.y, b.x, b.y);
      for (const k of [0, 0.3, 0.55, 0.75, 0.88, 0.96, 1]) { fill.addColorStop(k, edge ? `rgba(92,34,18,${(0.42 * Math.pow(Math.max(0, 1 - age(k)), 1.8)).toFixed(3)})` : cooled(ramp, age(k))); }
      const wa = w0 * (0.8 + age(0) * 1.9) + more, wb = w0 * (0.8 + age(1) * 1.9) + more;
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(a.x + nx * wa, a.y + ny * wa); g.lineTo(b.x + nx * wb, b.y + ny * wb);
      g.lineTo(b.x - nx * wb, b.y - ny * wb); g.lineTo(a.x - nx * wa, a.y - ny * wa);
      g.closePath(); g.fill();
    }
  }
}

/** The shell itself: a hot slug in a flickering ball of its own flame. */
export function drawShell(g, b) {
  const k = 0.75 + b.gun / 240, r = (b.team === 'enemy' ? 15 : 13) * k * (0.88 + Math.random() * 0.24);
  g.save();
  g.translate(b.x, b.y);
  g.globalAlpha = 0.9;
  g.drawImage(heat(b.team === 'enemy' ? 2 : 1), -r, -r, r * 2, r * 2);
  g.globalAlpha = 1;
  g.rotate(b.angle + (b.twirl || 0));
  g.scale(k, k);
  rr(g, -6.5, -3, 13, 6, 3); g.fillStyle = b.team === 'enemy' ? '#7a1f10' : '#5a3412'; g.fill();
  rr(g, -4.5, -1.7, 10, 3.4, 1.7); g.fillStyle = '#fff6d8'; g.fill();
  g.restore();
}
