import { MAP, CITY, COUNTRY, ROOMS, SPAWN, ROADS, TRACKS, RIVER, RAILWAY, LAIR, FRONT_LINE, CHASE_LINE, SAFE_LINE } from '../content/site.js';
import { makeRng } from '../core/rng.js';
import { smoothLine, joinLines, bbox, insideConvex, nearLine, lineBeyond, lineNear, rectPoly, tooClose } from './geom.js';
import { buildCity } from './city.js';
import { buildWilds } from './wilds.js';

export const TILE = 40;

const TALL = (s) => !s.water && !s.low, LOW = (s) => s.low, ANY = () => true;

/**
 * Builds the playable world from content/site.js: smooths the streets, the river
 * and the railway, then lets world/city.js fill the ground between them and world/wilds.js
 * the country round the city.
 *
 * Everything solid is a convex outline in px, in `solids`: { poly, water, low }. Walls and
 * rubble stop hulls, shells and sight; water only stops hulls. So does half cover (`low`:
 * sandbags, low walls, logs), but a shell that comes over it can only hit what stands taller
 * (entities/armor.js). They are filed by the tiles they touch, so a lookup only ever tests a
 * handful.
 */
export function buildWorld() {
  const W = MAP.width, H = MAP.height, pxW = W * TILE, pxH = H * TILE;
  const px = (pts) => pts.map(([x, y]) => [x * TILE, y * TILE]);
  const rooms = ROOMS.map((r, i) => ({ ...r, index: i }));

  const buckets = Array.from({ length: W * H }, () => null);
  const solids = [];
  const EDGE = 16;                                    // px of map border nothing drives over

  const world = {
    W, H, pxW, pxH, rooms, solids,
    hub: rooms.find((r) => r.hub) || rooms[0],
    rng: makeRng(20240916),
    frontY: FRONT_LINE * TILE, chaseY: CHASE_LINE * TILE, safeY: SAFE_LINE * TILE,
    city: { x0: CITY.x * TILE, y0: CITY.y * TILE, x1: (CITY.x + CITY.w) * TILE, y1: (CITY.y + CITY.h) * TILE },
    roads: ROADS.map((r) => ({
      ...r, line: smoothLine(px(r.pts)), hw: ((r.w || 2.6) * TILE) / 2,
      room: r.to ? rooms.find((q) => q.id === r.to) : null,
    })),
    country: COUNTRY,
    tracks: TRACKS.map((r) => ({ ...r, dirt: true, line: smoothLine(px(r.pts)), hw: (r.w * TILE) / 2 })),
    river: { line: smoothLine(px(RIVER.pts), 30), hw: (RIVER.w * TILE) / 2 },
    rail: { line: smoothLine(px(RAILWAY.pts), 40), hw: (RAILWAY.w * TILE) / 2 },
    parked: [],                                       // outlines of the tanks standing in the Motor Pool

    /** File a solid outline (convex, clockwise). `kind`: 'water', 'low', or nothing for a wall. */
    addSolid(poly, kind = '') {
      if (world.keepClear && world.keepClear(poly)) { return null; }
      const s = { poly, water: kind === 'water', low: kind === 'low', ...bbox(poly) };
      solids.push(s);
      for (let ty = Math.max(0, Math.floor(s.y0 / TILE)); ty <= Math.min(H - 1, Math.floor(s.y1 / TILE)); ty++) {
        for (let tx = Math.max(0, Math.floor(s.x0 / TILE)); tx <= Math.min(W - 1, Math.floor(s.x1 / TILE)); tx++) {
          (buckets[ty * W + tx] ||= []).push(s);
        }
      }
      return s;
    },
    /** The solids that may touch a tile, or null. */
    near(tx, ty) { return tx < 0 || ty < 0 || tx >= W || ty >= H ? null : buckets[ty * W + tx]; },
    offMap(x, y) { return x < EDGE || y < EDGE || x > pxW - EDGE || y > pxH - EDGE; },
    _hit(x, y, want) {
      const list = world.near(Math.floor(x / TILE), Math.floor(y / TILE));
      if (!list) { return false; }
      for (const s of list) {
        if (want(s) && x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1 && insideConvex(s.poly, x, y)) { return true; }
      }
      return false;
    },
    /** Would a shell (or a line of sight) stop here? */
    isWallPx(x, y) { return x < 0 || y < 0 || x > pxW || y > pxH || world._hit(x, y, TALL); },
    /** Is there half cover here: something a shell clears and a hull doesn't? */
    isCoverPx(x, y) { return world._hit(x, y, LOW); },
    /** Is this ground a hull can't be on? */
    isBlockedPx(x, y) { return world.offMap(x, y) || world._hit(x, y, ANY); },
    roomAtPx(x, y) {
      const tx = x / TILE, ty = y / TILE;
      return world.rooms.find((r) => tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h) || null;
    },
    /** Middle of the river at a height on the map: west of it is the city, east is Россия. */
    riverX(y) {
      const l = world.river.line;
      if (y <= l[0].y) { return l[0].x; }
      for (let i = 1; i < l.length; i++) {
        if (l[i].y >= y) { const a = l[i - 1], b = l[i]; return a.x + ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || 1); }
      }
      return pxW * 2;
    },
    /** Which part of the country is this (content/site.js COUNTRY)? Null in the city. */
    countryAt(x, y) {
      const c = world.city;
      if (x >= c.x0 && x < c.x1 && y >= c.y0 && y < c.y1) { return null; }
      const tx = x / TILE, ty = y / TILE;
      return COUNTRY.find(({ box: [bx, by, w, h] }) => tx >= bx && tx < bx + w && ty >= by && ty < by + h) || null;
    },
    /** In the boss's lair? */
    inLair(p) { return Math.hypot(p.x - LAIR.x * TILE, p.y - LAIR.y * TILE) < LAIR.r * TILE; },
    lair: LAIR,
    isEast(p) { return p.x > world.riverX(p.y); },
    /** Distance from the edge of the nearest street (negative on it). */
    roadGap(x, y) {
      let d = Infinity;
      for (const r of world.roads) { if (lineBeyond(r.line, x, y) - r.hw < d) { d = Math.min(d, nearLine(r.line, x, y).d - r.hw); } }
      return d;
    },
  };

  world.spawn = { x: (SPAWN.x + 0.5) * TILE, y: (SPAWN.y + 0.5) * TILE, angle: SPAWN.angle };
  // The city is laid out as if the country weren't there, so that no ruin moves when the country
  // changes; a track that starts in it just clears its own way (keepClear).
  // Rooms and streets marked `later` do the same, and city.js builds them once the rest stands.
  const later = (list) => list.filter((o) => o.later), early = (list) => list.filter((o) => !o.later);
  world.later = { rooms: later(rooms), roads: later(world.roads) };
  world.rooms = early(rooms); world.roads = early(world.roads);
  const plots = world.later.rooms.map((r) => rectPoly((r.x + r.w / 2) * TILE, (r.y + r.h / 2) * TILE, r.w * TILE, r.h * TILE));
  const ways = [...world.tracks, ...world.later.roads].map((t) => ({ line: t.line, d: t.hw + 10, b: bbox(t.line.map((p) => [p.x, p.y])) }));
  world.keepClear = (poly) => {
    const b = bbox(poly);
    return plots.some((q) => tooClose(poly, q, 16)) || ways.some((q) => b.x1 > q.b.x0 - q.d && b.x0 < q.b.x1 + q.d && b.y1 > q.b.y0 - q.d && b.y0 < q.b.y1 + q.d && lineNear(poly, q.line, q.d));
  };
  buildCity(world);
  world.river.city = [world.river.line[0], world.river.line[world.river.line.length - 1]].map((p) => [p.x, p.y]);
  world.river.line = joinLines(smoothLine(px(RIVER.north), 30), world.river.line, smoothLine(px(RIVER.south), 30));
  const kept = world.keepClear; world.keepClear = null;
  buildWilds(world);
  world.keepClear = kept; world.banks(); world.keepClear = null;
  world.roads.push(...world.tracks);
  world.art.sort((a, b) => a.z - b.z);
  return world;
}

/** Where a room's target(s) stand, in tile coords (room centre + offsets). */
export function targetSpots(r) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return (r.targets || [{}]).map((t) => ({ tx: cx + (t.dx || 0), ty: cy + (t.dy || 0) }));
}
