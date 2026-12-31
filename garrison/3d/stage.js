/*
 * GROUND FOR A 5v5, STOOD UP
 * ==========================
 * What the maps of the 5v5 (maps.js) share once they are laid out: something to drive on, look at and shoot over. It answers to the
 * same calls as the city (block.js), so main.js needn't know which it is in: `raise` makes a map, once, the first time somebody
 * fights on it, and `enter` and `leave` put the city away and the map in its place, and back. The rest of Garrison isn't touched by any of it.
 *
 * What is particular to a map comes in its `look` (steppe.js, winter.js):
 *   size, past        m, and m of land drawn beyond the edge
 *   lay()             its plan: { world, art, trees, height, starts, routes, places }
 *   own, reaches      things only it has, as in STAND, and how far they stick out past their outline
 *   more(block)       more of them that aren't on the plan
 *   paint(art, k)     the whole ground from above; soil(canvas) makes it a material
 *   beyond(group)     what is drawn past the land; grass(block, small)
 *   chart(block, ...) the big map
 *   air               { haze, ... }: its own light, if it has one; `flakes: false`: nothing falls there. How far you see is the same everywhere (far.js)
 *   trees()           kinds of tree only it has, as country.js makes them
 *   river             { water, bed(x, z, over) }, if it has one; `deep`: m, what a crew has to be able to ford to go anywhere in it
 *   sight             m its crews see, if that isn't what bots.js says
 */
import { makeRng } from './base/core/rng.js';
import { STAND, FINE, REACH, masonry, M } from './block.js';
import { Trees } from './country.js';
import { Mesher } from './mesh.js';
import { Tris } from './solid.js';
import { STEEP } from './plot.js';
import { Group, Mesh, MeshBasicMaterial, BufferGeometry, Float32BufferAttribute, Color } from './vendor/three.js';

const CELL = 40, BUMP = 0.75;

/* ------------------------------------------------------------------ the ground under it all */

function terrain(hill, art, look) {
  // craters are holes, filed by 8 m squares
  const S = 8, files = new Map(), key = (x, z) => Math.floor(x / S) * 4096 + Math.floor(z / S), none = [], { river } = look, HX = look.size.w / 2, HZ = look.size.h / 2;
  for (const q of art) {
    if (q.kind !== 'crater') { continue; } const c = { x: q.x / M, z: q.y / M, r: q.r / M, d: -Math.min(0.62, (q.r / M) * 0.19) }, R = c.r * 1.45;
    for (let i = Math.floor((c.x - R) / S); i <= Math.floor((c.x + R) / S); i++) { for (let j = Math.floor((c.z - R) / S); j <= Math.floor((c.z + R) / S); j++) { const k = i * 4096 + j; if (!files.has(k)) { files.set(k, []); } files.get(k).push(c); } }
  }
  const bed = river ? (x, z, over) => river.bed(x - HX, z - HZ, over) : () => 0, top = river ? river.water : -99;
  const g = {
    hill, top, deep: look.deep, sight: look.sight,
    river: bed, water: river ? (x, z) => Math.max(0, top - bed(x, z)) : () => 0,
    height: (x, z) => hill(x, z) + g.dent(x, z), land: river ? (x, z) => hill(x, z) + (bed(x, z, false) || g.dent(x, z)) : (x, z) => hill(x, z) + g.dent(x, z),
    /** What a shell meets: the ground, or the water. The land is level where there is any, so one height does for all of it. */
    surface: river ? (x, z) => { const b = bed(x, z); return hill(x, z) + (b ? Math.max(top, b) : g.dent(x, z)); } : (x, z) => hill(x, z) + g.dent(x, z),
    /** Its bumps and holes alone. */
    dent(x, z) {
      const b = bed(x, z); if (b) { return b; }
      let h = (Math.sin(x * 0.21 + z * 0.13) + Math.sin(z * 0.27 - x * 0.09 + 2)) * 0.05;
      for (const q of files.get(key(x, z)) || none) {
        const dx = x - q.x, dz = z - q.z, k = Math.sqrt(dx * dx + dz * dz) / q.r;
        if (k < 1) { h += q.d * (1 - k * k) + 0.12 * k * k; } else if (k < 1.45) { h += 0.12 * (1 - (k - 1) / 0.45); }
      }
      return h;
    },
    normal(x, z) { const e = 0.3, y = g.surface(x, z), gx = (g.surface(x + e, z) - y) / e, gz = (g.surface(x, z + e) - y) / e, l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; },
    /** How far a line from `o` along unit `d` goes before it meets the ground, up to `max` m; -1 if it doesn't. Squares it passes well over are skipped whole. */
    meet(o, d, max) {
      const flat = Math.hypot(d.x, d.z), closing = (STEEP + 0.08) * flat - d.y, over = (t) => o.y + d.y * t - g.surface(o.x + d.x * t, o.z + d.z * t), { big, ox, oz } = hill;
      let t = 0; if (o.y > hill.top + BUMP) { if (d.y >= 0) { return -1; } t = (hill.top + BUMP - o.y) / d.y; }
      const end = d.y > 1e-6 ? Math.min(max, (hill.top + BUMP - o.y) / d.y) : max;
      for (let last = t; t <= end;) {
        const x = o.x + d.x * t, z = o.z + d.z * t, y0 = o.y + d.y * t;
        // out of this square: how far, and does the line stay over the highest in it?
        const u = (x - ox) / big, v = (z - oz) / big, a = u - Math.floor(u), b = v - Math.floor(v), tx = d.x > 1e-9 ? ((1 - a) * big) / d.x : d.x < -1e-9 ? (a * big) / -d.x : 1e9, tz = d.z > 1e-9 ? ((1 - b) * big) / d.z : d.z < -1e-9 ? (b * big) / -d.z : 1e9, out = Math.min(tx, tz, end - t + 0.01);
        if (Math.min(y0, y0 + d.y * out) > hill.peak(x, z) + BUMP) { last = t; t += Math.max(0, out) + 0.02; continue; }
        const y = y0 - g.surface(x, z);
        if (y < 0) { let a = last, b = t; for (let i = 0; i < 9; i++) { const k = (a + b) / 2; if (over(k) < 0) { b = k; } else { a = k; } } return b; }
        last = t; t += Math.max(0.6, (y - BUMP) / Math.max(0.01, closing));
      }
      return -1;
    },
  };
  return g;
}

/** Put up `make` as if it stood at the origin, facing east, then where `a` says. */
export function placed(a, b, make) {
  const t = { m: new Mesher(), f: new Mesher(), t: new Mesher(), rng: b.rng, ground: { height: () => 0 } }; make(t); const c = Math.cos(a.a), s = Math.sin(a.a), x = a.x / M, z = a.y / M;
  for (const k of ['m', 'f', 't']) {
    const { pos, nor, col, grp } = t[k], to = b[k];
    for (let i = 0; i < pos.length; i += 3) { to.pos.push(x + pos[i] * c - pos[i + 2] * s, pos[i + 1], z + pos[i] * s + pos[i + 2] * c); to.nor.push(nor[i] * c - nor[i + 2] * s, nor[i + 1], nor[i] * s + nor[i + 2] * c); }
    for (const v of col) { to.col.push(v); } for (const g of grp) { to.grp.push(g); }
  }
}

/** The ground in squares: fine ones near by, plain ones far off, and only those past the edge. */
function land(block, mat, { size, past, river }) {
  const { ground, group } = block, x0 = -past, z0 = -past, W = size.w + past * 2, H = size.h + past * 2, nx = Math.round(W / 56), nz = Math.round(H / 56), w = W / nx, h = H / nz;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const X = x0 + i * w, Z = z0 + j * h, wild = X + w < 0 || Z + h < 0 || X > size.w || Z > size.h, far = X + w < -60 || Z + h < -60 || X > size.w + 60 || Z > size.h + 60;
      const mesh = (step, y) => {
        const u = Math.round(w / step), v = Math.round(h / step), pos = [], nor = [], uv = [], idx = [], e = 0.35, row = u + 3;
        // one more ring than it needs, hung down: no crack shows where a fine square meets a plain one
        for (let q = -1; q <= v + 1; q++) {
          for (let p = -1; p <= u + 1; p++) {
            const a = Math.max(0, Math.min(u, p)) / u, b = Math.max(0, Math.min(v, q)) / v, px = X + w * a, pz = Z + h * b, y0 = y(px, pz), gx = (y(px + e, pz) - y(px - e, pz)) / e / 2, gz = (y(px, pz + e) - y(px, pz - e)) / e / 2, l = Math.hypot(gx, 1, gz);
            pos.push(px, y0 - (p < 0 || q < 0 || p > u || q > v ? 0.8 : 0), pz); nor.push(-gx / l, 1 / l, -gz / l); uv.push((px + past) / W, 1 - (pz + past) / H);
            if (p <= u && q <= v) { const o = (q + 1) * row + p + 1; idx.push(o, o + row, o + 1, o + 1, o + row, o + row + 1); }
          }
        }
        const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx);
        const o = new Mesh(g, mat); o.receiveShadow = true; o.matrixAutoUpdate = false; group.add(o); return o;
      };
      block.jobs.push({ x: X + w / 2, z: Z + h / 2, run() { block.tiles.push({ x: X + w / 2, z: Z + h / 2, near: wild ? null : mesh(1.2, ground.land), off: mesh(far ? 7 : 2.5, river ? ground.land : ground.hill) }); } });
    }
  }
}

/* ------------------------------------------------------------------ all of it */

/** country.js tells its trees apart by number: see Trees. */
const KIND = { bare: ['tree', undefined, (n) => n], birch: ['pine', 'steppe', (n) => n % 420], fir: ['pine', 'steppe', (n) => 420 + (n % 580)], pine: ['pine', 'forest', (n) => 180 + (n % 820)], pole: ['pole', undefined, (n) => n] };

/** Once a visit: the block a fight is fought on, as buildBlock() makes the city's. `scene` gets it, unseen until enter(). */
function raise(scene, small, look) {
  const { size, past } = look, { world, art, trees, height, starts, routes, places } = look.lay(), group = new Group(), ground = terrain(height, art, look); group.visible = false; scene.add(group);
  const area = { x0: 0, y0: 0, x1: world.pxW, y1: world.pxH }, block = { world, area, far: { x0: -past * M, y0: -past * M, x1: (size.w + past) * M, y1: (size.h + past) * M }, prisms: [], group, cells: [], tiles: [], jobs: [], small, ground, starts, routes, places, look, fires: [] };

  const squares = new Map(), stone = masonry(), put = { ...STAND, ...look.own }, rock = look.rock?.(), reaches = { ...REACH, ...look.reaches };
  for (const a of [...art, ...look.more(block)]) {
    if (!put[a.kind] && !FINE[a.kind]) { continue; }
    const i = Math.floor(a.x / M / CELL), j = Math.floor(a.y / M / CELL), k = i * 1000 + j; if (!squares.has(k)) { squares.set(k, { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, things: [], box: [Infinity, Infinity, -Infinity, -Infinity], tris: null }); }
    const q = squares.get(k), b = a.box, o = reaches[a.kind] ?? 1.5; q.things.push(a); q.box = [Math.min(q.box[0], b.x0 / M - o), Math.min(q.box[1], b.y0 / M - o), Math.max(q.box[2], b.x1 / M + o), Math.max(q.box[3], b.y1 / M + o)];
  }
  block.squares = [...squares.values()];
  for (const q of block.squares) {
    const job = { x: q.x, z: q.z, run() {
      const b = { m: new Mesher(), f: new Mesher(), t: new Mesher(), r: new Mesher(), ground: { height: ground.dent }, rng: null }, runs = [];
      for (const a of q.things) { b.rng = makeRng(Math.floor(a.seed * 1e9) || 1); put[a.kind]?.(a, b); runs.push([b.m.tris, a.kind]); FINE[a.kind]?.(a, b); }
      b.m.drape(ground.hill, runs); b.f.drape(ground.hill); b.t.drape(ground.hill); const solid = b.m.pos; if (b.r.tris) { b.r.drape(ground.hill, [], 0.5); for (const v of b.r.pos) { solid.push(v); } runs.push([Infinity, 'rock']); }
      q.tris = new Tris(solid, runs); solid.length = b.m.nor.length;
      const add = (m, cast, mat = stone) => { if (!m.tris) { return null; } const o = new Mesh(m.geometry(), mat); o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; group.add(o); return o; };
      block.cells.push({ x: q.x, z: q.z, main: add(b.m, true), fine: add(b.f, false), thin: add(b.t, false) }); if (b.r.tris) { block.cells.push({ x: q.x, z: q.z, main: add(b.r, true, rock) }); }
    } };
    block.jobs.push(job); q.make = () => { const i = block.jobs.indexOf(job); if (i >= 0) { block.jobs.splice(i, 1); job.run(); } return q.tris; };
  }
  const canvas = look.paint(art, small ? 1.3 : 2.6, trees); land(block, look.soil(canvas), look); look.beyond(group);
  block.trees = new Trees(trees.map((t) => { const [kind, out, n] = KIND[t.kind] || [t.kind, undefined, (v) => v]; return { kind, out, x: t.x * M, y: t.z * M, r: t.r * M, n: n(t.n) }; }), ground, group, [], (a) => a.n, look.trees?.());
  block.grass = look.grass(block, small);
  for (const a of art) { if (a.kind === 'wreck' && a.seed < 0.3) { block.fires.push({ x: a.x / M, z: a.y / M, y: ground.height(a.x / M, a.y / M) + 1.2, k: 0.55 }); } }
  block.plan = look.chart(block, canvas, art, trees, small ? 1.5 : 2);
  block.line = border(block);

  block.work = (x, z, ms, reach = Infinity) => {
    const until = performance.now() + ms; do { let best = -1, near = Infinity; for (let i = 0; i < block.jobs.length; i++) { const j = block.jobs[i], d = Math.hypot(j.x - x, j.z - z); if (d < near) { near = d; best = i; } } if (best < 0 || near > reach) { return false; } block.jobs.splice(best, 1)[0].run(); } while (performance.now() < until);
    return true;
  };
  block.show = (x, z, far, fine, cone) => {
    const within = (c) => !cone || (c.x - x) * cone.x + (c.z - z) * cone.z > -60;
    for (const c of block.cells) { const d = Math.hypot(c.x - x, c.z - z); if (c.main) { c.main.visible = d < far + 30; } if (c.thin) { c.thin.visible = d < far; } if (c.fine) { c.fine.visible = d < fine * (c.fine.visible ? 1.1 : 1) && within(c); } }
    for (const t of block.tiles) { const d = Math.hypot(t.x - x, t.z - z), n = !!t.near && d < (Math.min(fine, 260) + 40) * (t.near.visible ? 1.08 : 1) && within(t); if (t.near) { t.near.visible = n; } t.off.visible = !n && d < far + 60; }
    block.trees.show(x, z, Math.min(far, fine), far, cone); block.grass.show(x, z);
  };
  /** A tank that burnt out here: the crews go round it. */
  block.wreck = (t) => { world.wrecks.push(t.corners()); world.nav.forget(t.x, t.y, 3); };
  block.clear = () => { const gone = world.wrecks.splice(0); for (const [p, , q] of gone) { world.nav.forget((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 3); } };
  // what is round the two starts at once, the rest while the clock runs down
  for (const [x, y] of [starts.west[2], starts.east[2]]) { block.work(x * 5, y * 5, small ? 250 : 200, 130); }
  group.traverse((o) => { o.matrixAutoUpdate = false; });
  return block;
}

/** A red line on the ground, dashed, where the fight ends. */
function border(block) {
  const pos = [], idx = [], g = block.ground, W = 0.28, e = block.world.edge, { world } = block;
  const side = (x0, z0, x1, z1) => {
    const l = Math.hypot(x1 - x0, z1 - z0), c = (x1 - x0) / l, s = (z1 - z0) / l;
    for (let a = 0; a < l; a += 4) { if (world._hit((x0 + c * a) * M + Math.sign(400 - x0) * 8, (z0 + s * a) * M + Math.sign(300 - z0) * 8, (o) => !o.low)) { continue; } for (let q = 0; q < 2.4; q += 0.8) { const i = pos.length / 3; for (const [u, v] of [[a + q, -W], [a + q, W], [a + q + 0.8, W], [a + q + 0.8, -W]]) { const x = x0 + c * u - s * v, z = z0 + s * u + c * v; pos.push(x, g.surface(x, z) + 0.06, z); } idx.push(i, i + 1, i + 2, i, i + 2, i + 3); } }
  };
  const [x0, y0, x1, y1] = [e.x0, e.y0, e.x1, e.y1].map((q) => q / M); side(x0, y0, x1, y0); side(x1, y0, x1, y1); side(x1, y1, x0, y1); side(x0, y1, x0, y0);
  const geo = new BufferGeometry(); geo.setIndex(idx); geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const o = new Mesh(geo, new MeshBasicMaterial({ color: '#c8432d', side: 2, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); block.group.add(o); return o;
}

/* ------------------------------------------------------------------ there and back */

/** Take a map apart again: a phone has room for one. */
export function raze(g, id) { g.fielded.delete(id); const b = g.fields?.[id]; if (!b) { return; } delete g.fields[id]; b.group.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } o.dispose?.(); }); g.scene.remove(b.group); }

/** A map, made if it isn't there. A phone has room for one: the other goes. */
export function groundOf(g, look) { const all = g.fields ||= {}; if (g.small && !all[look.id]) { for (const id in all) { raze(g, id); } } return all[look.id] ||= raise(g.scene, g.small, look); }

/** Out of the city and onto the map `look` is of. `g` is the game. Returns the block it is on from now on. */
export function enter(g, look) {
  const b = groundOf(g, look), { air } = look;
  g.away = { block: g.block, plan: g.plan, fires: g.fx.fires, hid: g.scene.children.filter((o) => o.visible && (o === g.block.group || o.userData.town)) };
  for (const o of g.away.hid) { o.visible = false; } b.group.visible = true; g.garage.hide();
  g.block = g.fx.block = b; g.fx.fires = b.fires.map((f) => ({ ...f, t: 0, forever: true })); g.plan = b.plan; g.marks.on(b.ground);
  g.showT = 0;
  if (air) { g.away.air = light(g, air); if (air.sky) { g.dome.add(b.sky ||= air.sky()); } }
  return b;
}

/** Another light, and air of another color; what it was before comes back. */
function light(g, a) {
  const { low, high, warm } = g.dome.material.uniforms, was = { haze: g.scene.fog.color.clone(), high: high.value.clone(), warm: warm.value.clone(), sun: g.sun.color.clone(), sunny: g.sun.intensity, over: g.sky.color.clone(), under: g.sky.groundColor.clone(), day: g.sky.intensity, snow: g.fx.snow, flakes: g.snow.o.visible };
  const haze = new Color(a.haze); g.scene.fog.color.copy(haze); g.scene.background.copy(haze); low.value.copy(haze); high.value.set(a.high); warm.value.set(a.warm);
  g.sun.color.set(a.sun); g.sun.intensity = a.sunny; g.sky.color.set(a.over); g.sky.groundColor.set(a.under); g.sky.intensity = a.day; g.fx.air(haze); g.fx.white(!!a.snow); g.trails.white(!!a.snow); g.snow.o.visible = a.flakes !== false; return was;
}

export function leave(g) {
  const w = g.away; if (!w) { return; } g.away = null; const { sky } = g.block; g.block.group.visible = false; for (const o of w.hid) { o.visible = true; }
  if (w.air) { light(g, w.air); if (sky) { g.dome.remove(sky); } }
  g.block = g.fx.block = w.block; g.fx.fires = w.fires; g.plan = w.plan; g.marks.on(w.block.ground);
  g.showT = 0;
}

/** Names on the big map. X, Y: from px to its own. */
export function names(block, c, X, Y, u) {
  const { w, h } = block.look.size; c.textAlign = 'center'; c.lineJoin = 'round'; c.font = `600 ${Math.max(9, 13 * u)}px Oswald, sans-serif`;
  for (const [name, x, z] of block.places) { const a = X((x + w / 2) * M), b = Y((z + h / 2) * M); c.strokeStyle = 'rgba(239,233,214,0.85)'; c.lineWidth = 4; c.strokeText(name, a, b); c.fillStyle = '#262a1d'; c.fillText(name, a, b); }
}
