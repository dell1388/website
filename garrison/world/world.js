import { MAP, ROOMS, SPAWN, ROADS, RIVER, RAILWAY, FRONT_LINE, CHASE_LINE, SAFE_LINE } from '../content/site.js';
import { makeRng } from '../core/rng.js';
import { smoothLine, bbox, insideConvex, nearLine } from './geom.js';
import { buildCity } from './city.js';

export const TILE = 40;

/**
 * Builds the playable world from content/site.js: smooths the streets, the river
 * and the railway, then lets world/city.js fill the ground between them.
 *
 * Everything solid is a convex outline in px, in `solids`: { poly, water }. Walls and
 * rubble stop hulls, shells and sight; water only stops hulls. They are filed by the
 * tiles they touch, so a lookup only ever tests a handful.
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
    roads: ROADS.map((r) => ({
      ...r, line: smoothLine(px(r.pts)), hw: ((r.w || 2.6) * TILE) / 2,
      room: r.to ? rooms.find((q) => q.id === r.to) : null,
    })),
    river: { line: smoothLine(px(RIVER.pts), 30), hw: (RIVER.w * TILE) / 2 },
    rail: { line: smoothLine(px(RAILWAY.pts), 40), hw: (RAILWAY.w * TILE) / 2 },
    parked: [],                                       // outlines of the tanks standing in the Motor Pool

    /** File a solid outline (convex, clockwise). */
    addSolid(poly, water = false) {
      const s = { poly, water, ...bbox(poly) };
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
    _hit(x, y, water) {
      const list = world.near(Math.floor(x / TILE), Math.floor(y / TILE));
      if (!list) { return false; }
      for (const s of list) {
        if ((water || !s.water) && x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1 && insideConvex(s.poly, x, y)) { return true; }
      }
      return false;
    },
    /** Would a shell (or a line of sight) stop here? */
    isWallPx(x, y) { return x < 0 || y < 0 || x > pxW || y > pxH || world._hit(x, y, false); },
    /** Is this ground a hull can't be on? */
    isBlockedPx(x, y) { return world.offMap(x, y) || world._hit(x, y, true); },
    roomAtPx(x, y) {
      const tx = x / TILE, ty = y / TILE;
      return rooms.find((r) => tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h) || null;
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
    isEast(p) { return p.x > world.riverX(p.y); },
    /** Distance from the edge of the nearest street (negative on it). */
    roadGap(x, y) {
      let d = Infinity;
      for (const r of world.roads) { d = Math.min(d, nearLine(r.line, x, y).d - r.hw); }
      return d;
    },
  };

  world.spawn = { x: (SPAWN.x + 0.5) * TILE, y: (SPAWN.y + 0.5) * TILE, angle: SPAWN.angle };
  buildCity(world);
  return world;
}

/** Where a room's target(s) stand, in tile coords (room centre + offsets). */
export function targetSpots(r) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return (r.targets || [{}]).map((t) => ({ tx: cx + (t.dx || 0), ty: cy + (t.dy || 0) }));
}
