/*
 * THE CITY
 * ========
 * The real map (garrison/content/site.js, laid out by garrison/world/), stood up in 3D: the
 * same streets, rooms and houses in the same places, 8 px to the metre. What the 2D game knows only
 * as an outline gets a height here, so a shell can go over a low wall and not a house. What
 * stands in the country round the city is drawn by country.js; rubble and dragon's teeth close the way out.
 *
 * What stops a shell, a look or the camera is the very triangles you see (solid.js): a shell goes
 * through a window and over the low end of a broken wall. Squares are made nearest first, a little at
 * a time (work), so the page opens quickly; a line that crosses one not made yet makes it at once.
 * Hulls meet the outlines of the 2D map (world.solids), drawn to fit the same shapes (SOLID).
 *
 * x is east and z is south, as on the map; y is up.
 */
import { buildWorld, TILE } from './base/world/world.js';
import { buildNav } from './base/world/nav.js';
import { rectPoly, bbox, insideConvex, nearLine, lineNear } from './base/world/geom.js';
import { MAP, CHASE_LINE } from './base/content/site.js';
import { TONES as MAP_TONES, FONT } from './base/render/palette.js';
import { Ground } from './base/render/ground.js';
import { makeRng, TAU, clamp } from './base/core/rng.js';
import { Mesher, shade, mix } from './mesh.js';
import { ROUND } from './far.js';
import { Tris } from './solid.js';
import { hulk } from './tanks.js';
import { clearRange, SOLID_OUT, STAND_OUT, REACH_OUT, izba, edging, woods, Trees, Grass } from './country.js';
import { layHills, STEEP } from './hills.js';
import { peak } from './peak.js';
import { Group, Mesh, InstancedMesh, MeshLambertMaterial, BufferGeometry, Float32BufferAttribute, CanvasTexture, SRGBColorSpace, RepeatWrapping, Matrix4, Quaternion, Vector3, Color } from './vendor/three.js';

export const M = 8;                                     // px to the metre
const FLOOR = 3.2;                                      // m from one storey to the next
const T = TILE;
const CELL = 40;                                        // m: the squares meshes are cut into, so what is behind you isn't drawn
const BUMP = 0.5;                                                                // m: nothing on the ground itself is higher, hills apart
const WATER = -0.85, BED = -1.9, BANK = 6;              // m: the river, what is under it, and how far out from the bank the bed slopes
/** m of water in the middle of the river: tanks that may stand deeper than this (content/tanks.js `ford`) wade it. */
export const DEEP = WATER - BED;
/** The map's wall colours, dustier: what reads well as a small flat shape shouts as a house. */
const TONES = MAP_TONES.map((t) => t.map((c) => { const [r, g, b] = mix(c, '#9a9182', 0.3), l = r * 0.3 + g * 0.6 + b * 0.1; return [r, g, b].map((v) => l + (v - l) * 0.86); }));

/** The part of the map you can drive, in tiles, and how much more round it is only scenery. */
const AREA = { x: 0, y: 0, w: MAP.width, h: MAP.height };
const SCENERY = 7;

const seedOf = (a) => Math.floor((a.seed ?? Math.abs(Math.sin((a.x || a.poly[0][0]) * 12.9 + (a.y || a.poly[0][1]) * 78.2))) * 1e9) || 1;
export const metres = (poly) => poly.map(([x, y]) => [x / M, y / M]);
const middle = (p) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

export function buildBlock({ sharp = 1 } = {}) {
  const world = buildWorld();
  const x0 = AREA.x * T, y0 = AREA.y * T, x1 = x0 + AREA.w * T, y1 = y0 + AREA.h * T, m = SCENERY * T;
  const area = { x0, y0, x1, y1 }, far = { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
  world.edge = { x0: x0 + 6, y0: y0 + 6, x1: x1 - 6, y1: y1 - 6 };
  world.offMap = (x, y) => x < x0 + 6 || y < y0 + 6 || x > x1 - 6 || y > y1 - 6;
  const art = world.art.filter((a) => a.box.x1 > far.x0 && a.box.x0 < far.x1 && a.box.y1 > far.y0 && a.box.y0 < far.y1);
  const banks = edging(world, area, makeRng(1942));
  for (const a of art) { if (a.kind === 'house' && a.tone === 5 && world.countryAt(a.x, a.y)) { a.logs = true; } }
  refit(world, art);
  // no way there is an answer too: kept until they'd ask again, not looked for sixty times a second
  const nav = buildNav(world, CHASE_LINE - 1); world.nav = { ...nav, path: (...a) => nav.path(...a) || [] };

  const block = { world, area, far, prisms: [], group: new Group(), cells: [], tiles: [], jobs: [], small: sharp < 1 };
  const ground = block.ground = terrain(world, art, area, layHills(world, art, far));
  const things = [...art, ...banks];
  for (const a of things) { SOLID[a.kind]?.(a, block.prisms); }
  file(block);

  // the squares, and what stands in each
  const squares = new Map(), stone = masonry();
  for (const a of things) {
    if (!STAND[a.kind] && !FINE[a.kind]) { continue; }
    const [cx, cz] = a.x === undefined ? middle(metres(a.poly)) : [a.x / M, a.y / M], i = Math.floor(cx / CELL), j = Math.floor(cz / CELL), k = i * 1000 + j;
    if (!squares.has(k)) { squares.set(k, { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, things: [], box: [Infinity, Infinity, -Infinity, -Infinity], tris: null }); }
    const q = squares.get(k), b = a.box || bbox(a.poly), o = REACH[a.kind] ?? 1.5; q.things.push(a);
    q.box = [Math.min(q.box[0], b.x0 / M - o), Math.min(q.box[1], b.y0 / M - o), Math.max(q.box[2], b.x1 / M + o), Math.max(q.box[3], b.y1 / M + o)];
  }
  block.squares = [...squares.values()];
  for (const q of block.squares) {
    const job = { x: q.x, z: q.z, run() {
      const b = { m: new Mesher(), f: new Mesher(), t: new Mesher(), ground: { height: ground.dent }, rng: null }, runs = [];
      for (const a of q.things) { b.rng = makeRng(seedOf(a)); STAND[a.kind]?.(a, b); runs.push([b.m.tris, a.kind]); FINE[a.kind]?.(a, b); }
      // all of it was put up on the level; now it goes onto the hill
      const [x0, z0, x1, z1] = q.box; if (x1 > ground.hill.city.x1 || z0 < ground.hill.city.z0) { b.m.drape(ground.hill, runs); b.f.drape(ground.hill); b.t.drape(ground.hill); }
      q.tris = new Tris(b.m.pos, runs);
      const add = (m, cast) => { if (!m.tris) { return null; } const o = new Mesh(m.geometry(), stone); o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; block.group.add(o); return o; };
      block.cells.push({ x: q.x, z: q.z, main: add(b.m, true), fine: add(b.f, false), thin: add(b.t, true) });
    } };
    block.jobs.push(job);
    /** Make it now if it isn't there yet. */
    q.make = () => { const i = block.jobs.indexOf(job); if (i >= 0) { block.jobs.splice(i, 1); job.run(); } return q.tris; };
  }
  land(block, art, sharp);
  const distant = skyline(world, far); block.squares.push({ box: [-1e5, -1e5, 1e5, 1e5], tris: new Tris(distant.geometry.attributes.position.array, [[Infinity, 'house']]) });
  const posts = signs(art);
  const crags = peak(ground, area.x1 / M + 2); block.squares.push({ box: [area.x1 / M, -1e5, 1e5, 1e5], tris: new Tris(crags.geometry.attributes.position.array, [[Infinity, 'rock']]) });
  block.group.add(plain(world, far), distant, crags, water(world, far), ...posts.map((p) => p.group));
  block.group.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  const grown = art.filter((a) => a.kind === 'tree' || a.kind === 'pine');
  { // seen from the ground the forest needs more trunks than its picture from above
    const rng = makeRng(4242), [bx, by, bw, bh] = world.country.find((c) => c.id === 'forest').box;
    for (let i = 0; i < (sharp < 1 ? 700 : 1300); i++) {
      const x = (bx + rng() * bw) * T, y = (by + rng() * bh) * T, seed = rng(); if (world.countryAt(x, y)?.id !== 'forest' || y > world.pxH) { continue; }
      const den = Math.hypot(x - world.lair.x * T, y - world.lair.y * T) < world.lair.r * T + 20;
      if (den ||  world.roadGap(x, y) < 14 || nearLine(world.river.line, x, y).d < world.river.hw + 16 || [0, 1, 2, 3, 4].some((k) => world.isBlockedPx(x + (k && Math.cos(k * 1.57) * 10), y + (k && Math.sin(k * 1.57) * 10)))) { continue; }
      grown.push({ kind: 'pine', x, y, r: 24 + seed * 14, seed });
    }
  }
  for (let i = grown.length - 1; i >= 0; i--) { const a = grown[i], y = ground.hill(a.x / M, a.y / M); if (y > 24 + (a.seed || 0) * 9) { grown.splice(i, 1); } }          // above the tree line
  for (const a of grown) { a.out = world.countryAt(a.x, a.y)?.id; }
  for (const a of art) { if (a.kind === 'net') { for (let i = 0; i < 8; i++) { const q = (i / 8) * TAU + 0.39; grown.push({ kind: 'pole', x: a.x + Math.cos(q) * a.r * 1.06, y: a.y + Math.sin(q) * a.r * 0.87, r: 8, seed: i / 9 }); } } }
  block.trees = new Trees(grown, ground, block.group, posts, seedOf);
  block.grass = new Grass(world, ground, block.group, sharp < 1 ? 350 : 1100, sharp < 1 ? 28 : 46);
  block.fires = world.fires.filter((f) => f.x > far.x0 && f.x < far.x1 && f.y > far.y0 && f.y < far.y1).map((f) => ({ x: f.x / M, z: f.y / M, y: topAt(block, f.x / M, f.y / M) + ground.hill(f.x / M, f.y / M), k: f.k }));

  /** Make more of it, what is nearest to (x, z) first, for about `ms`. True while there is more to do within `reach` m. */
  block.work = (x, z, ms, reach = Infinity) => {
    const until = performance.now() + ms, d = (j) => Math.hypot(j.x - x, j.z - z);
    do {
      let best = -1, near = Infinity;
      block.jobs.forEach((j, i) => { const k = d(j); if (k < near) { near = k; best = i; } });
      if (best < 0 || near > reach) { return false; }
      block.jobs.splice(best, 1)[0].run();
    } while (performance.now() < until);
    return true;
  };

  /** Show what matters from here: `far` m of city, and the small stuff only close by. */
  block.show = (x, z, far, fine, cone) => {
    for (const c of block.cells) { const d = Math.hypot(c.x - x, c.z - z); if (c.main) { c.main.visible = d < far; } if (c.thin) { c.thin.visible = d < far; } if (c.fine) { c.fine.visible = d < fine * (c.fine.visible ? 1.1 : 1); } }
    for (const t of block.tiles) { const d = Math.hypot(t.x - x, t.z - z), n = d < (fine + 40) * (t.near.visible ? 1.08 : 1); t.near.visible = n; t.off.visible = !n && d < far + 60; }
    block.trees.show(x, z, Math.min(far, fine), far, cone); block.grass.show(x, z);
  };
  return block;
}

/** Outlines that are rougher on the flat map than what stands there: hulls get closer ones. The river's bridges get their parapets. */
function refit(world, art) {
  const gone = (p) => { for (const s of world.solids.filter((q) => q.poly === p)) { world.solids.splice(world.solids.indexOf(s), 1); for (let ty = Math.floor(s.y0 / T); ty <= Math.floor(s.y1 / T); ty++) { for (let tx = Math.floor(s.x0 / T); tx <= Math.floor(s.x1 / T); tx++) { const l = world.near(tx, ty); if (l && l.includes(s)) { l.splice(l.indexOf(s), 1); } } } } };
  clearRange(world, [art, world.art], gone);
  for (const a of art) {
    if (a.kind === 'silos') { gone(a.poly); for (const [x, z, r] of DRUMS) { world.addSolid(round({ x: a.x + x * M, y: a.y + z * M, r: r * M })); } world.addSolid(rectPoly(a.x + 9.9 * M, a.y, 3.4 * M, 9.4 * M)); }
    if (a.kind === 'bridge') { const [A, B, C, D] = a.poly; for (const [p, q] of [[A, D], [B, C]]) { world.addSolid(rectPoly((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.hypot(q[0] - p[0], q[1] - p[1]), 0.6 * M, Math.atan2(q[1] - p[1], q[0] - p[0])), 'low'); } }
  }
}
/** The silos' drums: [x, z, radius] in m from their middle. */
const DRUMS = [0, 1, 2, 3].flatMap((i) => [-1, 1].map((s) => [-8.5 + i * 5, s * 3, 2.7]));

/* ------------------------------------------------------------------ what stops a shell */

/** How far each kind of thing sticks out past its outline on the map, m. */
const REACH = { ...REACH_OUT, silos: 4, wreck: 3, tower: 4, stump: 2, post: 2, heap: 2.5, tent: 1 };

export const prism = (poly, h, kind, low = false) => {
  const p = poly.map(([x, y]) => [x / M, y / M]), b = bbox(p);
  return { poly: p, h, kind, low, x0: b.x0, z0: b.y0, x1: b.x1, z1: b.y1 };
};

/** Prisms filed by the squares they touch, for the rays. */
const PIT = 16;
function file(block) {
  const g = block.pits = new Map();
  block.prisms.forEach((p) => { for (let i = Math.floor(p.x0 / PIT); i <= Math.floor(p.x1 / PIT); i++) { for (let j = Math.floor(p.z0 / PIT); j <= Math.floor(p.z1 / PIT); j++) { const k = i * 4096 + j; let l = g.get(k); if (!l) { l = []; g.set(k, l); } l.push(p); } } });
  block.stamp = 0;
}

function topAt(block, x, z) {
  let h = 0;
  for (const p of block.pits.get(Math.floor(x / PIT) * 4096 + Math.floor(z / PIT)) || []) { if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1 && insideConvex(p.poly, x, z)) { h = Math.max(h, p.h * 0.6); } }
  return h;
}

/**
 * The first thing standing in the way of a straight line, from `o` along unit `d` for `max` m:
 * { t, x, y, z, nx, ny, nz, kind } or null. `kind` is null where it is the ground. `trees`: trunks count too.
 */
export function ray(block, o, d, max, { ground = true, trees = false } = {}) {
  let best = max, hit = null, n = null;
  const ix = 1 / (d.x || 1e-12), iz = 1 / (d.z || 1e-12);
  for (const q of block.squares) {
    const [x0, z0, x1, z1] = q.box, a = (x0 - o.x) * ix, b = (x1 - o.x) * ix, c = (z0 - o.z) * iz, e = (z1 - o.z) * iz;
    if (Math.max(Math.min(a, b), Math.min(c, e), 0) > Math.min(Math.max(a, b), Math.max(c, e), best)) { continue; }
    const h = (q.tris || q.make()).hit(o, d, best);
    if (h) { best = h.t; hit = h; n = h.n; }
  }
  if (trees) { const h = block.trees.hit(o, d, best); if (h) { best = h.t; hit = h; n = h.n; } }
  if (ground) { const t = block.ground.meet(o, d, best); if (t >= 0) { best = t; hit = 'ground'; n = block.ground.normal(o.x + d.x * t, o.z + d.z * t); } }
  if (!hit) { return null; }
  return { t: best, x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best, nx: n[0], ny: n[1], nz: n[2], kind: hit === 'ground' ? null : hit.kind, tree: hit.tree };
}

/* ------------------------------------------------------------------ the ground */

function terrain(world, art, area, hill) {
  const dents = [], a = { x0: area.x0 / M, z0: area.y0 / M, x1: area.x1 / M, z1: area.y1 / M };
  for (const q of art) {
    if (q.kind === 'crater') { dents.push({ x: q.x / M, z: q.y / M, r: q.r / M, d: -Math.min(0.62, (q.r / M) * 0.17) }); }
    if (q.kind === 'rubble') { dents.push({ x: q.x / M, z: q.y / M, r: (q.r / M) * 0.9, d: 0.22 }); }
  }
  // filed by 8 m squares: this is asked for tens of thousands of times
  const S = 8, files = new Map(), wet = new Set(), key = (x, z) => Math.floor(x / S) * 4096 + Math.floor(z / S);
  for (const q of dents) {
    const R = q.r * 1.45;
    for (let i = Math.floor((q.x - R) / S); i <= Math.floor((q.x + R) / S); i++) { for (let j = Math.floor((q.z - R) / S); j <= Math.floor((q.z + R) / S); j++) { const k = i * 4096 + j; if (!files.has(k)) { files.set(k, []); } files.get(k).push(q); } }
  }
  const river = world.river, bridges = art.filter((q) => q.kind === 'bridge').map((q) => metres(q.poly)), hw = river.hw / M, R = hw + S;
  for (const p of river.line) { for (let x = p.x / M - R; x <= p.x / M + R; x += S) { for (let z = p.y / M - R; z <= p.y / M + R; z += S) { wet.add(key(x, z)); } } }
  const none = [];
  const g = {
    wet, hill, top: WATER,
    /** How far below its bank the river bed is here; 0 on land and on a bridge. */
    river(x, z) {
      if (!wet.has(key(x, z))) { return 0; }
      const d = nearLine(river.line, x * M, z * M).d / M;
      if (d >= hw || bridges.some((b) => insideConvex(b, x, z))) { return 0; }
      return BED * Math.min(1, (hw - d) / BANK);
    },
    /** Metres of water over the bed here. */
    water(x, z) { return Math.max(0, WATER - g.river(x, z)); },
    /** The ground itself, bridges not counted: what is drawn. */
    land(x, z) { const d = wet.has(key(x, z)) ? nearLine(river.line, x * M, z * M).d / M : hw; return d < hw ? BED * Math.min(1, (hw - d) / BANK) : g.height(x, z); },
    /** What a track or a boot rests on. */
    height(x, z) { return hill(x, z) + g.dent(x, z); },
    /** Its bumps and holes alone, as if there were no hills. */
    dent(x, z) {
      const r = g.river(x, z);
      if (r) { return r; }
      const edge = Math.min(x - a.x0, a.x1 - x, z - a.z0, a.z1 - z);
      if (edge <= 0) { return 0; }
      let h = (Math.sin(x * 0.21 + z * 0.13) + Math.sin(z * 0.27 - x * 0.09 + 2)) * 0.05;
      if (wet.has(key(x, z))) { h = 0; }
      for (const q of files.get(key(x, z)) || none) {
        const dx = x - q.x, dz = z - q.z, R = q.r * 1.45;
        if (dx > R || dx < -R || dz > R || dz < -R) { continue; }
        const k = Math.hypot(dx, dz) / q.r;
        if (q.d > 0) { if (k < 1) { h += q.d * (1 - k * k); } }
        else if (k < 1) { h += q.d * (1 - k * k) + 0.09 * k * k; }
        else if (k < 1.45) { h += 0.09 * (1 - (k - 1) / 0.45); }
      }
      return h * Math.min(1, edge / 4);
    },
    /** What a shell meets: the ground, or the water. */
    surface(x, z) { return Math.max(WATER, g.height(x, z)); },
    normal(x, z) { const e = 0.3, y = g.surface(x, z), gx = (g.surface(x + e, z) - y) / e, gz = (g.surface(x, z + e) - y) / e, l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; },
    /** How far a line from `o` along unit `d` goes before it meets the ground, up to `max` m; -1 if it doesn't. */
    meet(o, d, max) {
      // streets have no hills over them, so a line that stays over them is soon done
      const c = hill.city, ex = o.x + d.x * max, ez = o.z + d.z * max, top = Math.max(o.x, ex) < c.x1 && Math.min(o.z, ez) > c.z0 ? BUMP : hill.top + BUMP, flat = Math.hypot(d.x, d.z), closing = (STEEP + 0.08) * flat - d.y;
      let t = 0;
      if (o.y > top) { if (d.y >= 0) { return -1; } t = (top - o.y) / d.y; }
      const end = d.y > 1e-6 ? Math.min(max, (top - o.y) / d.y) : max;
      for (let last = t; t <= end;) {
        const y = o.y + d.y * t - g.surface(o.x + d.x * t, o.z + d.z * t);
        if (y < 0) {
          let a = last, b = t;
          for (let i = 0; i < 9; i++) { const k = (a + b) / 2; if (o.y + d.y * k < g.surface(o.x + d.x * k, o.z + d.z * k)) { b = k; } else { a = k; } }
          return b;
        }
        if (y > BUMP && closing < 0.01) { return -1; }                      // it climbs faster than any hill
        last = t; t += Math.max(0.6, (y - BUMP) / Math.max(0.01, closing));
      }
      return -1;
    },
  };
  return g;
}

/** Fine value noise and wear, worked out in the shader from where a point is, so nothing looks smooth up close. */
const NOISE = `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }`;

function worn(material, body, extra = {}) {
  material.customProgramCacheKey = () => body;
  const names = Object.keys(extra).map((k) => `uniform sampler2D ${k};`).join(' ');
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, extra);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = position; vWn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vWn; ${names}${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${body}`);
  };
  return material;
}

/** Drawn from both sides, as a shell and an eye are stopped from both: a boarded window is as dark from the room as from the street. */
function masonry() {
  return worn(new MeshLambertMaterial({ vertexColors: true, side: 2, shadowSide: 1 }), `
    { float len = length(vWn), up = abs(vWn.y) / len;
      vec2 uv = up > 0.6 ? vWp.xz : vec2(dot(vWp.xz, normalize(vec2(-vWn.z, vWn.x) + 1e-5)), vWp.y);
      float far = clamp(1.0 - length(fwidth(uv)) * 9.0, 0.0, 1.0);
      float stain = vn(uv * 0.45) * 0.55 + vn(uv * 1.7 + 9.0) * 0.45;
      float k = 0.80 + 0.36 * stain + (vn(uv * 9.0) - 0.5) * 0.16 * far;
      if (len < 0.75) { k = 0.84 + 0.2 * stain + (vn(vec2(uv.x * 0.9, uv.y * 13.0)) - 0.5) * 0.34 * far; }                 // timber
      else if (up < 0.12) {
        vec2 b = vec2(uv.x / 0.62, uv.y / 0.27); b.x += 0.5 * mod(floor(b.y), 2.0); vec2 f = fract(b);
        float bare = smoothstep(0.46, 0.60, vn(uv * 0.33 + 31.0));
        float gap = max(step(0.90, f.x), step(0.84, f.y));
        k *= mix(1.0, mix(0.94 + 0.16 * h21(floor(b)), 0.70, gap), far * (0.25 + 0.75 * bare));
        k *= 0.74 + 0.26 * smoothstep(0.0, 1.6, vWp.y);
      }
      diffuseColor.rgb *= k; }`);
}

/**
 * The 2D game's own ground painting, laid on the bumps in tiles; a second picture says where the
 * streets are, and there the shader lays paving stones.
 */
function land(block, art, sharp) {
  const { world, far, ground } = block;
  const flat = new Set(['floor', 'rubble', 'chevron', 'track', 'redstar', 'ring', 'glow', 'river', 'rails', 'scorch', 'paint', 'banner', 'frontline', 'border', 'sheet', 'field', 'pond', 'den']);
  const lying = art.filter((a) => flat.has(a.kind)), craters = art.filter((a) => a.kind === 'crater'), painter = new Ground({ ...world, art: lying });
  const setts = settPicture(), W = far.x1 - far.x0, H = far.y1 - far.y0, nx = Math.round(W / 640), ny = Math.round(H / 640), w = W / nx, h = H / ny;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = far.x0 + i * w, y = far.y0 + j * h, wild = world.countryAt(x + w / 2, y + h / 2) || y + h / 2 < 0 || x + w / 2 > world.city.x1;
      block.jobs.push({ x: (x + w / 2) / M, z: (y + h / 2) / M, run() {
        const pad = 6, picture = (k, draw, alpha) => {
          const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
          const g = c.getContext('2d', { alpha }), sx = c.width / (w + pad * 2), sy = c.height / (h + pad * 2);
          g.setTransform(sx, 0, 0, sy, (pad - x) * sx, (pad - y) * sy); draw(g);
          const t = new CanvasTexture(c); t.anisotropy = 8; return t;
        };
        const map = picture(sharp * (wild ? 0.6 : 1), (g) => { painter.paint(g, x - pad, y - pad, x + w + pad, y + h + pad); scorch(g, craters.filter((a) => a.x > x - 90 && a.x < x + w + 90 && a.y > y - 90 && a.y < y + h + 90)); }, false);
        map.colorSpace = SRGBColorSpace;
        const mask = picture(wild ? 0.2 : 0.5, (g) => {
          g.fillStyle = '#000'; g.fillRect(x - 9, y - 9, w + 18, h + 18); g.strokeStyle = '#fff'; g.lineCap = 'butt';
          for (const r of world.roads) { const b = r.line.box; if (r.dirt || b.x1 < x - 80 || b.x0 > x + w + 80 || b.y1 < y - 80 || b.y0 > y + h + 80) { continue; } g.lineWidth = r.hw * 2 - 4; g.beginPath(); for (const p of r.line) { g.lineTo(p.x, p.y); } g.stroke(); }
        }, false);
        const mat = worn(new MeshLambertMaterial({ map }), `
          { vec2 uv = vWp.xz; float w = length(fwidth(uv)), near = clamp(1.0 - w * 7.0, 0.0, 1.0);
            float street = texture2D(uMask, vMapUv).r;
            float k = 0.90 + 0.20 * vn(uv * 0.8) + (vn(uv * 6.0) - 0.5) * 0.26 * near * (1.0 - street) + (vn(uv * 23.0) - 0.5) * 0.24 * clamp(1.0 - w * 22.0, 0.0, 1.0);
            k *= mix(1.0, texture2D(uSetts, uv / 4.2).r * 2.0, street);
            diffuseColor.rgb *= k * 0.94;
            float bare = smoothstep(17.0, 30.0, vWp.y + vn(uv * 0.06) * 12.0) * (1.0 - smoothstep(0.925, 0.965, normalize(vWn).y + (vn(uv * 0.3) - 0.5) * 0.07));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.16, 0.145) * (0.7 + 0.6 * vn(uv * 1.3)), bare * 0.85); }`, { uMask: { value: mask }, uSetts: { value: setts } });
        const X = x / M, Z = y / M, bw = w / M, bh = h / M, inset = [pad / (w + pad * 2), pad / (h + pad * 2)];
        const mesh = (step) => {
          const u = Math.max(1, Math.round(bw / step)), v = Math.max(1, Math.round(bh / step)), pos = [], nor = [], uv = [], idx = [], e = 0.3;
          for (let q = 0; q <= v; q++) {
            for (let p = 0; p <= u; p++) {
              const px = X + (bw * p) / u, pz = Z + (bh * q) / v, y0 = ground.land(px, pz);
              pos.push(px, y0, pz);
              const gx = (ground.land(px + e, pz) - y0) / e, gz = (ground.land(px, pz + e) - y0) / e, l = Math.hypot(gx, 1, gz); nor.push(-gx / l, 1 / l, -gz / l);
              uv.push(inset[0] + (p / u) * (1 - 2 * inset[0]), 1 - inset[1] - (q / v) * (1 - 2 * inset[1]));
              if (p < u && q < v) { const o = q * (u + 1) + p; idx.push(o, o + u + 1, o + 1, o + 1, o + u + 1, o + u + 2); }
            }
          }
          const b = new BufferGeometry();
          b.setAttribute('position', new Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new Float32BufferAttribute(nor, 3)); b.setAttribute('uv', new Float32BufferAttribute(uv, 2)); b.setIndex(idx);
          const o = new Mesh(b, mat); o.receiveShadow = true; o.matrixAutoUpdate = false; block.group.add(o); return o;
        };
        block.tiles.push({ x: X + bw / 2, z: Z + bh / 2, near: mesh(0.95), off: mesh(3) });
      } });
    }
  }
}

/** Paving stones, grey round the middle: darker and lighter than the street they lie on. */
function settPicture() {
  const c = document.createElement('canvas'), rng = makeRng(5), n = 16, s = 16; c.width = c.height = n * s;
  const g = c.getContext('2d'); g.fillStyle = '#585858'; g.fillRect(0, 0, c.width, c.height);
  for (let j = 0; j < n; j++) { for (let i = 0; i <= n; i++) { const v = Math.floor((i === n && j % 2 ? 128 : 116 + rng() * 26)); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * s - (j % 2) * (s / 2) + 1, j * s + 1, s - 2.4, s - 2.4); g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(i * s - (j % 2) * (s / 2) + 1, j * s + 1, s - 2.4, 2); } }
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8;
  return t;
}

/** Bare ground out to where the haze takes over: ash to the west, snow over the river. */
function plain(world, far) {
  const m = new Mesher(), R = ROUND, F = { x0: far.x0 / M, z0: far.y0 / M, x1: far.x1 / M, z1: far.y1 / M }, y = -2.3, ash = '#b9b2a2', snow = '#dcdad2';
  const top = world.riverX(far.y0) / M, end = world.riverX(far.y1) / M, q = (a, b, c, d, k) => m.quad([a, y, b], [c, y, b], [c, y, d], [a, y, d], [0, 1, 0], k);
  q(F.x0 - R, F.z0 - R, top, F.z0 + 1, ash); q(top, F.z0 - R, F.x1 + R, F.z0 + 1, snow); q(F.x0 - R, F.z1 - 1, Math.min(end, F.x1 + R), F.z1 + R, ash);
  q(F.x0 - R, F.z0, F.x0 + 1, F.z1, ash); q(F.x1 - 1, F.z0, F.x1 + R, F.z1, snow); q(F.x0, F.z0, F.x1, F.z1, ash);
  // a bank down to it, so the edge of the painted ground isn't a cliff
  const e = 26; for (const [a, b, c, d, nx, nz, k] of [[F.x0, F.z0, F.x0, F.z1, -1, 0, ash], [F.x1, F.z0, F.x1, F.z1, 1, 0, snow], [F.x0, F.z0, top, F.z0, 0, -1, ash], [top, F.z0, F.x1, F.z0, 0, -1, snow], [F.x0, F.z1, F.x1, F.z1, 0, 1, ash]]) { m.quad([a, 0, b], [c, 0, d], [c + nx * e, y, d + nz * e], [a + nx * e, y, b + nz * e], [nx * 0.1, 1, nz * 0.1], k); }
  const o = new Mesh(m.geometry(), new MeshLambertMaterial({ vertexColors: true })); o.receiveShadow = false;
  return o;
}

/** The river's top: one ribbon, ripples and ice drawn in the shader. */
function water(world, far) {
  const line = world.river.line.filter((p) => p.y > far.y0 - 200 && p.y < far.y1 + 200 && p.x < far.x1 + 200), hw = world.river.hw / M + 0.2, pos = [], nor = [], idx = [];
  line.forEach((p, i) => { for (const k of [-1, 1]) { pos.push(p.x / M - Math.sin(p.a) * hw * k, WATER, p.y / M + Math.cos(p.a) * hw * k); nor.push(0, 1, 0); } if (i) { const o = i * 2; idx.push(o - 2, o - 1, o, o - 1, o + 1, o); } });
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  const m = new Mesh(g, worn(new MeshLambertMaterial({ color: '#5f7c89', side: 2 }), `
    { vec2 p = vWp.xz; float far = clamp(length(fwidth(p)) * 1.2, 0.0, 1.0); float r = vn(vec2(p.x * 0.5, p.y * 2.2)) * 0.6 + vn(p * 3.1) * 0.4;
      float ice = smoothstep(0.60, 0.63, vn(p * 0.23) * 0.75 + vn(p * 0.9) * 0.25);
      diffuseColor.rgb = mix(diffuseColor.rgb * (0.72 + 0.5 * mix(r, 0.5, far)), vec3(0.72, 0.77, 0.77) * (0.9 + 0.12 * r), ice); }`));
  m.receiveShadow = true;
  return m;
}

/** Craters are real holes here; they only need their soot. */
function scorch(g, art) {
  for (const a of art) {
    if (a.kind !== 'crater') { continue; }
    const r = a.r * 1.9, q = g.createRadialGradient(a.x, a.y, 0, a.x, a.y, r);
    for (const [k, c] of [[0, 'rgba(52,45,36,0.72)'], [0.38, 'rgba(70,61,49,0.62)'], [0.56, 'rgba(104,93,76,0.4)'], [0.72, 'rgba(120,109,91,0.2)'], [1, 'rgba(120,109,91,0)']]) { q.addColorStop(k, c); }
    g.fillStyle = q; g.fillRect(a.x - r, a.y - r, r * 2, r * 2);
    const rng = makeRng(Math.floor(a.seed * 1e9) || 1); g.strokeStyle = 'rgba(66,57,45,0.22)'; g.lineWidth = a.r * 0.12;
    for (let i = 0; i < 11; i++) { const t = (i / 11) * TAU + rng() * 0.4, l = rng.range(1.2, 2.2) * a.r; g.beginPath(); g.moveTo(a.x + Math.cos(t) * a.r * 0.8, a.y + Math.sin(t) * a.r * 0.8); g.lineTo(a.x + Math.cos(t) * l, a.y + Math.sin(t) * l); g.stroke(); }
  }
}

/** What lies past the map, as shapes in the haze: more of the city to the west and south, woods to the north and east. */
function skyline(world, far) {
  const m = new Mesher(), rng = makeRng(7), cx = (far.x0 + far.x1) / 2 / M, cz = (far.y0 + far.y1) / 2 / M, rx = (far.x1 - far.x0) / 2 / M, rz = (far.y1 - far.y0) / 2 / M, c0 = world.city;
  for (let i = 0; i < 300; i++) {
    const a = (i / 300) * TAU + rng() * 0.02, k = rng.range(1.02, 1.6), c = Math.cos(a), s = Math.sin(a), e = Math.min(rx / Math.abs(c || 1e-6), rz / Math.abs(s || 1e-6));
    const x = cx + c * (e * k + 10), z = cz + s * (e * k + 10);
    if (x > c0.x1 / M || z < c0.y0 / M) { woods(m, rng, cx + c * (e * (1.02 + (k - 1.02) * 0.5) + 8), cz + s * (e * (1.02 + (k - 1.02) * 0.5) + 8), k > 1.3 ? 1.6 : 1); continue; }
    const w = rng.range(8, 20), d = rng.range(8, 14), h = rng.range(5, 13), tone = shade(TONES[rng.int(0, 4)][0], 0.62);
    m.box(-w / 2, 0, 0, h, -d / 2, d / 2, tone, { turn: a + 1.57 + rng.range(-0.3, 0.3), at: [x, 0, z] });
    m.box(0, w / 2, 0, h * rng.range(0.4, 1.1), -d / 2, d / 2, tone, { turn: a + 1.57, at: [x, 0, z] });
  }
  return new Mesh(m.geometry(), new MeshLambertMaterial({ vertexColors: true }));
}

/* ------------------------------------------------------------------ what stands on it */

const DARK = '#332e27', RUST = '#7a4a33', WOOD = '#4c3a2a', GLASS = '#3d4a50', LAMP = [1.9, 1.15, 0.42], SNOW = '#e6e5e0';

/** What a house is like: how many floors, how high it still stands. The same for the shells as for the eye. */
function houseOf(a) {
  const rng = makeRng(seedOf(a)), small = Math.min(a.w, a.h) / M < 9;
  if (a.logs) { return { rng, small: true, floors: 1, lo: 2.9, hi: 2.9, whole: true }; }
  if (a.state === 'roof') { const floors = small ? 1 : rng.pick([1, 2, 2]); return { rng, small, floors, lo: floors * FLOOR, hi: floors * FLOOR, whole: true }; }
  const floors = small ? 2 : rng.pick([2, 3, 3, 4]);
  return { rng, small, floors, lo: FLOOR * (small ? 1.05 : 1.3), hi: floors * FLOOR + 0.6 };
}
const wallOf = (a) => (a.broken ? [3.5, 7.6] : [3.1, 4.4]);

/**
 * A stretch of house front from p to q (m), `out` its outer side: bays of windows, floor by
 * floor, up to a broken edge that wanders between `lo` and `hi`.
 */
function front(m, rng, p, q, out, { lo, hi, thick = 0.5, tone, windows = 0.8, base = 0, whole: intact = false }) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(L / 2.9)), w = L / n, ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L;
  const [face, light, dark] = TONES[tone] || TONES[4];
  const P = (s, y, d = 0) => [p[0] + ux * s - out[0] * d, y, p[1] + uz * s - out[1] * d];
  const O = [out[0], 0, out[1]], I = [-out[0], 0, -out[1]], R = [ux, 0, uz], L_ = [-ux, 0, -uz], UP = [0, 1, 0], DN = [0, -1, 0];
  let h = rng.range(lo, hi);
  const tops = Array.from({ length: n }, () => {
    if (intact) { return hi; }
    h = clamp(h + rng.pick([-1, -0.5, 0, 0, 0.4, 0.9]) * FLOOR * 0.55, lo, hi); return h; });
  let edge = 0;                                                          // height of the bay before, at the join
  for (let i = 0; i < n; i++) {
    const s0 = i * w, s1 = s0 + w, H = tops[i], tint = rng.range(0.92, 1.06);
    const paint = (y) => shade(face, tint * (y < 0.1 ? 0.72 : 1));
    const inner = shade(dark, 0.62);
    for (let f = 0; f * FLOOR < H - 0.2; f++) {
      const y0 = f * FLOOR + (f ? 0 : base), y1 = Math.min(H, (f + 1) * FLOOR), whole = y1 - f * FLOOR > FLOOR - 0.02;
      if (whole && rng() < windows) {
        const ww = Math.min(1.25, w * 0.46), a = s0 + (w - ww) / 2, b = a + ww, sill = f ? y0 + 0.85 : f * FLOOR + 1.05, lint = f * FLOOR + 2.6, soot = !intact && rng() < 0.45 ? shade(face, 0.42) : paint(9);
        const c0 = paint(y0), c1 = paint(9);
        m.quad(P(s0, y0), P(a, y0), P(a, y1), P(s0, y1), O, c0, c0, c1, c1); m.quad(P(b, y0), P(s1, y0), P(s1, y1), P(b, y1), O, c0, c0, c1, c1);
        m.quad(P(a, y0), P(b, y0), P(b, sill), P(a, sill), O, c0, c0, c1, c1); m.quad(P(a, lint), P(b, lint), P(b, y1), P(a, y1), O, soot, soot, c1, c1);
        if (!intact) { for (const [x, y, x2, y2] of [[s0, y0, a, y1], [b, y0, s1, y1], [a, y0, b, sill], [a, lint, b, y1]]) { m.quad(P(x, y, thick), P(x2, y, thick), P(x2, y2, thick), P(x, y2, thick), I, inner); } }
        const rev = shade(dark, 0.85);
        m.quad(P(a, sill), P(a, sill, thick), P(a, lint, thick), P(a, lint), R, rev); m.quad(P(b, sill), P(b, sill, thick), P(b, lint, thick), P(b, lint), L_, rev);
        m.quad(P(a, sill), P(b, sill), P(b, sill, thick), P(a, sill, thick), UP, light); m.quad(P(a, lint), P(b, lint), P(b, lint, thick), P(a, lint, thick), DN, rev);
        // a sill that juts out, and on the ground floor darkness behind
        m.quad(P(a - 0.12, sill, -0.12), P(b + 0.12, sill, -0.12), P(b + 0.12, sill, 0), P(a - 0.12, sill, 0), UP, light);
        m.quad(P(a - 0.12, sill - 0.14, -0.12), P(b + 0.12, sill - 0.14, -0.12), P(b + 0.12, sill, -0.12), P(a - 0.12, sill, -0.12), O, light);
        if (intact) { m.quad(P(a, sill, 0.14), P(b, sill, 0.14), P(b, lint, 0.14), P(a, lint, 0.14), O, rng() < 0.22 ? LAMP : GLASS); m.quad(P((a + b) / 2 - 0.05, sill, 0.1), P((a + b) / 2 + 0.05, sill, 0.1), P((a + b) / 2 + 0.05, lint, 0.1), P((a + b) / 2 - 0.05, lint, 0.1), O, light); }
        else if (!f || rng() < 0.35) { m.quad(P(a, sill, thick * 0.8), P(b, sill, thick * 0.8), P(b, lint, thick * 0.8), P(a, lint, thick * 0.8), O, DARK); }
      } else {
        const hl = whole ? y1 : clamp(H + rng.range(-0.7, 0.5), y0 + 0.1, y1 + 0.4), hr = whole ? y1 : clamp(H + rng.range(-0.7, 0.5), y0 + 0.1, y1 + 0.4), xm = s0 + w * rng.range(0.3, 0.7), hm = whole ? y1 : clamp(H + rng.range(-0.9, 0.6), y0 + 0.1, y1 + 0.4);
        const c0 = paint(y0), c1 = paint(9);
        for (const [a, ha, b, hb] of [[s0, hl, xm, hm], [xm, hm, s1, hr]]) {
          m.quad(P(a, y0), P(b, y0), P(b, hb), P(a, ha), O, c0, c0, c1, c1); m.quad(P(a, y0, thick), P(b, y0, thick), P(b, hb, thick), P(a, ha, thick), I, inner);
          if (!whole) { m.quad(P(a, ha), P(b, hb), P(b, hb, thick), P(a, ha, thick), UP, shade(light, 0.9)); }
        }
      }
      if (whole && f) { m.quad(P(s0, y0 - 0.12, -0.1), P(s1, y0 - 0.12, -0.1), P(s1, y0 + 0.12, -0.1), P(s0, y0 + 0.12, -0.1), O, light); m.quad(P(s0, y0 + 0.12, -0.1), P(s1, y0 + 0.12, -0.1), P(s1, y0 + 0.12), P(s0, y0 + 0.12), UP, light); }
    }
    if (Math.abs(H % FLOOR) < 0.21 || H % FLOOR > FLOOR - 0.03) { m.quad(P(s0, H), P(s1, H), P(s1, H, thick), P(s0, H, thick), UP, light); }
    // the broken end of a wall that stands higher than its neighbour
    if (H > edge) { m.quad(P(s0, Math.max(0, edge - 0.9)), P(s0, Math.max(0, edge - 0.9), thick), P(s0, H, thick), P(s0, H), L_, dark); }
    if (H < edge) { m.quad(P(s0, Math.max(0, H - 0.9)), P(s0, Math.max(0, H - 0.9), thick), P(s0, edge, thick), P(s0, edge), R, dark); }
    edge = H;
  }
  m.quad(P(L, 0), P(L, 0, thick), P(L, edge, thick), P(L, edge), R, dark);
  return Math.min(...tops);
}

/** A pile: steep enough at the foot that what you see is what stops you. */
const heapTall = (poly, tall) => { const p = metres(poly), [cx, cz] = middle(p); return tall || clamp(Math.min(...p.map(([x, z]) => Math.hypot(x - cx, z - cz))) * 0.7, 2.4, 3.6); };

function heap({ poly, tone = 4, tall, coarse }, b) {
  const p = metres(poly), [cx, cz] = middle(p), m = b.m, rng = b.rng, [face, , dark] = TONES[tone] || TONES[4];
  const H = heapTall(poly, tall);
  const pts = [];
  p.forEach(([x, z], i) => { const [qx, qz] = p[(i + 1) % p.length], n = Math.max(1, Math.round(Math.hypot(qx - x, qz - z) / (coarse ? 2.6 : 1.6))); for (let k = 0; k < n; k++) { pts.push([x + ((qx - x) * k) / n, z + ((qz - z) * k) / n]); } });
  const rings = [[1.02, 0], [0.86, 0.55], [0.6, 0.86], [0.28, 1]].map(([k, h], r) => pts.map(([x, z]) => {
    const j = r ? rng.range(0.9, 1.06) : 1;
    return [cx + (x - cx) * k * j, h * H * (r ? rng.range(0.78, 1.1) : 1) - (r ? 0 : 0.2), cz + (z - cz) * k * j];
  }));
  const dust = '#8f8779', col = () => mix(rng.pick([face, dark, dust, '#a59d8e', '#6d665a']), dust, 0.62);
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length, c = shade(col(), r ? 1 : 0.86), o = [rings[r][i][0] - cx, 1.5, rings[r][i][2] - cz];
      m.tri(rings[r][i], rings[r][j], rings[r + 1][j], o, c); m.tri(rings[r][i], rings[r + 1][j], rings[r + 1][i], o, shade(col(), r ? 1 : 0.9));
    }
  }
  m.fan(rings[3], [0, 1, 0], mix(face, dust, 0.5));
  for (let i = 0; i < pts.length * 1.6; i++) {
    const [x, z] = rng.pick(pts), k = rng.range(0.35, 1.03), y = k > 0.86 ? 0 : H * (k > 0.6 ? 0.6 : 0.85);
    (i % 4 ? b.f : m).stone(cx + (x - cx) * k, y, cz + (z - cz) * k, rng.range(0.2, 0.6), col(), rng);
  }
  for (let i = 0; i < 4; i++) {
    const [x, z] = rng.pick(pts), k = rng.range(0.2, 0.7), l = rng.range(1.6, 3.6);
    m.box(-l / 2, l / 2, -0.09, 0.09, -0.12, 0.12, rng() < 0.6 ? WOOD : RUST, { turn: rng() * TAU, tilt: rng.range(0.3, 1.0), at: [cx + (x - cx) * k, H * 0.9, cz + (z - cz) * k] });
  }
}

const round = (a, k = 1, n = 12) => Array.from({ length: n }, (_, i) => [a.x + Math.cos((i / n) * TAU) * a.r * k, a.y + Math.sin((i / n) * TAU) * a.r * k]);

/** Outlines with a height, for hulls' shells and eyes: { kind: (thing, list) }. Low ones are half cover. */
const SOLID = {
  ...SOLID_OUT,
  house(a, to) { if (!a.open) { const h = houseOf(a); to.push(prism(a.poly, h.whole ? h.hi + 1 : h.lo + 0.8, 'house')); } },
  wall(a, to) { to.push(prism(a.poly, wallOf(a)[0], 'wall')); },
  heap(a, to) { to.push(prism(a.poly, heapTall(a.poly, a.tall) * (a.steep ? 0.85 : 0.78), 'rubble')); },
  bags(a, to) { to.push(prism(a.poly, 1.12, 'bags', true)); },
  lowwall(a, to) { to.push(prism(a.poly, 1.0, 'wall', true)); },
  block(a, to) { to.push(prism(a.poly, 1.1, 'wall', true)); },
  bench(a, to) { to.push(prism(a.poly, 0.9, 'wood', true)); },
  crate(a, to) { to.push(prism(a.poly, 1.5, 'wood', true)); },
  trap(a, to) { to.push(prism(rectPoly(a.x, a.y, 13, 13), 1.2, 'steel', true)); },
  wreck(a, to) { to.push(prism(a.poly, 1.75, 'steel')); },
  tent(a, to) { to.push(prism(a.poly, 2.6, 'bags')); },
  press(a, to) { to.push(prism(a.poly, 2.5, 'steel')); },
  shelf(a, to) { to.push(prism(a.poly, 3.1, 'wood')); },
  wagon(a, to) { to.push(prism(a.poly, 3.7, 'wood')); },
  silos(a, to) { to.push(prism(a.poly, 24, 'house')); },
  tower(a, to) { to.push(prism(round(a), 22, 'house')); },
  fountain(a, to) { to.push(prism(round(a), 2.3, 'wall')); },
  pillar(a, to) { to.push(prism(round(a, 1, 8), 4.4, 'wall')); },
  stump(a, to) { to.push(prism(round(a), 9, 'house')); },
};

const STAND = {
  ...STAND_OUT,
  house(a, b) {
    if (a.open) { return; }                                     // its walls come by themselves
    const p = metres(a.poly), c = middle(p), m = b.m, { rng, small, floors, lo, hi, whole } = houseOf(a);
    if (a.logs) { izba(a, b, p, hi); } else { p.forEach((q, i) => {
      const r = p[(i + 1) % 4], l = Math.hypot(r[0] - q[0], r[1] - q[1]);
      front(m, rng, q, r, [(r[1] - q[1]) / l, -(r[0] - q[0]) / l], { lo, hi, tone: a.tone, whole, windows: whole ? 0.62 : 0.8 });
    }); }
    const at = (u, v, y) => [c[0] + (p[1][0] - p[0][0]) * u + (p[2][0] - p[1][0]) * v, y, c[1] + (p[1][1] - p[0][1]) * u + (p[2][1] - p[1][1]) * v];
    if (whole) { roof(m, rng, a, at, hi); return; }
    // what is left of the floors inside, and a chimney
    m.quad(at(-0.48, -0.48, 1), at(0.48, -0.48, 1.4), at(0.48, 0.48, 0.9), at(-0.48, 0.48, 1.5), [0, 1, 0], '#6a6255');
    for (let f = 1; f * FLOOR < lo; f++) {
      const u = rng() < 0.5 ? -0.48 : rng.range(-0.1, 0.1), y = f * FLOOR;
      if (rng() < 0.75) { m.quad(at(u, -0.48, y), at(u + 0.5, -0.48, y), at(u + 0.45, 0.48, y), at(u, 0.48, y), [0, 1, 0], '#575045'); m.quad(at(u, -0.48, y - 0.3), at(u + 0.5, -0.48, y - 0.3), at(u + 0.45, 0.48, y - 0.3), at(u, 0.48, y - 0.3), [0, -1, 0], '#3a352d'); }
    }
    if (!small) { const q = at(rng.range(-0.3, 0.3), rng.range(-0.3, 0.3), 0); m.box(-0.55, 0.55, 0, hi + rng.range(0.6, 2.2), -0.4, 0.4, TONES[a.tone]?.[2] || '#6e6a60', { turn: a.a, at: q }); }
  },
  wall(a, b) {
    const p = metres(a.poly), rng = b.rng, [lo, hi] = wallOf(a);
    const t = Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]), l = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) || 1;
    front(b.m, rng, p[0], p[1], [(p[1][1] - p[0][1]) / l, -(p[1][0] - p[0][0]) / l], { lo, hi, thick: t, tone: a.tone, windows: a.broken ? 0.7 : 0.35 });
  },
  heap,
  bags(a, b) {
    const n = Math.round(a.w / M / 0.8), k8 = a.w / M / n, rng = b.rng, y = b.ground.height(a.x / M, a.y / M) - 0.05, c = Math.cos(a.a), sn = Math.sin(a.a);
    for (let r = 0; r < 4; r++) {
      for (let i = r % 2 ? 0.5 : 0; i < n - (r % 2 ? 0.5 : 0); i++) {
        if (r === 3 && rng() < 0.3) { continue; }
        for (const k of r < 2 ? [-1, 1] : [0]) {
          const s = (i + 0.5 - n / 2) * k8, o = k * (0.5 - r * 0.1), z = r < 2 ? 0.41 : 0.37;
          b.m.box(0.02 - k8 / 2, k8 / 2 - 0.02, 0, 0.29, -z, z, shade('#a3946c', rng.range(0.78, 1.1)), { turn: a.a + rng.range(-0.12, 0.12), at: [a.x / M + s * c - o * sn, r * 0.28 + y, a.y / M + s * sn + o * c] });
        }
      }
    }
  },
  lowwall(a, b) {
    const rng = b.rng, L = a.w / M, n = Math.max(2, Math.round(L / 1.4));
    for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n - 0.5) * L; b.m.box(-L / n / 2, L / n / 2, -0.2, rng.range(0.85, 1.2), -a.h / M / 2, a.h / M / 2, shade('#8f897c', rng.range(0.85, 1.08)), { turn: a.a, at: [a.x / M + Math.cos(a.a) * s, 0, a.y / M + Math.sin(a.a) * s] }); }
  },
  block(a, b) { b.m.box(-a.w / M / 2, a.w / M / 2, -0.1, 1.1, -a.h / M / 2, a.h / M / 2, '#a39e92', { at: [a.x / M, 0, a.y / M] }); b.m.box(-a.w / M / 2 + 0.3, a.w / M / 2 - 0.3, 1.1, 1.16, -a.h / M / 2 + 0.3, a.h / M / 2 - 0.3, SNOW, { at: [a.x / M, 0, a.y / M] }); },
  bench(a, b) {
    const at = { at: [a.x / M, 0, a.y / M] }, w = a.w / M / 2;
    for (const x of [-w + 0.5, 0, w - 0.5]) { b.m.box(x - 0.1, x + 0.1, 0, 0.5, -0.8, 0.8, '#5c5a52', at); }
    b.m.box(-w, w, 0.5, 0.6, -0.87, 0.7, '#8a6f4d', at); b.m.box(-w, w, 0.7, 1.05, 0.75, 0.87, '#8a6f4d', at);
  },
  crate(a, b) {
    const o = { turn: a.a, at: [a.x / M, 0, a.y / M] }, c = shade('#9b8257', b.rng.range(0.85, 1.1)), h = 1.45;
    b.m.box(-1.4, 1.4, 0, h, -1.4, 1.4, c, o);
    for (const y of [0.05, h - 0.2]) { b.m.box(-1.46, 1.46, y, y + 0.17, -1.46, 1.46, shade('#7d6642', 1), o); }
    for (const x of [-1.38, 1.22]) { b.m.box(x, x + 0.16, 0.1, h, -1.45, 1.45, '#7d6642', o); }
  },
  trap(a, b) { for (let i = 0; i < 3; i++) { b.m.box(-1.45, 1.45, -0.11, 0.11, -0.11, 0.11, RUST, { turn: (i * TAU) / 3 + a.seed * 6, tilt: 0.62, at: [a.x / M, 0.74, a.y / M] }); } },
  /** A tank that burnt out here long ago. */
  wreck(a, b) {
    const g = b.ground, x = a.x / M, z = a.y / M, c = Math.cos(a.a), s = Math.sin(a.a), P = hulk(['panther', 'is4', 'panther', 'leopard1'][Math.floor(a.seed * 4) % 4]), y = g.height(x, z);
    const at = (v) => [x + v[0] * c - v[2] * s, y + v[1], z + v[0] * s + v[2] * c], turn = (v) => [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];
    for (const [p, q, r, n, k] of P) { b.m.tri(at(p), at(q), at(r), turn(n), k); }
  },
  tent(a, b) {
    const w = a.w / M / 2, h = a.h / M / 2, x = a.x / M, z = a.y / M, m = b.m, e = 1.7, r = 3.4, P = (u, y, v) => [x + u, y, z + v], c = '#7c8258', d = '#6b714a', n = Math.round(w / 1.6);
    for (let i = 0; i < n; i++) {
      const u = -w + (2 * w * i) / n, v = -w + (2 * w * (i + 1)) / n, q = shade(c, i % 2 ? 0.93 : 1), s = shade(d, i % 2 ? 0.93 : 1);
      m.quad(P(u, e, -h), P(v, e, -h), P(v, r, 0), P(u, r, 0), [0, 1, -1], q); m.quad(P(u, e, h), P(v, e, h), P(v, r, 0), P(u, r, 0), [0, 1, 1], s);
      m.quad(P(u, 0, -h), P(v, 0, -h), P(v, e, -h), P(u, e, -h), [0, 0, -1], s); m.quad(P(u, 0, h), P(v, 0, h), P(v, e, h), P(u, e, h), [0, 0, 1], s);
    }
    for (const k of [-1, 1]) { m.fan([P(w * k, 0, -h), P(w * k, 0, h), P(w * k, e, h), P(w * k, r, 0), P(w * k, e, -h)], [k, 0, 0], d); m.fan([P(w * k * 1.004, 0, -0.9), P(w * k * 1.004, 0, 0.9), P(w * k * 1.004, 2.6, 0)], [k, 0, 0], DARK); }
  },
  press(a, b) {
    const w = a.w / M / 2, h = a.h / M / 2, o = { at: [a.x / M, 0, a.y / M] }, long = w > h, l = long ? w : h, t = long ? h : w, X = (u0, u1, y0, y1, v0, v1, c) => (long ? b.m.box(u0, u1, y0, y1, v0, v1, c, o) : b.m.box(v0, v1, y0, y1, u0, u1, c, o));
    X(-l, l, 0, 0.9, -t, t, '#5f6058'); X(-l, -l + 1.2, 0.9, 2.5, -t * 0.9, t * 0.9, '#54564e'); X(l - 1.4, l, 0.9, 2.2, -t * 0.9, t * 0.9, '#54564e'); X(-l + 1.2, l - 1.4, 1.9, 2.1, -t * 0.6, t * 0.6, '#6d6e64');
    for (const k of [-0.35, 0.05, 0.4]) { if (long) { for (const s of [-1, 1]) { b.m.drum(a.x / M + k * l, a.y / M + s * t * 0.3, 0.42, 0.9, 1.7, '#8a8779', 10); } } else { b.m.drum(a.x / M, a.y / M + k * l, 0.5, 0.9, 1.7, '#8a8779', 10); } }
  },
  shelf(a, b) {
    const w = a.w / M / 2, h = a.h / M / 2, o = { at: [a.x / M, 0, a.y / M] }, rng = b.rng;
    b.m.box(-w * 0.2, w * 0.2, 0, 3, -h, h, '#5c4730', o); for (const z of [-h, -h / 3, h / 3, h - 0.12]) { b.m.box(-w, w, 0, 3.1, z, z + 0.12, '#6d553a', o); }
    for (let y = 0; y < 5; y++) {
      b.m.box(-w, w, y * 0.75, y * 0.75 + 0.07, -h, h, '#6d553a', o);
      if (y === 4) { break; }
      for (let z = -h + 0.2; z < h - 0.4;) { const l = rng.range(0.3, 1.3); for (const s of [-1, 1]) { if (rng() < 0.78) { b.f.box(s < 0 ? -w * 0.9 : w * 0.2, s < 0 ? -w * 0.2 : w * 0.9, y * 0.75 + 0.07, y * 0.75 + rng.range(0.4, 0.62), z, Math.min(h - 0.15, z + l), rng.pick(['#9c4a3a', '#4f6b7a', '#c0a35c', '#5f6b3c', '#d9d1b7']), o); } } z += l + 0.06; }
    }
  },
  wagon(a, b) {
    const w = a.w / M / 2, h = a.h / M / 2, x = a.x / M, z = a.y / M, o = { at: [x, 0, z] }, m = b.m, c = ['#7c4c38', '#6b5138', '#5c5f52', '#4d4a43'][a.type];
    m.box(-w, w, 0.85, 1.1, -h * 0.9, h * 0.9, '#2d2a25', o);
    for (const s of [-1, 1]) { for (const u of [-w * 0.72, -w * 0.5, w * 0.5, w * 0.72]) { m.box(u - 0.45, u + 0.45, 0, 0.9, s * h * 0.62 - 0.08, s * h * 0.62 + 0.08, '#3a3731', o); } m.box(s * w - 0.25, s * w + 0.25, 0.8, 1.05, -0.9, 0.9, '#2d2a25', o); }
    if (a.type === 3) { m.tube(x - w + 0.4, x + w - 0.4, h * 0.85, h * 0.85, 2.45, z, '#6a675d', 14); m.drum(x, z, 0.6, 3.6, 4.2, '#4b483f', 10); return; }
    if (a.type === 2) { for (const s of [-1, 1]) { m.box(-w, w, 1.1, 2.6, s * h - 0.08, s * h + 0.08, c, o); m.box(s * w - 0.08, s * w + 0.08, 1.1, 2.6, -h, h, c, o); } for (let i = 0; i < 9; i++) { m.stone(x - w + 1 + (i * (2 * w - 2)) / 8, 1.6, z + b.rng.range(-0.5, 0.5), 1.1, '#2b2925', b.rng); } return; }
    m.box(-w, w, 1.1, 3.5, -h, h, c, o); m.solid([[[x - w - 0.15, 3.5, z - h - 0.15], [x + w + 0.15, 3.5, z - h - 0.15], [x + w + 0.15, 3.95, z], [x - w - 0.15, 3.95, z]], [[x - w - 0.15, 3.5, z + h + 0.15], [x + w + 0.15, 3.5, z + h + 0.15], [x + w + 0.15, 3.95, z], [x - w - 0.15, 3.95, z]], [[x - w - 0.15, 3.5, z - h - 0.15], [x - w - 0.15, 3.5, z + h + 0.15], [x - w - 0.15, 3.95, z]], [[x + w + 0.15, 3.5, z - h - 0.15], [x + w + 0.15, 3.5, z + h + 0.15], [x + w + 0.15, 3.95, z]]], '#4a4740');
    for (const s of [-1, 1]) { for (let u = -w + 0.6; u < w; u += 1.2) { m.box(u, u + 0.1, 1.1, 3.5, s * h - 0.06, s * h + 0.06, shade(c, 0.75), o); } m.box(-1.1, 1.1, 1.15, 3.3, s * h - 0.1, s * h + 0.1, shade(c, 0.62), o); }
  },
  tower(a, b) {
    const m = b.m, x = a.x / M, z = a.y / M, r = a.r / M;
    m.drum(x, z, r, 0, 14, TONES[0][0], 12, r * 0.86); for (const y of [4, 9, 13.6]) { m.drum(x, z, r * 1.02, y, y + 0.5, TONES[0][2], 12); }
    m.drum(x, z, r * 1.3, 14, 19, '#8d877a', 12, r * 1.36); m.drum(x, z, r * 1.45, 19, 22.5, '#5c564b', 12, 0.4);
  },
  silos(a, b) {
    const x = a.x / M, z = a.y / M;
    for (let i = 0; i < 4; i++) { for (const s of [-1, 1]) { b.m.drum(x - 8.5 + i * 5, z + s * 3, 2.7, 0, 24 - (i === 0 && s > 0 ? 9 : 0), '#9a958a', 12); } }
    b.m.box(-11.5, 9.5, 24, 28, -3.6, 3.6, '#7f7a70', { at: [x, 0, z] }); b.m.box(8.2, 11.6, 0, 33, -4.7, 4.7, '#8a857a', { at: [x, 0, z] });
    for (let i = 0; i < 7; i++) { b.m.box(11.6, 11.68, 3 + i * 4, 5 + i * 4, -0.8, 0.8, DARK, { at: [x, 0, z] }); }
  },
  /** Six stone children hand in hand round a crocodile. */
  fountain(a, b) {
    const m = b.m, x = a.x / M, z = a.y / M, r = a.r / M, w = '#e4dfd0', R = r - 3.3;
    m.drum(x, z, r, 0, 0.95, TONES[3][0], 20); m.drum(x, z, r - 1.1, 0.95, 0.97, '#a9b8bc', 20); m.drum(x, z, r - 2.2, 0.95, 1.3, '#cfc9b9', 16);
    for (let i = 0; i < 6; i++) {
      const q = (i / 6) * TAU + 0.3, X = x + Math.cos(q) * R, Z = z + Math.sin(q) * R, o = { turn: q + Math.PI / 2, at: [X, 1.3, Z] };
      m.box(-0.28, 0.28, 0.75, 1.75, -0.2, 0.2, w, o); m.box(-0.24, -0.04, 0, 0.8, -0.14, 0.2, w, { ...o, tilt: 0.12 }); m.box(0.04, 0.24, 0, 0.8, -0.2, 0.14, w, { ...o, tilt: -0.16 }); m.drum(X, Z, 0.24, 3.05, 3.5, w, 8);
      const v = q + TAU / 6, X2 = x + Math.cos(v) * R, Z2 = z + Math.sin(v) * R, L = Math.hypot(X2 - X, Z2 - Z); m.box(0.2, L - 0.2, -0.07, 0.07, -0.07, 0.07, w, { turn: Math.atan2(Z2 - Z, X2 - X), at: [X, 2.75, Z] });
    }
    const c = '#7f8c6d', o = { turn: 0.4, at: [x, 1.3, z] }; m.box(-1.5, 0.6, 0.25, 0.75, -0.4, 0.4, c, o); m.box(0.6, 1.9, 0.35, 0.6, -0.25, 0.25, c, { ...o, tilt: 0.12 }); m.box(-2.6, -1.5, 0.3, 0.5, -0.18, 0.18, c, o);
  },
  pillar(a, b) { b.m.drum(a.x / M, a.y / M, (a.r / M) * 0.86, 0, b.rng.range(3.6, 6.4), TONES[3][0], 10); b.m.drum(a.x / M, a.y / M, a.r / M, 0, 0.5, TONES[3][2], 10); },
  stump(a, b) { const x = a.x / M, z = a.y / M, r = a.r / M; b.m.drum(x, z, r, 0, 9.5, TONES[3][0], 12, r * 0.93); b.m.drum(x, z, r * 1.05, 4.4, 4.9, TONES[3][1], 12); for (let i = 0; i < 8; i++) { const q = (i / 8) * TAU; b.m.box(-1.2, 1.2, 9.4, b.rng.range(10, 13.5), -0.4, 0.4, TONES[3][0], { turn: q + Math.PI / 2, at: [x + Math.cos(q) * r * 0.85, 0, z + Math.sin(q) * r * 0.85] }); } },
  bridge(a, b) {
    const m = b.m, [A, B, C, D] = metres(a.poly), L = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], Y = 0.03, n = 14, rng = b.rng;
    for (let i = 0; i < n; i++) { const [p, q, r, s] = [L(A, D, i / n), L(B, C, i / n), L(B, C, (i + 1) / n), L(A, D, (i + 1) / n)]; m.quad([p[0], Y, p[1]], [q[0], Y, q[1]], [r[0], Y, r[1]], [s[0], Y, s[1]], [0, 1, 0], shade('#a29b8c', rng.range(0.92, 1.04))); }
    for (const [p, q, e] of [[A, D, B], [B, C, A]]) {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]), turn = Math.atan2(q[1] - p[1], q[0] - p[0]), nx = p[0] - e[0], nz = p[1] - e[1];
      m.quad([p[0], Y, p[1]], [q[0], Y, q[1]], [q[0], -1.1, q[1]], [p[0], -1.1, p[1]], [nx, 0, nz], '#8a8375');
      let t = 0; while (t < 1) { const f = Math.min(1, t + rng.range(0.1, 0.26)); m.box(t * len, f * len, -0.5, rng.range(0.85, 1.05), -0.3, 0.3, TONES[4][0], { turn, at: [p[0], 0, p[1]] }); m.box(t * len, t * len + 0.6, 0, 1.35, -0.42, 0.42, TONES[4][2], { turn, at: [p[0], 0, p[1]] }); t = f + rng.range(0.015, 0.05); }
    }
    for (const t of [0.3, 0.5, 0.7]) { const p = L(A, D, t), q = L(B, C, t), len = Math.hypot(q[0] - p[0], q[1] - p[1]); m.box(-0.6, len + 0.6, -2.4, -0.4, -0.9, 0.9, '#7d776a', { turn: Math.atan2(q[1] - p[1], q[0] - p[0]), at: [p[0], 0, p[1]] }); }
  },
};

/** The small stuff, only drawn close by: bricks underfoot and at the foot of the walls. */
const FINE = {
  rubble(a, b) {
    const rng = b.rng, t = TONES[a.tone] || TONES[4], x = a.x / M, z = a.y / M;
    for (let i = 0; i < 6 + a.r / 2; i++) { const q = rng() * TAU, d = (a.r / M) * Math.sqrt(rng()) * 1.1, px = x + Math.cos(q) * d, pz = z + Math.sin(q) * d; b.f.stone(px, b.ground.height(px, pz) - 0.04, pz, rng.range(0.08, 0.3), mix(rng.pick(t), '#8f8779', 0.3), rng); }
  },
  house(a, b) { if (!a.open && a.state !== 'roof') { footing(a, b); } },
  wall(a, b) { footing(a, b); },
};

function footing(a, b) {
  const rng = b.rng, p = metres(a.poly), t = TONES[a.tone] || TONES[4];
  p.forEach((q, i) => {
    const r = p[(i + 1) % 4], l = Math.hypot(r[0] - q[0], r[1] - q[1]);
    for (let s = rng() * 2; s < l; s += rng.range(0.7, 3)) { const o = rng.range(0.1, 0.9), x = q[0] + ((r[0] - q[0]) * s) / l + ((r[1] - q[1]) / l) * o, z = q[1] + ((r[1] - q[1]) * s) / l - ((r[0] - q[0]) / l) * o; b.f.stone(x, b.ground.height(x, z) - 0.05, z, rng.range(0.1, 0.38), mix(rng.pick(t), '#8f8779', 0.35), rng); }
  });
}

/** A roof that is still on: tiles in the rear, snow over the river. */
function roof(m, rng, a, at, y) {
  const snow = a.tone === 5, c = snow ? SNOW : mix(rng.pick(['#7c4636', '#6d5043', '#5a5b58']), '#8f8779', 0.2), long = a.w >= a.h, [w, h] = long ? [a.w, a.h] : [a.h, a.w];
  const P = (u, v, k) => (long ? at(u, v, k) : at(v, u, k)), e = 0.5 + (0.45 * M) / h, g = 0.5 + (0.35 * M) / w, top = y + (h / M) * 0.36, wall = TONES[a.tone] || TONES[4], up = (v) => { const p = P(0, 0, 0), q = P(0, v, 0); return [q[0] - p[0], 1.5, q[2] - p[2]]; };
  for (const s of [-1, 1]) {
    const lo = y - 0.12;
    m.quad(P(-g, e * s, lo), P(g, e * s, lo), P(g, 0, top), P(-g, 0, top), up(s * 0.1), c); m.quad(P(-g, e * s, lo - 0.02), P(g, e * s, lo - 0.02), P(g, 0, top - 0.2), P(-g, 0, top - 0.2), up(s * 0.1).map((v) => -v), '#4a3b2d');
    m.quad(P(-g, e * s, lo), P(g, e * s, lo), P(g, e * s, lo - 0.2), P(-g, e * s, lo - 0.2), [up(s)[0], 0, up(s)[2]], snow ? SNOW : '#4a3b2d');
    const n0 = P(0, 0, 0), n1 = P(s, 0, 0);
    m.tri(P(0.5 * s, -0.5, y), P(0.5 * s, 0.5, y), P(0.5 * s, 0, top - 0.12), [n1[0] - n0[0], 0, n1[2] - n0[2]], wall[0]);
  }
  const q = P(rng.range(-0.3, 0.3), rng.range(-0.15, 0.15), 0); m.box(-0.45, 0.45, y, top + 0.9, -0.45, 0.45, snow ? '#7a5a48' : wall[2], { turn: a.a, at: q });
}

/* ------------------------------------------------------------------ signposts */

/** The arms of the fingerposts, lettering and all: one picture shared by every one of them. */
function signs(art) {
  const posts = art.filter((a) => a.kind === 'post'), arms = posts.flatMap((p) => p.arms.map((a, i) => ({ ...a })));
  if (!arms.length) { return []; }
  const c = document.createElement('canvas'), h = 48, w = 512; c.width = w; c.height = h * arms.length;
  const g = c.getContext('2d'), pos = [], nor = [], uv = [], draw = () => arms.forEach((a, i) => {
    g.fillStyle = '#e9e2cd'; g.fillRect(0, i * h, w, h); g.fillStyle = a.c; g.fillRect(0, i * h, w, 7); g.fillRect(0, i * h + h - 7, w, 7);
    g.fillStyle = '#262a1d'; g.font = `600 27px ${FONT.label}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(a.text, w / 2, i * h + h / 2 + 2, w - 50);
  });
  draw();
  const L = 3.9, H = 0.56, n = arms.length, t = new CanvasTexture(c), wood = new MeshLambertMaterial({ vertexColors: true });
  t.colorSpace = SRGBColorSpace; t.anisotropy = 8; document.fonts?.ready?.then(() => { draw(); t.needsUpdate = true; });
  const paint = new MeshLambertMaterial({ map: t, side: 2 }); let i = -1;
  // a post by itself, so that it can be knocked over with its arms
  return posts.map((p) => {
    const pos = [], nor = [], uv = [];
    p.arms.forEach((a, k) => {
      const y0 = 2.3 + (p.arms.length - 1 - k) * 0.72, cs = Math.cos(a.a), sn = Math.sin(a.a); i++;
      for (const s of [1, -1]) {
        // each side reads left to right; the tip is cut to a point by the mesh
        const P = (u, y) => [cs * u - sn * 0.06 * s, y0 + y, sn * u + cs * 0.06 * s], q = [[0.1, 0], [L - 0.35, 0], [L, H / 2], [L - 0.35, H], [0.1, H]], ring = s > 0 ? q : [...q].reverse();
        for (let e = 1; e < 4; e++) { for (const [u, y] of [ring[0], ring[e], ring[e + 1]]) { pos.push(...P(u, y)); nor.push(-sn * s, 0, cs * s); uv.push(s > 0 ? u / L : 1 - u / L, 1 - (i + 1 - y / H) / n); } }
      }
    });
    const b = new BufferGeometry(); b.setAttribute('position', new Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new Float32BufferAttribute(nor, 3)); b.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    const m = new Mesher(); m.drum(0, 0, 0.13, -0.3, 2.4 + p.arms.length * 0.72, '#5d4a33', 6); m.drum(0, 0, 0.35, -0.1, 0.25, '#7d776a', 8);
    const group = new Group(), boards = new Mesh(b, paint), pole = new Mesh(m.geometry(), wood); boards.castShadow = pole.castShadow = true; group.add(boards, pole); group.position.set(p.x / M, 0, p.y / M);
    return { x: p.x / M, z: p.y / M, group, tris: new Tris([...m.pos, ...pos], [[Infinity, 'post']]) };
  });
}

/* ------------------------------------------------------------------ the plan */

/** The city as a map, drawn once. `k` is its pixels to the metre. */
export function planOf(block, k = 2) {
  const { area: a, world } = block, c = document.createElement('canvas');
  c.width = Math.round(((a.x1 - a.x0) / M) * k); c.height = Math.round(((a.y1 - a.y0) / M) * k);
  const g = c.getContext('2d'), s = k / M;
  g.fillStyle = '#d3cbb2'; g.fillRect(0, 0, c.width, c.height);
  g.setTransform(s, 0, 0, s, -a.x0 * s, -a.y0 * s); g.lineCap = 'round'; g.lineJoin = 'round';
  const trace = (l) => { g.beginPath(); for (const p of l) { g.lineTo(p.x, p.y); } g.stroke(); };
  g.fillStyle = '#e6e2d6'; g.beginPath(); for (const p of world.river.line) { g.lineTo(p.x, p.y); } g.lineTo(a.x1 + 900, a.y1); g.lineTo(a.x1 + 900, a.y0); g.fill();
  const art = world.art, dots = (kind, c, k) => { g.fillStyle = c; for (const a of art) { if (kind.includes(a.kind) && world.countryAt(a.x, a.y)) { g.beginPath(); g.arc(a.x, a.y, a.r * k, 0, 7); g.fill(); } } };
  g.fillStyle = 'rgba(150,132,92,0.22)'; for (const a of art) { if (a.kind === 'field') { g.beginPath(); for (const [x, y] of a.poly) { g.lineTo(x, y); } g.fill(); } }
  // the hills, lit from the north-west
  for (let y = a.y0; y < a.y1; y += 12) { for (let x = a.x0; x < a.x1; x += 12) { const h = block.ground.hill, u = (x + 6) / M, v = (y + 6) / M, l = (h(u + 2, v) - h(u - 2, v) + h(u, v + 2) - h(u, v - 2)) / 4, i = Math.abs(l); if (i > 0.03) { g.fillStyle = l > 0 ? `rgba(255,252,240,${Math.min(0.5, i * 1.1)})` : `rgba(70,58,38,${Math.min(0.4, i * 0.75)})`; g.fillRect(x, y, 12.5, 12.5); } } }
  dots(['den'], 'rgba(200,83,45,0.35)', 1); dots(['pond'], '#a9c0c4', 1); dots(['tree', 'pine'], 'rgba(96,112,82,0.4)', 0.8);
  g.strokeStyle = '#8fb0b8'; g.lineWidth = world.river.hw * 2; trace(world.river.line);
  for (const r of world.rooms) { g.fillStyle = r.accent || '#c98f4b'; g.globalAlpha = 0.22; g.fillRect(r.x * T, r.y * T, r.w * T, r.h * T); g.globalAlpha = 1; }
  g.strokeStyle = '#8a7c62'; g.lineWidth = 9; g.setLineDash([10, 9]); trace(world.rail.line); g.setLineDash([]);
  g.strokeStyle = '#f3eedd'; for (const r of world.roads) { g.lineWidth = r.hw * 2; trace(r.line); }
  g.setTransform(k, 0, 0, k, (-a.x0 / M) * k, (-a.y0 / M) * k);
  for (const p of block.prisms) { g.fillStyle = p.low ? '#a08c5c' : '#5f6350'; g.beginPath(); for (const [x, z] of p.poly) { g.lineTo(x, z); } g.fill(); }
  c.k = k; c.ox = a.x0 / M; c.oz = a.y0 / M;
  return c;
}

/** For the other ground there is, the steppe of the 5v5 (steppe.js), which is made of the same things. */
export { STAND, FINE, REACH, masonry, worn };
