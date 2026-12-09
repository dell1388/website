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

function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.42 : r;
    g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  g.closePath();
}

export function shadow(g, x, y, rx, ry = rx * 0.6, alpha = 0.14) {
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = P.ink;
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill();
  g.restore();
}

/* ------------------------------------------------------------------ tank */
const OLIVE = '#5f6b3c';
const OLIVE_LT = '#6f7b49';
const TREAD = '#2f3326';

export function drawTank(g, t, time) {
  shadow(g, t.x + 3, t.y + 5, 25, 17);
  g.save();
  g.translate(t.x, t.y);
  g.rotate(t.angle);

  // treads: dark bands with moving cross-lines
  for (const side of [-1, 1]) {
    const ty = side * 15;
    rr(g, -24, ty - 7, 48, 14, 3); shape(g, TREAD);
    g.fillStyle = 'rgba(239,233,214,0.16)';
    // lines slide toward the back as the track rolls forward, so they read as gripping the ground
    const run = side < 0 ? t.treadL : t.treadR;
    const off = ((-run % 7) + 7) % 7;
    for (let x = -22 + off; x < 22; x += 7) { g.fillRect(x, ty - 5, 1.5, 10); }
  }

  // hull
  rr(g, -21, -12, 42, 24, 3); shape(g, OLIVE);
  g.fillStyle = 'rgba(38,42,29,0.18)';
  g.fillRect(-19, 6, 38, 5);

  // turret + barrel
  g.rotate(t.turret - t.angle);
  const recoil = -t.recoil * 6;
  rr(g, 6 + recoil, -3, 36, 6, 1.5); shape(g, OLIVE_LT);
  rr(g, 38 + recoil, -4.5, 6, 9, 1.5); shape(g, OLIVE);
  g.beginPath(); g.arc(recoil * 0.4, 0, 12, 0, TAU); shape(g, OLIVE_LT);
  star(g, recoil * 0.4, 0, 6); g.fillStyle = P.cream; g.fill();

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

/* ----------------------------------------------------------------- props */
export function drawProp(g, p, time) {
  shadow(g, p.x + 2, p.y + 3, p.shadow, p.shadow * 0.75);
  g.save();
  g.translate(p.x, p.y);
  const flash = p.hitFlash > 0;
  if (flash) { g.translate((Math.random() * 2 - 1) * 2, (Math.random() * 2 - 1) * 2); }
  const lit = (c) => (flash ? P.cream : c);
  switch (p.kind) {
    case 'crate': {      // ammo box
      rr(g, -15, -15, 30, 30, 2); shape(g, lit(P.wood));
      g.fillStyle = P.ink;
      g.fillRect(-15, -4, 30, 1.5); g.fillRect(-15, 3, 30, 1.5);
      break;
    }
    case 'barrel': {     // fuel drum, from above
      g.beginPath(); g.arc(0, 0, 13, 0, TAU); shape(g, lit('#55603a'));
      g.strokeStyle = 'rgba(38,42,29,0.55)'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(0, 0, 8.5, 0, TAU); g.stroke();
      g.fillStyle = P.ink; g.beginPath(); g.arc(4, -4, 2, 0, TAU); g.fill();
      break;
    }
    case 'tyre': {
      g.beginPath(); g.arc(0, 0, 14, 0, TAU); shape(g, lit(TREAD));
      g.beginPath(); g.arc(0, 0, 6, 0, TAU); shape(g, '#8a8a72', 1.5);
      break;
    }
    case 'anvil': {
      rr(g, -15, -6, 30, 12, 2); shape(g, lit('#7b7f74'));
      rr(g, -6, 6, 12, 8, 1.5); shape(g, lit('#6a6e63'));
      break;
    }
    case 'lantern': {    // field lamp: a dot with a faint pool of light
      g.fillStyle = 'rgba(217,164,65,0.07)';
      g.beginPath(); g.arc(0, 0, 22, 0, TAU); g.fill();
      g.beginPath(); g.arc(0, 0, 4.5, 0, TAU); shape(g, P.gold, 1.5);
      break;
    }
    case 'tree': {       // map symbol for woodland
      g.beginPath(); g.arc(0, -4, 18, 0, TAU); shape(g, lit('#76844f'));
      g.fillStyle = P.ink; g.beginPath(); g.arc(0, -4, 2.2, 0, TAU); g.fill();
      break;
    }
    case 'crystal': {
      g.beginPath(); g.moveTo(0, -20); g.lineTo(10, 0); g.lineTo(0, 13); g.lineTo(-10, 0); g.closePath();
      shape(g, lit(P.purple));
      g.strokeStyle = 'rgba(38,42,29,0.45)'; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(0, -20); g.lineTo(0, 13); g.stroke();
      break;
    }
    default: break;
  }
  g.restore();
}

/* ----------------------------------------------------------------- decor */
/** Only the road chevrons survive the clean-up; flowers, tufts and pebbles draw nothing. */
export function drawDecor(g, d) {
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
