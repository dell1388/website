import {
  INK, DARK, GLASS, path, smooth, sym, stroke, fillStroke, ellipse, seg, hull, camo, tube, brake, two, pane, slab,
  disc, dot, rivets, louvre, mesh, fan, cupola, hatch, scope, lamp, rail, rope, tool, mg, smokes, hook, mast, links,
  balkenkreuz, star, turret, lit,
} from './brush.js';

/* The opposition, drawn the same way as the tanks in models.js: see there for the axes and the sources. */

const SAND = ['#a8935f', '#b5a06b', '#c1ad79', '#cfbd8c', '#8f7c4e'];
const NATO = ['#44523a', '#4e5d3f', '#5b6b49', '#6b7b58', '#3b4731'];
// the 2A7+ as it is shown: sand, with hard-edged patches of slate and clay
const PLUS = ['#a59b7d', '#b1a789', '#beb598', '#cec6ab', '#877e64'], SLATE = '#6c7069', CLAY = '#8a6f52';
const PINE = ['#48553a', '#526041', '#5f6e4b', '#6f7f5a', '#3e4931'];
const GREEN = '#5d6a3c', BROWN = '#7a4c2d', BLACK = '#23251f', EARTH = '#5e4936';
const tones = (t, set) => set.map((c) => lit(t, c));

export const ENEMY_MODELS = {
  /* ---------------------------------------------------------- German */

  /**
   * Panther Ausf. G. Hull 6.87 x 3.42 m over the skirts: one long glacis, crew hatches in a
   * plate behind it, two fans between their grilles at the back. Turret narrow in front, its
   * sides sloping well out from the roof; curved mantlet; 7.5 cm KwK 42 with the double-baffle brake.
   */
  panther: {
    L: 6.87, W: 3.42,
    T: { px: -0.24, f: 1.4, b: 1.21, hw: 1.08 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = tones(t, SAND);
      const out = sym([[3.435, 1.5], [3.3, 1.71], [-3.05, 1.71], [-3.435, 1.45]]);
      two((k) => {                                                  // on the back plate: exhausts and stowage boxes
        seg(g, -3.4, 0.37 * k, -3.74, 0.37 * k, 2.6, INK); seg(g, -3.4, 0.37 * k, -3.72, 0.37 * k, 1.2, '#6a5a48');
        slab(g, -3.36, -3.66, 0.62 * k, 1.14 * k, dark, 0.8);
      });
      hull(g, t, out, base, { tracks: { x0: -3.4, x1: 3.3, w: 0.26, half: 1.71 } });
      pane(g, sym([[3.34, 1.2], [2.66, 1.45], [1.98, 1.27], [-3.3, 1.27]]), deck, 0.8);
      pane(g, sym([[3.34, 1.2], [2.66, 1.42], [1.98, 1.26], [1.98, 0]]), top, 0.7);                        // glacis
      camo(g, t, out, [
        [GREEN, [[3.5, -0.2], [2.7, -0.9], [2.0, -0.3], [2.5, 0.4]]], [BROWN, [[2.4, 0.9], [1.2, 0.7], [0.4, 1.5], [1.6, 1.9]]],
        [GREEN, [[0.8, -1.8], [-0.2, -1.8], [-0.4, -1.1], [0.7, -1.0]]], [BROWN, [[-1.2, -1.7], [-1.9, -0.8], [-3.3, -0.9], [-2.6, -1.8]]],
        [GREEN, [[-1.0, 0.7], [-2.2, 0.4], [-3.4, 1.0], [-2.2, 1.8]]],
      ]);
      two((k) => {
        slab(g, 3.44, 2.68, 0.94 * k, 1.7 * k, base, 0.9); seg(g, 3.26, 0.96 * k, 3.26, 1.68 * k, 0.6);      // front fenders
        slab(g, 1.56, 1.2, 0.3 * k, 0.84 * k, deck, 0.8); scope(g, 1.72, 0.62 * k, pale); dot(g, 1.38, 0.44 * k, 0.045);   // crew hatches
        louvre(g, -1.52, -1.86, 0.54 * k, 1.2 * k, 3, dark, true); louvre(g, -2.82, -3.16, 0.54 * k, 1.2 * k, 3, dark, true);
        fan(g, -2.33, 0.86 * k, 0.34, base);
        disc(g, -3.02, 0.28 * k, 0.13, top, 0.7);
        rope(g, [[1.9, 1.42 * k], [1.0, 1.44 * k], [0.95, 1.36 * k]]);
        for (const x of [1.5, 0, -2.05]) { seg(g, x, 1.46 * k, x, 1.7 * k, 0.8, INK); }                     // skirt plates
      });
      disc(g, 2.34, 0.58, 0.22, deck, 0.8); seg(g, 2.4, 0.58, 2.86, 0.58, 1.6, INK);                         // bow machine gun
      lamp(g, 2.86, -1.26, dark); slab(g, 1.84, 1.98, -0.1, 0.1, dark, 0.7);
      slab(g, 1.68, 0.9, -1.0, 1.0, 'rgba(0,0,0,0)', 0.6);
      tool(g, 0.7, -0.4, 1.4); seg(g, 0.8, -1.42, -1.1, -1.42, 3, INK); seg(g, 0.76, -1.42, -1.06, -1.42, 1.5, lit(t, '#8f7c4e'));   // rod tube
      slab(g, -1.56, -2.62, -0.36, 0.36, deck, 0.8); two((k) => disc(g, -2.22, 0.18 * k, 0.13, top, 0.7));   // engine hatch
      disc(g, -2.82, 0, 0.12, dark, 0.7);
      balkenkreuz(g, -0.62, 1.44, 0.2);
      turret(g, t, -0.24, (rc) => {
        tube(g, 1.4 + rc, 5.03 + rc, 0.18, top, 0.9); seg(g, 3.4 + rc, -0.09, 3.4 + rc, 0.09, 0.7);
        tube(g, 4.94 + rc, 5.08 + rc, 0.23, dark, 0.7);
        brake(g, 5.08 + rc, 0.45, 0.34, pale, 2);
        const body = sym([[1.04, 1.02], [-0.6, 1.17], [-1.28, 0.76], [-1.28, 0]]);
        pane(g, body, base, 1.3);
        pane(g, sym([[0.82, 0.7], [-0.6, 0.82], [-0.94, 0.6], [-0.94, 0]]), top, 0.7);                       // roof
        two((k) => { seg(g, 1.04, 1.02 * k, 0.82, 0.7 * k, 0.7); seg(g, -0.6, 1.17 * k, -0.6, 0.82 * k, 0.7); seg(g, -1.28, 0.76 * k, -0.94, 0.6 * k, 0.7); });
        camo(g, t, body, [[GREEN, [[0.9, 0.2], [0, 0.5], [0.3, 1.3], [1.2, 1.1]]], [BROWN, [[-0.2, -1.3], [-1.3, -0.9], [-1.0, -0.2], [0.1, -0.7]]], [GREEN, [[1.1, -1.1], [0.5, -1.1], [0.4, -0.6], [1.0, -0.5]]]]);
        smooth(g, [[0.98, -0.76], [1.36 + rc, -0.76], [1.5 + rc, 0], [1.36 + rc, 0.76], [0.98, 0.76], [0.98, 0.76], [0.98, -0.76], [0.98, -0.76]]); fillStroke(g, pale, 1);   // mantlet
        seg(g, 1.1, -0.74, 1.1, 0.74, 0.7); slab(g, 1.4 + rc, 1.66 + rc, -0.15, 0.15, top, 0.8);
        dot(g, 1.36 + rc, -0.36, 0.05); dot(g, 1.36 + rc, 0.38, 0.045);
        cupola(g, -0.48, -0.39, 0.42, deck, pale, 7); mg(g, -0.44, -0.16, 0.62, -0.2);
        disc(g, 0.4, 0.42, 0.2, deck, 0.7); disc(g, -0.48, 0.55, 0.13, deck, 0.7); dot(g, -0.48, 0.55, 0.05);   // loader's side: smoke, ventilator
        slab(g, 0.62, 0.5, -0.6, -0.36, dark, 0.6); ellipse(g, -1.12, 0.26, 0.07, 0.2); fillStroke(g, dark, 0.7);   // rear escape hatch
        two((k) => hook(g, 0.66, 0.6 * k));
        links(g, -0.3, 0.6, 0.94, 1.06, 5);
      });
    },
  },

  /**
   * Tiger II (Henschel turret). Hull 7.26 x 3.75 m with wide jointed skirts. Long turret,
   * widest amidships and tapering both ways, sides sloping out from the narrow roof;
   * "Saukopf" mantlet; the 8.8 cm KwK 43 steps down once on its way to the brake.
   */
  tiger2: {
    L: 7.26, W: 3.75,
    T: { px: -0.13, f: 1.6, b: 2.3, hw: 1.15 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = tones(t, SAND);
      const out = sym([[3.63, 1.72], [3.5, 1.875], [-3.5, 1.875], [-3.63, 1.7]]);
      two((k) => { seg(g, -3.6, 0.38 * k, -3.94, 0.38 * k, 2.6, INK); seg(g, -3.6, 0.38 * k, -3.92, 0.38 * k, 1.2, '#6a5a48'); });
      hull(g, t, out, base, { tracks: { x0: -3.6, x1: 3.0, w: 0.26, half: 1.875 } });
      pane(g, sym([[3.48, 0.9], [2.45, 1.3], [-3.48, 1.3]]), deck, 0.8);
      pane(g, sym([[3.48, 0.9], [2.45, 1.3], [2.45, 0]]), top, 0.7);                                        // glacis
      camo(g, t, out, [
        [GREEN, [[3.7, 0.3], [2.6, 0.1], [2.1, 1.2], [3.2, 1.9]]], [BROWN, [[2.4, -1.9], [1.4, -1.2], [1.9, -0.4], [3.1, -0.9]]],
        [GREEN, [[0.4, -1.9], [-0.9, -1.9], [-1.2, -1.2], [0.3, -1.1]]], [BROWN, [[0.2, 1.9], [-1.0, 1.2], [-2.0, 1.3], [-1.6, 2.0]]],
        [GREEN, [[-1.8, -0.4], [-3.0, -1.5], [-3.7, -0.4], [-2.7, 0.5]]],
      ]);
      two((k) => {
        slab(g, 3.6, 2.94, 0.94 * k, 1.45 * k, base, 0.9); hook(g, 3.5, 0.86 * k);
        for (const x of [2.94, 1.8, 0.56, -0.66, -1.9]) { seg(g, x, 1.5 * k, x, 1.86 * k, 0.8, INK); }       // skirt joints
        slab(g, 2.14, 1.68, 0.28 * k, 0.8 * k, deck, 0.8); scope(g, 2.26, 0.56 * k, pale); dot(g, 1.9, 0.42 * k, 0.045);   // crew hatches
        louvre(g, -1.44, -1.88, 0.92 * k, 1.22 * k, 3, dark); louvre(g, -2.96, -3.42, 0.58 * k, 1.22 * k, 4, dark);
        fan(g, -2.42, 0.86 * k, 0.35, base);
        rope(g, [[0.4, 1.44 * k], [-0.6, 1.46 * k], [-2.4, 1.42 * k], [-3.3, 1.46 * k], [-3.4, 1.36 * k]]);
        disc(g, -3.16, 0.3 * k, 0.14, top, 0.7);
      });
      disc(g, 2.72, 0.6, 0.2, deck, 0.8); seg(g, 2.76, 0.6, 3.14, 0.6, 1.6, INK); lamp(g, 3.18, 0, dark, 0.11);
      slab(g, -2.3, -3.46, -0.53, 0.53, deck, 0.8); disc(g, -2.52, 0, 0.21, top, 0.8); dot(g, -2.52, 0, 0.07); disc(g, -2.94, 0, 0.17, dark, 0.7);
      tool(g, 2.1, 1.0, 1.4); tool(g, 1.6, 0.6, -1.4, 0.2);
      turret(g, t, -0.13, (rc) => {
        tube(g, 3.3 + rc, 6.24 + rc, 0.18, top, 0.9);
        tube(g, 3.06 + rc, 3.4 + rc, 0.27, dark, 0.8); tube(g, 2.4 + rc, 3.1 + rc, 0.24, top, 0.8);
        tube(g, 6.14 + rc, 6.28 + rc, 0.22, dark, 0.7); brake(g, 6.24 + rc, 0.42, 0.34, pale, 2);
        const body = sym([[1.6, 0.7], [0.9, 1.0], [-0.1, 1.25], [-1.86, 0.84], [-2.18, 0.64], [-2.18, 0]]);
        pane(g, body, base, 1.3);
        pane(g, sym([[1.4, 0.47], [-0.14, 0.86], [-1.86, 0.47], [-1.86, 0]]), top, 0.7);
        two((k) => { seg(g, -0.1, 1.25 * k, -0.14, 0.86 * k, 0.7); seg(g, -2.18, 0.64 * k, -1.86, 0.47 * k, 0.7); });
        camo(g, t, body, [[GREEN, [[1.4, 0], [0.4, 0.3], [0.6, 1.2], [1.6, 0.8]]], [BROWN, [[0.3, -1.3], [-0.9, -1.2], [-0.7, -0.4], [0.2, -0.7]]], [GREEN, [[-1.0, 0.2], [-2.3, 0.1], [-2.0, 0.9], [-0.9, 1.1]]], [BROWN, [[-1.6, -0.9], [-2.4, -0.7], [-2.1, -0.1], [-1.5, -0.4]]]]);
        seg(g, 0.4, -0.72, 0.4, 0.72, 0.6); seg(g, -0.66, -0.74, -0.66, 0.74, 0.6);
        slab(g, 1.5, 1.7, -0.46, 0.46, deck, 0.8);
        pane(g, [[2.46 + rc, -0.18], [2.46 + rc, 0.18], [1.96 + rc, 0.3], [1.66, 0.36], [1.66, -0.36], [1.96 + rc, -0.3]], pale, 1);   // Saukopf
        seg(g, 1.96 + rc, -0.3, 1.96 + rc, 0.3, 0.7); dot(g, 1.78, 0.24, 0.045);
        cupola(g, -0.14, -0.44, 0.42, deck, pale, 7); mg(g, -0.1, -0.18, 0.7, -0.15);
        slab(g, -0.2, -0.6, 0.28, 0.76, deck, 0.8); rail(g, -0.3, 0.42, -0.5, 0.42); scope(g, 0.0, 0.52, pale);  // loader
        disc(g, 0.05, 0.12, 0.15, deck, 0.7); disc(g, -0.84, 0.04, 0.12, deck, 0.7); dot(g, 0.05, 0.12, 0.05);
        slab(g, 0.86, 0.66, -0.34, -0.1, dark, 0.6); slab(g, -1.92, -2.1, -0.3, 0.3, dark, 0.7);             // sight, rear door
        two((k) => { for (const x of [1.05, 0.66, -1.0, -1.4]) { seg(g, x, (x > 0 ? 0.76 : 0.86) * k, x - 0.08, (x > 0 ? 0.94 : 1.0) * k, 1.1, INK); } hook(g, 1.12, 0.36 * k); });
        balkenkreuz(g, -1.3, -0.72, 0.18);
      });
    },
  },

  /**
   * Leopard 1A1. Hull 7.09 x 3.37 m. Non-slip pads on the front corners, driver front right,
   * the turret a cast egg with a wide mantlet and an open basket on its back, big square
   * grille over the engine, louvred air intakes down the rear sides; 105 mm L7.
   */
  leopard1: {
    L: 7.09, W: 3.37,
    T: { px: 0.2, f: 1.75, b: 1.7, hw: 1.42 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = tones(t, NATO);
      const out = sym([[3.545, 1.6], [3.4, 1.685], [-3.3, 1.685], [-3.45, 1.5], [-3.545, 1.4]]);
      hull(g, t, out, base, { tracks: { x0: -3.5, x1: 3.35, w: 0.24, half: 1.685 } });
      pane(g, sym([[3.48, 0.98], [2.6, 1.08], [1.97, 1.42], [-3.4, 1.42]]), deck, 0.8);
      pane(g, sym([[3.48, 0.98], [2.6, 1.08], [2.6, 0]]), top, 0.7);
      camo(g, t, out, [
        [EARTH, [[3.5, -0.4], [2.5, -1.0], [1.9, -0.1], [2.8, 0.5]]], [BLACK, [[2.7, 1.8], [1.7, 1.0], [0.9, 1.4], [1.4, 1.9]]],
        [EARTH, [[0.2, -1.8], [-1.2, -1.7], [-1.5, -1.0], [0, -1.1]]], [BLACK, [[-1.4, -1.0], [-2.3, -1.7], [-3.4, -1.2], [-2.4, -0.6]]],
        [EARTH, [[-1.2, 1.8], [-1.9, 0.6], [-3.2, 0.9], [-2.7, 1.8]]],
      ]);
      two((k) => {
        slab(g, 3.52, 3.26, 1.0 * k, 1.64 * k, dark, 0.8);
        pane(g, [[3.22, 1.02 * k], [2.86, 1.02 * k], [2.12, 1.46 * k], [2.12, 1.6 * k], [3.22, 1.62 * k]], dark, 0.7);   // non-slip
        for (const [x, y] of [[3.1, 1.14], [2.94, 1.26], [3.08, 1.4], [2.8, 1.42], [2.94, 1.54], [2.62, 1.52], [2.66, 1.32], [2.4, 1.5]]) { dot(g, x, y * k, 0.03, '#8d9779'); }
        lamp(g, 3.24, 0.8 * k, base); hook(g, 3.44, 0.5 * k);
        louvre(g, -1.9, -3.1, 1.4 * k, 1.64 * k, 3, dark); for (const x of [-2.2, -2.5, -2.8]) { seg(g, x, 1.4 * k, x, 1.64 * k, 0.8, INK); }
        slab(g, -1.28, -1.8, 1.38 * k, 1.62 * k, deck, 0.7); seg(g, -1.3, 1.4 * k, -1.78, 1.6 * k, 0.8, INK); seg(g, -1.3, 1.6 * k, -1.78, 1.4 * k, 0.8, INK);
        slab(g, -2.5, -3.2, 1.12 * k, 1.28 * k, dark, 0.6); slab(g, -3.4, -3.54, 0.5 * k, 0.86 * k, dark, 0.7);
      });
      tool(g, 1.8, 0.7, 1.5); rope(g, [[0.6, -1.5], [-0.4, -1.52], [-1.1, -1.48]]); slab(g, 1.94, 1.54, -1.38, -1.18, dark, 0.7);
      hatch(g, 2.36, 0.72, 0.34, deck, -Math.PI / 2); scope(g, 2.64, 0.5, pale); scope(g, 2.68, 0.76, pale); scope(g, 2.6, 1.0, pale);
      slab(g, -1.78, -3.36, -1.1, 1.1, top, 0.8);
      mesh(g, -2.12, -3.04, -0.62, 0.62, base, 0.15); disc(g, -1.9, 0.7, 0.07, dark, 0.6); disc(g, -1.92, 0.26, 0.07, dark, 0.6); slab(g, -1.84, -1.98, -0.7, -0.24, dark, 0.6);
      turret(g, t, 0.2, (rc) => {
        // the basket, and what is in it
        smooth(g, sym([[-0.7, 0.98], [-0.7, 0.98], [-1.4, 0.96], [-1.72, 0.5], [-1.76, 0]])); fillStroke(g, 'rgba(38,42,29,0.4)', 0.9);
        slab(g, -0.98, -1.5, 0.1, 0.62, '#66694a', 0.7); slab(g, -1.02, -1.46, -0.7, -0.14, '#5a5c42', 0.7);
        for (const x of [-1.0, -1.3, -1.56]) { seg(g, x, -0.88, x, 0.88, 0.8, INK); } seg(g, -0.7, 0, -1.74, 0, 0.8, INK);
        tube(g, 2.3 + rc, 6.15 + rc, 0.18, top, 0.9); tube(g, 6.08 + rc, 6.2 + rc, 0.22, dark, 0.6);
        tube(g, 3.4 + rc, 4.2 + rc, 0.27, pale, 0.9); seg(g, 3.52 + rc, -0.13, 3.52 + rc, 0.13, 0.7, INK); seg(g, 4.08 + rc, -0.13, 4.08 + rc, 0.13, 0.7, INK);
        tube(g, 2.1 + rc, 3.4 + rc, 0.23, top, 0.8);
        const shell = sym([[1.68, 0.5], [1.46, 0.98], [0.9, 1.34], [0.3, 1.45], [-0.4, 1.3], [-0.92, 0.94], [-1.02, 0.4]]);
        smooth(g, shell); fillStroke(g, base, 1.3);
        smooth(g, sym([[1.3, 0.5], [1.1, 0.84], [0.6, 1.08], [0, 1.1], [-0.6, 0.84], [-0.76, 0.36]])); fillStroke(g, top, 0.6);
        camo(g, t, shell, [[BLACK, [[1.2, 0.7], [0.4, 0.9], [-0.1, 1.6], [1.0, 1.6]]], [EARTH, [[0.9, -1.5], [0.1, -1.5], [-0.2, -0.9], [0.9, -0.9]]], [BLACK, [[-0.4, -1.4], [-1.1, -0.9], [-0.9, -0.1], [-0.5, -0.5]]]]);
        smooth(g, sym([[1.42, 0.74], [1.42, 0.74], [1.7, 0.72], [1.74, 0.4]])); fillStroke(g, '#565842', 0.8);                       // canvas
        for (const y of [-0.5, -0.25, 0, 0.25, 0.5]) { seg(g, 1.44, y, 1.68, y, 0.6, INK); }
        pane(g, [[2.36 + rc, -0.26], [2.36 + rc, 0.26], [2.2 + rc, 0.5], [1.68, 0.68], [1.68, -0.68], [2.2 + rc, -0.5]], pale, 1);   // mantlet
        slab(g, 1.8, 2.36 + rc, -0.46, -0.2, dark, 0.7); g.fillStyle = GLASS; g.fillRect(2.28 + rc, -0.42, 0.06, 0.18);
        two((k) => { slab(g, 1.18, 0.96, 0.82 * k, 1.04 * k, dark, 0.7); smokes(g, 0.26, -0.46, 1.23 * k, 4, k); mast(g, -0.72, 0.66 * k); });
        cupola(g, 0.12, 0.52, 0.38, deck, pale, 8); slab(g, 0.76, 0.6, 0.42, 0.64, dark, 0.7);
        hatch(g, 0.16, -0.56, 0.35, deck, Math.PI); mg(g, 0.42, -0.34, 0.8); dot(g, 0.72, 0, 0.06); dot(g, -0.42, 0, 0.05);
        balkenkreuz(g, -0.24, 0, 0.24);
      });
    },
  },

  /**
   * Tiger I Ausf. E. Hull 6.32 x 3.56 m, square everywhere, the superstructure out over the
   * tracks. Horseshoe turret with a drum cupola and a stowage bin on its back; radiator
   * grilles either side of the engine hatch, air cleaners in the rear corners; 8.8 cm KwK 36.
   */
  tiger1: {
    L: 6.32, W: 3.58,
    T: { px: 0, f: 1.4, b: 1.33, hw: 1.3 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = tones(t, SAND);
      const out = sym([[3.16, 1.6], [3.1, 1.79], [-3.1, 1.79], [-3.16, 1.6]]);
      two((k) => { slab(g, -3.12, -3.4, 0.22 * k, 0.56 * k, dark, 0.8); disc(g, -3.26, 0.39 * k, 0.1, '#4a4038', 0.7); });         // exhausts
      hull(g, t, out, base, { tracks: { x0: -3.1, x1: 3.1, w: 0.24, half: 1.79 } });
      pane(g, sym([[3.02, 0.92], [2.3, 0.96], [2.3, 0]]), dark, 0.7);                                        // nose
      pane(g, sym([[2.3, 1.5], [-3.02, 1.5], [-3.02, 0]]), deck, 0.9);
      camo(g, t, out, [
        [GREEN, [[2.9, -1.9], [1.7, -1.4], [1.6, -0.5], [3.0, -0.9]]], [BROWN, [[2.5, 0.5], [1.5, 0.3], [0.9, 1.4], [2.2, 1.9]]],
        [GREEN, [[0.6, 1.9], [-0.7, 1.3], [-1.3, 1.4], [-0.6, 2.0]]], [BROWN, [[0.4, -1.9], [-0.9, -1.4], [-2.0, -1.5], [-1.2, -2.0]]],
        [GREEN, [[-1.7, 0.3], [-2.9, 0.2], [-3.3, 1.2], [-2.0, 1.2]]],
      ]);
      two((k) => {
        slab(g, 3.14, 2.36, 0.98 * k, 1.76 * k, base, 0.9); seg(g, 2.9, 1.0 * k, 2.9, 1.74 * k, 0.6);          // front mudguards
        lamp(g, 2.46, 1.3 * k, dark, 0.12); hook(g, 2.94, 0.74 * k);
        disc(g, 1.72, 0.98 * k, 0.32, deck, 0.8); disc(g, 1.72, 0.98 * k, 0.24, top, 0.6); scope(g, 1.86, 0.98 * k, dark); seg(g, 1.72, 0.66 * k, 1.72, 0.58 * k, 1.6, INK);
        louvre(g, -1.34, -1.92, 0.68 * k, 1.36 * k, 5, dark); louvre(g, -2.3, -2.86, 0.68 * k, 1.36 * k, 5, dark);
        disc(g, -2.1, 1.02 * k, 0.09, top, 0.6);
        rope(g, [[1.9, 1.62 * k], [0.4, 1.6 * k], [-1.4, 1.62 * k], [-2.4, 1.58 * k]]);
        for (const x of [1.2, 0, -1.2, -2.2]) { seg(g, x, 1.7 * k, x, 1.78 * k, 0.9, INK); }
        slab(g, -2.74, -3.1, 1.42 * k, 1.74 * k, dark, 0.8); disc(g, -2.92, 1.5 * k, 0.12, base, 0.7);          // air cleaners
        slab(g, 2.1, 1.96, 1.36 * k, 1.48 * k, dark, 0.6);
      });
      seg(g, -1.16, -1.5, -1.16, 1.5, 0.8, INK);
      slab(g, 2.18, 2.32, -0.86, -0.34, dark, 0.7); disc(g, 2.3, 0.66, 0.16, deck, 0.8); seg(g, 2.36, 0.66, 2.74, 0.66, 1.6, INK);     // visor, bow gun
      slab(g, -1.3, -2.9, -0.52, 0.52, top, 0.8); disc(g, -1.72, 0, 0.18, deck, 0.8); dot(g, -1.72, 0, 0.06);                      // engine hatch
      disc(g, -2.56, -0.24, 0.11, deck, 0.7); disc(g, -2.56, 0.24, 0.11, deck, 0.7); tool(g, 1.3, 0.2, 1.36); tool(g, 0.9, -0.3, -1.36, 0.2);
      turret(g, t, 0, (rc) => {
        tube(g, 2.9 + rc, 4.94 + rc, 0.17, top, 0.9); tube(g, 2.2 + rc, 3.0 + rc, 0.22, top, 0.8); tube(g, 2.9 + rc, 3.04 + rc, 0.26, dark, 0.7);
        tube(g, 1.6 + rc, 2.3 + rc, 0.32, pale, 0.9);
        tube(g, 4.82 + rc, 4.95 + rc, 0.21, dark, 0.7); brake(g, 4.92 + rc, 0.42, 0.33, pale, 2);
        smooth(g, sym([[-1.1, 0.72], [-1.1, 0.72], [-1.5, 0.66], [-1.66, 0.4], [-1.68, 0]])); fillStroke(g, dark, 1);                        // Gepäckkasten
        seg(g, -1.44, -0.6, -1.44, 0.6, 0.7); dot(g, -1.54, 0.3, 0.04); dot(g, -1.54, -0.3, 0.04);
        const shell = sym([[1.24, 1.0], [1.24, 1.0], [0.8, 1.22], [0.2, 1.34], [-0.5, 1.28], [-0.98, 0.98], [-1.18, 0.5], [-1.22, 0]]);
        smooth(g, shell); fillStroke(g, base, 1.3);
        smooth(g, sym([[1.14, 0.9], [1.14, 0.9], [0.74, 1.08], [0.18, 1.18], [-0.46, 1.12], [-0.88, 0.84], [-1.04, 0.42], [-1.08, 0]])); fillStroke(g, top, 0.6);
        camo(g, t, shell, [[GREEN, [[1.2, 0.3], [0.3, 0.1], [0, 1.0], [0.9, 1.4]]], [BROWN, [[0.7, -1.4], [-0.3, -1.4], [-0.2, -0.9], [0.8, -0.8]]], [GREEN, [[-0.6, -0.3], [-1.3, -0.5], [-1.2, 0.4], [-0.7, 0.5]]]]);
        slab(g, 1.16, 1.4 + rc * 0.3, -1.0, 1.0, pale, 1); slab(g, 1.36 + rc, 1.66 + rc, -0.3, 0.3, top, 0.8);                            // mantlet
        dot(g, 1.32, 0.4, 0.05); dot(g, 1.32, -0.44, 0.045); dot(g, 1.32, -0.58, 0.045); seg(g, 0.64, -1.02, 0.64, 1.02, 0.6);
        cupola(g, -0.46, -0.56, 0.42, deck, pale, 5, DARK);
        slab(g, 0.42, 0.02, 0.4, 0.86, deck, 0.8); rail(g, 0.34, 0.5, 0.1, 0.5); scope(g, 0.54, 0.6, pale);                                 // loader
        disc(g, -0.5, 0.18, 0.15, deck, 0.7); dot(g, -0.5, 0.18, 0.05);
        two((k) => { smokes(g, 0.86, 0.6, 1.26 * k, 3, k); hook(g, 0.9, 0.74 * k); });
        links(g, -0.36, 0.5, 1.12, 1.26, 4); disc(g, -0.8, 0.9, 0.13, dark, 0.7);
        balkenkreuz(g, -0.82, 0.5, 0.19);
      });
    },
  },

  /**
   * Panzer IV Ausf. G. Hull 5.92 x 2.88 m; Schürzen plates hang off the sides (3.33 m) on
   * brackets, and a second set wraps the faceted turret, open at the front. Track guards
   * covered in stowage, slatted intakes either side of the engine; 7.5 cm KwK 40.
   */
  pz4: {
    L: 5.94, W: 3.33,
    T: { px: -0.38, f: 1.2, b: 1.12, hw: 1.1 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = tones(t, SAND);
      const out = sym([[2.97, 1.3], [2.9, 1.47], [-2.9, 1.47], [-2.97, 1.3]]);
      hull(g, t, out, base, { tracks: { x0: -2.9, x1: 2.9, w: 0.28, half: 1.47 } });
      pane(g, sym([[2.82, 0.98], [-2.7, 1.0], [-2.7, 0]]), dark, 0.8);
      pane(g, sym([[2.82, 0.96], [1.86, 0.98], [1.86, 0]]), deck, 0.7);                                       // front deck
      pane(g, sym([[1.74, 1.22], [-1.4, 1.22], [-2.5, 1.12], [-2.5, 0]]), deck, 0.9);                          // superstructure
      camo(g, t, out, [
        [GREEN, [[2.9, -0.2], [2.0, -0.9], [1.5, -0.2], [2.2, 0.5]]], [BROWN, [[1.6, 0.7], [0.6, 0.6], [0.2, 1.5], [1.4, 1.6]]],
        [GREEN, [[0.4, -1.5], [-0.9, -1.4], [-1.1, -0.7], [0.2, -0.9]]], [BROWN, [[-1.2, -1.2], [-2.2, -1.5], [-2.9, -0.8], [-1.9, -0.4]]],
        [GREEN, [[-1.2, 0.5], [-2.1, 0.2], [-2.7, 1.0], [-1.6, 1.5]]],
      ]);
      two((k) => {
        slab(g, 2.94, 2.42, 1.02 * k, 1.46 * k, base, 0.8);
        slab(g, 2.66, 2.06, 0.5 * k, 0.86 * k, top, 0.7); dot(g, 2.36, 0.58 * k, 0.04); hook(g, 2.78, 0.36 * k);   // brake hatches
        slab(g, 1.6, 1.12, 0.42 * k, 0.92 * k, top, 0.8); seg(g, 1.36, 0.42 * k, 1.36, 0.92 * k, 0.6); dot(g, 1.5, 0.66 * k, 0.05);   // crew hatches
        louvre(g, -1.52, -2.2, 0.36 * k, 0.86 * k, 5, dark, true); louvre(g, -1.3, -2.36, 1.24 * k, 1.42 * k, 2, dark);
        lamp(g, 2.5, 1.24 * k, dark);
        disc(g, -2.68, 0.7 * k, 0.1, dark, 0.6);
      });
      disc(g, 1.82, 0.62, 0.15, top, 0.7); seg(g, 1.86, 0.62, 2.2, 0.62, 1.5, INK); slab(g, 1.72, 1.84, -0.78, -0.36, dark, 0.7);        // bow gun, visor
      tool(g, 1.0, 0.1, 1.34); slab(g, 0.6, 0, -1.24, -1.42, dark, 0.7); rope(g, [[1.7, -1.34], [1.2, -1.36], [0.8, -1.32]]); links(g, 1.98, 2.36, -0.4, 0.4, 2);
      links(g, 1.2, 1.9, 1.26, 1.42, 5); seg(g, -2.7, -0.62, -2.7, 0.62, 3.4, INK); seg(g, -2.7, -0.58, -2.7, 0.58, 1.8, '#6a5a48');  // muffler
      two((k) => {                                                                                          // Schürzen, on their brackets
        for (const x of [1.55, 0.52, -0.79, -1.98]) { seg(g, x, 1.2 * k, x, 1.56 * k, 1.2, INK); }
        pane(g, [[2.78, 1.52 * k], [2.45, 1.65 * k], [-2.5, 1.65 * k], [-2.5, 1.55 * k], [2.45, 1.55 * k]], pale, 0.8);
        for (const x of [1.5, 0.55, -0.45, -1.45]) { seg(g, x, 1.54 * k, x, 1.66 * k, 0.8, INK); }
      });
      turret(g, t, -0.38, (rc) => {
        tube(g, 2.3 + rc, 3.76 + rc, 0.15, top, 0.9); tube(g, 1.6 + rc, 2.4 + rc, 0.23, top, 0.8);
        tube(g, 3.62 + rc, 3.76 + rc, 0.2, dark, 0.7); brake(g, 3.74 + rc, 0.32, 0.28, pale, 2);
        const bay = sym([[1.24, 0.72], [0.78, 1.2], [-0.4, 1.28], [-1.2, 1.0], [-1.52, 0.5], [-1.52, 0]]);
        pane(g, bay, 'rgba(38,42,29,0.45)', 0.6);                                                             // shade between turret and skirt
        slab(g, -1.0, -1.42, -0.52, 0.52, dark, 0.8); seg(g, -1.2, -0.52, -1.2, 0.52, 0.7);                       // stowage bin
        const body = sym([[1.02, 0.58], [0.62, 0.9], [-0.62, 0.9], [-1.02, 0.56], [-1.02, 0]]);
        pane(g, body, base, 1.1); pane(g, sym([[0.9, 0.5], [0.54, 0.74], [-0.58, 0.74], [-0.9, 0.48], [-0.9, 0]]), top, 0.6);
        camo(g, t, body, [[GREEN, [[0.9, 0.1], [0.1, 0.2], [0.2, 1.0], [0.9, 0.9]]], [BROWN, [[0.4, -1.0], [-0.5, -1.0], [-0.4, -0.4], [0.3, -0.5]]]]);
        two((k) => {
          for (const [x0, y0, x1, y1] of [[0.7, 0.86, 0.86, 1.1], [0.1, 0.9, 0.14, 1.22], [-0.5, 0.9, -0.56, 1.2]]) { seg(g, x0, y0 * k, x1, y1 * k, 1.1, INK); }
          slab(g, 0.42, -0.02, 0.62 * k, 0.84 * k, deck, 0.7); hook(g, 0.66, 0.5 * k);
          for (const [c, w] of [[INK, 2.6], [pale, 1.2]]) {
            g.beginPath(); g.moveTo(1.24, 0.72 * k); for (const [x, y] of [[0.78, 1.2], [-0.4, 1.28], [-1.2, 1.0], [-1.52, 0.5], [-1.52, -0.02]]) { g.lineTo(x, y * k); } stroke(g, w, c);
          }
        });
        slab(g, 0.98, 1.36 + rc * 0.4, -0.38, 0.38, pale, 1); slab(g, 1.3 + rc, 1.66 + rc, -0.2, 0.2, top, 0.8); dot(g, 1.26, 0.27, 0.045); dot(g, 1.26, -0.28, 0.04);
        cupola(g, -0.5, 0, 0.38, deck, pale, 5, DARK); disc(g, 0.28, 0.3, 0.13, deck, 0.7); dot(g, 0.28, 0.3, 0.05); seg(g, 0.5, -0.72, 0.5, 0.72, 0.5);
        slab(g, 0.4, 0.2, -0.42, -0.24, dark, 0.6);
      });
      balkenkreuz(g, -2.4, 0, 0.2);
    },
  },

  /**
   * Jagdpanther (late). Panther hull, 6.87 x 3.42 m. The glacis runs straight up into a fixed
   * casemate; the 8.8 cm Pak 43 comes through a bolted collar, its roof littered with hatches,
   * periscopes and the gunner's curved sight slot. Aimed by turning the hull.
   */
  jagdpanther: {
    L: 6.87, W: 3.42,
    T: { px: 1, f: 2, b: 2, hw: 1.45 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = tones(t, SAND);
      const out = sym([[3.44, 1.6], [3.38, 1.71], [-3.05, 1.71], [-3.44, 1.4], [-3.44, 0]]);
      two((k) => {
        seg(g, -3.4, 0.28 * k, -3.74, 0.28 * k, 2.6, INK); seg(g, -3.4, 0.28 * k, -3.72, 0.28 * k, 1.2, '#6a5a48');
        slab(g, -3.36, -3.66, 0.62 * k, 1.1 * k, dark, 0.8);
      });
      hull(g, t, out, base, { tracks: { x0: -3.3, x1: 3.3, w: 0.24, half: 1.71 } });
      pane(g, sym([[3.36, 1.2], [2.74, 1.44], [1.7, 1.3], [-1.2, 1.3], [-3.3, 1.26]]), deck, 0.8);
      pane(g, sym([[3.36, 0.94], [2.74, 1.44], [1.36, 1.0], [1.36, 0]]), top, 0.8);                             // one plate, nose to roof
      two((k) => {                                                                                        // casemate sides
        pane(g, [[2.74, 1.44 * k], [1.36, 1.0 * k], [-1.08, 0.88 * k], [-1.42, 1.28 * k], [1.4, 1.36 * k]], k > 0 ? deck : dark, 0.8);
      });
      pane(g, sym([[1.36, 1.0], [-1.08, 0.88], [-1.08, 0]]), pale, 0.9);                                      // roof
      camo(g, t, out, [
        [GREEN, [[3.4, -0.4], [2.6, -1.2], [1.5, -1.3], [1.9, -0.4], [2.6, -0.1]]], [BROWN, [[3.3, 1.2], [2.4, 0.4], [1.5, 0.8], [1.0, 1.7], [2.4, 1.8]]],
        [GREEN, [[0.9, 0.2], [-0.2, 0], [-0.5, 1.1], [0.2, 1.8], [0.9, 1.2]]], [BROWN, [[0.8, -1.8], [0.2, -0.7], [-0.7, -0.6], [-0.9, -1.8]]],
        [GREEN, [[-1.2, -1.2], [-1.8, -0.2], [-2.6, -0.4], [-2.4, -1.8]]], [BROWN, [[-1.6, 0.4], [-2.6, 0.1], [-3.5, 0.6], [-2.6, 1.7]]],
      ]);
      two((k) => {
        slab(g, 3.44, 2.76, 0.94 * k, 1.68 * k, base, 0.9); seg(g, 3.24, 0.96 * k, 3.24, 1.66 * k, 0.6);
        louvre(g, -1.48, -1.78, 0.56 * k, 1.2 * k, 3, dark, true); louvre(g, -2.86, -3.14, 0.56 * k, 1.2 * k, 3, dark, true);
        fan(g, -2.32, 0.88 * k, 0.34, base);
        links(g, -3.1, -1.5, 1.4 * k - 0.1, 1.4 * k + 0.1, 8);
        for (const x of [1.5, 0, -1.3]) { seg(g, x, 1.5 * k, x, 1.7 * k, 0.8, INK); }
        seg(g, 2.2, 1.28 * k, 1.56, 1.08 * k, 1.1, INK);                                                       // interlocked plate edges
      });
      slab(g, -1.52, -2.62, -0.37, 0.37, deck, 0.8); two((k) => disc(g, -2.2, 0.18 * k, 0.12, top, 0.7)); disc(g, -2.98, 0.28, 0.12, top, 0.7); disc(g, -2.98, -0.3, 0.12, top, 0.7);
      tool(g, 1.3, 0.3, 1.5); slab(g, 0.98, 0.42, -1.42, -1.58, dark, 0.7); disc(g, 0.1, 1.5, 0.12, dark, 0.7); seg(g, 0, -1.5, -1.0, -1.5, 2.6, INK); seg(g, 0.04, -1.5, -0.96, -1.5, 1.2, dark);
      disc(g, 2.06, 0.9, 0.2, deck, 0.8); seg(g, 2.1, 0.9, 2.52, 0.9, 1.6, INK); lamp(g, 2.96, -1.24, dark); slab(g, 2.2, 2.02, -0.78, -0.6, dark, 0.7);
      const rc = -(t.recoil || 0) * 0.6;
      tube(g, 3.27 + rc, 6.02 + rc, 0.18, top, 0.9); tube(g, 2.3 + rc, 3.27 + rc, 0.25, top, 0.9); seg(g, 2.96 + rc, -0.12, 2.96 + rc, 0.12, 0.7, INK);
      tube(g, 5.92 + rc, 6.05 + rc, 0.23, dark, 0.7); brake(g, 6.0 + rc, 0.42, 0.34, pale, 2);
      slab(g, 2.72, 1.44, -0.58, 0.58, deck, 0.9);                                                           // bolted collar
      two((k) => { for (const x of [2.62, 1.54]) { for (const y of [0.16, 0.44]) { dot(g, x, y * k, 0.05); } } });
      pane(g, [[2.42 + rc, -0.16], [2.42 + rc, 0.16], [2.0, 0.32], [1.7, 0.34], [1.7, -0.34], [2.0, -0.32]], pale, 1);   // Saukopf
      // roof
      cupola(g, 1.02, 0.62, 0.3, deck, pale, 4, DARK); hatch(g, 0.36, 0.53, 0.28, top, 1.1); disc(g, -0.12, 0.73, 0.15, deck, 0.7); disc(g, -0.8, 0.6, 0.2, deck, 0.7); disc(g, -0.8, 0.6, 0.11, dark, 0.6);
      g.beginPath(); g.ellipse(1.26, -0.24, 0.62, 0.56, 0, 1.9, 3.7, false); g.ellipse(1.26, -0.24, 0.42, 0.36, 0, 3.7, 1.9, true); g.closePath(); fillStroke(g, dark, 0.8);   // sight slot
      slab(g, 0.96, 0.8, -0.56, -0.4, top, 0.7);
      disc(g, -0.26, 0.03, 0.19, deck, 0.8); dot(g, -0.26, 0.03, 0.07); disc(g, 0.42, -0.6, 0.12, deck, 0.7); hatch(g, -0.7, -0.48, 0.28, top, -2);
      slab(g, -1.1, -1.42, -0.34, 0.34, dark, 0.8); seg(g, -1.26, -0.34, -1.26, 0.34, 0.6);
      balkenkreuz(g, -0.3, 1.12, 0.18); balkenkreuz(g, -0.3, -1.12, 0.18);
    },
  },

  /**
   * Leopard 2A7+. Hull 7.72 m, 4.0 m wide over its bolt-on side armor. What sets it apart from
   * the older ones from above: the arrowhead of spaced armor either side of the gun, slab-sided
   * modules down the turret and hull, the long 120 mm L/55 (10.97 m over all), a remote machine
   * gun on the roof, the panorama sight behind the commander, and the cooling unit and racks behind.
   */
  leopard2: {
    L: 7.72, W: 4.0,
    T: { px: -0.1, f: 2.5, b: 2.95, hw: 1.74 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = tones(t, PLUS);
      const out = sym([[3.5, 1.3], [3.86, 1.5], [3.86, 1.98], [-3.1, 2.0], [-3.4, 1.8], [-3.86, 1.72], [-3.86, 0]]);
      hull(g, t, out, base, { tracks: { x0: -3.8, x1: 3.7, w: 0.2, half: 1.72 } });
      pane(g, sym([[3.62, 1.36], [2.95, 1.46], [2.6, 1.54], [-3.8, 1.54]]), deck, 0.8);
      pane(g, sym([[3.62, 1.36], [2.7, 1.46], [2.7, 0]]), pale, 0.8); pane(g, sym([[2.7, 1.46], [1.9, 1.52], [1.9, 0]]), top, 0.7);
      two((k) => {                                                                                       // mine-proof belly plate shows at the nose; bolted wedge on it
        pane(g, [[3.56, 0.08 * k], [3.5, 1.24 * k], [2.84, 1.32 * k], [2.84, 0.08 * k]], k > 0 ? top : pale, 0.8);
        for (const [x, y] of [[3.4, 0.2], [3.36, 1.12], [2.95, 0.2], [2.95, 1.2]]) { dot(g, x, y * k, 0.05); }
      });
      camo(g, t, out, [
        [SLATE, [[3.9, 0.5], [2.9, 0.1], [2.3, 1.3], [3.2, 2.1]]], [CLAY, [[3.3, -2.1], [2.4, -0.9], [1.5, -1.2], [1.7, -2.1]]],
        [SLATE, [[0.9, -2.1], [-0.5, -2.1], [-0.9, -1.3], [0.7, -1.2]]], [CLAY, [[0.6, 2.1], [-0.6, 1.2], [-1.8, 1.4], [-1.0, 2.1]]],
        [CLAY, [[-2.2, -0.4], [-3.2, -1.9], [-4.0, -0.9], [-3.1, 0.2]]], [SLATE, [[-2.4, 1.9], [-2.7, 0.5], [-3.9, 0.9], [-3.6, 2.0]]],
      ], true);
      two((k) => {
        for (const [x0, x1] of [[3.84, 2.5], [2.46, 1.2], [1.16, -0.1], [-0.14, -1.4], [-1.44, -2.5], [-2.54, -3.1]]) {   // side modules, each its own box
          slab(g, x0, x1, 1.6 * k, 1.99 * k, x0 > 1 ? top : base, 0.9); dot(g, x0 - 0.14, 1.8 * k, 0.04); dot(g, x1 + 0.14, 1.8 * k, 0.04);
        }
        lamp(g, 3.62, 1.44 * k, dark, 0.13); hook(g, 3.66, 0.6 * k);
        fan(g, -3.03, 0.6 * k, 0.5, deck, 14);
        louvre(g, -2.6, -3.7, 1.22 * k, 1.48 * k, 4, dark); slab(g, -3.62, -3.8, 0.2 * k, 0.9 * k, dark, 0.7);
      });
      slab(g, 2.62, 2.02, 0.18, 0.82, deck, 0.8); scope(g, 2.7, 0.34, pale); scope(g, 2.7, 0.64, pale);               // driver
      rope(g, [[1.6, -1.44], [0.2, -1.46], [-2.0, -1.42]]);
      turret(g, t, -0.1, (rc) => {
        tube(g, 2.3 + rc, 7.05 + rc, 0.17, top, 0.9); tube(g, 6.94 + rc, 7.1 + rc, 0.23, dark, 0.7);                    // L/55
        tube(g, 2.4 + rc, 3.5 + rc, 0.27, top, 0.8); tube(g, 4.2 + rc, 5.8 + rc, 0.23, top, 0.8); seg(g, 5.0 + rc, -0.11, 5.0 + rc, 0.11, 0.7, INK);
        tube(g, 3.45 + rc, 4.24 + rc, 0.35, pale, 0.9);
        const shell = sym([[2.92, 0.36], [2.0, 1.42], [1.62, 1.74], [-2.2, 1.76], [-2.5, 1.5], [-2.5, 0]]);
        pane(g, shell, base, 1.4);
        two((k) => {                                                                                                     // the arrowhead: outer face lit one side, shaded the other
          pane(g, [[2.92, 0.36 * k], [2.0, 1.42 * k], [1.62, 1.74 * k], [1.3, 1.34 * k], [1.66, 0.98 * k], [2.2, 0.36 * k]], k > 0 ? top : dark, 1);
          seg(g, 2.92, 0.36 * k, 1.5, 1.16 * k, 0.8, INK); seg(g, 2.46, 0.9 * k, 1.94, 0.66 * k, 0.8, INK);
          for (const [x0, x1] of [[1.24, 0.1], [0.06, -1.06], [-1.1, -2.2]]) { slab(g, x0, x1, 1.36 * k, 1.75 * k, k > 0 ? deck : base, 0.9); }   // side modules
        });
        pane(g, sym([[2.12, 0.42], [1.6, 0.98], [1.26, 1.3], [-2.4, 1.32], [-2.4, 0]]), top, 0.8);                      // roof, with its own plate bolted on
        camo(g, t, shell, [[SLATE, [[1.9, -0.2], [0.8, -0.5], [0.5, -1.8], [2.2, -1.6]]], [CLAY, [[2.0, 0.5], [1.0, 0.9], [1.1, 1.8], [2.4, 1.2]]], [CLAY, [[0.4, -1.8], [-0.2, -0.6], [-1.2, -0.8], [-0.9, -1.8]]], [SLATE, [[-0.4, 1.8], [-0.7, 0.5], [-1.7, 0.7], [-1.9, 1.8]]], [SLATE, [[-1.6, -0.2], [-2.5, 0.2], [-2.5, -1.2], [-1.9, -1.4]]]], true);
        slab(g, 1.95, 2.7 + rc * 0.4, -0.31, 0.31, pale, 1.1); seg(g, 2.3, -0.31, 2.3, 0.31, 0.7);                       // mantlet
        slab(g, 1.66, 1.1, 0.42, 0.92, dark, 0.9); g.fillStyle = GLASS; g.fillRect(1.55, 0.5, 0.07, 0.34);                 // gunner's sight, up on the roof
        cupola(g, 0.3, 0.62, 0.4, deck, pale, 8); hatch(g, 0.18, -0.62, 0.38, deck, Math.PI);
        disc(g, -0.42, 0.3, 0.26, dark, 0.9); slab(g, -0.54, -0.22, 0.14, 0.46, pale, 0.8); g.fillStyle = GLASS; g.fillRect(-0.3, 0.19, 0.06, 0.22);   // panorama sight
        disc(g, -0.62, -0.5, 0.33, dark, 0.9); slab(g, -0.86, -0.36, -0.78, -0.24, deck, 0.8); seg(g, -0.5, -0.5, 0.66, -0.5, 3, INK); seg(g, -0.5, -0.5, 0.62, -0.5, 1.4, '#6d7068'); slab(g, -0.52, -0.3, -0.98, -0.8, pale, 0.7); disc(g, -0.42, -0.28, 0.09, GLASS, 0.6);   // remote weapon station
        seg(g, -1.16, -1.3, -1.16, 1.3, 0.8, INK); seg(g, -1.16, 0, -2.4, 0, 0.7);
        slab(g, -1.34, -2.24, 0.2, 1.12, deck, 0.8); louvre(g, -1.42, -2.16, 0.32, 1.0, 5, dark);                          // cooling unit
        slab(g, -1.34, -2.24, -1.12, -0.2, deck, 0.8); disc(g, -1.8, -0.66, 0.24, dark, 0.7);
        two((k) => {
          smokes(g, -0.3, -1.1, 1.9 * k, 6, k);
          slab(g, -2.52, -2.94, 0.1 * k, 1.44 * k, 'rgba(38,42,29,0.4)', 0.9); for (const y of [0.4, 0.75, 1.1]) { seg(g, -2.52, y * k, -2.94, y * k, 0.6, INK); }   // racks
          mast(g, -2.3, 1.18 * k);
        });
        slab(g, -2.58, -2.88, -0.9, -0.3, '#7c7350', 0.7); slab(g, -2.58, -2.88, 0.4, 1.2, '#6a6f55', 0.7);
        balkenkreuz(g, 0.88, -0.02, 0.24);
      });
    },
  },

  /* ---------------------------------------------------------- Soviet */

  /**
   * IS-4 (Object 701). Hull 6.60 x 3.26 m. Angled nose plates between long mudguards; the
   * turret pinched at the mantlet and widest at the cupolas, its middle roof plate bolted on;
   * two finned fans with mesh behind them, fuel boxes on the rear corners; 122 mm D-25T.
   */
  is4: {
    L: 6.6, W: 3.26,
    T: { px: 0.37, f: 2.05, b: 1.3, hw: 1.22 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = tones(t, PINE);
      hull(g, t, sym([[3.3, 1.63], [-3.3, 1.63]]), base, { tracks: { x0: -3.3, x1: 3.3, w: 0.28, half: 1.63 } });
      pane(g, sym([[3.14, 0.74], [2.42, 0.78], [1.42, 1.42], [-1.85, 1.42], [-1.85, 0.76], [-3.12, 0.76]]), deck, 0.9);
      two((k) => {
        pane(g, [[3.14, 0], [3.14, 0.74 * k], [2.42, 0.78 * k], [1.9, 0.4 * k], [1.9, 0]], k > 0 ? top : deck, 0.7);           // nose, two faces
        pane(g, [[2.42, 0.78 * k], [1.42, 1.42 * k], [0.9, 1.2 * k], [1.9, 0.4 * k]], k > 0 ? deck : base, 0.7);
        slab(g, 3.3, 2.5, 0.78 * k, 1.61 * k, base, 0.9); rivets(g, 3.06, 0.86 * k, 3.06, 1.54 * k, 8);                       // mudguards
        smooth(g, [[2.96, 0.9 * k], [2.86, 0.9 * k], [2.84, 1.46 * k], [2.92, 1.5 * k], [2.98, 1.46 * k]]); fillStroke(g, dark, 0.7);
        hook(g, 2.92, 0.44 * k);
        fan(g, -0.97, 0.78 * k, 0.33, dark, 16); mesh(g, -1.34, -1.8, 0.36 * k, 1.08 * k, dark, 0.11);
        seg(g, -0.6, 1.16 * k, -1.84, 1.16 * k, 0.7); rivets(g, -0.62, 1.24 * k, -1.8, 1.24 * k, 8);
        slab(g, -1.9, -2.96, 0.8 * k, 1.48 * k, dark, 0.9); for (const x of [-2.16, -2.7]) { seg(g, x, 0.8 * k, x, 1.48 * k, 0.9, INK); } seg(g, -1.92, 1.14 * k, -2.94, 1.14 * k, 0.6);   // fuel boxes
        slab(g, -3.02, -3.3, 0.86 * k, 1.6 * k, base, 0.8);
        slab(g, 1.3, 0.5, 1.4 * k, 1.6 * k, dark, 0.7); slab(g, 0.44, -0.7, 1.4 * k, 1.6 * k, k > 0 ? dark : base, 0.7); louvre(g, -0.76, -1.8, 1.42 * k, 1.58 * k, 2, dark);
        pane(g, [[-2.0, 0.24 * k], [-2.42, 0.06 * k], [-2.42, 0.14 * k], [-2.04, 0.34 * k]], top, 0.6);
      });
      seg(g, 3.14, 0, 1.9, 0, 0.9, INK);
      rope(g, [[2.0, 0.84], [1.7, 1.06], [1.5, 1.2]]); disc(g, 2.26, -0.72, 0.13, dark, 0.8); lamp(g, 2.3, -0.72, dark, 0.09);
      slab(g, -0.9, -1.36, -0.24, 0.24, top, 0.8); mesh(g, -1.0, -1.2, -0.12, 0.12, dark, 0.09); disc(g, -1.56, 0, 0.13, top, 0.8); dot(g, -1.56, 0, 0.05);
      slab(g, -2.06, -2.7, -0.62, 0.62, top, 0.8); rivets(g, -2.12, -0.54, -2.64, -0.54, 4); rivets(g, -2.12, 0.54, -2.64, 0.54, 4); disc(g, -2.4, 0, 0.14, pale, 0.7); dot(g, -2.4, 0, 0.07);   // travel lock
      turret(g, t, 0.37, (rc) => {
        tube(g, 2.2 + rc, 5.62 + rc, 0.19, top, 0.9); pane(g, [[2.0 + rc, -0.17], [3.0 + rc, -0.1], [3.0 + rc, 0.1], [2.0 + rc, 0.17]], top, 0.8);
        pane(g, sym([[6.17 + rc, 0.13], [5.98 + rc, 0.2], [5.6 + rc, 0.12]]), pale, 0.9); seg(g, 5.98 + rc, -0.19, 5.98 + rc, 0.19, 1, INK); seg(g, 5.8 + rc, -0.15, 5.8 + rc, 0.15, 0.9, INK);   // brake
        const shell = sym([[2.04, 0.3], [1.86, 0.54], [0.44, 1.2], [-0.4, 1.2], [-0.98, 1.02], [-1.2, 0.6], [-1.26, 0]]);
        path(g, shell); fillStroke(g, base, 1.4);
        path(g, sym([[1.56, 0.42], [0.36, 0.94], [-0.36, 0.94], [-0.8, 0.78], [-0.98, 0.42], [-1.0, 0]])); fillStroke(g, top, 0.7);       // crown
        two((k) => {
          rail(g, 1.2, 0.72 * k, 0.8, 0.9 * k); rail(g, 0.5, 1.06 * k, 0.1, 1.08 * k); rail(g, -0.1, 1.06 * k, -0.5, 1.02 * k); rail(g, -0.96, 0.78 * k, -1.08, 0.4 * k);
          rivets(g, 1.34, 0.28 * k, 0.48, 0.28 * k, 8); disc(g, 0.7, 0.58 * k, k > 0 ? 0.16 : 0.12, deck, 0.7); dot(g, 0.7, 0.58 * k, 0.05);
        });
        slab(g, 1.42, 0.44, -0.24, 0.24, pale, 0.6);                                                               // bolted plate over the breech
        slab(g, 1.44, 1.94 + rc * 0.3, -0.44, 0.44, deck, 1); slab(g, 1.86 + rc * 0.3, 2.22 + rc, -0.27, 0.27, pale, 0.9);     // mantlet
        smooth(g, sym([[0.34, 0.5], [0.3, 0.66], [-0.1, 0.72], [-0.32, 0.6], [-0.34, 0.3]])); fillStroke(g, deck, 0.9);                // loader's double lid
        seg(g, 0, -0.68, 0, 0.68, 0.8, INK); disc(g, 0.12, 0.42, 0.12, pale, 0.7); disc(g, 0.12, -0.42, 0.18, pale, 0.7);
        cupola(g, -0.66, 0.3, 0.28, deck, pale, 7); scope(g, -0.34, 0.86, pale); disc(g, -0.62, -0.54, 0.1, dark, 0.6);
        disc(g, -0.2, 0, 0.1, dark, 0.7); seg(g, -0.2, 0, -1.2, -0.06, 1.5, INK); slab(g, -0.62, -0.92, -0.12, 0.04, '#4a4b40', 0.6);          // machine gun, stowed
        star(g, -0.02, 1.02, 0.17, '#c8322d');
      });
    },
  },

  /**
   * ISU-152 with the BL-10 (Object 247). Hull 6.77 x 3.07 m; six-sided casemate over the front
   * half, two ringed hatches with a sight between them, fuel drums strapped along the back,
   * slatted grille over the radiators; the gun sits right of centre and reaches 8.3 m ahead.
   */
  isu152: {
    L: 6.77, W: 3.07,
    T: { px: 1.1, f: 1.4, b: 1.5, hw: 1.3 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = tones(t, PINE);
      const gy = 0.28, rc = -(t.recoil || 0) * 0.6;                                       // gun line, right of centre
      hull(g, t, sym([[3.385, 1.5], [-3.385, 1.5]]), base, { tracks: { x0: -3.385, x1: 3.385, w: 0.28, half: 1.5 } });
      pane(g, sym([[3.3, 0.78], [2.6, 0.94], [1.4, 1.26], [-2.85, 1.22], [-3.28, 0.76]]), deck, 0.9);
      two((k) => {
        slab(g, 3.36, 2.54, 0.84 * k, 1.48 * k, base, 0.9); seg(g, 3.04, 0.86 * k, 3.04, 1.46 * k, 0.8); rivets(g, 3.2, 0.92 * k, 3.2, 1.4 * k, 4);
        hook(g, 3.18, 0.6 * k);
        mesh(g, -0.44, -1.5, 0.86 * k, 1.2 * k, dark, 0.1);
        slab(g, -1.6, -2.44, 0.98 * k, 1.2 * k, dark, 0.7);
        for (const x of [-0.45, -1.5]) {                                                       // fuel drums under their straps
          slab(g, x, x - 1.0, 1.18 * k, 1.53 * k, dark, 0.9); seg(g, x - 0.26, 1.18 * k, x - 0.26, 1.53 * k, 1.1, INK); seg(g, x - 0.74, 1.18 * k, x - 0.74, 1.53 * k, 1.1, INK);
          seg(g, x - 0.04, 1.27 * k, x - 0.96, 1.27 * k, 0.6, 'rgba(239,233,214,0.35)'); dot(g, x - 0.5, 1.36 * k, 0.05);
        }
        hatch(g, -2.98, 0.37 * k, 0.22, top, Math.PI); hook(g, -3.24, 0.64 * k);
        rail(g, 0.9, 1.4 * k, 0.4, 1.4 * k);
      });
      rope(g, [[2.4, -1.1], [2.1, -1.3], [1.7, -1.2], [1.4, -1.36]]); tool(g, 0.9, 0, -1.38); lamp(g, 2.5, -0.66, dark, 0.12);
      slab(g, -0.5, -1.56, -0.78, 0.78, top, 0.8); slab(g, -0.62, -1.46, -0.36, 0.36, deck, 0.7); fan(g, -1.03, 0, 0.29, base, 12);
      rivets(g, -0.6, 0.68, -1.46, 0.68, 4); rivets(g, -0.6, -0.68, -1.46, -0.68, 4); two((k) => disc(g, -1.44, 0.56 * k, 0.07, dark, 0.6));
      louvre(g, -1.62, -2.38, -0.86, 0.86, 8, dark, true); seg(g, -1.62, 0, -2.38, 0, 1.2, INK);
      const cm = sym([[2.55, 0.92], [1.42, 1.3], [-0.42, 1.12], [-0.42, 0]]);
      pane(g, cm, base, 1.4);                                                                  // casemate
      pane(g, sym([[2.55, 0.92], [1.88, 0.8], [1.88, 0]]), top, 0.7); two((k) => pane(g, [[2.55, 0.92 * k], [1.42, 1.3 * k], [1.4, 1.08 * k], [1.88, 0.8 * k]], k > 0 ? deck : dark, 0.7));
      pane(g, sym([[1.88, 0.8], [1.4, 1.08], [-0.4, 0.96], [-0.4, 0]]), top, 0.8);              // roof
      two((k) => { rail(g, 1.0, 1.16 * k, 0.6, 1.12 * k); rail(g, 0.36, 1.1 * k, -0.12, 1.06 * k); });
      rivets(g, 0.5, -0.94, 0.5, 0.94, 11); seg(g, 0.62, -0.98, 0.62, 0.98, 0.6);
      g.save(); g.translate(0, gy);
      tube(g, 2.9 + rc, 7.5 + rc, 0.24, top, 0.9); tube(g, 2.9 + rc, 4.9 + rc, 0.31, top, 0.9); seg(g, 4.7 + rc, -0.15, 4.7 + rc, 0.15, 0.8, INK);
      brake(g, 7.45 + rc, 0.83, 0.38, pale); g.fillStyle = INK;
      for (let i = 0; i < 4; i++) { g.fillRect(7.56 + i * 0.17 + rc, -0.15, 0.08, 0.11); g.fillRect(7.56 + i * 0.17 + rc, 0.04, 0.08, 0.11); }
      slab(g, 1.72, 2.06, -0.5, 0.5, deck, 0.8); rivets(g, 1.8, -0.4, 1.8, 0.4, 5);
      smooth(g, sym([[3.14 + rc, 0.18], [2.94 + rc, 0.4], [2.4, 0.46], [2.04, 0.44], [2.04, 0.2]])); fillStroke(g, pale, 1); seg(g, 2.46, -0.4, 2.46, 0.4, 0.7);   // mantlet
      g.restore();
      cupola(g, 1.22, 0.74, 0.31, deck, pale, 6); cupola(g, 1.34, -0.5, 0.33, deck, pale, 6);
      pane(g, [[1.18, 0.02], [1.24, 0.1], [1.18, 0.2], [1.0, 0.2], [0.94, 0.1], [1.0, 0.02]], dark, 0.7);              // sight port
      seg(g, 0.8, -0.86, 0.8, 0.86, 1.6, INK); seg(g, 0.8, -0.84, 0.8, 0.84, 0.6, pale);                              // rail the anti-aircraft gun runs on
      slab(g, 0.12, -0.4, -0.66, -0.06, deck, 0.8); two((k) => dot(g, 0.06, -0.36 + 0.14 * k, 0.05)); disc(g, -0.18, 0.62, 0.09, dark, 0.6);
      star(g, 0.14, 0.42, 0.24, '#c8322d');
    },
  },

  /**
   * Object 268. T-10 hull, 6.90 x 3.40 m, pike nose between wide mudguards. The casemate is
   * well forward, its sides leaning in; a rangefinder cupola on the roof, long boxes on the
   * track guards; 152 mm M-64 with bore evacuator and slotted brake.
   */
  obj268: {
    L: 6.9, W: 3.4,
    T: { px: 0.8, f: 1.6, b: 1.7, hw: 1.42 },
    draw(g, t) {
      const [base, deck, top, pale, dark] = tones(t, ['#4d5a3b', '#586644', '#65744f', '#76865f', '#434e34']);
      const rc = -(t.recoil || 0) * 0.6;
      two((k) => { slab(g, -3.42, -3.66, 0.2 * k, 0.7 * k, dark, 0.9); seg(g, -3.44, 0.45 * k, -3.64, 0.45 * k, 0.7); });   // rear drums
      hull(g, t, sym([[3.45, 1.7], [-3.35, 1.7], [-3.45, 1.55]]), base, { tracks: { x0: -3.4, x1: 3.45, w: 0.28, half: 1.7 } });
      pane(g, sym([[3.35, 0.12], [3.05, 0.86], [1.75, 1.44], [-2.2, 1.44], [-2.95, 0.98], [-3.36, 0.94]]), deck, 0.9);
      two((k) => {
        pane(g, [[3.35, 0], [3.35, 0.1 * k], [3.05, 0.86 * k], [1.8, 1.42 * k], [1.7, 1.2 * k], [2.2, 0]], k > 0 ? top : deck, 0.8);     // pike
        slab(g, 3.45, 2.76, 0.94 * k, 1.68 * k, base, 0.9); seg(g, 3.2, 0.96 * k, 3.2, 1.66 * k, 0.7); rivets(g, 2.9, 1.0 * k, 2.9, 1.6 * k, 6);
        lamp(g, 2.62, 0.82 * k, dark, 0.11); louvre(g, 2.8, 2.68, 0.7 * k, 0.94 * k, 3, dark); hook(g, 3.18, 0.5 * k); rope(g, [[3.1, 0.5 * k], [2.7, 0.62 * k], [2.3, 0.98 * k], [2.0, 1.16 * k]]);
        for (const [x0, x1] of [[1.4, 0.5], [0.42, -0.5], [-0.58, -1.5]]) { slab(g, x0, x1, 1.42 * k, 1.67 * k, dark, 0.8); dot(g, x0 - 0.2, 1.62 * k, 0.035); dot(g, x1 + 0.2, 1.62 * k, 0.035); }
        louvre(g, -1.16, -1.62, 0.48 * k, 1.28 * k, 5, dark, true); mesh(g, -1.7, -2.2, 0.48 * k, 1.28 * k, dark, 0.11);
        rivets(g, -2.3, 1.2 * k, -2.86, 0.9 * k, 5); seg(g, -2.3, 1.42 * k, -2.96, 0.96 * k, 0.8, INK);
        disc(g, -2.52, 0.62 * k, 0.12, top, 0.7); disc(g, -3.1, 0.44 * k, 0.14, top, 0.7);
      });
      slab(g, -1.08, -1.98, -0.38, 0.38, top, 0.8); rail(g, -1.3, 0.2, -1.7, 0.2); disc(g, -1.32, -0.14, 0.12, deck, 0.7); seg(g, -2.3, -1.4, -2.3, 1.4, 0.8, INK);
      slab(g, -2.7, -2.9, -0.24, 0.24, dark, 0.7);
      tube(g, 2.2 + rc, 5.25 + rc, 0.24, top, 0.9); tube(g, 4.32 + rc, 4.92 + rc, 0.36, pale, 0.9); seg(g, 4.44 + rc, -0.18, 4.44 + rc, 0.18, 0.8, INK); seg(g, 4.8 + rc, -0.18, 4.8 + rc, 0.18, 0.8, INK);
      brake(g, 5.2 + rc, 0.62, 0.36, pale); g.fillStyle = INK;
      for (let i = 0; i < 4; i++) { g.fillRect(5.28 + i * 0.13 + rc, -0.14, 0.06, 0.11); g.fillRect(5.28 + i * 0.13 + rc, 0.03, 0.06, 0.11); }
      const shell = sym([[2.42, 0.34], [2.3, 0.62], [1.45, 1.4], [0.5, 1.5], [-0.62, 1.34], [-0.92, 1.1], [-0.92, 0]]);
      path(g, shell); fillStroke(g, base, 1.4);                                                  // casemate
      two((k) => pane(g, [[2.42, 0.34 * k], [2.3, 0.62 * k], [1.45, 1.4 * k], [1.12, 1.04 * k], [1.7, 0.4 * k], [1.7, 0.34 * k]], k > 0 ? deck : dark, 0.7));   // cheeks
      const crown = sym([[1.7, 0.4], [1.12, 1.04], [0.42, 1.2], [-0.5, 1.08], [-0.78, 0.9], [-0.78, 0]]);
      pane(g, crown, top, 0.8);
      pane(g, [[2.9 + rc, -0.18], [2.9 + rc, 0.18], [2.56, 0.36], [2.0, 0.44], [2.0, -0.44], [2.56, -0.36]], pale, 1); seg(g, 2.52, -0.36, 2.52, 0.36, 0.7);   // mantlet
      two((k) => { rail(g, 0.9, 1.28 * k, 0.4, 1.34 * k); rail(g, 0.1, 1.34 * k, -0.4, 1.26 * k); hook(g, 1.36, 0.6 * k); });
      cupola(g, 0.12, 0.57, 0.36, deck, pale, 8); mg(g, 0.36, 0.86, 0.8);
      slab(g, 0.2, -0.04, -1.08, -0.14, dark, 0.8); g.fillStyle = GLASS; g.fillRect(0.12, -1.04, 0.05, 0.14); g.fillRect(0.12, -0.32, 0.05, 0.14);          // rangefinder, end to end
      disc(g, 0.02, -0.61, 0.3, deck, 0.8); hatch(g, 0.02, -0.61, 0.2, pale, Math.PI);
      hatch(g, 0.92, -0.42, 0.23, deck, Math.PI); scope(g, 1.24, -0.42, pale); scope(g, 1.22, 0.34, pale); disc(g, 0.82, 0.12, 0.13, deck, 0.7); dot(g, 0.82, 0.12, 0.05);
      slab(g, -0.5, -0.76, -0.4, 0.4, deck, 0.7); star(g, -0.42, 0.78, 0.2, '#c8322d');
    },
  },
};
