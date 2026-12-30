/**
 * THE RUINED CITY
 * ===============
 * Fills the ground between the streets of content/site.js. Two things come out of it:
 * solid outlines (world.addSolid) and `world.art`, the list of everything the ground
 * layer draws once (render/ground.js). An art item is { kind, z, box, ... }.
 *
 * Order: river and bridges, railway, the rooms and what stands in them, landmarks,
 * then houses along both sides of every street, houses in what is left, and last the
 * litter: craters, wrecks, dead trees. Rooms marked `later` come after all that. The random numbers are seeded, so the city is
 * the same one every visit.
 */
import { LANDMARKS, SQUARES, SIGNPOSTS, ENEMIES, CITY } from '../content/site.js';
import { makeRng, TAU } from '../core/rng.js';
import { rectPoly, discPoly, bbox, tooClose, nearLine, lineBeyond, pointAt, lineNear, insideConvex, hull } from './geom.js';

const T = 40;
const SEED = 1942;
/** px between the ruins on the river's banks: a tank gets down to the water there. */
const FORD = 92;
const FLAT = new Set(['rails', 'frontline', 'border', 'label', 'post']);
const LOW = new Set(['block', 'bench']);                   // half cover: shells come over it (entities/armor.js)

export function buildCity(world) {
  let rng = makeRng(SEED);
  const art = world.art = [];
  const X0 = CITY.x * T, Y0 = CITY.y * T, W = CITY.w * T, H = CITY.h * T;       // the city's own ground, in px
  world.fires = [];
  const put = (kind, z, poly, more = {}, pad = 14) => {
    const b = bbox(poly);
    if (z >= 7 && !FLAT.has(kind) && world.keepClear(poly)) { return {}; }        // a track comes through here
    const it = { kind, z, poly, ...more, box: { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad } };
    art.push(it);
    return it;
  };
  const spot = (kind, z, x, y, r, more = {}) => put(kind, z, [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]], { x, y, r, ...more });

  /* ------------------------------------------------------------ ground that must stay open */
  const taken = [];                                              // footprints already built on
  const rects = world.rooms.map((r) => ({ r, x: r.x * T, y: r.y * T, w: r.w * T, h: r.h * T }));
  const roomPolys = rects.map((q) => rectPoly(q.x + q.w / 2, q.y + q.h / 2, q.w, q.h));
  const targets = world.rooms.filter((r) => !r.hub).flatMap((r) => (r.targets || [{}]).filter((t) => !t.later).map((t) =>
    [(r.x + r.w / 2 + (t.dx || 0)) * T, (r.y + r.h / 2 + (t.dy || 0)) * T]));
  const posts = ENEMIES.filter((e) => e.at && e.at[1] >= CITY.y).map((e) => [(e.at[0] + 0.5) * T, (e.at[1] + 0.5) * T]);

  const { river, rail, roads } = world;

  /** Quick look at the boxes first: is an earlier footprint anywhere near this one? */
  const near = (q, b, gap) => {
    const o = (q.box ||= bbox(q));
    return o.x0 < b.x1 + gap && o.x1 > b.x0 - gap && o.y0 < b.y1 + gap && o.y1 > b.y0 - gap;
  };

  /** May something with this outline stand here? */
  const free = (poly, { road = 10, gap = 52, room = 26, post = 60 } = {}) => {
    const b = bbox(poly);
    if (b.x0 < X0 - 40 || b.y0 < Y0 - 40 || b.x1 > X0 + W + 40 || b.y1 > Y0 + H + 40) { return false; }
    if (roomPolys.some((q) => tooClose(poly, q, room))) { return false; }
    if (taken.some((q) => near(q, b, gap) && tooClose(poly, q, gap))) { return false; }
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, R = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2;
    const clear = (line, d) => lineBeyond(line, cx, cy) > R + d || nearLine(line, cx, cy).d > R + d || !lineNear(poly, line, d);
    if (!clear(river.line, river.hw + 34) || !clear(rail.line, rail.hw + 30)) { return false; }
    if (!roads.every((r) => clear(r.line, r.hw + road))) { return false; }
    if (SQUARES.some(([x, y, r]) => Math.hypot(cx - x * T, cy - y * T) < r * T + R * 0.7)) { return false; }
    return posts.every(([x, y]) => Math.hypot(cx - x, cy - y) > R + post);
  };

  /* ------------------------------------------------------------ river, bridges, railway */
  const crossings = roads.filter((r) => r.border).map((r) => {
    // where the street meets the middle of the river
    let best = { d: Infinity };
    for (const p of r.line) { const n = nearLine(river.line, p.x, p.y); if (n.d < best.d) { best = { ...n, x: p.x, y: p.y }; } }
    return { road: r, s0: best.s - r.hw - 4, s1: best.s + r.hw + 4, mid: pointAt(river.line, best.s) };
  });
  /** Solid pieces of a ribbon between two distances, joined without cracks. */
  const lay = (line, hw, s0, s1, each, whole = false) => {
    const cuts = whole ? [s0, s1] : [s0, ...line.map((p) => p.s).filter((s) => s > s0 + 3 && s < s1 - 3), s1];
    const at = (s) => {
      const p = pointAt(line, s), q0 = pointAt(line, Math.max(0, s - 24)), q1 = pointAt(line, Math.min(line.total, s + 24));
      return { ...p, a: Math.atan2(q1.y - q0.y, q1.x - q0.x) };
    };
    for (let i = 1; i < cuts.length; i++) {
      const p = at(cuts[i - 1]), q = at(cuts[i]);
      const off = (o, k) => [o.x - Math.sin(o.a) * hw * k, o.y + Math.cos(o.a) * hw * k];
      each([off(p, -1), off(q, -1), off(q, 1), off(p, 1)], p, q);      // clockwise on screen
    }
  };
  put('river', 2, river.line.map((p) => [p.x, p.y]), { line: river.line, hw: river.hw }, river.hw + 40);
  let from = 0;
  for (const c of [...crossings].sort((a, b) => a.s0 - b.s0)) {
    lay(river.line, river.hw, from, c.s0, (poly) => world.addSolid(poly, 'water'));
    lay(river.line, river.hw + 26, c.s0 + 0.1, c.s1, (poly, p, q) => put('bridge', 6, poly, { p, q, hw: river.hw + 26, seed: rng() }), true);
    from = c.s1;
  }
  lay(river.line, river.hw, from, river.line.total, (poly) => world.addSolid(poly, 'water'));
  world.crossings = crossings;

  // the railway: hulls and shells cross it anywhere, streets on boards
  const gates = roads.filter((r) => r.gate).map((r) => {
    let best = { d: Infinity };
    for (const p of r.line) { const n = nearLine(rail.line, p.x, p.y); if (n.d < best.d) { best = { ...n, x: p.x, y: p.y }; } }
    return { s0: best.s - r.hw - 8, s1: best.s + r.hw + 8, x: best.x, y: best.y, road: r };
  }).sort((a, b) => a.s0 - b.s0);
  world.gates = gates;
  put('rails', 7, rail.line.map((p) => [p.x, p.y]), { line: rail.line, hw: rail.hw, gates }, 40);
  // (a dead train stood here once; its dice are still rolled, or every ruin after this would move)
  from = 0;
  for (const g of [...gates, { s0: rail.line.total - 6 }]) {
    for (let s = from + 70 + rng() * 60; s < g.s0 - 80; s += 124) {
      if (rng() < 0.28) { continue; }
      if (rng() < 0.2) { rng.range(-0.16, 0.16); }
      rng.int(0, 3); rng();
    }
    from = g.s1;
  }

  /* ------------------------------------------------------------ walls and houses */
  const wall = (poly, tone, more) => { world.addSolid(poly); return put('wall', 9, poly, { tone, seed: rng(), ...more }); };

  /**
   * A run of broken wall between two points: pieces go missing at random (`gone`), and
   * always where a street comes through.
   */
  const wallRun = (x0, y0, x1, y1, { t = 11, tone = 0, gone = 0.2, keep = null } = {}) => {
    const len = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0), n = Math.max(1, Math.round(len / 52)), L = len / n;
    let run = 0;
    const flush = (i) => {
      if (!run) { return; }
      const c = (i - run / 2) * L;
      wall(rectPoly(x0 + Math.cos(a) * c, y0 + Math.sin(a) * c, run * L, t, a), tone, { a });
      run = 0;
    };
    for (let i = 0; i < n; i++) {
      const cx = x0 + Math.cos(a) * (i + 0.5) * L, cy = y0 + Math.sin(a) * (i + 0.5) * L;
      const open = world.roadGap(cx, cy) < L / 2 + 12 || (keep && !keep(cx, cy)) || rng() < gone;
      if (open) {
        flush(i);
        if (rng() < 0.6) { spot('rubble', 7, cx + rng.range(-8, 8), cy + rng.range(-8, 8), rng.range(12, 24), { seed: rng(), tone }); }
      } else { run++; }
    }
    flush(n);
  };
  const box = (x, y, w, h, o) => {
    wallRun(x, y, x + w, y, o); wallRun(x + w, y, x + w, y + h, o); wallRun(x + w, y + h, x, y + h, o); wallRun(x, y + h, x, y, o);
  };

  /**
   * One house. `state`:
   *   shell  gutted but standing: the walls are whole, nobody gets in
   *   open   walls with holes big enough to drive through
   *   heap   nothing left but the pile
   *   roof   still has its roof (the rear, and the far bank)
   */
  const house = (x, y, w, h, a, state, tone) => {
    const poly = rectPoly(x, y, w, h, a);
    taken.push(poly);
    const seed = rng();
    if (state === 'heap') {
      const n = 11, pts = Array.from({ length: n }, (_, i) => {
        const q = (i / n) * TAU, k = 0.86 + rng() * 0.14;
        const lx = Math.cos(q) * w * 0.5 * k, ly = Math.sin(q) * h * 0.5 * k;
        return [x + lx * Math.cos(a) - ly * Math.sin(a), y + lx * Math.sin(a) + ly * Math.cos(a)];
      });
      world.addSolid(hull(pts));
      put('heap', 8, pts, { x, y, w, h, a, tone, seed });
      return;
    }
    const it = put('house', 8, poly, { x, y, w, h, a, state, tone, seed }, 30);
    if (state !== 'open') { world.addSolid(poly); return; }
    // drive-through ruin: each side is a wall with a hole, or stubs at the corners
    const c = Math.cos(a), s = Math.sin(a), t = 11;
    const loc = (lx, ly) => [x + lx * c - ly * s, y + lx * s + ly * c];
    const side = (len, ox, oy, turn, holed) => {
      const pieces = [];
      if (!holed) { pieces.push([-len / 2, len / 2]); } else {
        const gap = Math.min(len - 34, rng.range(92, 116)), at = rng.range(-1, 1) * (len - gap - 34) * 0.5;
        pieces.push([-len / 2, at - gap / 2], [at + gap / 2, len / 2]);
        const [gx, gy] = turn ? loc(ox, at) : loc(at, oy);
        spot('rubble', 7, gx, gy, 26, { seed: rng(), tone });
      }
      for (const [p, q] of pieces) {
        if (q - p < 10) { continue; }
        const m = (p + q) / 2;
        const [wx, wy] = turn ? loc(ox, m) : loc(m, oy);
        wall(rectPoly(wx, wy, q - p, t, a + (turn ? Math.PI / 2 : 0)), tone, { a, broken: true });
      }
    };
    const holes = rng.pick([[1, 1, 0, 0], [0, 0, 1, 1], [1, 0, 1, 0], [0, 1, 0, 1], [1, 1, 1, 0]]);
    side(w, 0, -h / 2 + t / 2, false, holes[0]); side(w, 0, h / 2 - t / 2, false, holes[1]);
    side(h - t * 2, -w / 2 + t / 2, 0, true, holes[2]); side(h - t * 2, w / 2 - t / 2, 0, true, holes[3]);
    it.open = true;
  };

  const zone = (x, y) => (world.isEast({ x, y }) ? 'east' : y > world.safeY - 40 ? 'rear' : 'front');
  const pickState = (z, w, h) => {
    const r = rng();
    if (z === 'east') { return 'roof'; }
    if (z === 'rear') { return r < 0.5 ? 'roof' : r < 0.85 ? 'shell' : 'heap'; }
    return w > 160 && h > 112 && r < 0.5 ? 'open' : r < 0.82 ? 'shell' : 'heap';
  };
  const tone = (z) => (z === 'east' ? 5 : rng.int(0, 4));

  /* ------------------------------------------------------------ rooms */
  const LOOKS = {
    /** Motor Pool: a walled tank park, still in order. */
    depot(q) {
      box(q.x + 6, q.y + 6, q.w - 12, q.h - 12, { tone: 1, gone: 0.05, t: 13 });
      for (const [lx, ly, w, h] of [[70, 500, 130, 66], [q.w - 74, 500, 130, 66], [q.w / 2 - 190, 512, 120, 44], [q.w / 2 + 200, 512, 120, 44]]) {
        const p = rectPoly(q.x + lx, q.y + ly, w, h);
        if (world.roadGap(q.x + lx, q.y + ly) < 60) { continue; }
        world.addSolid(p); put('tent', 10, p, { x: q.x + lx, y: q.y + ly, w, h, seed: rng() });
      }
      crates(q.x + 60, q.y + 330, 5); crates(q.x + q.w - 60, q.y + 330, 5);
    },
    press(q) {
      box(q.x + 8, q.y + 8, q.w - 16, q.h - 16, { tone: 2, gone: 0.16 });
      for (let i = 0; i < 3; i++) { solidBox('press', q.x + 86 + i * 0, q.y + 90 + i * 92, 76, 40, { i }); }
      solidBox('press', q.x + q.w - 92, q.y + 96, 40, 90, { i: 3 });
      for (let i = 0; i < 26; i++) { litter('sheet', q); }
    },
    church(q) {
      box(q.x + 8, q.y + 8, q.w - 16, q.h - 16, { tone: 3, gone: 0.3 });
      // the nave's pillars, and the stump of the bell tower
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const px = q.x + q.w / 2 + sx * 128, py = q.y + 90 + i * 84;
          if (world.roadGap(px, py) < 16) { continue; }
          world.addSolid(discPoly(px, py, 13)); spot('pillar', 10, px, py, 13, { seed: rng() });
        }
      }
      const bx = q.x + 74, by = q.y + 78;
      world.addSolid(discPoly(bx, by, 44, 12)); spot('stump', 10, bx, by, 44, { seed: rng() });
      spot('glow', 3, q.x + q.w / 2, q.y + q.h / 2, 120, { c: q.r.accent });
    },
    scrap(q) {
      box(q.x + 8, q.y + 8, q.w - 16, q.h - 16, { tone: 4, gone: 0.22, t: 8 });
      for (const [lx, ly, a] of [[80, 80, 0.4], [190, 62, -0.2], [420, 90, 1.2], [90, 440, -0.5], [210, 462, 0.1], [430, 420, 2.2]]) { wreck(q.x + lx, q.y + ly, a, true); }
    },
    square(q) {
      box(q.x + 8, q.y + 8, q.w - 16, q.h - 16, { tone: 5, gone: 0.3 });
      spot('redstar', 3, q.x + q.w / 2, q.y + q.h / 2, 150);
      for (const [lx, ly] of [[190, 150], [q.w - 190, 150], [190, q.h - 150], [q.w - 190, q.h - 150]]) {
        for (const d of [-1, 0, 1]) { solidBox('block', q.x + lx + d * 44, q.y + ly, 38, 20, {}); }
      }
    },
    station(q) {
      // two tracks through the station, wagons standing on the back one
      put('track', 5, [[q.x - 20, q.y + 42], [q.x + q.w + 20, q.y + 42]], { a: 0 }, 20);
      put('track', 5, [[q.x - 20, q.y + 84], [q.x + q.w + 20, q.y + 84]], { a: 0 }, 20);
      for (const [lx, type] of [[84, 0], [200, 2], [470, 1], [586, 3]]) {
        world.addSolid(rectPoly(q.x + lx, q.y + 42, 108, 27));
        put('wagon', 10, rectPoly(q.x + lx, q.y + 42, 108, 27), { x: q.x + lx, y: q.y + 42, a: 0, w: 108, h: 27, type, seed: 0.9, whole: true });
      }
      wallRun(q.x + 8, q.y + q.h - 8, q.x + q.w - 8, q.y + q.h - 8, { tone: 5, gone: 0.2 });
      wallRun(q.x + q.w - 8, q.y + 110, q.x + q.w - 8, q.y + q.h - 8, { tone: 5, gone: 0.1 });
    },
    library(q) {
      box(q.x + 8, q.y + 8, q.w - 16, q.h - 16, { tone: q.r.id === 'stories' ? 5 : 2, gone: 0.12 });
      const rows = Math.floor((q.w - 120) / 74);
      for (let i = 0; i <= rows; i++) {
        const lx = 60 + i * 74;
        for (const ly of [62, q.h - 62]) { if (world.roadGap(q.x + lx, q.y + ly) > 46) { solidBox('shelf', q.x + lx, q.y + ly, 20, 74, {}); } }
      }
      for (let i = 0; i < 16; i++) { litter('sheet', q); }
    },
    hall(q) {
      box(q.x + 8, q.y + 8, q.w - 16, q.h - 16, { tone: 5, gone: 0.14 });
      spot('ring', 3, q.x + q.w / 2, q.y + q.h / 2, 92, { c: q.r.accent });
      for (const [lx, ly] of [[56, 52], [q.w - 56, 52], [q.w - 56, q.h - 52]]) {
        world.addSolid(discPoly(q.x + lx, q.y + ly, 14)); spot('pillar', 10, q.x + lx, q.y + ly, 14, { seed: rng() });
      }
    },
    /** Name Nursery: the square with the fountain of dancing children. */
    fountain(q) {
      box(q.x + 8, q.y + 8, q.w - 16, q.h - 16, { tone: 3, gone: 0.42 });
      const x = q.x + 134, y = q.y + 190;
      world.addSolid(discPoly(x, y, 58, 14)); spot('fountain', 10, x, y, 58);
      for (const [lx, ly] of [[q.w - 90, 100], [q.w - 90, 290], [120, 66]]) { spot('tree', 11, q.x + lx, q.y + ly, 30, { seed: rng() }); }
    },
    factory(q) {
      box(q.x + 8, q.y + 8, q.w - 16, q.h - 16, { tone: 1, gone: 0.08, t: 13 });
      put('track', 5, [[q.x + 40, q.y + 58], [q.x + q.w - 40, q.y + 58]], { a: 0 }, 20);
      put('track', 5, [[q.x + 40, q.y + q.h - 58], [q.x + q.w - 40, q.y + q.h - 58]], { a: 0 }, 20);
      wreck(q.x + 440, q.y + 90, 0, true); crates(q.x + q.w - 70, q.y + q.h - 90, 6); solidBox('press', q.x + 110, q.y + q.h - 60, 90, 36, { i: 1 });
    },
    park(q) {
      box(q.x + 8, q.y + 8, q.w - 16, q.h - 16, { tone: 4, gone: 0.35, t: 8 });
      for (let i = 0; i < 40; i++) {
        const x = q.x + rng.range(30, q.w - 30), y = q.y + rng.range(30, q.h - 30);
        if (world.roadGap(x, y) < 20 || targets.some(([tx, ty]) => Math.hypot(tx - x, ty - y) < 90) || Math.abs(y - q.y - q.h / 2) < 90) { continue; }
        spot('tree', 11, x, y, rng.range(20, 34), { seed: rng() });
      }
      for (const lx of [150, 340, 530]) { solidBox('bench', q.x + lx, q.y + q.h - 56, 60, 14, {}); }
    },
  };
  Object.assign(LOOKS, {
    /** Geography: a map room, the world painted on its floor and the atlases round it. */
    geography(q) {
      box(q.x + 8, q.y + 8, q.w - 16, q.h - 16, { tone: 2, gone: 0.1 });
      spot('atlas', 3.5, q.x + q.w / 2, q.y + q.h / 2 + 14, 216, {});
      for (const lx of [44, 118, q.w - 118, q.w - 44]) { for (const ly of [50, q.h - 50]) { if (world.roadGap(q.x + lx, q.y + ly) > 46) { solidBox('shelf', q.x + lx, q.y + ly, lx < 60 || lx > q.w - 60 ? 20 : 74, lx < 60 || lx > q.w - 60 ? 74 : 20, {}); } } }
      for (let i = 0; i < 9; i++) { litter('sheet', q); }
    },
  });
  /** Corners that have come down, and bits of the ceiling on the floor. */
  function cave(q) {
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].filter(([u, v]) => q.r.look !== 'church' || u || v)
      .map((c) => [rng(), c]).sort((a, b) => a[0] - b[0]).slice(0, 2).map(([, c]) => c);
    for (const [u, v] of corners) {
      const r = rng.range(44, 66), x = q.x + (u ? q.w - r * 0.7 : r * 0.7), y = q.y + (v ? q.h - r * 0.7 : r * 0.7);
      if (world.roadGap(x, y) < r + 10 || targets.some(([tx, ty]) => Math.hypot(tx - x, ty - y) < r + 100)) { continue; }
      const pts = Array.from({ length: 10 }, (_, i) => { const k = r * rng.range(0.8, 1), a = (i / 10) * TAU; return [x + Math.cos(a) * k, y + Math.sin(a) * k]; });
      if (q.r.look !== 'park' && q.r.look !== 'station') { world.addSolid(hull(pts)); put('heap', 10, pts, { x, y, w: r * 2, h: r * 2, a: 0, tone: world.isEast({ x, y }) ? 4 : rng.int(0, 4), seed: rng() }); }
    }
    for (let i = 0; i < 9; i++) {
      const x = q.x + rng.range(30, q.w - 30), y = q.y + rng.range(30, q.h - 30);
      if (targets.some(([tx, ty]) => Math.hypot(tx - x, ty - y) < 60)) { continue; }
      if (rng() < 0.3) { spot('crater', 4, x, y, rng.range(10, 24), { seed: rng() }); } else { spot('rubble', 4, x, y, rng.range(12, 28), { seed: rng(), tone: rng.int(0, 4) }); }
    }
  }
  function solidBox(kind, x, y, w, h, more) {
    if (targets.some(([tx, ty]) => Math.hypot(tx - x, ty - y) < 74 + Math.max(w, h) / 2) || world.roadGap(x, y) < Math.max(w, h) / 2 + 8) { return; }
    const p = rectPoly(x, y, w, h);
    world.addSolid(p, LOW.has(kind) ? 'low' : ''); put(kind, 10, p, { x, y, w, h, seed: rng(), ...more });
  }
  function litter(kind, q) {
    spot(kind, 4, q.x + rng.range(24, q.w - 24), q.y + rng.range(24, q.h - 24), 8, { a: rng() * TAU, seed: rng() });
  }
  function crates(x, y, n) {
    for (let i = 0; i < n; i++) {
      const cx = x + ((i % 2) - 0.5) * 30 + rng.range(-3, 3), cy = y + Math.floor(i / 2) * 30, a = rng.range(-0.2, 0.2);
      const p = rectPoly(cx, cy, 24, 24, a);
      world.addSolid(p, 'low'); put('crate', 10, p, { x: cx, y: cy, w: 24, h: 24, a, seed: rng() });
    }
  }
  function wreck(x, y, a, tidy = false) {
    const p = rectPoly(x, y, 54, 28, a);
    world.addSolid(p); taken.push(p);
    put('wreck', 10, p, { x, y, a, seed: rng(), tidy });
  }

  const raise = (q) => {
    put('floor', 3, rectPoly(q.x + q.w / 2, q.y + q.h / 2, q.w, q.h), { style: q.r.floor, x: q.x, y: q.y, w: q.w, h: q.h, room: q.r });
    (LOOKS[q.r.look] || ((k) => box(k.x + 8, k.y + 8, k.w - 16, k.h - 16)))(q);
    if (!q.r.hub && q.r.look !== 'geography') { cave(q); }
  };
  for (const q of rects) { raise(q); }

  /* ------------------------------------------------------------ landmarks */
  for (const m of LANDMARKS) {
    const x = m.at[0] * T, y = m.at[1] * T;
    if (m.kind === 'silos') {
      const p = rectPoly(x, y, 190, 100, 0.06);
      taken.push(p); world.addSolid(p); put('silos', 10, p, { x, y, a: 0.06, seed: rng() }, 30);
      world.fires.push({ x: x + 70, y: y - 20, k: 1.2 });
    } else if (m.kind === 'house') { house(x, y, 210, 150, 0.05, 'open', 0); } else {
      const p = discPoly(x, y, 40, 12);
      taken.push(p); world.addSolid(p); spot('tower', 10, x, y, 40, { seed: rng() });
    }
    if (m.kind === 'tower') { taken.push(rectPoly(x, y + 58, 170, 24)); }
    put('label', 12, [[x - 80, y], [x + 80, y]], { x, y: y + (m.kind === 'tower' ? 58 : m.kind === 'house' ? 0 : 70), text: m.name }, 80);
  }
  for (const s of SIGNPOSTS) {
    const x = s.at[0] * T, y = s.at[1] * T;
    taken.push(rectPoly(x, y, 90, 60));
    const rooms = [...world.rooms, ...world.later.rooms];   // a sign may point to a room that is built last
    const arms = s.to.map((id) => rooms.find((r) => r.id === id)).filter(Boolean).map((r) => ({
      text: r.name.toUpperCase(), c: r.accent, a: Math.atan2((r.y + r.h / 2) * T - y, (r.x + r.w / 2) * T - x),
    }));
    spot('post', 13, x, y, 100, { arms });
  }

  /* ------------------------------------------------------------ houses along the streets */
  for (const r of roads) {
    for (const k of [-1, 1]) {
      let s = 30;
      while (s < r.line.total - 60) {
        const L = rng.range(130, 260), D = rng.range(100, 170);
        let done = false;
        for (const f of [1, 0.78, 0.55]) {
          const w = L * f, h = D * f;
          const p = pointAt(r.line, s + w / 2), off = r.hw + rng.range(14, 24) + h / 2;
          const a = p.a + rng.range(-0.035, 0.035), x = p.x - Math.sin(p.a) * off * k, y = p.y + Math.cos(p.a) * off * k;
          const z = zone(x, y);
          if (z === 'east' && rng() < 0.45) { break; }
          if (z === 'rear' && rng() < 0.25) { break; }
          if (!free(rectPoly(x, y, w, h, a), { gap: 12 })) { continue; }
          house(x, y, w, h, a, pickState(z, w, h), tone(z));
          s += w + rng.pick([16, 18, 22, 26, 60, 84]);        // mostly terraces, now and then an alley
          done = true;
          break;
        }
        if (!done) { s += 34; }
      }
    }
  }
  // back yards: whatever still fits, square to the nearest street
  for (let i = 0; i < 6000; i++) {
    const x = X0 + rng.range(0, W), y = Y0 + rng.range(0, H), z = zone(x, y);
    if (z !== 'front' && rng() < (z === 'rear' ? 0.6 : 0.9)) { continue; }
    if (taken.some((q) => near(q, { x0: x, y0: y, x1: x, y1: y }, 0)) || roomPolys.some((q) => insideConvex(q, x, y))) { continue; }
    let by = { d: Infinity, a: 0 }, kerb = Infinity;
    for (const r of roads) { const far = lineBeyond(r.line, x, y); if (far > by.d && far - r.hw > kerb) { continue; } const n = nearLine(r.line, x, y); kerb = Math.min(kerb, n.d - r.hw); if (n.d < by.d) { by = n; } }
    const big = i < 2000, w = big ? rng.range(110, 220) : rng.range(50, 120), h = big ? rng.range(80, 150) : rng.range(40, 90);
    const a = by.a + rng.pick([0, Math.PI / 2]) + rng.range(-0.05, 0.05);
    if (kerb < 18 + Math.min(w, h) / 2) { continue; }
    if (!free(rectPoly(x, y, w, h, a), { road: 18, gap: i % 4 ? 12 : 56 })) { continue; }
    house(x, y, w, h, a, pickState(z, w, h), tone(z));
  }

  /* ------------------------------------------------------------ litter */
  const offCity = (x, y) => x < X0 + 16 || y < Y0 + 16 || x > X0 + W - 16 || y > Y0 + H - 16;
  const openAt = (x, y, r) => !offCity(x, y) && world.roadGap(x, y) > r
    && !roomPolys.some((q) => insideConvex(q, x, y)) && !taken.some((q) => tooClose(rectPoly(x, y, r * 2, r * 2), q, 4))
    && nearLine(river.line, x, y).d > river.hw + r + 8 && nearLine(rail.line, x, y).d > rail.hw + r + 4;
  // craters lie anywhere on the front, streets too: they are only marks on the ground
  for (let i = 0; i < 260; i++) {
    const x = X0 + rng.range(20, W - 20), y = Y0 + rng.range(20, H - 20);
    if (zone(x, y) !== 'front' && rng() < 0.7) { continue; }
    if (nearLine(river.line, x, y).d < river.hw + 40 || nearLine(rail.line, x, y).d < 60) { continue; }
    if (roomPolys.some((q) => insideConvex(q, x, y)) || taken.some((q) => tooClose(rectPoly(x, y, 20, 20), q, 6))) { continue; }
    spot('crater', 4, x, y, rng.range(12, 34), { seed: rng() });
  }
  // wrecks at the kerb, clear of the middle of the street
  for (const r of roads) {
    if (r.w < 2.5) { continue; }
    for (let s = 260; s < r.line.total - 200; s += rng.range(420, 760)) {
      const p = pointAt(r.line, s), k = rng() < 0.5 ? -1 : 1, off = r.hw + 4;
      const x = p.x - Math.sin(p.a) * off * k, y = p.y + Math.cos(p.a) * off * k;
      if (zone(x, y) !== 'front' || roomPolys.some((q) => tooClose(rectPoly(x, y, 60, 60), q, 40)) || taken.some((q) => tooClose(rectPoly(x, y, 54, 28, p.a), q, 1))) { continue; }
      if (roads.some((o) => o !== r && nearLine(o.line, x, y).d < o.hw + 46) || nearLine(rail.line, x, y).d < 100 || nearLine(river.line, x, y).d < river.hw + 90) { continue; }
      if (posts.some(([ex, ey]) => Math.hypot(ex - x, ey - y) < 100)) { continue; }
      wreck(x, y, p.a + rng.range(-0.5, 0.5));
      if (rng() < 0.5) { world.fires.push({ x, y, k: 0.8 }); }
    }
  }
  // cover on the squares
  for (const [cx, cy, cr] of SQUARES) {
    for (let i = 0; i < 9; i++) {
      const q = rng() * TAU, d = rng.range(0.35, 0.95) * cr * T, x = cx * T + Math.cos(q) * d, y = cy * T + Math.sin(q) * d;
      if (!openAt(x, y, 30) || posts.some(([ex, ey]) => Math.hypot(ex - x, ey - y) < 90)) { continue; }
      const a = rng() * TAU, L = rng.range(60, 110), p = rectPoly(x, y, L, 16, a);
      taken.push(rectPoly(x, y, L + 70, 90, a)); world.addSolid(p, 'low'); put('bags', 10, p, { x, y, w: L, h: 16, a, seed: rng() });
    }
  }
  // tank traps either side of the front line and on the banks by the bridges
  const traps = [];
  for (const g of gates) { for (const k of [-1, 1]) { for (const d of [0, 34]) { traps.push([g.x + k * (g.road.hw + 26 + d), g.y - 46 - d * 0.4]); } } }
  for (const c of crossings) {
    for (const e of [-1, 1]) { for (const k of [-1, 1]) { traps.push([c.mid.x + e * (river.hw + 58), c.mid.y + k * (c.road.hw + 26)]); } }
  }
  for (const [x, y] of traps) {
    if (world.isBlockedPx(x, y)) { continue; }
    world.addSolid(discPoly(x, y, 10, 8), 'low'); spot('trap', 10, x, y, 11, { seed: rng() });
  }
  // trees: burnt in the city, snowed-on pines over the river
  for (let i = 0; i < 700; i++) {
    const x = X0 + rng.range(20, W - 20), y = Y0 + rng.range(20, H - 20), z = zone(x, y), r = rng.range(16, 34);
    if (z === 'front' && rng() < 0.8) { continue; }
    if (!openAt(x, y, r * 0.7)) { continue; }
    spot(z === 'east' ? 'pine' : 'tree', 11, x, y, r, { seed: rng() });
  }
  // loose rubble along the kerbs
  for (let i = 0; i < 420; i++) {
    const x = X0 + rng.range(10, W - 10), y = Y0 + rng.range(10, H - 10);
    if (zone(x, y) !== 'front' || nearLine(river.line, x, y).d < river.hw + 20 || roomPolys.some((q) => insideConvex(q, x, y))) { continue; }
    const g = world.roadGap(x, y);
    if (g < -14 || g > 60) { continue; }
    spot('rubble', 4, x, y, rng.range(8, 20), { seed: rng(), tone: rng.int(0, 4) });
  }
  // a few houses are still burning
  for (const h of art.filter((q) => q.kind === 'house' && q.state === 'shell' && zone(q.x, q.y) === 'front')) {
    if (rng() < 0.12) { h.burning = true; world.fires.push({ x: h.x, y: h.y, k: 1.4 }); }
  }

  /* ------------------------------------------------------------ rooms added `later`: their ground was kept clear */
  world.keepClear = () => false;
  for (const r of world.rooms) {
    for (const t of (r.targets || []).filter((p) => p.later)) {   // a pad added later: the trees over it are felled
      const x = (r.x + r.w / 2 + t.dx) * T, y = (r.y + r.h / 2 + t.dy) * T;
      for (let i = art.length - 1; i >= 0; i--) { if (art[i].kind === 'tree' && Math.hypot(art[i].x - x, art[i].y - y) < 100) { art.splice(i, 1); } }
    }
  }
  world.roads.push(...world.later.roads); world.rooms.push(...world.later.rooms);
  for (const r of world.later.rooms) {
    const q = { r, x: r.x * T, y: r.y * T, w: r.w * T, h: r.h * T }, plot = rectPoly(q.x + q.w / 2, q.y + q.h / 2, q.w, q.h);
    const loose = (a) => (a.kind === 'crater' || a.kind === 'rubble') && tooClose(rectPoly(a.x, a.y, a.r, a.r), plot, 1);
    for (let i = art.length - 1; i >= 0; i--) { if (loose(art[i])) { art.splice(i, 1); } }
    targets.push(...(r.targets || [{}]).map((t) => [(r.x + r.w / 2 + (t.dx || 0)) * T, (r.y + r.h / 2 + (t.dy || 0)) * T]));
    rng = makeRng(SEED + rects.length); rects.push(q);           // dice of its own
    raise(q);
  }

  /* ------------------------------------------------------------ the banks: rows of ruins, so that the far side sees less of the town.
   * world.js calls this once the country stands, so nothing out there moves for it. */
  world.banks = () => {
    rng = makeRng(SEED + 77);
    const hits = (poly, gap) => { const b = bbox(poly); return world.solids.some((s) => s.x1 > b.x0 - gap && s.x0 < b.x1 + gap && s.y1 > b.y0 - gap && s.y0 < b.y1 + gap && tooClose(poly, s.poly, gap)); };
    const beside = (s, k, off) => { const p = pointAt(river.line, s), q0 = pointAt(river.line, Math.max(0, s - 60)), q1 = pointAt(river.line, Math.min(river.line.total, s + 60)), a = Math.atan2(q1.y - q0.y, q1.x - q0.x); return { x: p.x - Math.sin(a) * off * k, y: p.y + Math.cos(a) * off * k, a }; };
    const fits = (poly, x, y, R) => !offCity(x, y) && !hits(poly, 6) && roads.every((r) => !lineNear(poly, r.line, r.hw + 16)) && !world.tracks.some((r) => lineNear(poly, r.line, r.hw + 16))
      && !roomPolys.some((q) => tooClose(poly, q, 40)) && posts.every(([ex, ey]) => Math.hypot(ex - x, ey - y) > R + 62);
    // (the river's line has grown at both ends since)
    const start = nearLine(river.line, ...river.city[0]).s, end = nearLine(river.line, ...river.city[1]).s;
    // a house, a gap a tank fits through, a house; the gaps of one bank face the houses of the other
    for (const k of [1, -1]) {
      for (let s = start + (k > 0 ? 40 : 160); s < end - 260;) {
        let built = 0;
        for (const len of [190, 160, 130, 100, 76]) {
          for (const deep of [96, 80, 62]) {
            const m = beside(s + len / 2, k, river.hw + 14 + deep / 2), poly = rectPoly(m.x, m.y, len, deep, m.a); if (!fits(poly, m.x, m.y, Math.hypot(len, deep) / 2)) { continue; }
            const z = zone(m.x, m.y), clear = rectPoly(m.x, m.y, len + 30, deep + 30, m.a);
            for (let i = art.length - 1; i >= 0; i--) { const q = art[i]; if (['tree', 'pine', 'crater', 'rubble'].includes(q.kind) && insideConvex(clear, q.x, q.y)) { art.splice(i, 1); } }
            house(m.x, m.y, len, deep, m.a, z === 'east' ? (rng() < 0.6 ? 'roof' : 'shell') : 'shell', tone(z)); built = len; break;
          }
          if (built) { break; }
        }
        s += built ? built + FORD : 30;
      }
    }
  };

  /* ------------------------------------------------------------ paint on the ground */
  for (const r of roads) {
    if (r.room) {
      for (let s = 40; s < r.line.total; s += 118) {
        const p = pointAt(r.line, s);
        if (r.from && p.x < r.from * T) { continue; }
        if (world.roomAtPx(p.x, p.y) || Math.abs(p.x - world.riverX(p.y)) < river.hw + 130) { continue; }
        spot('chevron', 5, p.x, p.y, 16, { a: p.a, c: r.room.accent });
      }
    }
  }
  for (const c of crossings) {
    spot('border', 7, c.mid.x, c.mid.y, c.road.hw + 6, { a: c.mid.a });
    spot('paint', 5, c.mid.x + river.hw + 74, c.mid.y - 10, 60, { text: 'РОССИЯ', c: '#c8102e' });
  }
  for (const g of gates) {
    // the safe line, where each road to the front meets it
    const at = g.road.line.reduce((m, p) => (Math.abs(p.y - world.safeY) < Math.abs(m.y - world.safeY) ? p : m));
    spot('frontline', 7, at.x, world.safeY, g.road.hw, {});
    spot('paint', 5, at.x, world.safeY - 26, 60, { text: 'FRONT', c: '#b5401f' });
    spot('paint', 5, at.x, world.safeY + 24, 70, { text: 'REAR · SAFE', c: '#262a1d' });
  }
  for (const q of rects) {
    put('banner', 5, [[q.x, q.y], [q.x + q.w, q.y + 60]], { x: q.x + q.w / 2, y: q.y + (q.r.look === 'station' ? q.h - 48 : 40), text: q.r.name.toUpperCase() });
  }
}
