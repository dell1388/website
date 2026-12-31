/*
 * THE VINEYARD
 * ============
 * The third place where the 5v5 is fought, the largest, 880 by 680 m, in high summer: a gulch with an old town on its floor. Each side starts on
 * the slope of its own, one facing the other, and goes down into the town or round it. This file is its plan; summer.js puts it up.
 *
 *   the slopes      in the west and in the east, vines in tiers down them and terrace walls between. The starts lie half way down, and the
 *                   town hides them from each other
 *   the cliffs      a wall of rock along the top of both slopes and across the north: nobody gets up there, and there the map ends
 *   the old town    on the level floor of the gulch: four-cornered more or less, and nobody ever planned it. Crooked lanes that don't meet where
 *                   you would expect, a market square with a bell tower, two small yards. Its houses stand two to four storeys high
 *   the brook       dry in summer: from the north down past the town's west side and out in the south, a bed to drive along unseen
 *   the church      on a hill of its own, south of the town: it looks down into the lanes and over all the open ground
 *   the open south  wide country on both sides of that hill: a wine farm and folds in the west, olive groves, an old press and a ruined watchtower in the east
 *
 * Unlike the other two it isn't the same from both ends: what one side has, the other has something else for. How even that is was played out between crews.
 * Nothing is left to chance, though: every machine makes the same map (plot.js).
 */
import { nearLine, pointAt, hull, bbox, tooClose, rectPoly, insideConvex } from './base/world/geom.js';
import { makeRng, TAU } from './base/core/rng.js';
import { buildNav } from './base/world/nav.js';
import { M, STEEP, soft, line, off, layLand, plot } from './plot.js';
import { noise } from './valley.js';

export const SIZE = { w: 880, h: 680 };                                         // m
const HX = SIZE.w / 2, HZ = SIZE.h / 2;
/** m of land drawn past the edge, where nobody can go. */
export const PAST = 190;

/* ------------------------------------------------------------------ the plan: metres from the middle, x east, z south */

/** Where the five of each side stand before the start: [x, z, facing]. The middle one is yours. */
const STARTS = [
  [-312, -196, 0.12], [-319, -160, 0.06], [-323, -124, 0], [-323, -92, -0.06], [-320, -60, -0.12],
  [310, -198, Math.PI - 0.12], [319, -162, Math.PI - 0.06], [322, -126, Math.PI], [322, -93, Math.PI + 0.06], [320, -61, Math.PI + 0.12],
];

/** The foot of the cliffs, from the south-west round the north to the south-east. It runs on past the edge of the map at either end. */
export const CLIFF = line([[-660, 190], [-560, 130], [-486, 96], [-440, 66], [-419, 26], [-408, -30], [-410, -92], [-404, -150], [-396, -206], [-370, -254], [-322, -286], [-256, -297], [-186, -291], [-116, -302], [-44, -293], [30, -304], [104, -295], [178, -303], [252, -292], [316, -276], [366, -240], [392, -190], [404, -132], [407, -70], [402, -12], [414, 34], [440, 72], [492, 104], [566, 140], [660, 196]], 60);
/** m past the cliff; below zero, this side of it. */
const LID = [...CLIFF.map((p) => [p.x / M, p.y / M]), [900, 196], [900, -900], [-900, -900], [-900, 190]], LX = Float64Array.from(LID, (p) => p[0]), LZ = Float64Array.from(LID, (p) => p[1]);
const past = (x, z) => { if (z > 196) { return false; } let c = false; for (let i = 0, j = LX.length - 1; i < LX.length; j = i++) { const a = LZ[i], b = LZ[j]; if (a > z !== b > z && x < ((LX[j] - LX[i]) * (z - a)) / (b - a) + LX[i]) { c = !c; } } return c; };
export const beyond = (x, z) => (past(x, z) ? 1 : -1) * off(CLIFF, x, z, 500);
/** How high the slope below it is, m, from one end of the cliff to the other: [m along, m]. Next to nothing in the north. */
const RISE = (() => { const at = (x, z) => nearLine(CLIFF, x * M, z * M).s / M; return [[0, 7], [at(-440, 66), 9], [at(-408, -30), 14], [at(-396, -206), 14], [at(-322, -286), 6], [at(-186, -291), 1.5], [at(178, -303), 1.5], [at(316, -276), 6], [at(392, -190), 14], [at(402, -12), 14], [at(440, 72), 9], [CLIFF.total / M, 7]]; })();
const rise = (s) => { let i = 1; while (i < RISE.length - 1 && RISE[i][0] < s) { i++; } const [a, p] = RISE[i - 1], [b, q] = RISE[i]; return p + (q - p) * soft(s, a, b); };
const FOOT = 138;

/** The dry brook: down its middle; `hw`: m from there to the top of its bank; m deep. */
export const BROOK = { line: line([[-196, -296], [-186, -262], [-170, -204], [-178, -140], [-160, -76], [-150, -14], [-124, 46], [-98, 96], [-104, 152], [-84, 214], [-40, 262], [-22, 330], [6, 420], [10, 600]], 40), hw: 9, deep: 1.6 };

/** The town: about where its last houses stand. */
export const TOWN = [[-134, -214], [-92, -236], [-20, -228], [52, -240], [126, -226], [140, -168], [132, -96], [142, -44], [92, -24], [30, -32], [-30, -20], [-96, -28], [-132, -52], [-124, -120]];
const inside = (l, x, z) => { let c = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) { const [ax, az] = l[i], [bx, bz] = l[j]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) { c = !c; } } return c; };
/** Its lanes: down their middle; `hw`: m from there to the houses. */
export const LANES = [
  // from west to east, more or less
  [[[-152, -112], [-118, -126], [-84, -112], [-46, -124], [-8, -114], [24, -128], [58, -110], [96, -118], [124, -104], [156, -112]], 6],
  [[[-150, -186], [-116, -180], [-82, -194], [-52, -184], [-34, -172]], 5.4], [[[-34, -172], [4, -178], [34, -196], [72, -190], [104, -178], [154, -190]], 5.4],
  [[[-150, -60], [-112, -66], [-78, -56], [-40, -70], [-6, -62]], 5.4], [[[-6, -62], [26, -76], [62, -62], [98, -70], [152, -58]], 5.4],
  // and from north to south, none of them right through
  [[[-86, -252], [-92, -222], [-82, -194]], 5.2], [[[-98, -187], [-106, -158], [-100, -120]], 5.2], [[[-78, -114], [-70, -84], [-78, -56]], 5.2], [[[-104, -64], [-98, -40], [-104, -10]], 5.2],
  [[[-22, -246], [-14, -212], [-22, -174]], 5.2], [[[-34, -172], [-42, -148], [-30, -119]], 5.2], [[[-6, -62], [-14, -38], [-8, -8]], 5.6],
  [[[42, -256], [46, -226], [34, -196]], 5.2], [[[72, -190], [64, -156], [76, -114]], 5.2], [[[42, -119], [50, -92], [40, -70]], 5.2], [[[56, -64], [66, -40], [60, -8]], 5.2],
  [[[104, -178], [110, -146], [102, -116]], 5.2], [[[108, -108], [100, -90], [98, -70]], 5.2],
].map(([pts, hw]) => ({ line: line(pts, 30), hw }));
/** Where the houses stand back: the market, the cooper's yard, the washhouse. [x, z, half length, half width, turn]. */
export const SQUARES = [[2, -106, 25, 20, 0.12], [86, -192, 15, 12, -0.15], [-92, -62, 15, 12, 0.1]];

/** Roads outside. */
const HIGH_W = [[-323, -124], [-300, -118], [-268, -134], [-216, -122], [-152, -112]], HIGH_E = [[336, -126], [300, -135], [252, -116], [206, -124], [156, -112]];
const RING_W = [[-334, -52], [-314, 14], [-272, 62], [-214, 88], [-160, 86], [-98, 96], [-52, 72], [-26, 28], [-8, -8]], RING_E = [[334, -54], [322, 10], [284, 44], [226, 50], [166, 66], [112, 54], [62, 26], [60, -8]];
export const TRACKS = [
  [HIGH_W, 2.7], [HIGH_E, 2.7], [RING_W, 2.4], [RING_E, 2.4],
  [[[-326, -196], [-286, -230], [-236, -262], [-172, -268], [-86, -262], [-22, -260], [42, -268], [118, -262], [186, -268], [246, -252], [292, -228], [324, -198]], 2],                 // behind the town
  [[[-26, 28], [18, 44], [62, 26]], 2.4], [[[18, 44], [40, 66], [64, 96], [62, 134], [38, 152]], 2.1],                                                                       // up to the church
  [[[-272, 62], [-300, 118], [-286, 172], [-246, 204], [-184, 214], [-84, 214], [-20, 226], [46, 224], [112, 208], [160, 160], [166, 66]], 2.2],                               // the farm, and round the church
  [[[-246, 204], [-268, 262], [-256, 330], [-262, 470]], 2], [[[112, 208], [172, 240], [240, 236], [296, 204], [330, 140], [322, 10]], 2], [[[240, 236], [262, 290], [250, 340], [258, 480]], 2],
].map(([pts, hw]) => ({ line: line(pts, 50), hw }));

/** [x, z, half length, half width, height, which way it lies]: flat on top, running out softly; below zero, a hollow. */
const HILLS = [
  [10, 134, 104, 84, 18, 0.15], [-22, 122, 13, 11, -1.8, 0],                                                                        // the church's hill, and a dip in its shoulder
  [-236, -40, 32, 46, 4.2, 0.2], [-232, -198, 34, 24, 3.6, 0.6], [214, -44, 30, 42, 4, -0.25], [220, -196, 38, 22, 3.8, -0.5], [196, 6, 40, 20, 3.4, 0.2],       // on the floor of the gulch: something to drive behind
  [-330, 232, 70, 58, 9, 0.4], [-176, 268, 62, 34, 7.5, -0.2], [-200, 146, 36, 24, 4.5, 0.4], [-372, 122, 46, 40, 6, 0], [-108, 312, 44, 28, 5.5, 0.1],          // the south-west
  [336, 262, 60, 50, 10.5, -0.5], [176, 292, 66, 34, 7, 0.15], [232, 126, 44, 30, 6, -0.4], [380, 150, 40, 50, 6, 0.1], [90, 300, 34, 26, 5, 0],               // the south-east
  [-560, 330, 110, 150, 17, 0.2], [570, 340, 110, 160, 20, -0.2], [-180, 500, 200, 76, 15, 0.1], [220, 510, 220, 80, 18, -0.08],                            // past the edge, to look at
];

/** Vines. Tiers along the slopes: [from, to: m along the cliff from its western end; from, to: m below it]. And fields: [x, z, w, d, the way the rows run]. Nothing stops there. */
const mark = (x, z) => nearLine(CLIFF, x * M, z * M).s / M;
export const TIERS = [[-419, 40, -412, -2], [-409, -8, -410, -48], [-410, -58, -409, -104], [-405, -140, -399, -186], [-396, -200, -376, -246], [392, -190, 372, -232], [405, -136, 396, -178], [407, -64, 406, -106], [402, -6, 405, -54], [430, 58, 404, 8]].flatMap(([a, b, c, d], i) => [[9, 28], [40, 50], [70, 92], [102, 124]].filter((_, k) => (i * 7 + k * 3) % 8 !== 0).map(([p, q]) => { const s = mark(a, b), t = mark(c, d); return [Math.min(s, t), Math.max(s, t), p, q]; }));
export const VINES = [[-322, 236, 92, 50, 0.4], [-178, 274, 82, 38, -0.2], [-204, 138, 46, 30, 0.4], [-214, 32, 60, 30, 0.35], [334, 72, 50, 58, 0.1], [186, 296, 80, 30, 0.15], [-376, 300, 60, 44, -0.2]];
/** Woods and groves: [x, z, half length, half width, turn, kind]. */
const GROVES = [[258, 172, 46, 26, -0.4, 'olive'], [344, 292, 44, 26, -0.5, 'olive'], [206, 98, 26, 15, 0.1, 'olive'], [-396, 208, 26, 40, 0.1, 'pine'], [-128, 300, 32, 16, 0.1, 'olive'], [116, 268, 24, 20, 0.2, 'pine'], [400, 210, 22, 44, 0, 'pine'], [-250, -254, 30, 14, 0.4, 'pine'], [236, -262, 34, 14, -0.1, 'pine'], [-226, -6, 16, 14, 0, 'olive'], [-60, 176, 16, 20, 0.2, 'pine'], [-360, 40, 14, 20, 0.2, 'pine'], [364, 6, 14, 18, 0.2, 'pine'], [188, -78, 12, 20, 0.2, 'olive'], [-206, -92, 11, 18, 0.1, 'olive']];

/** Buildings by hand: [kind, x, z, w, d, turn]. */
const HOUSES = [
  ['church', 14, 122, 12, 25, 0.35],
  ['farm', -226, 178, 26, 11, 0.12], ['farm', -248, 158, 11, 18, 0.12], ['barn', -196, 197, 14, 9, 0.12], ['press', 196, 206, 16, 10, -0.35], ['barn', 178, 186, 11, 8.5, -0.35],                // the wine farm; the olive press
  ['barn', -196, -160, 13, 9, 0.25], ['barn', 190, -152, 12, 9, -0.2], ['barn', -192, 58, 12, 9, -0.1], ['barn', 246, 24, 13, 9, 0.15], ['barn', -62, 52, 11, 8.5, 0.4], ['barn', 112, 20, 12, 9, -0.2],
];
/** What is left of the watchtower: [x, z, radius]. */
export const RUIN = [340, 250, 5];
/** Half cover put where it is wanted: [kind, x, z, length m, which way it runs]. */
const COVER = [
  // round the church
  ['lowwall', -4, 98, 12, 0.2], ['lowwall', -14, 142, 12, 1.4], ['lowwall', 30, 158, 11, 2.9], ['lowwall', 46, 108, 12, 1.1], ['lowwall', -48, 118, 12, 1.5], ['lowwall', -8, 178, 12, 0.2], ['lowwall', 78, 150, 12, 1.7], ['lowwall', 14, 76, 12, 3.0], ['lowwall', 60, 182, 12, 2.6], ['lowwall', -44, 154, 11, 1.2],
  // before the town, west and east
  ['lowwall', -204, -96, 12, 1.5], ['lowwall', -210, -148, 12, 1.65], ['lowwall', -238, -70, 12, 1.4], ['lowwall', -252, -172, 12, 1.8], ['logs', -226, -112, 9, 1.4], ['bank', -200, -28, 11, 1.4], ['lowwall', -262, -14, 12, 1.2], ['lowwall', -212, -224, 11, 1.9], ['bank', -150, -136, 11, 1.5], ['lowwall', -148, -42, 12, 1.3], ['bank', -152, -206, 11, 1.7], ['lowwall', -240, -128, 11, 1.55], ['lowwall', -118, 6, 11, 0.9],
  ['lowwall', 192, -98, 12, 1.6], ['lowwall', 198, -142, 12, 1.5], ['lowwall', 176, -168, 11, 1.7], ['lowwall', 236, -78, 12, 1.7], ['lowwall', 246, -164, 12, 1.35], ['logs', 222, -108, 9, 1.8], ['bank', 184, -40, 11, 1.7], ['lowwall', 168, -20, 11, 1.4], ['lowwall', 254, -22, 12, 1.9], ['lowwall', 206, -226, 11, 1.2], ['bank', 166, -216, 11, 1.6],
  // the open south
  ['lowwall', -262, 130, 12, 0.2], ['lowwall', -180, 122, 12, 1.0], ['bank', -146, 186, 11, 1.5], ['lowwall', -220, 246, 12, 0.3], ['lowwall', -146, 246, 11, 1.4], ['lowwall', -306, 196, 12, 1.0], ['logs', -128, 124, 9, 0.7], ['bank', -338, 150, 11, 1.4], ['bank', -60, 246, 11, 0.4],
  ['lowwall', 134, 130, 12, 1.4], ['lowwall', 226, 156, 12, 2.7], ['bank', 146, 244, 11, 0.9], ['lowwall', 206, 262, 12, 2.9], ['lowwall', 300, 236, 12, 2.0], ['lowwall', 296, 118, 12, 1.4], ['logs', 116, 168, 9, 2.2], ['bank', 90, 250, 11, 2.6], ['lowwall', 268, 84, 12, 0.5],
];
/** In the lanes: carts and crates somebody left there: [x, z, facing]. */
const CARTS = [[16, -96, 0.5], [-16, -118, 1.3], [92, -186, 0.2], [-86, -68, 0.9], [-74, -186, 0.3], [30, -186, 0.5], [-18, -206, 1.7]];
/** What was left here by the last ones: [x, z, facing]. */
const WRECKS = [[-166, -92, 0.4], [168, -128, 2.6], [-66, 28, 1.0], [84, 60, 2.2], [-262, 96, 0.3], [150, 190, 1.2], [20, 262, 3.0], [-140, -238, 0.2], [146, -246, 2.9]];
/** Boulders: [x, z, radius m]. */
const ROCKS = [[-286, -66, 3], [-280, -186, 3.2], [284, -62, 3], [274, -196, 3.2], [-156, 20, 2.8], [146, -4, 2.8], [-120, 236, 3.2], [-318, 292, 3.4], [218, 190, 2.8], [300, 296, 3.2], [58, 262, 3], [-70, 118, 2.8], [96, 118, 3], [-386, 90, 3], [380, 108, 3.2], [-54, -276, 3], [82, -280, 3], [-404, 262, 3], [404, 290, 3]];

/** Names on the big map. */
export const PLACES = [['The market', 0, -84], ['The church', 14, 146], ['The wine farm', -226, 210], ['The press', 200, 226], ['The watchtower', 340, 270], ['The brook', -148, 0]];

/**
 * How the crews go about it (bots.js): [x, z] in metres from lookout to lookout, three ways of each kind for those who start in the north, the middle
 * and the south; a set for each side, since the ground isn't the same. `mid`: the z the starts lie about.
 */
const ROUTES = {
  mid: -124,
  west: {
    push: [[[-196, -206], [-116, -180], [-22, -176], [72, -190], [176, -190], [300, -180]], [[-216, -122], [-118, -126], [-8, -114], [100, -116], [206, -124], [310, -130]], [[-210, -60], [-112, -66], [-6, -62], [98, -70], [200, -60], [310, -70]]],
    middle: [[[-216, -122], [-84, -112], [-6, -108], [76, -114], [156, -112], [280, -130]], [[-210, -60], [-112, -66], [-40, -122], [58, -110], [102, -50], [206, -50], [300, -40]], [[-214, 88], [-62, 90], [18, 44], [112, 54], [226, 50], [326, -30]]],
    round: [[[-236, -262], [-86, -262], [52, -262], [176, -258], [292, -228], [330, -120]], [[-214, 88], [-104, 152], [-40, 226], [112, 208], [166, 66], [310, 0]], [[-300, 118], [-184, 214], [52, 219], [240, 236], [320, 130], [330, -30]]],
    ridge: [[[-238, -196], [-160, -250], [52, -262], [200, -200], [300, -140]], [[-238, -40], [-108, 40], [-24, 112], [60, 120], [190, 10]], [[-214, 88], [-60, 128], [6, 160], [80, 130], [226, 50]]],
  },
  east: {
    push: [[[196, -206], [104, -178], [4, -178], [-82, -194], [-190, -200], [-300, -190]], [[206, -124], [100, -116], [-8, -114], [-118, -126], [-216, -122], [-310, -124]], [[206, -50], [98, -70], [-6, -62], [-112, -66], [-210, -60], [-310, -70]]],
    middle: [[[206, -124], [76, -114], [2, -106], [-84, -112], [-152, -112], [-280, -124]], [[206, -50], [98, -70], [24, -128], [-46, -124], [-92, -60], [-210, -60], [-300, -46]], [[226, 50], [112, 54], [40, 70], [-52, 90], [-214, 88], [-320, -30]]],
    round: [[[246, -252], [118, -262], [-22, -260], [-172, -268], [-290, -232], [-326, -120]], [[226, 50], [160, 160], [52, 219], [-84, 214], [-160, 86], [-310, 0]], [[326, 10], [240, 236], [112, 208], [-84, 214], [-246, 204], [-318, 16]]],
    ridge: [[[222, -190], [120, -262], [-22, -260], [-180, -236], [-300, -140]], [[214, -40], [120, 70], [60, 120], [-24, 112], [-160, 60]], [[226, 50], [80, 130], [6, 160], [-60, 128], [-214, 88]]],
  },
};

/* ------------------------------------------------------------------ how high the land lies */

/** m, at (x, z), before slopes are eased. */
function raw() {
  const hills = HILLS.map(([x, z, l, w, a, r]) => [x, z, l, w, a, Math.cos(r), Math.sin(r), Math.max(l, w)]), box = bbox(TOWN);
  return (x, z) => {
    let y = 1.2 + (noise(x / 74 + 3, z / 74) - 0.5) * 2.6 + (noise(x / 31, z / 31 + 8) - 0.5) * 1.1;
    const n = nearLine(CLIFF, x * M, z * M), out = past(x, z) ? n.d / M : -n.d / M, h = rise(n.s / M), top = h * (out > 0 ? 1 : 1 - soft(-out, 8, FOOT)); y += top;
    for (const [cx, cz, l, w, a, c, s, R] of hills) { const ex = x - cx, ez = z - cz; if (ex > R || ex < -R || ez > R || ez < -R) { continue; } const u = (ex * c + ez * s) / l, v = (ez * c - ex * s) / w, d = u * u + v * v; if (d < 1) { y += a * (1 - d) * (1 - d); } }
    // the town lies level, at the bottom of it all
    const e = Math.max(box.x0 - x, x - box.x1, 0), f = Math.max(box.y0 - z, z - box.y1, 0); y = 0.6 + (y - 0.6) * soft(Math.hypot(e, f), 4, 52);
    const b = off(BROOK.line, x, z, 30); if (b < 24 && out < 0) { y -= BROOK.deep * (1 - soft(b, 2.5, BROOK.hw + 1.5)) * soft(-out, 2, 20); }
    if (out > 0) { const g = 1 - Math.abs(noise(x / 60 + 5, z / 60) * 2 - 1); y += 15 * soft(out, 0, 13) + (9 + 16 * g) * soft(out, 12, 120); }
    return -1 + (y + 1) * soft(Math.min(HX + PAST - Math.abs(x), HZ + PAST - Math.abs(z)), 4, 70);
  };
}

/* ------------------------------------------------------------------ what stands on it */

/** Everything solid, and all there is to draw: { world, art, trees, height, starts, routes, places }. */
export function layVineyard() {
  const rng = makeRng(19430909), trees = [], P = plot({ id: 'vineyard', size: SIZE, tracks: TRACKS, starts: STARTS, rng, twin: false }), { world, art, lots, px, put, fits: room, lot, low, rock, clear, stand } = P;
  const fits = (x, z, w, d, a, o) => beyond(x, z) < -7 - Math.max(w, d) / 2 && room(x, z, w, d, a, o);
  const lane = (x, z) => Math.min(...LANES.map((s) => off(s.line, x, z, 30) - s.hw)), open = (x, z) => SQUARES.some(([cx, cz, l, w, a]) => { const c = Math.cos(a), s = Math.sin(a), dx = x - cx, dz = z - cz; return Math.abs(dx * c + dz * s) < l && Math.abs(dz * c - dx * s) < w; });
  const near = (p, g) => { const b = bbox(p); return built.filter((s) => s.x0 < b.x1 + g && s.x1 > b.x0 - g && s.y0 < b.y1 + g && s.y1 > b.y0 - g && tooClose(p, s.poly, g)).length; };

  /* ---------------------------------------------------------------- the cliffs, and all that is behind them */
  for (let i = 0; i < CLIFF.length - 1; i++) {
    const p = CLIFF[i], q = CLIFF[i + 1]; if (Math.max(Math.abs(p.x), Math.abs(q.x)) > (HX + 40) * M && Math.min(Math.abs(p.x), Math.abs(q.x)) > (HX + 40) * M) { continue; }
    const out = (o, k) => [o.x / M + Math.sin(o.a) * k, o.y / M - Math.cos(o.a) * k]; world.addSolid(hull([out(p, 0), out(q, 0), out(p, 60), out(q, 60)].map(([x, z]) => px(x, z))), false);
  }
  // what of it there is to see is put up by summer.js: columns of points up its face, now that the land behind it is known
  const face = (height) => { for (let s = mark(-476, 90); s < mark(476, 94); s += 13) {
    const l = Math.min(13, mark(476, 94) - s), n = 5, mid = pointAt(CLIFF, (s + l / 2) * M), mx = mid.x / M, mz = mid.y / M, out = [Math.sin(mid.a), -Math.cos(mid.a)], at = Array.from({ length: n + 1 }, (_, i) => {
      const q = s + (l * i) / n, p = pointAt(CLIFF, q * M), nx = Math.sin(p.a), nz = -Math.cos(p.a), tall = 0.84 + 0.4 * noise(q / 21, 2.5) + 0.16 * noise(q / 6, 9.5), bay = (noise(q / 9 + 40, 1.5) - 0.5) * 1.7;
      return [[-0.7, -0.6], [0.1, 2.6], [0.9, 5.4], [1.3, 8.2], [2.9, 9.4], [3.5, 12.6], [6.4, 14.6], [14, 0]].map(([d, y], j) => {
        const e = d + (j && j < 7 ? bay + (noise(q / 3.1 + j * 7, j + 0.5) - 0.5) * 1.1 : 0), x = p.x / M + nx * e, z = p.y / M + nz * e, land = height(x + HX, z + HZ), foot = height(p.x / M - nx + HX, p.y / M - nz + HZ); return [x - mx, j === 7 ? 0.3 : j ? foot + y * tall - land : y, z - mz];
      });
    }); put('cliff', mx, mz, 16, 16, 0, null, { at, out });
  } };
  for (const c of [[-1, -1], [1, -1]]) { world.addSolid(hull([[c[0] * HX, -HZ], [c[0] * (HX - 70), -HZ], [c[0] * (HX - 24), -HZ + 70], [c[0] * HX, -HZ + 160]].map(([x, z]) => px(x, z))), false); }

  /* ---------------------------------------------------------------- the town: rows along every lane, then whatever fits behind them */
  put('belfry', 20, -112, 6, 6, 0.12, ''); put('hall', 2, -134, 21, 10, 0.1, ''); put('well', -8, -100, 3.6, 3.6, 0, 'low', { r: 1.8 * M });
  const built = world.solids.slice(-3), rows = [], stands = (x, z, w, d, a) => {
    if (!inside(TOWN, x, z) || open(x, z) || lane(x, z) < Math.min(w, d) / 2 - 1) { return false; } const c = Math.cos(a), s = Math.sin(a); for (const u of [-1, -0.5, 0, 0.5, 1]) { for (const v of [-1, 0, 1]) { const X = x + (u * w * c - v * d * s) / 2, Z = z + (u * w * s + v * d * c) / 2; if (lane(X, Z) < 0.2 || open(X, Z) || !inside(TOWN, X, Z)) { return false; } } }
    // against its neighbours or a tank's width off: nothing to get wedged in
    const p = rectPoly(...px(x, z), w * M, d * M, a); if (near(p, 0.15 * M) || near(p, 5.6 * M) !== near(p, 1.4 * M) || !fits(x, z, w, d, a, { gap: 0.15, road: 1 })) { return false; }
    put('casa', x, z, w, d, a, '', { floors: d < 7 || w < 7 ? 2 : rng.pick([2, 3, 3, 3, 4, 4]), tone: Math.floor(rng() * 7) }); built.push(world.solids[world.solids.length - 1]); rows.push({ x, z, w, d, a }); return true;
  };
  for (const s of LANES) { for (const side of rng() < 0.5 ? [-1, 1] : [1, -1]) { for (let m = 2; m < s.line.total / M - 2;) {
    let done = 0; for (let t = 0; t < 9 && !done; t++) {
      const k = 1 - t * 0.05, w = rng.range(8.5, 15) * k, d = rng.range(9, 13) * k, q = pointAt(s.line, (m + w / 2) * M), back = s.hw + 0.4 + (t % 3) * 0.8 + d / 2, a = q.a + rng.range(-0.05, 0.05) * (1 + t * 0.4); if (stands(q.x / M - Math.sin(q.a) * side * back, q.y / M + Math.cos(q.a) * side * back, w, d, a)) { done = w; }
    } m += done ? done + 0.35 : 1.4;
  } } }
  // behind them, wall to wall with what is there, until nothing more goes in
  for (let i = 0; i < 9000; i++) { const h = rows[Math.floor(rng() * rows.length)], k = i < 4000 ? 1 : 0.75, w = rng.range(8, 13) * k, d = rng.range(7.5, 11) * k, q = rng.int(0, 3), a = h.a + rng.range(-0.04, 0.04), c = Math.cos(h.a), s = Math.sin(h.a), u = q === 0 ? (h.w + w) / 2 + 0.5 : q === 1 ? -(h.w + w) / 2 - 0.5 : rng.range(-3, 3), v = q === 2 ? (h.d + d) / 2 + 0.5 : q === 3 ? -(h.d + d) / 2 - 0.5 : rng.range(-2, 2); stands(h.x + u * c - v * s, h.z + u * s + v * c, w, d, a); }
  // corners between houses that a tank gets into and not out of: walled gardens, 2 m by 2 m, a row of them at a time
  { const b = bbox(TOWN), S = 2, G = 3.1, nx = Math.ceil((b.x1 - b.x0) / S), nz = Math.ceil((b.y1 - b.y0) / S), at = (i, j) => [b.x0 + (i + 0.5) * S, b.y0 + (j + 0.5) * S], hit = (x, z) => { const [X, Y] = px(x, z); return world._hit(X, Y, () => true); }, wide = new Uint8Array(nx * nz), free = new Uint8Array(nx * nz), kept = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { const [x, z] = at(i, j), o = j * nx + i; if (hit(x, z)) { continue; } free[o] = 1; let ok = 1; for (let k = 0; k < 16 && ok; k++) { const q = (k / 8) * TAU, d = k < 8 ? G : G / 2; if (hit(x + Math.cos(q) * d, z + Math.sin(q) * d)) { ok = 0; } } wide[o] = ok; } }
    const [mx, mz] = [Math.floor((-4 - b.x0) / S), Math.floor((-114 - b.y0) / S)], next = [[mx, mz]], seen = new Set([mz * nx + mx]); while (next.length) { const [i, j] = next.pop(); for (let v = -2; v <= 2; v++) { for (let u = -2; u <= 2; u++) { if (Math.hypot(u, v) * S < G + 1.3 && i + u >= 0 && j + v >= 0 && i + u < nx && j + v < nz) { kept[(j + v) * nx + i + u] = 1; } } } for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + u, J = j + v, o = J * nx + I; if (I >= 0 && J >= 0 && I < nx && J < nz && wide[o] && !seen.has(o)) { seen.add(o); next.push([I, J]); } } }
    const shut = (i, j) => { const o = j * nx + i, [x, z] = at(i, j); return i < nx && free[o] && !kept[o] && inside(TOWN, x, z) && lane(x, z) > 0.8 && !open(x, z); }; for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { if (!shut(i, j)) { continue; } let n = 1; while (n < 5 && shut(i + n, j)) { n++; } const [x, z] = at(i, j); put('yard', x + ((n - 1) * S) / 2, z, n * S + 0.3, S + 0.3, 0, ''); i += n - 1; } } }
  for (const [x, z, a] of CARTS) { put('cart', x, z, 4.6, 2.1, a, 'low'); }

  /* ---------------------------------------------------------------- what stands outside, and cover */
  for (const [kind, x, z, w, d, a] of HOUSES) { put(kind, x, z, w, d, a, ''); lot(x, z, w, d, a); }
  { const [x, z, r] = RUIN; put('ruin', x, z, r * 2, r * 2, 0, '', { r: r * M }, Array.from({ length: 10 }, (_, i) => [Math.cos((i / 10) * TAU) * r, Math.sin((i / 10) * TAU) * r])); lot(x, z, r * 2, r * 2, 0); }
  for (const [k, x, z, l, a] of COVER) { low(k, x, z, l, a); }
  // terrace walls across the slopes, with gaps to drive through: cover on the way down
  for (const [m, step, shift] of [[33, 34, 0], [84, 31, 12], [112, 35, 4]]) { for (const [a, b] of [[mark(-440, 66), mark(-346, -272)], [mark(340, -262), mark(440, 72)]]) { for (let s = a + shift; s < b; s += step + rng.range(-4, 4)) { const p = pointAt(CLIFF, s * M), x = p.x / M - Math.sin(p.a) * m, z = p.y / M + Math.cos(p.a) * m, l = rng.range(10, 13); if (fits(x, z, l, 1.5, p.a, { gap: 9, road: 2, start: 10 })) { low('lowwall', x, z, l, p.a); } } } }
  for (const [x, z, a] of WRECKS) { put('wreck', x, z, 6.8, 3.5, a, ''); }
  for (const [x, z, r] of ROCKS) { rock(x, z, r); }
  for (let i = 0; i < 1100; i++) {
    const x = rng.range(-HX + 16, HX - 16), z = rng.range(16 - HZ, HZ - 14), a = rng() * Math.PI, l = rng.range(8, 11), roll = rng(); if (inside(TOWN, x, z) || off(BROOK.line, x, z, 20) < 14 || !fits(x, z, l, 3, a, { gap: 27, road: 3 })) { continue; }
    if (roll < 0.28) { rock(x, z, rng.range(2.2, 3.4)); } else { low(roll < 0.72 ? 'lowwall' : roll < 0.86 ? 'logs' : 'trunk', x, z, l, a); }
  }
  for (let i = 0; i < 90; i++) {
    const x = rng.range(-HX, HX), z = rng.range(-HZ, HZ), r = 1.1 + rng() ** 2 * 2; if (inside(TOWN, x, z) || beyond(x, z) > -14 || off(BROOK.line, x, z, 20) < 12 || world.trackGap(x, z) < r + 1) { continue; }
    const [X, Y] = px(x, z), g = r * M + 16; if (world.solids.some((s) => X > s.x0 - g && X < s.x1 + g && Y > s.y0 - g && Y < s.y1 + g)) { continue; } put('crater', x, z, r * 2, r * 2, 0, null, { r: r * M });
  }

  /* ---------------------------------------------------------------- trees: { x, z (m from the corner), kind, n (which of its kind, and how it is turned) } */
  const height = layLand({ size: SIZE, past: PAST, raw: raw(), lots, twin: false, steep: (x, z) => (past(x, z) ? 1.7 : STEEP) }); face(height);
  const plant = (kind, x, z, r) => {
    const n = Math.floor(rng() * 1000), b = beyond(x, z); if ((b > -5 && b < 9) || world.trackGap(x, z) < r * 0.4 + 0.7 || off(BROOK.line, x, z, 20) < 7 || STARTS.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 11)) { return; }
    if (b < 0 && (!clear(x, z) || (inside(TOWN, x, z) && lane(x, z) < 1.5))) { return; } trees.push({ kind, x: x + HX, z: z + HZ, r, n });
  };
  for (const l of [HIGH_W, HIGH_E]) { const q = line(l, 50); for (let s = 16; s < q.total / M - 12; s += 9.5) { const c = pointAt(q, s * M); for (const k of [-1, 1]) { plant('cypress', c.x / M - Math.sin(c.a) * k * 5.4, c.y / M + Math.cos(c.a) * k * 5.4, 1.8); } } }
  for (const [x, z] of [[-6, 108], [2, 144], [34, 128], [36, 112], [24, 144], [-8, 126], [-262, 176], [-244, 190], [-206, 162], [216, 196], [206, 226], [328, 262], [354, 244]]) { plant('cypress', x, z, 2); }
  for (const [cx, cz, l, w, a, kind] of GROVES) { const c = Math.cos(a), s = Math.sin(a), step = kind === 'pine' ? 6 : 8.5; for (let u = -l; u <= l; u += step) { for (let v = -w; v <= w; v += step) { if ((u / l) ** 2 + (v / w) ** 2 > 1) { continue; } const du = u + rng.range(-1.2, 1.2), dv = v + rng.range(-1.2, 1.2); plant(kind, cx + du * c - dv * s, cz + du * s + dv * c, rng.range(2.7, 3.7)); } } }
  for (let i = 0; i < 260; i++) { const x = rng.range(-HX, HX), z = rng.range(-HZ, HZ); if (beyond(x, z) < 0) { plant(rng() < 0.55 ? 'olive' : rng() < 0.5 ? 'pine' : 'cypress', x, z, rng.range(2.5, 3.7)); } }
  for (let i = 0; i < 1500; i++) { const x = rng.range(-HX - 130, HX + 130), z = rng.range(-HZ - 130, HZ + 130), b = beyond(x, z); if (b > 9 ? noise(x / 34, z / 34) < 0.4 : Math.abs(x) < HX + 6 && Math.abs(z) < HZ + 6 || noise(x / 40 + 9, z / 40) < 0.48) { continue; } plant(rng() < 0.7 ? 'pine' : 'olive', x, z, rng.range(2.8, 4)); }

  const nav = buildNav(world, world.H); world.nav = { ...nav, path: (...a) => nav.path(...a) || [] };
  world.spawn = { x: px(...STARTS[2])[0], y: px(...STARTS[2])[1], angle: 0 };
  return { world, art, trees, height, starts: stand(), routes: ROUTES, places: PLACES };
}
