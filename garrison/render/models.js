import { P } from './palette.js';
import { TAU } from '../core/rng.js';

/*
 * Top-down drawings of each vehicle, in the flat field-map style.
 * Local space: +x is the front of the hull, +y its right side, 1 unit = 1 px.
 * Proportions follow the real vehicles (hull shape, where the turret sits,
 * gun length, muzzle brake, skirts); detail is kept to what reads at ~60 px.
 *
 * Every draw takes the live tank state `t`: angle, turret, recoil, treadL/R,
 * hitFlash. Parked tanks pass a still copy.
 */

const INK = P.ink;
const TREAD = '#2f3326';
const DARK = '#2b2f23';

/* ------------------------------------------------------------ helpers */
function path(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) { g.lineTo(pts[i][0], pts[i][1]); }
  g.closePath();
}

function fillStroke(g, fill, line = 1.6) {
  g.fillStyle = fill; g.fill();
  g.strokeStyle = INK; g.lineWidth = line; g.stroke();
}

function rect(g, x, y, w, h) { g.beginPath(); g.rect(x, y, w, h); }

function ellipse(g, x, y, rx, ry, rot = 0) { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); }

/** Two tracks; cross-lines slide backwards as each track rolls forward. */
function tracks(g, t, { len, w, y, x = 0 }) {
  for (const side of [-1, 1]) {
    const ty = side * y;
    rect(g, x - len / 2, ty - w / 2, len, w); fillStroke(g, TREAD);
    const run = side < 0 ? (t.treadL || 0) : (t.treadR || 0);
    const off = ((-run % 6) + 6) % 6;
    g.fillStyle = 'rgba(239,233,214,0.16)';
    for (let lx = x - len / 2 + 1 + off; lx < x + len / 2 - 1; lx += 6) { g.fillRect(lx, ty - w / 2 + 1.5, 1.4, w - 3); }
  }
}

/** Skirt plates over the outer half of each track (Panther, Leopard). */
function skirts(g, { len, w, y, x = 0, n, fill }) {
  const seg = len / n;
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      rect(g, x - len / 2 + i * seg + 0.5, side * y - w / 2, seg - 1, w);
      fillStroke(g, fill, 1.2);
    }
  }
}

/** Paint patches clipped to the shape already in the path. */
function camo(g, patches) {
  g.save();
  g.clip();
  for (const [c, x, y, rx, ry, rot] of patches) { g.fillStyle = c; ellipse(g, x, y, rx, ry, rot || 0); g.fill(); }
  g.restore();
}

function splinter(g, patches) {
  g.save();
  g.clip();
  for (const [c, pts] of patches) { g.fillStyle = c; path(g, pts); g.fill(); }
  g.restore();
}

function barrel(g, from, to, w, fill) {
  rect(g, from, -w / 2, to - from, w); fillStroke(g, fill, 1.3);
}

/** Muzzle brake; `baffles` 2 draws the German double-baffle shape. */
function brake(g, at, len, w, fill, baffles = 1) {
  rect(g, at, -w / 2, len, w); fillStroke(g, fill, 1.3);
  if (baffles > 1) {
    g.fillStyle = INK;
    g.fillRect(at + len / 2 - 0.6, -w / 2, 1.2, w);
  }
}

function hatch(g, x, y, r, fill) { ellipse(g, x, y, r, r); fillStroke(g, fill, 1.2); }

function grille(g, x, y, w, h) {
  g.fillStyle = 'rgba(38,42,29,0.35)';
  for (let i = 0; i < h; i += 3) { g.fillRect(x, y + i, w, 1.2); }
}

/** Bundeswehr-style Balkenkreuz: black cross, white edging. */
function balkenkreuz(g, x, y, s) {
  g.fillStyle = '#f4f1e6';
  g.fillRect(x - s, y - s * 0.38, s * 2, s * 0.76);
  g.fillRect(x - s * 0.38, y - s, s * 0.76, s * 2);
  g.fillStyle = '#16170f';
  g.fillRect(x - s * 0.82, y - s * 0.2, s * 1.64, s * 0.4);
  g.fillRect(x - s * 0.2, y - s * 0.82, s * 0.4, s * 1.64);
}

function star(g, x, y, r, fill) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.42 : r;
    g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  g.closePath();
  g.fillStyle = fill; g.fill();
}

function roundel(g, x, y, r) {
  // French cocarde: red outside, blue centre
  for (const [c, k] of [['#c8322d', 1], ['#f4f1e6', 0.66], ['#24408e', 0.33]]) {
    ellipse(g, x, y, r * k, r * k); g.fillStyle = c; g.fill();
  }
}

/** Turret group: rotate about (px, 0) by the turret's angle relative to the hull. */
function turret(g, t, px, draw) {
  g.save();
  g.translate(px, 0);
  g.rotate((t.turret ?? t.angle) - t.angle);
  draw(-(t.recoil || 0) * 6);
  g.restore();
}

const lit = (t, c) => (t.hitFlash > 0 ? '#efe9d6' : c);

/* ------------------------------------------------------------ player */

const MODELS = {
  /** IS-7: pike-nosed hull, low dome turret mid-hull, 130 mm with a multi-slot brake. */
  is7(g, t) {
    const hull = lit(t, '#55623a'), top = lit(t, '#617043');
    tracks(g, t, { len: 60, w: 11, y: 18 });
    path(g, [[-29, -15], [18, -15], [30, 0], [18, 15], [-29, 15]]); fillStroke(g, hull);
    g.strokeStyle = 'rgba(38,42,29,0.4)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(18, -15); g.lineTo(18, 15); g.stroke();      // pike ridge
    grille(g, -26, -10, 9, 20);
    turret(g, t, -3, (rc) => {
      barrel(g, 10 + rc, 48 + rc, 5, top);
      brake(g, 46 + rc, 8, 9, top);
      g.fillStyle = INK; for (const bx of [48, 50.5]) { g.fillRect(bx + rc, -4.5, 1, 9); }
      ellipse(g, 0, 0, 15, 14); fillStroke(g, top);
      hatch(g, -6, -6, 3.6, hull);
      hatch(g, -6, 6, 2.6, hull);
    });
  },

  /** M18 "Super Hellcat": slim hull, open-topped turret, 90 mm with brake, white star. */
  hellcat(g, t) {
    const hull = lit(t, '#5b5c37'), top = lit(t, '#686a40');
    tracks(g, t, { len: 48, w: 7, y: 14 });
    path(g, [[-24, -12], [15, -12], [24, -7], [24, 7], [15, 12], [-24, 12]]); fillStroke(g, hull);
    star(g, 17, 0, 4.2, '#efe9d6');
    grille(g, -21, -7, 7, 14);
    turret(g, t, -3, (rc) => {
      barrel(g, 12 + rc, 42 + rc, 3.6, top);
      brake(g, 40 + rc, 6, 6.5, top);
      path(g, [[-12, -11], [7, -11], [13, -6], [13, 6], [7, 11], [-12, 11]]); fillStroke(g, top);
      path(g, [[-9, -8], [5, -8], [9, -4], [9, 4], [5, 8], [-9, 8]]); g.fillStyle = DARK; g.fill();   // open top
      rect(g, 2 + rc, -2, 9, 4); g.fillStyle = '#4a4b30'; g.fill();                                 // breech
    });
  },

  /** AMX 50 Surbaissé: long low hull, oscillating turret (collar + long upper body), 120 mm. */
  amx50(g, t) {
    const hull = lit(t, '#68693f'), top = lit(t, '#74754a');
    tracks(g, t, { len: 58, w: 10, y: 17 });
    path(g, [[-29, -14], [21, -14], [29, -9], [29, 9], [21, 14], [-29, 14]]); fillStroke(g, hull);
    grille(g, -26, -9, 8, 18);
    turret(g, t, -2, (rc) => {
      barrel(g, 12 + rc, 54 + rc, 5, top);
      ellipse(g, 32 + rc, 0, 5, 4); fillStroke(g, top, 1.2);          // bore evacuator
      ellipse(g, 0, 0, 13, 13); fillStroke(g, hull);                  // lower collar
      path(g, [[-24, -9], [4, -11], [14, -6], [14, 6], [4, 11], [-24, 9]]); fillStroke(g, top);   // upper body
      hatch(g, -6, -5, 3.2, hull);
      roundel(g, -18, 0, 3.2);
    });
  },

  /** Strv 103 "S-tank": wedge hull with the gun fixed in it, dozer blade, splinter camo. No turret. */
  strv103(g, t) {
    const base = lit(t, '#5d6c45');
    tracks(g, t, { len: 52, w: 9, y: 17, x: -3 });
    const hullPts = [[-30, -16], [8, -16], [30, -6], [30, 6], [8, 16], [-30, 16]];
    path(g, hullPts); g.fillStyle = base; g.fill();
    if (!(t.hitFlash > 0)) {
      path(g, hullPts);
      splinter(g, [
        ['#6f5b3d', [[-30, -16], [-12, -16], [-20, 2], [-30, 6]]],
        ['#3e4a30', [[-4, -16], [8, -16], [14, -6], [0, 4], [-8, -2]]],
        ['#6f5b3d', [[4, 6], [22, 0], [30, 6], [16, 13], [6, 16]]],
        ['#3e4a30', [[-26, 10], [-10, 6], [-14, 16], [-30, 16]]],
      ]);
    }
    path(g, hullPts); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    grille(g, -27, -11, 8, 22);
    const rc = -(t.recoil || 0) * 5;
    barrel(g, 4 + rc, 54 + rc, 4.5, lit(t, '#55633f'));
    ellipse(g, 34 + rc, 0, 4.5, 3.6); fillStroke(g, lit(t, '#55633f'), 1.2);   // fume extractor
    hatch(g, -10, 8, 4, lit(t, '#55633f'));                                     // commander
    hatch(g, -10, -8, 3, lit(t, '#55633f'));
  },

  /** K9 Vidar: long hull, big box turret at the rear, long 155 mm with a large brake. */
  k9(g, t) {
    const hull = lit(t, '#4f5d40'), top = lit(t, '#5b6a4a');
    tracks(g, t, { len: 60, w: 10, y: 17 });
    const hullPts = [[-30, -15], [22, -15], [30, -9], [30, 9], [22, 15], [-30, 15]];
    path(g, hullPts); g.fillStyle = hull; g.fill();
    if (!(t.hitFlash > 0)) {
      path(g, hullPts);
      camo(g, [['#2c3325', 16, -9, 7, 4, 0.4], ['#2c3325', 6, 10, 6, 3.5, -0.3]]);
    }
    path(g, hullPts); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    hatch(g, 20, -8, 3.2, top);                                          // driver
    turret(g, t, -10, (rc) => {
      barrel(g, 14 + rc, 62 + rc, 4.5, top);
      brake(g, 58 + rc, 8, 10, top);
      path(g, [[-18, -14], [10, -14], [16, -8], [16, 8], [10, 14], [-18, 14]]); fillStroke(g, top);
      rect(g, -18, -14, 6, 28); g.fillStyle = 'rgba(38,42,29,0.2)'; g.fill();   // rear stowage
      hatch(g, 2, -7, 3.4, hull);
      hatch(g, 2, 7, 3.4, hull);
    });
  },

  /* ------------------------------------------------------------ enemies (German) */

  /** Panther: sloped hull with side skirts, rounded turret, long 75 mm with double-baffle brake. */
  panther(g, t) {
    const base = lit(t, '#b9a46c'), top = lit(t, '#c2ae77');
    tracks(g, t, { len: 54, w: 9, y: 16 });
    skirts(g, { len: 46, w: 4, y: 19.5, x: -3, n: 5, fill: base });
    const hullPts = [[-27, -15], [17, -15], [27, -10], [27, 10], [17, 15], [-27, 15]];
    path(g, hullPts); g.fillStyle = base; g.fill();
    if (!(t.hitFlash > 0)) {
      path(g, hullPts);
      camo(g, [['#5f6a3c', -14, -8, 12, 3.5, 0.5], ['#7a4b2c', 6, 8, 12, 3, -0.4], ['#5f6a3c', 18, -2, 8, 3, 1.1]]);
    }
    path(g, hullPts); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    grille(g, -25, -9, 8, 18);
    balkenkreuz(g, -22, 11, 3.2);
    turret(g, t, 0, (rc) => {
      barrel(g, 12 + rc, 51 + rc, 3.4, top);
      brake(g, 49 + rc, 6, 7, top, 2);
      path(g, [[-14, -11], [7, -11], [11, -7], [11, 7], [7, 11], [-14, 11]]); fillStroke(g, top);
      ellipse(g, 11, 0, 3.5, 7.5); fillStroke(g, top, 1.2);             // curved mantlet
      hatch(g, -9, -6, 3.4, base);
    });
  },

  /** Tiger II: long wedge hull, wide tracks, long turret set back, 88 mm L/71 with double-baffle brake. */
  tiger2(g, t) {
    const base = lit(t, '#b5a06a'), top = lit(t, '#bfab75');
    tracks(g, t, { len: 60, w: 12, y: 18 });
    const hullPts = [[-30, -15], [18, -15], [30, -9], [30, 9], [18, 15], [-30, 15]];
    path(g, hullPts); g.fillStyle = base; g.fill();
    if (!(t.hitFlash > 0)) {
      path(g, hullPts);
      camo(g, [['#55613a', -18, 6, 11, 4, -0.3], ['#76482b', 8, -8, 12, 3.5, 0.3], ['#55613a', 20, 6, 7, 3, 0.8]]);
    }
    path(g, hullPts); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    grille(g, -28, -10, 9, 20);
    turret(g, t, -5, (rc) => {
      barrel(g, 12 + rc, 57 + rc, 4, top);
      brake(g, 55 + rc, 7, 8, top, 2);
      path(g, [[-21, -12], [5, -12], [12, -6], [12, 6], [5, 12], [-21, 12]]); fillStroke(g, top);
      rect(g, 11, -4, 3, 8); fillStroke(g, top, 1.1);                   // mantlet
      hatch(g, -12, -7, 3.6, base);
      hatch(g, -12, 6, 2.6, base);
      balkenkreuz(g, -17, 0, 3);
    });
  },

  /** Leopard 1: wedge-nosed hull, rubber skirts, cast turret with bustle, 105 mm with thermal sleeve. */
  leopard1(g, t) {
    const base = lit(t, '#4b5a37'), top = lit(t, '#56653f');
    tracks(g, t, { len: 56, w: 9, y: 16 });
    skirts(g, { len: 50, w: 4, y: 19.5, n: 6, fill: lit(t, '#2f3326') });
    const hullPts = [[-28, -15], [16, -15], [28, -6], [28, 6], [16, 15], [-28, 15]];
    path(g, hullPts); g.fillStyle = base; g.fill();
    if (!(t.hitFlash > 0)) {
      path(g, hullPts);
      camo(g, [['#5c4733', -16, -7, 9, 5, 0.4], ['#24251f', 2, 8, 9, 4, -0.5], ['#5c4733', 18, 2, 6, 4, 1]]);
    }
    path(g, hullPts); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    grille(g, -26, -10, 8, 20);
    turret(g, t, -4, (rc) => {
      // (three-tone on the turret too, but kept off the middle so it doesn't read as a face)
      barrel(g, 10 + rc, 50 + rc, 4, top);
      for (const sx of [22, 38]) { rect(g, sx + rc, -2.6, 3, 5.2); fillStroke(g, top, 1); }   // thermal sleeve bands
      ellipse(g, 30 + rc, 0, 4, 3.3); fillStroke(g, top, 1.1);         // fume extractor
      rect(g, -22, -10, 10, 20); fillStroke(g, top);                    // bustle
      ellipse(g, -2, 0, 15, 13); g.fillStyle = top; g.fill();
      if (!(t.hitFlash > 0)) {
        ellipse(g, -2, 0, 15, 13);
        camo(g, [['#5c4733', -12, -9, 6, 4, 0.3], ['#24251f', 8, 10, 6, 3, -0.4]]);
      }
      ellipse(g, -2, 0, 15, 13); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
      hatch(g, -6, -6, 3.4, base);
      balkenkreuz(g, -16, 7, 2.6);
    });
  },
};

/** Draw a vehicle at t.x, t.y facing t.angle. */
export function drawModel(g, id, t) {
  const draw = MODELS[id] || MODELS.is7;
  g.save();
  g.globalAlpha = 0.14;
  g.fillStyle = INK;
  g.beginPath(); g.ellipse(t.x + 3, t.y + 5, 31, 21, t.angle, 0, TAU); g.fill();
  g.restore();
  g.save();
  g.translate(t.x, t.y);
  g.rotate(t.angle);
  g.lineJoin = 'round';
  draw(g, t);
  g.restore();
}

export const MODEL_IDS = Object.keys(MODELS);
