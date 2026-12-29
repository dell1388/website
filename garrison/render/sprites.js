import { P, FONT } from './palette.js';
import { TAU } from '../core/rng.js';
import { PAD_R, PAD_WAIT } from '../entities/target.js';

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
