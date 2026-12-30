import { TAU } from '../core/rng.js';
import {
  S, INK, DARK, LINE, GLASS, path, smooth, sym, stroke, fillStroke, rect, ellipse, seg, hull, camo, tube, brake,
  two, pane, slab, disc, dot, rivets, louvre, mesh, cupola, hatch, scope, lamp, rail, rope, tool, mg, smokes,
  hook, mast, links, star, roundel, redStar, sweden, italy, unionJack, turret, lit,
} from './brush.js';
import { ENEMY_MODELS } from './models-enemy.js';

/*
 * Top-down drawings of each vehicle, in the flat field-map style. These are the ones you can
 * drive; the opposition is in models-enemy.js.
 *
 * Every shape is traced from a plan-view (top-down) scale drawing of the real vehicle, with
 * photos for what a drawing leaves out. (No drawing exists of the HSTV-L, a lone prototype:
 * it is from its measurements and pictures all round it. Nor, that could be found, of the
 * FV4005's turret or the Object 268.) They are written here in METRES: +x is the front of the
 * hull, +y its right side, origin at the hull centre. One metre is drawn as S px, so the tanks
 * keep their real sizes relative to each other (an HSTV-L really is that much smaller than an
 * IS-7).
 *
 * Every draw takes the live tank state `t`: angle, turret, recoil, treadL/R,
 * hitFlash. Parked tanks pass a still copy.
 */

/* ------------------------------------------------------------ vehicles */

const MODELS = {
  /**
   * IS-7 (Object 260). Hull 7.38 x 3.40 m. The pike nose comes to a point between two fender
   * bins, its cheeks swept back to the turret; a low cast dome with twin cupolas, the 14.5 mm
   * on its pillar between them; fine engine grilles; 130 mm S-70 with the slotted brake.
   */
  is7: {
    L: 7.38, W: 3.4,
    T: { px: 0.45, f: 2.3, b: 1.88, hw: 1.45 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = ['#4d5935', '#566339', '#647345', '#73825a', '#434d2f'].map((c) => lit(t, c));
      hull(g, t, sym([[3.69, 1.7], [-3.5, 1.7], [-3.69, 1.45]]), base, { tracks: { x0: -3.6, x1: 3.2, w: 0.3, half: 1.7 } });
      pane(g, sym([[3.36, 0.72], [2.95, 0.98], [1.6, 1.4], [-2.4, 1.4], [-3.1, 0.95], [-3.62, 0.9]]), deck, 0.9);
      two((k) => {
        slab(g, 3.69, 3.18, 0.82 * k, 1.68 * k, base, 0.9);            // fender bins, strapped
        seg(g, 3.52, 0.84 * k, 3.52, 1.66 * k, 0.7); seg(g, 3.34, 0.84 * k, 3.34, 1.66 * k, 0.7);
        pane(g, [[3.3, 0], [3.2, 0.2 * k], [2.9, 0.92 * k], [1.72, 1.54 * k], [1.42, 1.4 * k], [2.3, 0.5 * k], [2.45, 0]], k > 0 ? top : deck, 0.9);   // the pike
        rivets(g, 2.72, 1.12 * k, 1.8, 1.58 * k, 7);
        louvre(g, 2.52, 2.32, 0.7 * k, 1.06 * k, 4, dark);              // headlight guards
        rope(g, [[2.28, 0.62 * k], [2.05, 0.86 * k], [1.62, 1.28 * k]]);
        hook(g, 3.24, 0.5 * k);
        // engine deck: fine mesh in four panels, a hinged frame round each pair
        mesh(g, -1.62, -2.6, 0.44 * k, 0.88 * k, dark, 0.11);
        mesh(g, -1.15, -2.28, 1.07 * k, 1.34 * k, dark, 0.11);
        seg(g, -2.11, 0.44 * k, -2.11, 0.88 * k, 0.9, INK);
        rivets(g, -1.65, 1.0 * k, -2.65, 1.0 * k, 7);
        seg(g, -2.3, 1.62 * k, -3.2, 1.2 * k, 0.8); seg(g, -2.75, 1.4 * k, -2.75, 0.95 * k, 0.8);
        slab(g, -0.82, -1.5, 1.44 * k, 1.68 * k, dark, 0.7); tool(g, 0.95, -0.1, 1.56 * k);   // stowage
        slab(g, -3.24, -3.62, 0.3 * k, 0.72 * k, dark, 0.8);            // rear drums
        for (const y of [0.4, 0.51, 0.62]) { seg(g, -3.26, y * k, -3.6, y * k, 0.7, INK); }
        dot(g, -2.48, 0.24 * k, 0.09, dark);
      });
      slab(g, -1.66, -2.2, -0.28, 0.28, top, 0.8); dot(g, -1.86, 0, 0.06);    // engine hatch
      pane(g, [[-2.95, -0.2], [-3.2, -0.08], [-3.4, -0.17], [-3.55, 0], [-3.4, 0.17], [-3.2, 0.08], [-2.95, 0.2]], pale, 0.7);   // travel lock
      turret(g, t, 0.45, (rc) => {
        tube(g, 2.3 + rc, 6.65 + rc, 0.24, top, 0.9);
        for (const x of [3.1, 4.3, 5.5]) { seg(g, x + rc, -0.12, x + rc, 0.12, 0.7); }
        brake(g, 6.6 + rc, 0.67, 0.38, pale);
        g.fillStyle = INK;
        for (let i = 0; i < 5; i++) { g.fillRect(6.68 + i * 0.12 + rc, -0.15, 0.06, 0.12); g.fillRect(6.68 + i * 0.12 + rc, 0.03, 0.06, 0.12); }
        const dome = sym([[2.06, 0.3], [1.75, 0.78], [1.1, 1.3], [0.4, 1.46], [-0.7, 1.44], [-1.4, 1.26], [-1.92, 0.88], [-2.06, 0.4]]);
        smooth(g, dome); fillStroke(g, deck, 1.3);
        smooth(g, sym([[1.86, 0.2], [1.5, 0.62], [0.85, 1.02], [-0.1, 1.17], [-1.0, 1.08], [-1.62, 0.7], [-1.74, 0.25]])); fillStroke(g, top, 0.6);   // the crown
        smooth(g, sym([[1.8, 0.36], [1.8, 0.36], [1.24, 0.34], [0.5, 0.06]])); fillStroke(g, pale, 0.7);   // gun cover
        rivets(g, 1.6, -0.3, 1.2, -0.22, 4); rivets(g, 1.6, 0.3, 1.2, 0.22, 4);
        pane(g, [[2.5 + rc, -0.24], [2.5 + rc, 0.24], [1.9, 0.44], [1.72, 0.42], [1.72, -0.42], [1.9, -0.44]], deck, 1);   // mantlet
        two((k) => { slab(g, 2.36 + rc, 2.02, 0.2 * k, 0.34 * k, dark, 0.6); });
        cupola(g, 0.31, -0.51, 0.4, deck, pale, 8); cupola(g, 0.31, 0.51, 0.4, deck, pale, 8);
        // roof: loading hatch, hoods, rails, the rear machine-gun boxes
        slab(g, -0.2, -1.1, -0.46, 0.46, deck, 0.7); seg(g, -0.65, -0.46, -0.65, 0.46, 0.7);
        two((k) => {
          rail(g, -0.3, 0.62 * k, -0.86, 0.62 * k);
          slab(g, -0.98, -1.56, 0.9 * k, 1.12 * k, dark, 0.7); seg(g, -1.56, 1.01 * k, -1.8, 1.01 * k, 1, INK);
          rail(g, 1.1, 1.02 * k, 0.7, 1.2 * k); dot(g, -0.16, 0.9 * k, 0.1, dark);
        });
        disc(g, 0.05, 0, 0.16, dark, 0.8);                           // the 14.5 mm, laid over the back
        seg(g, 0.05, 0, -1.55, 0, 1.8, INK); slab(g, -0.72, -1.24, -0.09, 0.09, '#4a4b40', 0.6); slab(g, -0.86, -1.1, 0.09, 0.26, '#5b5a43', 0.6);
        slab(g, -1.84, -2.1, -0.2, 0.2, dark, 0.7);
        redStar(g, 0.92, 0.84, 0.3);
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
        g.fillStyle = GLASS; g.fillRect(-0.62, -0.07, 0.07, 0.3);
        rect(g, -0.86, 0.38, 0.38, 0.36); fillStroke(g, pale, 0.8);                // gunner's sight
        g.fillStyle = GLASS; g.fillRect(-0.56, 0.44, 0.07, 0.24);
        ellipse(g, -0.52, -0.6, 0.44, 0.44); fillStroke(g, base, 0.9);             // commander's cupola
        g.fillStyle = GLASS;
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
   * AMX 50 Surbaissé. Hull 7.35 x 3.21 m. Cast nose between two long fenders, the upper hull
   * flaring in diagonals behind it. Oscillating turret: a round ribbed collar the whole upper
   * half rocks in, a long flat box behind for the autoloader; 120 mm in a tapering sleeve,
   * with the T-shaped brake.
   */
  amx50: {
    L: 7.35, W: 3.21,
    T: { px: 0.36, f: 1.5, b: 2.38, hw: 1.4 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = ['#5c5e39', '#676941', '#777a50', '#878a62', '#4f5131'].map((c) => lit(t, c));
      hull(g, t, sym([[3.675, 1.6], [-3.675, 1.6]]), base, { tracks: { x0: -3.6, x1: 3.6, w: 0.32, half: 1.6 } });
      pane(g, sym([[3.6, 0.83], [1.92, 0.83], [0.85, 1.42], [-3.62, 1.42]]), deck, 0.9);
      pane(g, sym([[3.6, 0.83], [1.92, 0.83], [1.5, 0.5], [3.5, 0.5]]), top, 0.6);        // cast nose, bright along the top
      two((k) => {
        slab(g, 3.675, 3.04, 0.85 * k, 1.58 * k, base, 0.9); seg(g, 3.3, 0.86 * k, 3.3, 1.57 * k, 0.8); seg(g, 3.2, 0.86 * k, 3.2, 1.57 * k, 0.8);
        pane(g, [[1.92, 0.83 * k], [0.85, 1.42 * k], [0.85, 1.58 * k], [2.05, 0.98 * k]], dark, 0.7);   // diagonal plates
        lamp(g, 3.2, 0.62 * k, pale); hook(g, 3.5, 0.68 * k);
        slab(g, 3.02, 2.9, 1.0 * k, 1.3 * k, dark, 0.6);
        louvre(g, -2.3, -3.42, 1.44 * k, 1.57 * k, 2, dark); seg(g, -2.86, 1.43 * k, -2.86, 1.58 * k, 1, INK);
        disc(g, -3.0, 0.62 * k, 0.13, top, 0.7); disc(g, -3.32, 0.2 * k, 0.09, top, 0.7);
        slab(g, -1.6, -1.86, 0.98 * k, 1.38 * k, dark, 0.7);
        rivets(g, -2.16, 1.36 * k, -3.55, 1.36 * k, 8);
        rail(g, -2.45, 0.9 * k, -2.85, 0.9 * k);
      });
      slab(g, -2.12, -3.58, -1.28, 1.28, deck, 0.8);                       // engine plates
      seg(g, -2.12, 0, -3.58, 0, 0.8); seg(g, -2.86, -1.28, -2.86, 1.28, 0.6);
      louvre(g, -2.3, -2.78, -0.55, -1.15, 4, dark); louvre(g, -2.3, -2.78, 0.55, 1.15, 4, dark);
      turret(g, t, 0.36, (rc) => {
        // the lower turret, and the ribbed canvas between it and the part that rocks
        smooth(g, sym([[1.72, 0.3], [1.5, 0.95], [0.95, 1.36], [0.1, 1.48], [-0.8, 1.3], [-0.8, 1.3]])); fillStroke(g, dark, 1.3);
        for (const [r, c] of [[1, base], [0.93, dark], [0.86, base]]) {
          smooth(g, sym([[1.62 * r, 0.3], [1.4 * r, 0.9 * r], [0.85 * r, 1.27 * r], [0.05, 1.37 * r], [-0.7, 1.2 * r], [-0.7, 1.2 * r]])); fillStroke(g, c, 0.5);
        }
        tube(g, 3.3 + rc, 7.1 + rc, 0.19, top, 0.9);
        pane(g, [[3.35 + rc, -0.13], [2.2 + rc, -0.2], [2.2 + rc, 0.2], [3.35 + rc, 0.13]], top, 0.8);
        slab(g, 6.86 + rc, 7.04 + rc, -0.15, 0.15, pale, 0.7);
        pane(g, [[7.04 + rc, -0.3], [7.18 + rc, -0.34], [7.24 + rc, -0.2], [7.24 + rc, 0.2], [7.18 + rc, 0.34], [7.04 + rc, 0.3]], pale, 0.8);   // brake
        const box = sym([[1.18, 0.52], [0.72, 1.1], [0.2, 1.24], [-0.5, 1.22], [-1.3, 1.14], [-2.36, 0.98], [-2.36, 0]]);
        pane(g, box, deck, 1.2);
        pane(g, sym([[1.0, 0.42], [0.62, 0.86], [0.1, 1.0], [-0.6, 1.0], [-2.28, 0.8], [-2.28, 0]]), top, 0.6);   // roof
        pane(g, [[2.22 + rc, -0.24], [2.22 + rc, 0.24], [0.72, 0.36], [0.6, 0.2], [0.6, -0.2], [0.72, -0.36]], pale, 0.9);   // sleeve
        seg(g, 2.1 + rc, -0.24, 2.1 + rc, 0.24, 0.9, INK); seg(g, 1.7 + rc, 0, 1.35 + rc, 0, 1.2, INK);
        disc(g, 0.36, 0, 0.21, deck, 0.8); for (let i = 0; i < 6; i++) { dot(g, 0.36 + Math.cos(i * 1.047) * 0.13, Math.sin(i * 1.047) * 0.13, 0.03); }   // ventilator
        cupola(g, -0.42, -0.6, 0.41, deck, pale, 8);                       // commander
        disc(g, -0.42, 0.62, 0.35, deck, 0.8); hatch(g, -0.42, 0.62, 0.22, pale, 0.2); scope(g, -0.02, 0.62, pale);
        slab(g, -0.9, -1.36, 0.42, 0.16, deck, 0.7); slab(g, -0.9, -1.36, -0.16, -0.42, deck, 0.7);   // loading flaps
        seg(g, -0.82, -0.92, -0.82, 0.92, 0.6);
        two((k) => {
          rail(g, 1.05, 0.62 * k, 0.76, 0.86 * k); rail(g, -1.2, 0.95 * k, -1.9, 0.87 * k);
          smokes(g, 0.32, 0.1, 1.14 * k, 2, k); mast(g, -2.12, 0.66 * k);
        });
        mg(g, -0.12, -0.72, 0.85);
        roundel(g, -1.78, 0, 0.34);
      });
    },
  },

  /**
   * Strv 103C, the "S-tank". Hull 7.04 x 3.63 m with chamfered corners. The long glacis is
   * ribbed to break up shells; the gun is fixed in it on the centreline, in a jacket that runs
   * back to a point. Flotation screen folded round the edge, commander right of centre under
   * a ringed cupola, driver left; two bins stand off the rear. No turret.
   */
  strv103: {
    L: 7.04, W: 3.63, back: 4.23,       // the rear bins stand 0.7 m off the hull
    draw(g, t) {
      const [base, deck, top, pale, dark] = ['#525f3e', '#5d6c45', '#6a7951', '#7b8a62', '#465235'].map((c) => lit(t, c));
      const out = sym([[3.5, 1.58], [2.88, 1.82], [-3.02, 1.82], [-3.43, 1.28], [-3.43, 0]]);
      const paint = [
        ['#6f5b3d', [[-3.5, -1.9], [-1.5, -1.9], [-2.4, 0.2], [-3.5, 0.6]]],
        ['#3a452d', [[-0.4, -1.9], [1.0, -1.9], [1.7, -0.7], [0, 0.5], [-1.0, -0.2]]],
        ['#6f5b3d', [[0.5, 0.7], [2.7, 0], [3.6, 0.7], [2.0, 1.6], [0.7, 1.9]]],
        ['#3a452d', [[-3.2, 1.2], [-1.2, 0.7], [-1.7, 1.9], [-3.5, 1.9]]],
      ];
      two((k) => {                                                  // rear bins, ribbed lids
        pane(g, [[-3.4, 0.18 * k], [-3.4, 1.24 * k], [-4.06, 1.24 * k], [-4.23, 1.04 * k], [-4.23, 0.18 * k]], dark, 1.1);
        slab(g, -3.56, -4.08, 0.3 * k, 1.1 * k, deck, 0.6);
        for (const y of [0.5, 0.7, 0.9]) { seg(g, -3.6, y * k, -4.04, y * k, 0.6); }
      });
      hull(g, t, out, base, { tracks: { x0: -3.0, x1: 2.9, w: 0.24, half: 1.82 } });
      pane(g, sym([[3.36, 1.42], [2.78, 1.6], [-2.95, 1.6], [-3.32, 1.16], [-3.32, 0]]), deck, 0.8);     // inside the folded screen
      pane(g, sym([[3.3, 0.98], [2.3, 1.02], [0.1, 1.06], [-0.2, 0.7], [-0.2, 0]]), top, 0.6);              // glacis
      camo(g, t, out, paint, true);
      two((k) => {
        for (let i = 0; i < 12; i++) { const x = 2.2 - i * 0.2; seg(g, x, 0.3 * k, x, 0.96 * k, 0.8, 'rgba(38,42,29,0.6)'); }   // the ribs
        pane(g, [[3.4, 1.28 * k], [3.4, 1.5 * k], [3.14, 1.6 * k], [3.14, 1.28 * k]], dark, 0.7);           // corner boxes
        lamp(g, 2.98, 1.36 * k, pale); hook(g, 3.28, 0.62 * k);
        slab(g, 2.56, 1.34, 1.12 * k, 1.56 * k, dark, 0.7); seg(g, 1.95, 1.12 * k, 1.95, 1.56 * k, 0.8, INK);
        louvre(g, 1.16, 0.74, 1.16 * k, 1.54 * k, 4, dark);
        louvre(g, -2.02, -2.62, 0.32 * k, 1.05 * k, 5, dark); louvre(g, -2.7, -3.24, 0.32 * k, 1.05 * k, 5, dark);
        rivets(g, 0.5, 1.5 * k, -1.7, 1.5 * k, 9);
      });
      mesh(g, -1.3, -1.92, -1.5, -0.62, dark, 0.13);
      slab(g, -1.42, -2.32, -0.2, 0.2, dark, 0.8); for (const x of [-1.56, -1.78, -2.0, -2.22]) { dot(g, x, 0, 0.075); }   // smoke tubes
      seg(g, -2.7, 1.45, -3.42, 1.45, 3, INK); seg(g, -2.72, 1.45, -3.4, 1.45, 1.4, '#6d5a49');                              // exhaust
      const rc = -(t.recoil || 0) * 0.6;
      tube(g, 2.95 + rc, 5.0 + rc, 0.19, top, 0.9);
      tube(g, 3.62 + rc, 4.1 + rc, 0.3, top, 0.9);                                                    // fume extractor
      tube(g, 4.96 + rc, 5.32 + rc, 0.27, dark, 0.8); seg(g, 5.12 + rc, -0.13, 5.12 + rc, 0.13, 0.8, INK);
      pane(g, [[3.0, -0.22], [3.0, 0.22], [2.3, 0.22], [0.56, 0.05], [0.56, -0.05], [2.3, -0.22]], pale, 0.9);              // jacket, running back to a point
      slab(g, 3.24, 3.0, -0.27, 0.27, dark, 0.8); seg(g, 2.3, -0.22, 2.3, 0.22, 0.8, INK);
      cupola(g, -0.9, 0.6, 0.46, dark, top, 10); mg(g, -0.72, 1.12, 0.8);                          // commander
      slab(g, -0.3, -0.84, -0.74, -0.16, dark, 0.8); seg(g, -0.57, -0.74, -0.57, -0.16, 0.7);   // driver
      for (const y of [-0.62, -0.45, -0.28]) { scope(g, -0.22, y, pale, 0.13); }
      hatch(g, -1.02, -0.45, 0.24, top, 0);                                                              // radio operator, facing back
      sweden(g, 0.5, -0.63, 0.42);
    },
  },

  /**
   * OF-40. Hull 6.89 x 3.51 m, 9.22 m over the gun. A Leopard 1 underneath, with flat welded
   * plates on top: a wedge-nosed turret with a ribbed canvas band behind the gun, sides sloping
   * out from a narrower roof, an open slatted basket on the back; full-length skirts, square
   * mesh over the engine, louvred exhausts in the rear corners; 105 mm OTO Melara.
   */
  of40: {
    L: 6.89, W: 3.51,
    T: { px: 0.1, f: 1.9, b: 1.4, hw: 1.25 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = ['#a48e60', '#b39c6c', '#c0aa7a', '#cfbb8e', '#8d784f'].map((c) => lit(t, c));
      hull(g, t, sym([[3.44, 1.72], [-3.3, 1.755], [-3.44, 1.6]]), base, { tracks: { x0: -3.36, x1: 2.8, w: 0.26, half: 1.755 } });
      pane(g, sym([[3.35, 1.0], [2.46, 1.06], [1.73, 1.48], [-3.36, 1.48]]), deck, 0.9);
      pane(g, sym([[3.35, 1.0], [2.46, 1.06], [2.46, 0]]), pale, 0.7);                                   // nose plate, then the glacis
      pane(g, sym([[2.46, 1.06], [1.73, 1.48], [1.73, 0]]), top, 0.7);
      two((k) => {
        slab(g, 3.44, 2.84, 1.03 * k, 1.72 * k, dark, 0.9); seg(g, 3.2, 1.04 * k, 3.2, 1.71 * k, 0.8); seg(g, 3.02, 1.04 * k, 3.02, 1.71 * k, 0.6);   // mudflaps
        lamp(g, 3.16, 0.82 * k, base, 0.12); hook(g, 3.3, 0.5 * k);
        rail(g, 2.8, 1.22 * k, 2.8, 1.52 * k); slab(g, 2.62, 2.5, 1.36 * k, 1.6 * k, dark, 0.6);        // folded mirrors
        louvre(g, -2.5, -3.32, 1.2 * k, 1.44 * k, 5, dark, true);                                        // exhausts
        slab(g, -3.36, -3.44, 0.42 * k, 0.98 * k, dark, 0.6);
        for (const x of [2.1, 1.0, -0.1, -1.2, -2.3]) { seg(g, x, 1.5 * k, x, 1.75 * k, 0.8, INK); }    // skirt joints
        disc(g, -2.1, 0.78 * k, 0.09, top, 0.6);
      });
      louvre(g, 2.36, 1.98, -0.4, -0.86, 5, base); louvre(g, 2.36, 1.98, 0.12, 0.42, 3, base);          // tread strips
      hatch(g, 1.96, 0.88, 0.33, base, -Math.PI / 2); scope(g, 2.22, 0.88, pale, 0.3);                  // driver
      rope(g, [[1.3, 1.38], [0.2, 1.4], [-1.5, 1.38], [-2.2, 1.3]]); tool(g, 1.2, -0.2, -1.38); tool(g, -0.6, -1.7, -1.38, 0.2);
      slab(g, -1.95, -3.3, -1.12, 1.12, top, 0.8);                                                         // engine
      mesh(g, -2.27, -3.22, -0.59, 0.59, base, 0.15);
      dot(g, -2.4, -0.86, 0.06); dot(g, -2.66, -0.86, 0.06);
      turret(g, t, 0.1, (rc) => {
        // the basket: slats and daylight
        slab(g, -1.3, -2.02, -1.0, 1.0, 'rgba(38,42,29,0.35)', 0.9);
        for (const x of [-1.5, -1.68, -1.86]) { seg(g, x, -0.98, x, 0.98, 0.8, INK); }
        slab(g, -1.42, -1.92, -0.74, -0.1, '#6b6a4b', 0.7); slab(g, -1.42, -1.9, 0.14, 0.72, '#7b6a49', 0.7); seg(g, -1.66, 0.14, -1.66, 0.72, 0.8, INK);
        // gun: muzzle collar, two sleeves, fume extractor, root
        tube(g, 2.2 + rc, 5.6 + rc, 0.19, top, 0.9);
        tube(g, 5.52 + rc, 5.74 + rc, 0.25, dark, 0.8);
        tube(g, 4.36 + rc, 4.5 + rc, 0.23, dark, 0.6); tube(g, 5.0 + rc, 5.1 + rc, 0.22, dark, 0.6);
        tube(g, 3.0 + rc, 3.62 + rc, 0.31, pale, 0.9); seg(g, 3.12 + rc, -0.15, 3.12 + rc, 0.15, 0.7, INK); seg(g, 3.5 + rc, -0.15, 3.5 + rc, 0.15, 0.7, INK);
        tube(g, 2.2 + rc, 3.0 + rc, 0.25, top, 0.8);
        // the body: sloping sides in shade, the flat roof bright
        pane(g, sym([[1.74, 0.72], [0.54, 1.26], [-1.32, 1.26], [-1.34, 0]]), base, 1.3);
        two((k) => { pane(g, [[1.74, 0.72 * k], [0.54, 1.26 * k], [-1.32, 1.26 * k], [-1.32, 1.04 * k], [0.46, 1.04 * k], [1.3, 0.62 * k]], k > 0 ? deck : base, 0.6); });
        pane(g, sym([[1.34, 0.62], [0.46, 1.04], [-1.32, 1.04], [-1.32, 0]]), top, 0.7);
        slab(g, 1.3, 1.7, -0.75, 0.75, '#5f5b41', 0.9);                                                 // canvas
        for (const y of [-0.55, -0.35, -0.15, 0.05, 0.25, 0.45, 0.62]) { seg(g, 1.33, y, 1.67, y, 0.7, INK); }
        pane(g, [[2.3 + rc, -0.26], [2.3 + rc, 0.26], [1.98, 0.55], [1.66, 0.55], [1.66, -0.55], [1.98, -0.55]], pale, 1);     // mantlet
        seg(g, 1.98, -0.54, 1.98, 0.54, 0.7); slab(g, 1.78, 2.32, 0.3, 0.56, dark, 0.8); g.fillStyle = GLASS; g.fillRect(2.24, 0.34, 0.06, 0.18);   // laser rangefinder
        slab(g, 1.0, 0.76, 0.42, 0.7, dark, 0.7); g.fillStyle = GLASS; g.fillRect(0.93, 0.46, 0.05, 0.2);     // gunner's sight
        slab(g, 0.42, 0.14, 0.62, 0.9, dark, 0.8); disc(g, 0.28, 0.76, 0.1, pale, 0.6);                       // panoramic sight
        cupola(g, -0.3, 0.52, 0.4, deck, pale, 8);
        hatch(g, -0.16, -0.55, 0.35, pale); scope(g, 0.32, -0.62, base); mg(g, 0.1, -0.12, 0.95);
        two((k) => { smokes(g, 0.36, -0.7, 1.15 * k, 4, k); mast(g, -1.2, 0.87 * k); rail(g, -0.86, 0.96 * k, -1.14, 0.96 * k); });
        disc(g, 0.62, -0.72, 0.11, base, 0.6);
        italy(g, -0.88, -0.06, 0.3);
      });
    },
  },

  /**
   * FV4005 Stage II. Centurion hull, 7.82 x 3.39 m, stowage bins along the track guards,
   * long mesh engine covers. The turret is a tall box of thin welded plate: a sloped front
   * round the gun, flat roof with the hatches behind the flag, a big door in the back for the
   * shells; the 183 mm L4 reaches ~7.8 m ahead of the hull centre.
   */
  fv4005: {
    L: 7.82, W: 3.39,
    T: { px: -0.3, f: 2.1, b: 1.91, hw: 1.23 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = ['#475236', '#526040', '#62704c', '#728060', '#3e4830'].map((c) => lit(t, c));
      const out = sym([[3.91, 1.3], [3.78, 1.58], [3.6, 1.695], [-3.85, 1.695], [-3.91, 1.55], [-3.91, 0]]);
      hull(g, t, out, base, { tracks: { x0: -3.85, x1: 3.6, w: 0.24, half: 1.695 } });
      pane(g, sym([[3.7, 0.94], [2.62, 1.0], [2.4, 1.1], [-3.8, 1.1]]), deck, 0.9);
      pane(g, sym([[3.7, 0.94], [2.62, 1.0], [2.62, 0]]), top, 0.7);                                   // glacis
      seg(g, 3.35, -0.96, 3.35, 0.96, 0.7);
      two((k) => {
        slab(g, 3.86, 3.1, 1.0 * k, 1.5 * k, base, 0.8); seg(g, 3.5, 1.0 * k, 3.5, 1.5 * k, 0.7);       // mudguards
        lamp(g, 3.02, 0.56 * k, dark, 0.11); lamp(g, 3.02, 0.8 * k, dark, 0.11);                          // headlights in pairs
        hook(g, 3.6, 0.6 * k);
        for (const [x0, x1] of [[2.3, 1.3], [1.24, 0.36], [0.3, -0.66], [-0.72, -1.6]]) {                 // bins on the track guards
          slab(g, x0, x1, 1.14 * k, 1.5 * k, dark, 0.8); seg(g, x0 - 0.1, 1.32 * k, x1 + 0.1, 1.32 * k, 0.6);
          dot(g, (x0 + x1) / 2, 1.46 * k, 0.04);
        }
        louvre(g, -2.0, -2.72, 0.1 * k, 1.02 * k, 6, dark); louvre(g, -2.8, -3.5, 0.1 * k, 1.02 * k, 6, dark);
        seg(g, -1.75, 1.32 * k, -3.6, 1.32 * k, 3.4, INK); seg(g, -1.78, 1.32 * k, -3.56, 1.32 * k, 1.8, '#6a5a48');   // exhausts
        slab(g, -3.6, -3.82, 0.3 * k, 0.9 * k, dark, 0.7);
      });
      slab(g, 2.52, 1.96, 0.26, 0.92, base, 0.8); seg(g, 2.24, 0.26, 2.24, 0.92, 0.7); scope(g, 2.6, 0.45, pale); scope(g, 2.6, 0.74, pale);   // driver
      links(g, 2.68, 3.3, -0.3, 0.02, 5);
      turret(g, t, -0.3, (rc) => {
        tube(g, 3.5 + rc, 8.1 + rc, 0.35, top, 1); seg(g, 7.96 + rc, -0.17, 7.96 + rc, 0.17, 0.8, INK);
        tube(g, 4.74 + rc, 5.44 + rc, 0.52, pale, 1); seg(g, 4.86 + rc, -0.26, 4.86 + rc, 0.26, 0.7, INK); seg(g, 5.32 + rc, -0.26, 5.32 + rc, 0.26, 0.7, INK);   // bore evacuator
        tube(g, 2.2 + rc, 3.57 + rc, 0.47, top, 1); seg(g, 3.42 + rc, -0.23, 3.42 + rc, 0.23, 0.9, INK); seg(g, 2.7 + rc, -0.23, 2.7 + rc, 0.23, 0.7);
        pane(g, sym([[2.29, 0.58], [1.82, 1.23], [-1.91, 1.23], [-1.91, 0]]), base, 1.4);
        two((k) => { pane(g, [[2.29, 0.58 * k], [1.82, 1.23 * k], [1.5, 1.06 * k], [1.86, 0.5 * k]], k > 0 ? top : dark, 0.7); });   // front corners
        pane(g, sym([[2.29, 0.58], [1.86, 0.5], [1.86, 0]]), deck, 0.7);
        pane(g, sym([[1.86, 0.5], [1.5, 1.06], [-1.76, 1.06], [-1.76, 0]]), top, 0.8);                    // roof
        slab(g, 2.06, 2.44 + rc * 0.3, -0.42, 0.42, pale, 1); two((k) => rivets(g, 2.12, 0.34 * k, 2.38, 0.34 * k, 3));     // mantlet
        two((k) => {                                                                                     // welded seams and lifting eyes
          rivets(g, 1.4, 1.14 * k, -1.7, 1.14 * k, 12); hook(g, 1.38, 0.92 * k); hook(g, -1.62, 0.92 * k);
          rail(g, 1.62, 0.62 * k, 1.36, 0.8 * k);
        });
        slab(g, 1.4, 0.86, 0.18, 0.78, deck, 0.8); seg(g, 1.13, 0.18, 1.13, 0.78, 0.7); scope(g, 1.56, 0.36, pale);
        slab(g, 1.4, 0.86, -0.78, -0.18, deck, 0.8); seg(g, 1.13, -0.78, 1.13, -0.18, 0.7); scope(g, 1.56, -0.36, pale);
        disc(g, -1.02, -0.72, 0.16, deck, 0.7); dot(g, -1.02, -0.72, 0.06);                               // ventilator
        slab(g, -0.92, -1.62, -0.42, 0.42, deck, 0.8); seg(g, -1.27, -0.42, -1.27, 0.42, 0.7); rail(g, -1.08, -0.2, -1.08, 0.2);   // shell hatch
        slab(g, -1.91, -2.06, -0.5, 0.5, dark, 0.8); mast(g, -1.6, 0.66); mast(g, 0.72, -0.9);
        unionJack(g, 0.12, 0, 1.9);
      });
    },
  },
  ...ENEMY_MODELS,
  // Garrison only: these are never drawn flat, only bumped into. Length, width, turret; off the drawings in axis.js and the rest.
  jagdtiger: { L: 7.1, W: 3.64, T: { px: 0, f: 1.4, b: 1.6, hw: 1.2 } },
  t3457: { L: 6.0, W: 3.0, T: { px: 0.4, f: 1.0, b: 1.3, hw: 0.75 } },
  is3: { L: 6.7, W: 3.15, T: { px: 0.6, f: 1.5, b: 1.2, hw: 1.0 } },
  locust: { L: 3.94, W: 2.25, T: { px: 0.06, f: 0.75, b: 0.75, hw: 0.7 } },
  sheridan: { L: 6.15, W: 2.8, T: { px: 0.3, f: 1.3, b: 1.3, hw: 1.1 } },
  amx13: { L: 4.88, W: 2.5, T: { px: -0.5, f: 0.7, b: 1.4, hw: 0.8 } },
  char25: { L: 5.67, W: 3.16, T: { px: -0.2, f: 0.9, b: 1.6, hw: 1.12 } },
  pvkv: { L: 4.6, W: 2.14, T: { px: -0.2, f: 1.1, b: 1.1, hw: 0.95 } },
  ikv103: { L: 4.95, W: 2.23, T: { px: 1.6, f: 0.2, b: 0.2, hw: 0.3 } },
  sahariano: { L: 5.8, W: 2.8, T: { px: 0.48, f: 0.7, b: 0.7, hw: 0.7 } },
  breda: { L: 5.9, W: 2.2, T: { px: 0.9, f: 0.6, b: 0.4, hw: 0.8 } },
  sarc: { L: 4.5, W: 1.95, T: { px: -0.1, f: 0.7, b: 1.1, hw: 0.65 } },
  conway: { L: 7.0, W: 3.3, T: { px: 0.35, f: 1.3, b: 1.8, hw: 1.2 } },
  puma: { L: 6.0, W: 2.33, T: { px: 0.5, f: 0.85, b: 0.9, hw: 0.82 } },
  maus: { L: 9.0, W: 3.7, T: { px: -1.4, f: 2.2, b: 2.2, hw: 1.5 } },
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
