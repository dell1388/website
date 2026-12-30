/**
 * THE COUNTRY
 * ===========
 * Fills the ground round the city (content/site.js COUNTRY): fields and low walls to the
 * north, and over the river the steppe and the forest. It works like world/city.js, solid
 * outlines on one side and `world.art` on the other, with its own seed.
 *
 * It is open on purpose. Tall things (boulders, cabins) are few and far apart, so a tank
 * destroyer at the edge sees most of it, and half cover (walls, logs, banks of earth: shells
 * come over it, hulls don't) is never far away. Trees are only drawn; everything goes through.
 * At the end some half cover goes into the city streets too.
 */
import { CITY, CLEARINGS, DUG, LAIR } from '../content/site.js';
import { makeRng, TAU } from '../core/rng.js';
import { rectPoly, discPoly, bbox, tooClose, nearLine, lineBeyond, pointAt, lineNear, hull } from './geom.js';

const T = 40;
const at = (x, y) => [(x + CITY.x) * T, (y + CITY.y) * T];          // city tiles, as in content/site.js

export function buildWilds(world) {
  const rng = makeRng(2718), { art, river, rail, city } = world;
  const ways = [...world.roads, ...world.tracks];
  const crews = [...CLEARINGS.town, ...CLEARINGS.posts, ...CLEARINGS.other].map(([x, y]) => [(x + 0.5) * T, (y + 0.5) * T]);

  const put = (kind, z, poly, more = {}, pad = 14) => {
    const b = bbox(poly);
    art.push({ kind, z, poly, seed: rng(), ...more, box: { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad } });
  };
  const spot = (kind, z, x, y, r, more = {}) => put(kind, z, [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]], { x, y, r, ...more });
  const zone = (x, y) => (world.countryAt(x, y) || { id: 'city' }).id;
  const onLine = (r, x, y, d) => lineBeyond(r.line, x, y) < r.hw + d && nearLine(r.line, x, y).d < r.hw + d;
  const onRoad = (x, y, d) => ways.some((r) => onLine(r, x, y, d));

  const den = { x: LAIR.x * T, y: LAIR.y * T, r: LAIR.r * T };
  const inLair = (x, y, d = 0) => Math.hypot(x - den.x, y - den.y) < den.r + d;

  /** Room for something here? `gap` px to anything solid, `road` to the edge of a road. */
  const fits = (poly, { gap = 50, road = 12, crew = 80 } = {}) => {
    const b = bbox(poly), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, R = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) / 2;
    if (b.x0 < 24 || b.y0 < 24 || b.x1 > world.pxW - 24 || b.y1 > world.pxH - 24) { return false; }
    if (crews.some(([x, y]) => Math.hypot(cx - x, cy - y) < R + crew)) { return false; }
    for (let ty = Math.floor((b.y0 - gap) / T); ty <= (b.y1 + gap) / T; ty++) {
      for (let tx = Math.floor((b.x0 - gap) / T); tx <= (b.x1 + gap) / T; tx++) {
        const near = world.near(tx, ty);
        if (near && near.some((s) => tooClose(poly, s.poly, gap))) { return false; }
      }
    }
    if (inLair(cx, cy, R + 20)) { return false; }
    if (onLine(river, cx, cy, R + 30) || onLine(rail, cx, cy, R + 24)) { return false; }
    if (ways.some((r) => onLine(r, cx, cy, R + road) && lineNear(poly, r.line, r.hw + road))) { return false; }
    if (world.rooms.some((r) => b.x1 > r.x * T - 40 && b.x0 < (r.x + r.w) * T + 40 && b.y1 > r.y * T - 40 && b.y0 < (r.y + r.h) * T + 40)) { return false; }
    return true;
  };

  /* ------------------------------------------------------------ river, bridges */
  for (const a of art) { if (a.kind === 'river') { a.line = river.line; a.box = { x0: -1e5, y0: -1e5, x1: 1e5, y1: 1e5 }; } }
  const cross = world.tracks.filter((r) => r.border).map((r) => {
    let best = { d: Infinity };
    for (const p of r.line) { const n = nearLine(river.line, p.x, p.y); if (n.d < best.d) { best = n; } }
    return { road: r, s0: best.s - r.hw - 10, s1: best.s + r.hw + 10, mid: pointAt(river.line, best.s) };
  }).sort((a, b) => a.s0 - b.s0);
  const quad = (s0, s1, hw) => {
    const f = (s, k) => { const p = pointAt(river.line, s), q = pointAt(river.line, Math.max(0, s - 24)), n = pointAt(river.line, Math.min(river.line.total, s + 24)), a = Math.atan2(n.y - q.y, n.x - q.x); return [p.x - Math.sin(a) * hw * k, p.y + Math.cos(a) * hw * k]; };
    return [f(s0, -1), f(s1, -1), f(s1, 1), f(s0, 1)];
  };
  // the river inside the city is there already (world/city.js): add its two ends
  const old = { from: nearLine(river.line, ...at(80, -3)).s, to: nearLine(river.line, ...at(123, 47)).s };
  for (const [a, b] of [[0, old.from], [old.to, river.line.total]]) {
    const cuts = [a, ...river.line.map((p) => p.s).filter((s) => s > a + 3 && s < b - 3), b], gaps = cross.filter((c) => c.s0 > a && c.s1 < b);
    for (const c of gaps) { cuts.push(c.s0, c.s1); }
    cuts.sort((p, q) => p - q);
    for (let i = 1; i < cuts.length; i++) {
      const m = (cuts[i - 1] + cuts[i]) / 2;
      if (cuts[i] - cuts[i - 1] < 0.5 || gaps.some((c) => m > c.s0 && m < c.s1)) { continue; }
      world.addSolid(quad(cuts[i - 1], cuts[i], river.hw), 'water');
    }
  }
  for (const c of cross) {
    put('bridge', 6, quad(c.s0, c.s1, river.hw + 26), { hw: river.hw + 26 });
    spot('border', 7, c.mid.x, c.mid.y, c.road.hw + 6, { a: c.mid.a });
    world.crossings.push(c);
  }

  // the safe line, where a track comes down across it
  for (const r of world.tracks) {
    for (let i = 1; i < r.line.length; i++) {
      const p = r.line[i - 1], q = r.line[i];
      if ((p.y - world.safeY) * (q.y - world.safeY) >= 0) { continue; }
      spot('frontline', 7, p.x, world.safeY, r.hw + 6);
      spot('paint', 5, p.x, world.safeY - 26, 60, { text: 'FRONT', c: '#b5401f' });
      spot('paint', 5, p.x, world.safeY + 24, 70, { text: 'REAR · SAFE', c: '#262a1d' });
    }
  }

  /* ------------------------------------------------------------ things to put out there */
  const solid = (kind, poly, low, more) => { world.addSolid(poly, low ? 'low' : ''); put(kind, low ? 8 : 9, poly, more); };
  const boulder = (x, y, r) => {
    const pts = hull(Array.from({ length: 9 }, (_, i) => { const q = (i / 9) * TAU, k = r * rng.range(0.78, 1.08); return [x + Math.cos(q) * k, y + Math.sin(q) * k * 0.86]; }));
    if (!fits(pts, { gap: 60 })) { return false; }
    solid('rock', pts, false, { x, y, r });
    return true;
  };
  /** Half cover: a straight piece `L` long. */
  const LOWS = { lowwall: 12, logs: 20, bank: 20, trunk: 11, bags: 16 };
  const low = (kind, x, y, L, a, o) => {
    const h = LOWS[kind], p = rectPoly(x, y, L, h, a);
    if (o !== false && !fits(p, o)) { return false; }
    solid(kind, p, true, { x, y, w: L, h, a, tone: zone(x, y) === 'fields' ? 3 : 4 });
    return true;
  };
  const cabin = (x, y, w, h, a, tone = 5, state = 'roof', gap = 40) => {
    const p = rectPoly(x, y, w, h, a);
    if (!fits(p, { gap, road: 16 })) { return; }
    world.addSolid(p); put('house', 8, p, { x, y, w, h, a, state, tone }, 30);
  };
  const label = (x, y, text) => put('label', 12, [[x - 80, y], [x + 80, y]], { x, y, text }, 80);

  // every crew that waits out here has thrown up a bank of earth in front of its post
  const dig = ([tx, ty, a]) => low('bank', (tx + 0.5) * T + Math.cos(a) * 62, (ty + 0.5) * T + Math.sin(a) * 62, 74, a + Math.PI / 2, false);
  CLEARINGS.posts.forEach(dig);

  // the boss's lair: a trampled clearing ringed with earthworks, open at three sides, wrecks of
  // the last ones to call round it, and a net to stand under
  spot('den', 3, den.x, den.y, den.r);
  for (let i = 0; i < 12; i++) {
    const q = Math.PI + (i / 12) * TAU, R = den.r - 34;
    if (i % 4) { low('bank', den.x + Math.cos(q) * R, den.y + Math.sin(q) * R, 96, q + Math.PI / 2, false); }
  }
  for (const [q, d, a] of [[0.3, 84, 2.9], [2.0, 86, 2.3], [-0.45, 64, 1.4], [0.9, 92, -0.5]]) {
    const x = den.x + Math.cos(q) * (den.r + d), y = den.y + Math.sin(q) * (den.r + d);
    solid('wreck', rectPoly(x, y, 54, 28, a), false, { x, y, a });
  }
  for (const [q, d] of [[-1.2, 0.5], [1.5, 0.36], [0.3, 0.66], [2.6, 0.55]]) { spot('crater', 4, den.x + Math.cos(q) * den.r * d, den.y + Math.sin(q) * den.r * d, rng.range(12, 22)); }
  spot('net', 5, den.x, den.y, 74);
  label(den.x, den.y + den.r - 70, LAIR.name.toUpperCase());

  // the farm, the hamlets, the lumber camp
  const farm = (cx, cy, tone) => {
    const [x, y] = at(cx, cy);
    cabin(x - 150, y - 70, 190, 104, 0.04, tone); cabin(x + 120, y - 90, 120, 84, -0.05, 2); cabin(x + 190, y + 60, 74, 110, 0.03, tone, 'shell');
    for (const [dx, dy, L, a] of [[-160, 40, 130, 0.02], [-250, -20, 110, 1.57], [-20, -150, 140, 0], [70, 130, 100, 0.03], [-70, 130, 100, 0]]) { low('lowwall', x + dx, y + dy, L, a, { gap: 20, crew: 60 }); }
  };
  farm(41, -29.6, 0); farm(151, 70, 0);
  for (const [cx, cy, n] of [[118, -30, 7], [157, -31, 5], [96, -7.4, 4]]) {
    for (let i = 0; i < n * 5; i++) { const [x, y] = at(cx + rng.range(-7, 7), cy + rng.range(-5, 5)); cabin(x, y, rng.range(74, 116), rng.range(60, 84), rng.pick([0, Math.PI / 2]) + rng.range(-0.1, 0.1), 5, 'roof', 56); if (i > n * 4) { break; } }
  }
  { const [x, y] = at(152, 9.6); cabin(x + 24, y - 20, 150, 78, 0.05, 5); for (const [dx, dy, a] of [[-40, 74, 0.1], [70, 100, 0.06], [-10, -110, 0.2]]) { low('logs', x + dx, y + dy, 92, a, { gap: 30 }); } label(x + 24, y + 46, 'LUMBER CAMP'); }
  { const [x, y] = at(12, -21); const p = discPoly(x, y, 34, 12); world.addSolid(p); spot('mill', 10, x, y, 64); label(x, y + 82, 'THE WINDMILL'); }
  { const [x, y] = at(148.6, 24.6 - 5.4); const p = rectPoly(x, y, 44, 44, 0.1); if (fits(p, {})) { world.addSolid(p); put('lookout', 10, p, { x, y, a: 0.1 }, 20); label(x, y + 46, 'FIRE TOWER'); } }

  /* ------------------------------------------------------------ the fields: strips of plough behind low walls */
  for (let fy = -40; fy < -12; fy += 11.5) {
    for (let fx = 1; fx < 78; fx += 15.4) {
      const [x, y] = at(fx + 7.2 + rng.range(-0.8, 0.8), fy + 5 + rng.range(-0.6, 0.6)), w = rng.range(430, 540), h = rng.range(270, 370), a = rng.range(-0.05, 0.05);
      if (world.isEast({ x: x + 260, y })) { continue; }
      put('field', 2, rectPoly(x, y, w, h, a), { x, y, w, h, a, type: rng.int(0, 2) });
      for (const [ox, oy, len, turn] of [[0, -h / 2, w, 0], [0, h / 2, w, 0], [-w / 2, 0, h, Math.PI / 2], [w / 2, 0, h, Math.PI / 2]]) {
        for (let s = -len / 2 + 50; s < len / 2 - 40; s += rng.range(170, 260)) {
          if (rng() < 0.18) { continue; }
          const lx = ox + (turn ? 0 : s), ly = oy + (turn ? s : 0), L = rng.range(70, 130);
          low(rng() < 0.85 ? 'lowwall' : 'logs', x + lx * Math.cos(a) - ly * Math.sin(a), y + lx * Math.sin(a) + ly * Math.cos(a), L, a + turn, { gap: 52 });
        }
      }
    }
  }

  /* ------------------------------------------------------------ cover everywhere else */
  const MIX = {                                           // [tries, px between pieces, share that is tall]
    fields: [500, 120, 0.3], steppe: [1700, 150, 0.34], forest: [2600, 104, 0.24], meadows: [300, 170, 0.3],
  };
  for (const c of ['fields', 'steppe', 'forest', 'meadows']) {
    const [tries, gap, tall] = MIX[c], { box: [bx, by, bw, bh] } = world.country.find((q) => q.id === c);
    for (let i = 0; i < tries; i++) {
      const x = (bx + rng() * bw) * T, y = (by + rng() * bh) * T, roll = rng(), kind = rng.pick(c === 'forest' ? ['trunk', 'trunk', 'logs', 'bank'] : c === 'steppe' ? ['bank', 'lowwall', 'trunk'] : ['lowwall', 'logs']);
      const L = rng.range(64, 112), a = rng() * Math.PI, r = rng.range(17, 36);
      if (zone(x, y) !== c) { continue; }
      const m = roll < tall ? r : L / 2, p = rectPoly(x, y, m * 2, roll < tall ? m * 2 : 20, a);
      if (!fits(p, { gap, road: 16 })) { continue; }
      if (roll < tall) { boulder(x, y, r); } else { low(kind, x, y, L, a, false); }
    }
  }

  /* ------------------------------------------------------------ and in the city: walls and sandbags at the kerb */
  let left = 46;
  for (let i = 0; i < 1500 && left; i++) {
    const x = city.x0 + rng() * (city.x1 - city.x0), y = city.y0 + rng() * (world.safeY - 60 - city.y0), L = rng.range(46, 84), a = rng.pick([0, Math.PI / 2]) + rng.range(-0.3, 0.3), kind = rng() < 0.6 ? 'bags' : 'lowwall';
    if (low(kind, x, y, L, a, { gap: 34, road: 4, crew: 90 })) { left--; }
  }
  // barricades: half the street, so there is always a way past
  for (const r of world.roads) {
    if (r.hw < 52) { continue; }
    for (let s = 330; s < r.line.total - 200; s += rng.range(430, 700)) {
      const p = pointAt(r.line, s), k = rng() < 0.5 ? -1 : 1, off = r.hw - 14, x = p.x - Math.sin(p.a) * off * k, y = p.y + Math.cos(p.a) * off * k;
      if (y > world.chaseY || world.roomAtPx(x, y) || nearLine(rail.line, x, y).d < 110 || nearLine(river.line, x, y).d < river.hw + 130) { continue; }
      if (ways.some((o) => o !== r && nearLine(o.line, x, y).d < o.hw + 90) || crews.some(([cx, cy]) => Math.hypot(cx - x, cy - y) < 130)) { continue; }
      const poly = rectPoly(x, y, 38, 16, p.a + Math.PI / 2);
      if (world.near(Math.floor(x / T), Math.floor(y / T))?.some((q) => tooClose(poly, q.poly, 3))) { continue; }
      low('bags', x, y, 38, p.a + Math.PI / 2, false);
    }
  }

  /* ------------------------------------------------------------ marks on the ground, trees */
  for (let i = 0; i < 420; i++) {
    const x = rng() * world.pxW, y = rng() * world.pxH, z = zone(x, y);
    if (z === 'city' || z === 'meadows' || nearLine(river.line, x, y).d < river.hw + 40) { continue; }
    spot('crater', 4, x, y, rng.range(10, 28));
  }
  for (const [cx, cy, r] of [[166, 12, 120], [132, 12, 84], [164, 73, 150], [66, -36, 70]]) { const [x, y] = at(cx, cy); spot('pond', 3, x, y, r); }
  const TREES = { fields: 0.13, steppe: 0.16, forest: 0.85, meadows: 0.3 };
  for (let i = 0; i < 7600; i++) {
    const x = rng.range(10, world.pxW - 10), y = rng.range(10, world.pxH - 10), z = zone(x, y), roll = rng(), r = rng.range(17, 36) * (z === 'forest' ? 1.2 : 1);
    if (z === 'city') { continue; }
    // the forest is thickest at its edge, and in clumps
    const clump = Math.sin(x * 0.0061 + 2) * Math.sin(y * 0.0073) + 0.5 * Math.sin((x + y) * 0.013);
    const edge = z === 'forest' ? Math.min(x - city.x1, world.pxW - x, y - at(0, -8)[1]) : 999;
    const want = z === 'forest' ? (edge < 150 ? 1 : clump > 0.1 ? TREES.forest : 0.34) : clump > 0.3 ? TREES[z] * 2.4 : TREES[z] * 0.4;
    if (roll > want || inLair(x, y, r * 0.4) || onRoad(x, y, r * 0.6) || onLine(river, x, y, r + 8) || [0, 1, 2, 3, 4, 5, 6].some((k) => world.isBlockedPx(x + (k && Math.cos(k) * r * 0.7), y + (k && Math.sin(k) * r * 0.7)))) { continue; }
    spot(world.isEast({ x, y }) || z === 'meadows' && roll < 0.1 ? 'pine' : 'tree', 11, x, y, r);
  }
  DUG.forEach(dig);                                    // last, so that nothing else moved for them
}
