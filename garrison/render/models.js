import { P } from './palette.js';
import { TAU } from '../core/rng.js';

/*
 * Top-down drawings of each vehicle, in the flat field-map style.
 *
 * Every outline is traced from a plan-view (top-down) scale drawing of the real
 * vehicle (the HSTV-L, a lone prototype, from its measurements and pictures all round it) and
 * written here in METRES: +x is the front of the hull, +y its right
 * side, origin at the hull centre. One metre is drawn as S px, so the tanks keep
 * their real sizes relative to each other (an HSTV-L really is that much
 * smaller than an IS-7).
 *
 * Every draw takes the live tank state `t`: angle, turret, recoil, treadL/R,
 * hitFlash. Parked tanks pass a still copy.
 */

export const S = 8;               // px per metre

const INK = P.ink;
const TREAD = '#2f3326';
const DARK = '#2b2f23';
const LINE = 'rgba(38,42,29,0.45)';

/* ------------------------------------------------------------ helpers (all in metres) */

function path(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) { g.lineTo(pts[i][0], pts[i][1]); }
  g.closePath();
}

/** Closed curve through the midpoints of `pts` (corners rounded). Repeat a point to keep a sharp corner. */
function smooth(g, pts) {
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
function sym(half) {
  const right = half.map(([x, w]) => [x, w]);
  const left = half.slice().reverse().map(([x, w]) => [x, -w]);
  return right.concat(left);
}

function stroke(g, line = 1.6, c = INK) { g.strokeStyle = c; g.lineWidth = line / S; g.stroke(); }

function fillStroke(g, fill, line = 1.6) { g.fillStyle = fill; g.fill(); stroke(g, line); }

function rect(g, x, y, w, h) { g.beginPath(); g.rect(x, y, w, h); }

function ellipse(g, x, y, rx, ry, rot = 0) { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); }

function seg(g, x0, y0, x1, y1, line = 1, c = LINE) {
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); stroke(g, line, c);
}

/**
 * Track runs: dark bands along both sides, clipped to the hull outline so they
 * never change its shape. The cross-lines slide backwards as each track rolls.
 */
function tracks(g, t, outline, { x0, x1, w, half }) {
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

/** Hull body: fill, optional paint pattern, tracks, outline. */
function hull(g, t, outline, fill, opts) {
  path(g, outline); g.fillStyle = fill; g.fill();
  if (opts.paint && !(t.hitFlash > 0)) { path(g, outline); opts.paint(); }
  if (opts.tracks) { tracks(g, t, outline, opts.tracks); }
  path(g, outline); stroke(g, 1.6);
}

/** Paint patches clipped to the path already set. */
function camo(g, patches) {
  g.save(); g.clip();
  for (const [c, x, y, rx, ry, rot] of patches) { g.fillStyle = c; ellipse(g, x, y, rx, ry, rot || 0); g.fill(); }
  g.restore();
}

function splinter(g, patches) {
  g.save(); g.clip();
  for (const [c, pts] of patches) { g.fillStyle = c; path(g, pts); g.fill(); }
  g.restore();
}

/** Gun tube from `from` to `to` (metres along the bore), diameter `d`. */
function tube(g, from, to, d, fill, line = 1.2) {
  rect(g, from, -d / 2, to - from, d); fillStroke(g, fill, line);
}

/** Muzzle brake; `baffles` 2 marks the German double-baffle. */
function brake(g, at, len, w, fill, baffles = 1) {
  rect(g, at, -w / 2, len, w); fillStroke(g, fill, 1.2);
  if (baffles > 1) { g.fillStyle = INK; g.fillRect(at + len / 2 - 0.05, -w / 2, 0.1, w); }
}

function hatch(g, x, y, r, fill) { ellipse(g, x, y, r, r); fillStroke(g, fill, 1.1); }

function grille(g, x, y, w, h) {
  g.fillStyle = 'rgba(38,42,29,0.35)';
  for (let i = 0; i < h - 0.05; i += 0.34) { g.fillRect(x, y + i, w, 0.15); }
}

/** Balkenkreuz: black cross, white edging. */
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

/** Soviet red star, edged so it reads on green. */
function redStar(g, x, y, r) { star(g, x, y, r * 1.28, '#f4f1e6'); star(g, x, y, r, '#c8322d'); }

/** Swedish Air Force: three gold crowns, two over one, on blue ringed with yellow. "Up" is forward. */
function sweden(g, x, y, r) {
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

/** Norwegian Air Force: the flag as an arrow, pointing forward, in a blue ring. */
function norway(g, x, y, r) {
  const at = (pts, c) => { path(g, pts.map(([u, v]) => [x + u * r, y + v * r])); g.fillStyle = c; g.fill(); };
  ellipse(g, x, y, r, r); g.fillStyle = '#1c2f63'; g.fill();
  ellipse(g, x, y, r * 0.75, r * 0.75); g.fillStyle = '#f4f1e6'; g.fill();
  for (const k of [-1, 1]) { at([[-0.37, 0.64 * k], [-0.37, 0.22 * k], [0.34, 0.22 * k]], '#c8322d'); }
  at([[-0.37, -0.12], [0.55, -0.12], [0.73, 0], [0.55, 0.12], [-0.37, 0.12]], '#1c2f63');
}

/** Union Jack, `w` across the turret by half that along it; its top edge faces forward. */
function unionJack(g, x, y, w) {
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
function turret(g, t, px, draw) {
  g.save();
  g.translate(px, 0);
  g.rotate((t.turret ?? t.angle) - t.angle);
  draw(-(t.recoil || 0) * 0.7);
  g.restore();
}

const lit = (t, c) => (t.hitFlash > 0 ? '#efe9d6' : c);

/* ------------------------------------------------------------ vehicles */

const MODELS = {
  /**
   * IS-7 (Object 260). Hull 7.38 x 3.40 m. Pike nose between two fender bins;
   * low flattened dome turret just ahead of mid-hull; 130 mm S-70 with the
   * multi-slot "pepperpot" brake, 7.7 m out from the hull centre.
   */
  is7: {
    L: 7.38, W: 3.4,
    T: { px: 0.45, f: 2.3, b: 1.88, hw: 1.45 },
    draw(g, t) {
      const base = lit(t, '#55623a'), top = lit(t, '#617043');
      hull(g, t, sym([[3.69, 1.7], [-3.5, 1.7], [-3.69, 1.45]]), base, { tracks: { x0: -3.6, x1: 3.3, w: 0.42, half: 1.7 } });
      path(g, sym([[3.6, 0.22], [1.6, 1.28], [-3.4, 1.28], [-3.6, 1.05]])); fillStroke(g, top, 1.2);   // pike + deck
      seg(g, 3.6, 0, 1.4, 0);                                   // pike ridge
      for (const s of [-1, 1]) {
        rect(g, 3.32, s > 0 ? 1.0 : -1.7, 0.37, 0.7); fillStroke(g, base, 1.1);   // front fender bins
        grille(g, -2.9, s > 0 ? 0.45 : -1.05, 1.3, 0.6);                             // engine deck
      }
      turret(g, t, 0.45, (rc) => {
        tube(g, 2.4 + rc, 6.65 + rc, 0.24, top);
        brake(g, 6.6 + rc, 0.67, 0.38, top);
        g.fillStyle = INK;
        for (let i = 0; i < 5; i++) { g.fillRect(6.68 + i * 0.12 + rc, -0.13, 0.06, 0.26); }
        smooth(g, sym([[2.37, 0.38], [1.94, 0.82], [1.52, 1.18], [1.0, 1.44], [0.25, 1.52], [-1.0, 1.44], [-1.69, 1.27], [-1.86, 0.9], [-1.9, 0.3]]));
        fillStroke(g, top);
        smooth(g, sym([[2.62 + rc, 0.18], [2.5 + rc, 0.42], [1.9, 0.46], [1.85, 0.2]])); fillStroke(g, top, 1.2);   // mantlet
        hatch(g, 0.35, -0.68, 0.36, base);
        hatch(g, 0.35, 0.56, 0.36, base);
        redStar(g, -0.85, 0, 0.42);
      });
    },
  },

  /**
   * HSTV-L. Hull 5.98 x 2.79 m, 8.53 m over the gun. A flat wedge: the whole front half is
   * one long glacis, square across the nose, with the driver and gunner lying side by side
   * under twin hatches at its top. The turret is two swept cheeks with an open slot between
   * them for the 75 mm ARES: breech housing, long box shroud with its row of lightening
   * holes, clamp, thin tube. Behind the slot the commander's periscope sight, the gunner's
   * sight box on the right roof and the big cupola with its ring of vision blocks on the left.
   */
  hstvl: {
    L: 5.98, W: 2.79,
    T: { px: -0.45, f: 1.1, b: 1.33, hw: 1.08 },
    draw(g, t) {
      // a small, busy machine: fine lines inside, so the shapes stay readable
      const base = lit(t, '#4f5a3a'), deck = lit(t, '#5b6643'), roof = lit(t, '#6f7a54'), dark = lit(t, '#434c31'), pale = lit(t, '#7f8a63');
      const glass = '#9cc0c4';
      hull(g, t, sym([[2.99, 1.22], [2.86, 1.33], [0.7, 1.395], [-2.8, 1.395], [-2.99, 1.27]]), base,
        { tracks: { x0: -2.95, x1: 2.95, w: 0.27, half: 1.395 } });
      // glacis: a plain sheet from the square nose up to the turret ring; then the flat deck
      path(g, sym([[2.93, 1.16], [0.75, 0.94], [-0.2, 1.13], [-2.92, 1.13]])); fillStroke(g, deck, 0.8);
      for (const k of [-1, 1]) {                                    // chines falling away to the skirts
        path(g, [[2.93, 1.16 * k], [0.75, 0.94 * k], [-0.2, 1.13 * k], [0.1, 1.3 * k], [2.8, 1.27 * k]]);
        fillStroke(g, base, 0.6);
        rect(g, 2.1, 0.88 * k - 0.09, 0.14, 0.18); fillStroke(g, pale, 0.6);   // headlight
      }
      seg(g, 2.74, -1.1, 2.74, 1.1, 0.7);                           // nose seam
      seg(g, 2.6, -0.42, 2.15, -0.42, 0.9, INK); seg(g, 2.15, -0.56, 2.15, -0.28, 0.9, INK);   // tow bar
      // crew hatches: a pair of half hexagons, each with its row of periscopes
      for (const k of [-1, 1]) {
        path(g, [[1.72, 0.2 * k], [1.72, 0.62 * k], [1.46, 0.86 * k], [0.7, 0.86 * k], [0.7, 0.08 * k], [1.6, 0.08 * k]]);
        fillStroke(g, base, 0.8);
        g.fillStyle = DARK;
        for (const y of [0.26, 0.44, 0.62]) { g.fillRect(1.46, y * k - 0.07, 0.12, 0.14); }
      }
      // rear deck: turbine exhaust louvres on the left, hatch seams, star
      for (const x of [-2.72, -2.12]) {
        rect(g, x, -1.03, 0.5, 0.52); fillStroke(g, dark, 0.7);
        g.fillStyle = INK;
        for (let i = 0; i < 4; i++) { g.fillRect(x + 0.06, -0.96 + i * 0.12, 0.38, 0.05); }
      }
      seg(g, -1.95, 0.2, -2.92, 0.2, 0.6);
      star(g, -2.36, 0.62, 0.4, 'rgba(239,233,214,0.9)');
      turret(g, t, -0.45, (rc) => {
        const half = [[1.16, 0.26], [0.5, 1.12], [-0.6, 1.1], [-1.16, 0.74], [-1.36, 0.5]];
        path(g, sym(half)); fillStroke(g, dark, 1.3);              // turret floor, seen in the slot
        for (const k of [-1, 1]) {                                  // the two cheeks
          path(g, [...half.map(([x, y]) => [x, y * k]), [-1.36, 0], [-0.55, 0], [-0.55, 0.26 * k]]);
          fillStroke(g, roof, 1);
          path(g, [[1.16, 0.26 * k], [0.5, 1.12 * k], [-0.6, 1.1 * k], [-1.16, 0.74 * k], [-0.62, 0.84 * k], [0.28, 0.8 * k]]);
          g.fillStyle = deck; g.fill(); stroke(g, 0.6, LINE);      // sloping outer faces
          for (const x of [-0.16, 0.04, 0.24]) { ellipse(g, x, 0.97 * k, 0.065, 0.065); g.fillStyle = INK; g.fill(); }   // smoke launchers
        }
        // the gun, front to back
        tube(g, 3.6 + rc, 5.75 + rc, 0.17, roof, 0.8);
        tube(g, 5.72 + rc, 5.99 + rc, 0.28, dark, 0.8);             // muzzle ring
        path(g, [[1.95 + rc, -0.23], [3.62 + rc, -0.14], [3.62 + rc, 0.14], [1.95 + rc, 0.23]]); fillStroke(g, roof, 0.9);   // shroud
        g.fillStyle = INK;
        for (let i = 0; i < 6; i++) { ellipse(g, 2.16 + i * 0.24 + rc, 0, 0.085 - i * 0.008, 0.085 - i * 0.008); g.fill(); }
        rect(g, 3.55 + rc, -0.24, 0.16, 0.48); fillStroke(g, dark, 0.8);           // clamp
        path(g, [[0.95 + rc, -0.2], [1.1 + rc, -0.29], [1.98 + rc, -0.25], [1.98 + rc, 0.25], [1.1 + rc, 0.29], [0.95 + rc, 0.2]]);
        fillStroke(g, pale, 0.9);                                    // recoil housing
        seg(g, 1.2 + rc, -0.1, 1.85 + rc, -0.1, 0.6); seg(g, 1.2 + rc, 0.1, 1.85 + rc, 0.1, 0.6);
        rect(g, -0.45 + rc * 0.5, -0.16, 1.45, 0.32); fillStroke(g, base, 0.8);    // breech, down in the slot
        for (const k of [-1, 1]) { rect(g, 0.66, k > 0 ? 0.2 : -0.42, 0.5, 0.22); fillStroke(g, pale, 0.8); }   // trunnion blocks
        // roof
        ellipse(g, -0.72, 0.08, 0.26, 0.26); fillStroke(g, dark, 0.8);             // commander's panoramic sight
        rect(g, -0.88, -0.12, 0.34, 0.4); fillStroke(g, pale, 0.8);
        g.fillStyle = glass; g.fillRect(-0.62, -0.07, 0.07, 0.3);
        rect(g, -0.86, 0.38, 0.38, 0.36); fillStroke(g, pale, 0.8);                // gunner's sight
        g.fillStyle = glass; g.fillRect(-0.56, 0.44, 0.07, 0.24);
        ellipse(g, -0.52, -0.6, 0.44, 0.44); fillStroke(g, base, 0.9);             // commander's cupola
        g.fillStyle = glass;
        for (let i = 0; i < 8; i++) {
          g.save(); g.translate(-0.52, -0.6); g.rotate((i * TAU) / 8 + TAU / 16); g.fillRect(0.31, -0.07, 0.07, 0.14); g.restore();
        }
        hatch(g, -0.52, -0.6, 0.24, roof);
        seg(g, -0.4, -0.42, 0.42, -0.42, 1.4, INK);                 // its machine gun
        ellipse(g, -1.16, 0.3, 0.07, 0.07); g.fillStyle = INK; g.fill();   // mast
      });
    },
  },

  /**
   * AMX 50 Surbaissé. Hull 7.35 x 3.21 m. Pointed upper hull between the
   * track runs; oscillating turret with the rounded collar front and a long,
   * tapering upper body; 120 mm with the thick sleeve at the root.
   */
  amx50: {
    L: 7.35, W: 3.21,
    T: { px: 0.36, f: 1.5, b: 2.38, hw: 1.4 },
    draw(g, t) {
      const base = lit(t, '#68693f'), top = lit(t, '#74754a');
      hull(g, t, sym([[3.675, 1.6], [-3.675, 1.6]]), base, { tracks: { x0: -3.6, x1: 3.6, w: 0.42, half: 1.6 } });
      path(g, sym([[3.63, 0.88], [1.98, 0.88], [0.87, 1.18], [-3.6, 1.18]])); fillStroke(g, top, 1.2);
      seg(g, -1.95, -1.18, -1.95, 1.18);
      grille(g, -3.5, -1.0, 1.3, 0.5); grille(g, -3.5, 0.5, 1.3, 0.5);
      turret(g, t, 0.36, (rc) => {
        tube(g, 2.25 + rc, 7.1 + rc, 0.2, top);
        rect(g, 7.08 + rc, -0.3, 0.14, 0.6); fillStroke(g, top, 1.1);   // T-shaped brake
        tube(g, 1.4 + rc, 2.3 + rc, 0.48, top);                          // sleeve
        smooth(g, sym([[1.55, 0.25], [1.36, 0.8], [1.02, 1.18], [0.68, 1.38], [0.34, 1.48], [0.08, 1.5], [-2.38, 1.0], [-2.38, 1.0]]));
        fillStroke(g, top);
        // collar: the curved lower turret front that tilts with the gun
        g.beginPath(); g.moveTo(0.34, -1.48); g.quadraticCurveTo(1.6, -1.0, 1.55, 0); g.quadraticCurveTo(1.6, 1.0, 0.34, 1.48);
        stroke(g, 1, LINE);
        hatch(g, -0.25, -0.62, 0.36, base);
        hatch(g, -0.25, 0.62, 0.36, base);
        roundel(g, -1.6, 0, 0.32);
      });
    },
  },

  /**
   * Strv 103 "S-tank". Hull 7.04 x 3.63 m with chamfered corners, the gun fixed
   * in the hull on the centreline, two stowage bins standing off the rear and
   * the commander's cupola right of centre. No turret.
   */
  strv103: {
    L: 7.04, W: 3.63, back: 4.23,       // the rear bins stand 0.7 m off the hull
    draw(g, t) {
      const base = lit(t, '#5d6c45'), dark = lit(t, '#55633f');
      const out = sym([[3.5, 1.58], [2.88, 1.84], [-3.02, 1.84], [-3.43, 1.28], [-3.43, 0]]);
      const pat = () => splinter(g, [
        ['#6f5b3d', [[-3.5, -1.9], [-1.5, -1.9], [-2.4, 0.2], [-3.5, 0.6]]],
        ['#3e4a30', [[-0.4, -1.9], [1.0, -1.9], [1.7, -0.7], [0, 0.5], [-1.0, -0.2]]],
        ['#6f5b3d', [[0.5, 0.7], [2.7, 0], [3.6, 0.7], [2.0, 1.6], [0.7, 1.9]]],
        ['#3e4a30', [[-3.2, 1.2], [-1.2, 0.7], [-1.7, 1.9], [-3.5, 1.9]]],
      ]);
      for (const s of [-1, 1]) {                                  // rear stowage bins
        path(g, [[-3.43, 0.17 * s], [-3.43, 1.27 * s], [-4.05, 1.27 * s], [-4.23, 1.05 * s], [-4.23, 0.17 * s]]);
        fillStroke(g, dark, 1.2);
      }
      hull(g, t, out, base, { paint: pat, tracks: { x0: -3.0, x1: 2.9, w: 0.34, half: 1.84 } });
      seg(g, 2.0, -1.5, 2.0, 1.5);                                // glacis break
      grille(g, -3.2, -1.25, 1.2, 0.85); grille(g, -3.2, 0.4, 1.2, 0.85);
      const rc = -(t.recoil || 0) * 0.6;
      tube(g, 1.9 + rc, 3.75 + rc, 0.26, dark);                  // cradle / jacket
      tube(g, 3.7 + rc, 5.05 + rc, 0.17, dark);
      tube(g, 5.0 + rc, 5.35 + rc, 0.3, dark);                    // muzzle
      hatch(g, -0.8, 0.56, 0.45, dark);                           // commander's cupola
      hatch(g, -0.8, 0.56, 0.2, base);
      hatch(g, -0.55, -0.75, 0.3, dark);                          // driver / radio operator
      sweden(g, 0.95, -0.82, 0.52);
    },
  },

  /**
   * K9 Vidar (K9 Thunder). Hull 7.44 x 3.40 m; engine and driver up front, the
   * big box turret over the rear half with stowage baskets standing off the
   * back; 155 mm L/52 reaching ~7.6 m from the hull centre.
   */
  k9: {
    L: 7.44, W: 3.4,
    T: { px: -1.4, f: 1.8, b: 2.4, hw: 1.4 },
    draw(g, t) {
      const base = lit(t, '#4f5d40'), top = lit(t, '#5b6a4a');
      const pat = () => camo(g, [['#2c3325', 2.0, -1.1, 0.9, 0.5, 0.4], ['#2c3325', 0.8, 1.2, 0.8, 0.45, -0.3], ['#6a5a3c', 2.9, 0.6, 0.6, 0.35, 0.8]]);
      hull(g, t, sym([[3.72, 1.45], [3.5, 1.7], [-3.72, 1.7]]), base, { paint: pat, tracks: { x0: -3.72, x1: 3.55, w: 0.4, half: 1.7 } });
      seg(g, 2.65, -1.3, 2.65, 1.3);                              // glacis break
      hatch(g, 2.3, -0.85, 0.3, top);                             // driver
      grille(g, 1.0, 0.25, 1.3, 0.9);                             // engine deck, front right
      turret(g, t, -1.4, (rc) => {
        tube(g, 1.6 + rc, 8.55 + rc, 0.22, top);
        tube(g, 4.4 + rc, 5.2 + rc, 0.32, top, 1);                // fume extractor
        brake(g, 8.25 + rc, 0.85, 0.44, top, 2);
        for (const s of [-1, 1]) {                                // rear baskets
          rect(g, -2.75, s > 0 ? 0.55 : -1.35, 0.4, 0.8); g.fillStyle = 'rgba(38,42,29,0.25)'; g.fill(); stroke(g, 1);
        }
        path(g, sym([[1.86, 0.55], [1.45, 1.38], [-2.4, 1.4], [-2.4, 0]])); fillStroke(g, top);
        rect(g, 1.5 + rc, -0.42, 0.5, 0.84); fillStroke(g, top, 1.1);   // mantlet
        hatch(g, -0.7, 0.75, 0.34, base);
        hatch(g, -0.7, -0.75, 0.3, base);
        seg(g, -1.9, -1.2, -1.9, 1.2);
        norway(g, 0.45, 0, 0.58);
      });
    },
  },

  /* ---------------------------------------------------------- enemies (German) */


  /**
   * FV4005 Stage II. Centurion hull, 7.82 x 3.39 m, stowage bins along the
   * track guards. The big slab-sided box turret sits behind the middle with
   * its ammunition bustle; the 183 mm L4 reaches ~7.8 m ahead of the hull centre.
   */
  fv4005: {
    L: 7.82, W: 3.39,
    T: { px: -0.3, f: 2.1, b: 1.91, hw: 1.23 },
    draw(g, t) {
      const base = lit(t, '#4f5b3c'), top = lit(t, '#5a6745'), dark = lit(t, '#46512f');
      const out = sym([[3.91, 1.3], [3.78, 1.58], [3.6, 1.695], [-3.85, 1.695], [-3.91, 1.55], [-3.91, 0]]);
      hull(g, t, out, base, { tracks: { x0: -3.85, x1: 3.6, w: 0.36, half: 1.695 } });
      for (const sd of [-1, 1]) {                                  // track-guard bins
        for (const [x0, x1] of [[0.4, 1.8], [-1.6, -0.2]]) { rect(g, x0, sd > 0 ? 1.33 : -1.69, x1 - x0, 0.36); fillStroke(g, dark, 1); }
      }
      seg(g, 2.6, -1.2, 2.6, 1.2);                                // glacis top
      hatch(g, 3.0, 0.62, 0.3, base);                             // driver
      grille(g, -3.75, -1.1, 0.9, 0.8); grille(g, -3.75, 0.3, 0.9, 0.8);
      turret(g, t, -0.3, (rc) => {
        tube(g, 2.2 + rc, 3.57 + rc, 0.47, top);                  // cradle / sleeve
        tube(g, 3.5 + rc, 8.1 + rc, 0.35, top);
        tube(g, 4.74 + rc, 5.44 + rc, 0.52, top, 1);              // bore evacuator
        path(g, sym([[2.29, 0.58], [1.82, 1.23], [-1.91, 1.23], [-1.91, 0]])); fillStroke(g, top);
        path(g, sym([[2.1, 0.5], [1.7, 1.05], [-1.75, 1.05], [-1.75, 0]])); stroke(g, 1, LINE);   // roof
        rect(g, 2.1, -0.4, 0.25 + rc * 0.3, 0.8); fillStroke(g, top, 1.2);   // mantlet
        rect(g, 0.6, 0.3, 0.7, 0.6); fillStroke(g, base, 1);      // roof hatches
        rect(g, 0.6, -0.9, 0.7, 0.6); fillStroke(g, base, 1);
        rect(g, -1.4, -0.35, 0.7, 0.7); fillStroke(g, base, 1);   // stowage hatch
        unionJack(g, 0, 0, 1.96);
      });
    },
  },

  /**
   * Panther Ausf. G. Hull 6.87 x 3.42 m over the skirts. Turret wide at the
   * flat front plate, flaring slightly then chamfered to the rear; rounded
   * mantlet; 7.5 cm KwK 42 L/70 with the double-baffle brake.
   */
  panther: {
    L: 6.87, W: 3.42,
    T: { px: -0.24, f: 1.4, b: 1.21, hw: 1.08 },
    draw(g, t) {
      const base = lit(t, '#b9a46c'), top = lit(t, '#c2ae77');
      const pat = () => camo(g, [['#5f6a3c', -1.8, -1.0, 1.5, 0.45, 0.5], ['#7a4b2c', 0.8, 1.0, 1.5, 0.4, -0.4], ['#5f6a3c', 2.3, -0.3, 1.0, 0.38, 1.1]]);
      hull(g, t, sym([[3.435, 1.5], [3.3, 1.71], [-3.25, 1.71], [-3.435, 1.45]]), base, { paint: pat, tracks: { x0: -3.4, x1: 3.3, w: 0.3, half: 1.71 } });
      seg(g, 1.98, -1.28, 1.98, 1.28);                           // glacis top
      seg(g, -1.3, -1.28, -1.3, 1.28);                           // engine deck
      grille(g, -3.1, -1.1, 1.0, 0.6); grille(g, -3.1, 0.5, 1.0, 0.6);
      hatch(g, 2.4, -0.75, 0.3, base); hatch(g, 2.4, 0.75, 0.3, base);
      balkenkreuz(g, -2.6, 1.3, 0.32);
      turret(g, t, -0.24, (rc) => {
        tube(g, 1.4 + rc, 5.03 + rc, 0.18, top);
        brake(g, 5.03 + rc, 0.5, 0.34, top, 2);
        path(g, sym([[1.08, 1.0], [1.0, 1.04], [-0.7, 1.12], [-1.21, 0.68], [-1.21, 0]])); fillStroke(g, top);
        path(g, sym([[0.92, 0.62], [-0.8, 0.7], [-1.08, 0.52], [-1.08, 0]])); stroke(g, 1, LINE);   // roof
        smooth(g, [[1.08, -0.72], [1.4 + rc, -0.72], [1.5 + rc, 0], [1.4 + rc, 0.72], [1.08, 0.72], [1.08, 0.72], [1.08, -0.72], [1.08, -0.72]]);
        fillStroke(g, top, 1.2);                                  // curved mantlet
        hatch(g, -0.05, -0.38, 0.4, base);                       // commander's cupola
        hatch(g, 0.35, 0.55, 0.22, base);
      });
    },
  },

  /**
   * Tiger II (Henschel turret). Hull 7.26 x 3.75 m. Long slab-sided turret with
   * a narrow front plate and the "Saukopf" mantlet; 8.8 cm KwK 43 L/71 with
   * the double-baffle brake.
   */
  tiger2: {
    L: 7.26, W: 3.75,
    T: { px: -0.13, f: 1.6, b: 2.3, hw: 1.15 },
    draw(g, t) {
      const base = lit(t, '#b5a06a'), top = lit(t, '#bfab75');
      const pat = () => camo(g, [['#55613a', -2.2, 0.8, 1.4, 0.5, -0.3], ['#76482b', 1.0, -1.0, 1.5, 0.45, 0.3], ['#55613a', 2.6, 0.8, 0.9, 0.38, 0.8]]);
      hull(g, t, sym([[3.63, 1.875], [-3.5, 1.875], [-3.63, 1.7]]), base, { paint: pat, tracks: { x0: -3.6, x1: 3.0, w: 0.42, half: 1.875 } });
      path(g, sym([[2.45, 1.35], [-3.42, 1.35]])); stroke(g, 1, LINE);   // upper hull deck
      seg(g, -1.55, -1.35, -1.55, 1.35);
      grille(g, -3.3, -1.2, 1.4, 0.7); grille(g, -3.3, 0.5, 1.4, 0.7);
      hatch(g, 2.9, -0.8, 0.3, base); hatch(g, 2.9, 0.8, 0.3, base);
      turret(g, t, -0.13, (rc) => {
        tube(g, 2.3 + rc, 3.3 + rc, 0.26, top);
        tube(g, 3.25 + rc, 6.2 + rc, 0.2, top);
        brake(g, 6.18 + rc, 0.45, 0.34, top, 2);
        path(g, sym([[1.6, 0.77], [1.4, 0.96], [1.04, 1.14], [0.52, 1.23], [-0.21, 1.25], [-1.03, 1.14], [-1.85, 0.96], [-2.21, 0.82], [-2.32, 0.63], [-2.32, 0]]));
        fillStroke(g, top);
        path(g, sym([[1.45, 0.62], [-2.05, 0.72], [-2.05, 0]])); stroke(g, 1, LINE);   // roof
        path(g, [[1.6, -0.4], [2.42 + rc, -0.2], [2.42 + rc, 0.2], [1.6, 0.4]]); fillStroke(g, top, 1.2);   // Saukopf mantlet
        hatch(g, -0.1, -0.53, 0.42, base);                       // commander's cupola
        rect(g, 0.6, 0.45, 0.5, 0.42); fillStroke(g, base, 1);   // loader's hatch
        balkenkreuz(g, -1.4, 1.0, 0.3);
      });
    },
  },

  /**
   * Leopard 1A1. Hull 7.09 x 3.37 m over the rubber skirts. Cast turret, broad
   * and rounded, flat-backed; 105 mm L7 with thermal sleeve and fume extractor.
   */
  leopard1: {
    L: 7.09, W: 3.37,
    T: { px: 0, f: 1.6, b: 1.9, hw: 1.42 },
    draw(g, t) {
      const base = lit(t, '#4b5a37'), top = lit(t, '#56653f');
      const pat = () => camo(g, [['#5c4733', -2.0, -0.9, 1.1, 0.6, 0.4], ['#24251f', 0.3, 1.0, 1.1, 0.5, -0.5], ['#5c4733', 2.3, 0.2, 0.7, 0.5, 1]]);
      hull(g, t, sym([[3.545, 1.5], [3.4, 1.685], [-3.42, 1.685], [-3.545, 1.55]]), base, { paint: pat, tracks: { x0: -3.5, x1: 3.35, w: 0.36, half: 1.685 } });
      seg(g, 2.46, -1.3, 2.46, 1.3);                             // glacis top
      seg(g, -1.9, -1.3, -1.9, 1.3);
      grille(g, -3.3, -0.85, 1.25, 1.7);
      const shell = sym([[1.56, 0.7], [1.29, 1.08], [0.95, 1.3], [0.41, 1.43], [-0.41, 1.49], [-1.36, 1.46], [-1.77, 1.33], [-1.9, 1.15], [-1.9, 1.15], [-1.92, 0]]);
      turret(g, t, 0, (rc) => {
        tube(g, 2.2 + rc, 6.0 + rc, 0.2, top);
        tube(g, 2.25 + rc, 4.6 + rc, 0.26, top, 1);               // thermal sleeve
        ellipse(g, 3.55 + rc, 0, 0.42, 0.18); fillStroke(g, top, 1);   // fume extractor
        smooth(g, shell); g.fillStyle = top; g.fill();
        if (!(t.hitFlash > 0)) {
          // kept off the middle so it doesn't read as a face
          smooth(g, shell); camo(g, [['#5c4733', -1.1, -1.1, 0.7, 0.45, 0.3], ['#24251f', 0.6, 1.2, 0.7, 0.35, -0.4]]);
        }
        smooth(g, shell); stroke(g, 1.6);
        rect(g, 1.45, -0.48, 0.85 + rc, 0.96); fillStroke(g, top, 1.2);   // mantlet
        hatch(g, -0.25, 0.55, 0.38, base);                       // commander
        hatch(g, -0.25, -0.58, 0.34, base);                      // loader
        balkenkreuz(g, -1.3, 0.0, 0.3);
      });
    },
  },
  /**
   * Tiger I Ausf. E. Hull 6.32 x 3.56 m, slab-sided with the superstructure
   * over the tracks. Horseshoe turret with a flat front plate, the wide
   * mantlet and a stowage bin on the back; 8.8 cm KwK 36 L/56.
   */
  tiger1: {
    L: 6.32, W: 3.58,
    T: { px: 0, f: 1.4, b: 1.33, hw: 1.3 },
    draw(g, t) {
      const base = lit(t, '#b3a26e'), top = lit(t, '#bcab78');
      const pat = () => camo(g, [['#5a6640', -2.0, -1.0, 1.1, 0.4, 0.3], ['#5a6640', 1.4, 1.0, 1.2, 0.35, -0.4], ['#7a4b2c', -0.4, 1.2, 0.8, 0.3, 0.2]]);
      hull(g, t, sym([[3.16, 1.6], [3.1, 1.79], [-3.16, 1.79], [-3.16, 0]]), base, { paint: pat, tracks: { x0: -3.1, x1: 3.1, w: 0.36, half: 1.79 } });
      seg(g, 2.17, -1.6, 2.17, 1.6);                              // glacis top
      seg(g, -1.08, -1.6, -1.08, 1.6);                            // engine deck
      for (const [x, y] of [[-1.15, -1.5], [-1.15, 0.65], [-2.35, -1.5], [-2.35, 0.65]]) {
        g.fillStyle = 'rgba(38,42,29,0.42)'; g.fillRect(x - 0.85, y, 0.85, 0.85);
      }
      hatch(g, 2.6, -0.95, 0.33, base); hatch(g, 2.6, 0.95, 0.33, base);
      balkenkreuz(g, -2.75, 1.45, 0.28);
      turret(g, t, 0, (rc) => {
        tube(g, 1.4 + rc, 2.3 + rc, 0.3, top);
        tube(g, 2.25 + rc, 4.9 + rc, 0.18, top);
        brake(g, 4.9 + rc, 0.39, 0.32, top, 2);
        rect(g, -1.65, -0.55, 0.5, 1.1); fillStroke(g, base, 1.2);         // Gepäckkasten
        const shell = sym([[1.26, 1.0], [1.26, 1.0], [1.0, 1.15], [0.65, 1.26], [0, 1.37], [-0.65, 1.3], [-1.06, 1.08], [-1.29, 0.62], [-1.33, 0]]);
        smooth(g, shell); fillStroke(g, top);
        rect(g, 1.22, -1.0, 0.2 + rc * 0.3, 2.0); fillStroke(g, top, 1.2);  // mantlet
        hatch(g, -0.45, -0.55, 0.38, base);                       // commander's cupola
        hatch(g, 0.2, 0.62, 0.26, base);
        balkenkreuz(g, -0.7, 0.75, 0.24);
      });
    },
  },

  /**
   * Panzer IV Ausf. G. Hull 5.92 x 2.88 m; Schürzen plates hang off the
   * sides (3.33 m) and wrap the faceted turret; 7.5 cm KwK 40 L/43.
   */
  pz4: {
    L: 5.94, W: 3.33,
    T: { px: -0.38, f: 1.2, b: 1.12, hw: 1.1 },
    draw(g, t) {
      const base = lit(t, '#a99c6b'), top = lit(t, '#b2a574'), skirt = lit(t, '#9e9162');
      const pat = () => camo(g, [['#5c6740', -1.6, 0.9, 1.3, 0.3, -0.5], ['#5c6740', 1.3, -0.9, 1.2, 0.3, 0.5]]);
      hull(g, t, sym([[2.97, 1.3], [2.9, 1.44], [-2.96, 1.44], [-2.96, 0]]), base, { paint: pat, tracks: { x0: -2.9, x1: 2.9, w: 0.3, half: 1.44 } });
      for (const sd of [-1, 1]) { rect(g, -2.72, sd > 0 ? 1.44 : -1.66, 4.54, 0.22); fillStroke(g, skirt, 1.1); }   // Schürzen
      seg(g, 1.75, -1.1, 1.75, 1.1);                              // front plate / deck
      seg(g, -1.5, -1.1, -1.5, 1.1);
      grille(g, -2.75, -1.05, 1.0, 0.7); grille(g, -2.75, 0.4, 1.0, 0.7);
      hatch(g, 2.15, -0.7, 0.28, base); hatch(g, 2.15, 0.7, 0.28, base);
      turret(g, t, -0.38, (rc) => {
        tube(g, 1.75 + rc, 3.75 + rc, 0.15, top);
        ellipse(g, 3.85 + rc, 0, 0.16, 0.16); fillStroke(g, top, 1.1);        // ball brake
        // turret Schürzen: an open hexagon round the turret, with the bin behind
        rect(g, -1.72, -0.55, 0.6, 1.1); fillStroke(g, skirt, 1.1);
        path(g, sym([[1.21, 0.71], [0.54, 1.3], [-0.45, 1.3], [-0.87, 0.92], [-0.87, 0]])); fillStroke(g, skirt, 1.2);
        path(g, sym([[1.05, 0.48], [0.62, 0.92], [-0.8, 0.92], [-1.12, 0.55], [-1.12, 0]])); fillStroke(g, top, 1.4);   // turret
        rect(g, 1.17, -0.4, 0.55 + rc * 0.4, 0.8); fillStroke(g, top, 1.2);    // mantlet
        hatch(g, -0.72, 0, 0.32, base);                           // cupola at the back
        hatch(g, 0.25, -0.58, 0.2, base); hatch(g, 0.25, 0.58, 0.2, base);
      });
      balkenkreuz(g, -2.4, -1.15, 0.24);
    },
  },

  /**
   * Jagdpanther (late). Panther hull, 6.87 x 3.42 m, with a fixed casemate:
   * the 8.8 cm Pak 43 L/71 in a Saukopf mantlet, aimed by turning the hull.
   * Striped ambush camouflage.
   */
  jagdpanther: {
    L: 6.87, W: 3.42,
    T: { px: 1, f: 2, b: 2, hw: 1.45 },
    draw(g, t) {
      const base = lit(t, '#b8a36b'), top = lit(t, '#c1ad76');
      const stripes = () => {
        g.save(); g.clip();
        for (let x = -5; x < 5; x += 0.95) {
          g.fillStyle = (Math.round(x / 0.95) & 1) ? '#5d6a3d' : '#7a4c2c';
          path(g, [[x, -2], [x + 0.42, -2], [x + 1.6, 2], [x + 1.18, 2]]); g.fill();
        }
        g.restore();
      };
      const out = sym([[3.44, 1.6], [3.38, 1.71], [-3.08, 1.71], [-3.44, 1.1], [-3.44, 0]]);
      hull(g, t, out, base, { paint: stripes, tracks: { x0: -3.3, x1: 3.3, w: 0.3, half: 1.71 } });
      for (const y of [-0.28, 0.28]) { rect(g, -3.7, y - 0.08, 0.3, 0.16); fillStroke(g, '#3a3a33', 1); }   // exhausts
      grille(g, -3.1, -1.1, 0.9, 0.6); grille(g, -3.1, 0.5, 0.9, 0.6);
      const rc = -(t.recoil || 0) * 0.6;
      tube(g, 3.2 + rc, 6.0 + rc, 0.19, top);
      brake(g, 6.0 + rc, 0.42, 0.33, top, 2);
      const cm = sym([[3.0, 1.2], [2.85, 1.48], [-1.0, 1.48], [-1.0, 0]]);
      path(g, cm); g.fillStyle = top; g.fill();
      if (!(t.hitFlash > 0)) { path(g, cm); stripes(); }
      path(g, cm); stroke(g, 1.6);
      path(g, sym([[2.7, 1.0], [-0.8, 1.22], [-0.8, 0]])); stroke(g, 1, LINE);   // casemate roof
      path(g, [[2.9, -0.32], [3.45 + rc, -0.18], [3.45 + rc, 0.18], [2.9, 0.32]]); fillStroke(g, top, 1.2);   // Saukopf
      hatch(g, 0.1, -0.85, 0.3, base);                             // commander's periscope hatch
      hatch(g, -0.45, 0.75, 0.33, base);
      balkenkreuz(g, -0.2, 1.25, 0.26);
    },
  },

  /**
   * Leopard 2A4. Hull 7.72 x 3.70 m. The flat-faced welded turret, wide and
   * long with baskets on the bustle; 120 mm Rh L/44 with thermal sleeve.
   */
  leopard2: {
    L: 7.72, W: 3.7,
    T: { px: -0.1, f: 2.1, b: 2.33, hw: 1.65 },
    draw(g, t) {
      const base = lit(t, '#4c5a39'), top = lit(t, '#56653f');
      const pat = () => camo(g, [['#5c4733', -2.3, 1.0, 1.3, 0.55, -0.3], ['#232420', 0.4, -1.1, 1.2, 0.5, 0.4], ['#5c4733', 2.6, -0.4, 0.8, 0.5, 0.9]]);
      const out = sym([[3.6, 1.35], [3.65, 1.45], [3.86, 1.5], [3.86, 1.85], [-3.8, 1.85], [-3.86, 1.72], [-3.86, 0]]);
      hull(g, t, out, base, { paint: pat, tracks: { x0: -3.8, x1: 3.8, w: 0.4, half: 1.85 } });
      seg(g, 2.95, -1.4, 2.95, 1.4);                              // glacis top
      for (const y of [-0.72, 0.72]) {                              // rear fan grilles
        ellipse(g, -2.75, y, 0.58, 0.58); g.fillStyle = 'rgba(38,42,29,0.3)'; g.fill(); stroke(g, 1, LINE);
      }
      turret(g, t, -0.1, (rc) => {
        tube(g, 2.3 + rc, 6.05 + rc, 0.17, top);
        tube(g, 2.4 + rc, 4.2 + rc, 0.26, top, 1);               // thermal sleeve
        ellipse(g, 3.45 + rc, 0, 0.32, 0.17); fillStroke(g, top, 1);
        rect(g, -2.55, -1.35, 0.3, 2.7); fillStroke(g, base, 1.1);         // bustle baskets
        const shell = sym([[2.15, 0.8], [1.35, 1.68], [-2.25, 1.62], [-2.33, 1.45], [-2.33, 0]]);
        path(g, shell); g.fillStyle = top; g.fill();
        if (!(t.hitFlash > 0)) { path(g, shell); camo(g, [['#5c4733', -1.3, -1.2, 0.8, 0.45, 0.3], ['#232420', -1.4, 1.2, 0.6, 0.3, -0.3]]); }
        path(g, shell); stroke(g, 1.6);
        rect(g, 2.0, -0.26, 0.35 + rc * 0.4, 0.52); fillStroke(g, top, 1.2);  // mantlet
        hatch(g, -0.4, 0.75, 0.4, base);                          // commander + PERI
        rect(g, 0.6, 0.75, 0.3, 0.42); fillStroke(g, base, 1);
        hatch(g, -0.4, -0.8, 0.36, base);                         // loader
        balkenkreuz(g, -1.5, 0, 0.3);
      });
    },
  },

  /* ---------------------------------------------------------- enemies (Soviet) */

  /**
   * IS-4 (Object 701). Hull 6.60 x 3.26 m. Angled nose plates between the front
   * mudguards; long flattened turret, narrow at the mantlet and widest over the
   * cupolas; two round fan grilles behind it; 122 mm D-25T, 6.5 m out.
   */
  is4: {
    L: 6.6, W: 3.26,
    T: { px: 0.37, f: 2.05, b: 1.3, hw: 1.22 },
    draw(g, t) {
      const base = lit(t, '#4d5a38'), top = lit(t, '#596742'), dark = lit(t, '#45512f');
      const out = sym([[3.3, 1.63], [-3.3, 1.63]]);
      hull(g, t, out, base, { tracks: { x0: -3.3, x1: 3.3, w: 0.45, half: 1.63 } });
      path(g, sym([[3.12, 0.72], [2.64, 0.8], [1.72, 1.4], [-2.2, 1.4], [-2.2, 0.75], [-3.15, 0.75]])); fillStroke(g, top, 1.2);
      seg(g, 3.12, 0, 2.3, 0);                                     // nose ridge
      for (const s of [-1, 1]) {
        rect(g, 2.64, s > 0 ? 0.72 : -1.63, 0.66, 0.91); fillStroke(g, base, 1.1);      // front mudguards
        rect(g, -3.3, s > 0 ? 0.85 : -1.63, 1.05, 0.78); fillStroke(g, dark, 1.1);     // rear bins
        seg(g, -2.78, s * 0.85, -2.78, s * 1.63);
        ellipse(g, -1.07, s * 0.82, 0.34, 0.34); g.fillStyle = 'rgba(38,42,29,0.32)'; g.fill(); stroke(g, 1, LINE);
        hatch(g, -1.07, s * 0.82, 0.12, base);
        grille(g, -2.05, s > 0 ? 0.5 : -1.2, 0.5, 0.7);
      }
      turret(g, t, 0.37, (rc) => {
        tube(g, 2.2 + rc, 5.65 + rc, 0.2, top);
        tube(g, 2.2 + rc, 3.9 + rc, 0.25, top, 1);
        path(g, sym([[6.17 + rc, 0.13], [5.95 + rc, 0.19], [5.6 + rc, 0.13]])); fillStroke(g, top, 1.2);   // muzzle brake
        smooth(g, sym([[2.05, 0.5], [2.0, 0.86], [1.15, 1.15], [0.1, 1.26], [-0.75, 1.2], [-1.22, 0.85], [-1.32, 0.3]]));
        fillStroke(g, top);
        path(g, sym([[1.55, 0.36], [0.35, 0.36]])); stroke(g, 1, LINE);        // roof plate over the breech
        rect(g, 1.55, -0.52, 0.72 + rc * 0.3, 1.04); fillStroke(g, top, 1.2);   // mantlet
        ellipse(g, -0.17, 0, 0.36, 0.78); fillStroke(g, base, 1.1);              // the shared cupola ring
        hatch(g, -0.17, -0.42, 0.27, top); hatch(g, -0.17, 0.42, 0.27, top);
        star(g, 0.75, 0.75, 0.26, '#c8322d');
      });
    },
  },

  /**
   * ISU-152 with the BL-10 (Object 247). Hull 6.77 x 3.07 m; six-sided casemate
   * over the front half, two roof hatches, fuel drums along the back; the gun
   * sits right of centre and reaches 8.3 m ahead of the hull centre.
   */
  isu152: {
    L: 6.77, W: 3.07,
    T: { px: 1.1, f: 1.4, b: 1.5, hw: 1.3 },
    draw(g, t) {
      const base = lit(t, '#525f3a'), top = lit(t, '#5e6c45'), dark = lit(t, '#4a5633');
      const gy = 0.28;                                              // gun line, right of centre
      const rc = -(t.recoil || 0) * 0.6;
      hull(g, t, sym([[3.385, 1.535], [-3.385, 1.535]]), base, { tracks: { x0: -3.385, x1: 3.385, w: 0.45, half: 1.535 } });
      path(g, sym([[3.22, 0.83], [2.55, 0.95], [-2.9, 0.95], [-3.3, 0.8]])); fillStroke(g, top, 1.1);
      for (const s of [-1, 1]) {
        rect(g, 2.54, s > 0 ? 0.83 : -1.535, 0.845, 0.705); fillStroke(g, base, 1.1);   // mudguards
        for (const x of [-1.45, -2.55]) { rect(g, x, s > 0 ? 1.2 : -1.535, 1.0, 0.335); fillStroke(g, dark, 1.1); }   // fuel drums
      }
      grille(g, -2.45, -0.75, 0.7, 1.5);                         // engine deck
      hatch(g, -1.13, 0, 0.3, base);
      hatch(g, -3.02, 0.36, 0.24, base); hatch(g, -3.02, -0.36, 0.24, base);
      g.save(); g.translate(0, gy);
      tube(g, 2.9 + rc, 7.5 + rc, 0.24, top);
      tube(g, 2.9 + rc, 4.9 + rc, 0.32, top, 1);                 // sleeve at the root
      brake(g, 7.45 + rc, 0.83, 0.4, top, 2);
      g.restore();
      path(g, sym([[2.55, 1.08], [1.42, 1.5], [-0.4, 1.29], [-0.4, 0]])); fillStroke(g, top);       // casemate
      path(g, sym([[1.95, 0.98], [1.42, 1.18], [-0.37, 0.98], [-0.37, 0]])); stroke(g, 1, LINE);   // its roof
      seg(g, 0.6, -1.08, 0.6, 1.08);
      g.save(); g.translate(0, gy);
      smooth(g, sym([[3.2 + rc, 0.16], [2.95 + rc, 0.42], [2.3, 0.46], [1.88, 0.44], [1.88, 0.2]])); fillStroke(g, top, 1.2);   // mantlet
      g.restore();
      hatch(g, 1.22, 0.76, 0.33, base); hatch(g, 1.4, -0.5, 0.33, base);
      hatch(g, 1.13, 0.16, 0.16, base);                            // fan dome
      rect(g, -0.4, -0.72, 0.55, 0.55); fillStroke(g, base, 1);  // rear hatch
      star(g, 0.15, 0.62, 0.28, '#c8322d');
    },
  },

  /**
   * Object 268. T-10 hull, 6.90 x 3.40 m, pike nose between wide mudguards. Low
   * rounded casemate well forward; 152 mm M-64 with bore evacuator and slotted
   * brake, 5.8 m ahead of the hull centre.
   */
  obj268: {
    L: 6.9, W: 3.4,
    T: { px: 0.8, f: 1.6, b: 1.7, hw: 1.42 },
    draw(g, t) {
      const base = lit(t, '#56633f'), top = lit(t, '#62704a'), dark = lit(t, '#4d5a37');
      const rc = -(t.recoil || 0) * 0.6;
      hull(g, t, sym([[3.45, 1.7], [-3.45, 1.7]]), base, { tracks: { x0: -3.45, x1: 3.45, w: 0.5, half: 1.7 } });
      path(g, sym([[3.35, 0.12], [3.05, 0.78], [1.75, 1.45], [-2.1, 1.45], [-2.9, 0.95], [-3.3, 0.95]])); fillStroke(g, top, 1.2);
      seg(g, 3.35, 0, 2.3, 0);                                     // pike ridge
      for (const s of [-1, 1]) {
        rect(g, 2.75, s > 0 ? 0.86 : -1.7, 0.7, 0.84); fillStroke(g, base, 1.1);       // mudguards
        grille(g, -1.7, s > 0 ? 0.5 : -1.3, 0.8, 0.8);
        rect(g, -3.62, s > 0 ? 0.2 : -0.68, 0.4, 0.48); fillStroke(g, dark, 1.1);      // rear fuel tanks
      }
      rect(g, -1.95, -0.36, 1.0, 0.72); fillStroke(g, base, 1);  // engine hatch
      seg(g, -2.3, -1.4, -2.3, 1.4);
      tube(g, 2.2 + rc, 5.25 + rc, 0.24, top);
      tube(g, 4.32 + rc, 4.92 + rc, 0.36, top, 1);               // bore evacuator
      brake(g, 5.2 + rc, 0.62, 0.36, top);
      g.fillStyle = INK;
      for (let i = 0; i < 4; i++) { g.fillRect(5.28 + i * 0.13 + rc, -0.18, 0.05, 0.36); }
      path(g, sym([[2.95 + rc, 0.16], [2.3, 0.4], [2.2, 0.4]])); fillStroke(g, top, 1.2);          // mantlet cone
      smooth(g, sym([[2.45, 0.3], [2.35, 0.62], [1.5, 1.45], [0.6, 1.52], [-0.5, 1.42], [-0.86, 0.95], [-0.9, 0.3]]));
      fillStroke(g, top);
      smooth(g, sym([[1.7, 0.45], [1.2, 1.02], [0.4, 1.18], [-0.35, 1.02], [-0.55, 0.4]])); stroke(g, 1, LINE);   // roof
      hatch(g, 0.12, 0.57, 0.36, base);                            // commander
      hatch(g, 0.0, -0.62, 0.38, base);                            // rangefinder cupola
      hatch(g, 0.8, -0.38, 0.24, base);
      star(g, 1.25, 0.45, 0.26, '#c8322d');
    },
  },
};

/** Draw a vehicle at t.x, t.y facing t.angle. */
export function drawModel(g, id, t) {
  const m = MODELS[id] || MODELS.is7;
  g.save();
  g.globalAlpha = 0.14;
  g.fillStyle = INK;
  g.beginPath(); g.ellipse(t.x + 3, t.y + 5, (m.L / 2) * S + 2, (m.W / 2) * S + 2, t.angle, 0, TAU); g.fill();
  g.restore();
  g.save();
  g.translate(t.x, t.y);
  g.rotate(t.angle);
  g.scale(S, S);
  g.lineJoin = 'round';
  m.draw(g, t);
  g.restore();
}

export const MODEL_IDS = Object.keys(MODELS);

/**
 * Hull footprint in px, for collision: how far the hull reaches forward (f)
 * and back (b) of its centre, and its half width (hw). Guns don't count.
 */
export function hullBox(id) {
  const m = MODELS[id];
  if (!m) { return null; }
  return { f: (m.L / 2) * S, b: (m.back ?? m.L / 2) * S, hw: (m.W / 2) * S };
}

/** The turret's footprint in px: `px` its pivot ahead of the hull centre, then as hullBox(). Null if it has none. */
export function turretBox(id) {
  const t = MODELS[id] && MODELS[id].T;
  return t ? { px: t.px * S, f: t.f * S, b: t.b * S, hw: t.hw * S } : null;
}
