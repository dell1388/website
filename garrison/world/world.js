import { MAP, ROOMS, SPAWN, ROADS, FIELD, COVER, FRONT_LINE } from '../content/site.js';
import * as SITE from '../content/site.js';
import { makeRng } from '../core/rng.js';

/** Read this way so a stale cached site.js without it cannot stop the game. */
const BORDER = SITE.BORDER ?? MAP.width;

export const TILE = 40;
export const WALL = 0;
export const FLOOR = 1;

export const STYLE = { stone: 0, wood: 1, grass: 2, dirt: 3, tile: 4, sand: 5, snow: 6 };

/**
 * Builds the playable grid from content/site.js: rooms are carved as
 * rectangles, then no-man's land, then every road is dug along its polyline
 * (punching doorways where it meets a room), and last the cover blocks are
 * set back to solid.
 */
export function buildWorld() {
  const W = MAP.width, H = MAP.height;
  const grid = new Uint8Array(W * H);          // WALL / FLOOR
  const style = new Uint8Array(W * H);         // STYLE.*
  const roomAt = new Int8Array(W * H).fill(-1);
  const rng = makeRng(20240916);

  const idx = (x, y) => y * W + x;
  const rooms = ROOMS.map((r, i) => ({
    ...r, index: i,
    cx: r.x + (r.w >> 1), cy: r.y + (r.h >> 1),
    discovered: false,
  }));
  const hub = rooms.find((r) => r.hub) || rooms[0];

  const carve = (x, y, s, room) => {
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) { return; }
    grid[idx(x, y)] = FLOOR;
    style[idx(x, y)] = s;
    if (room >= 0) { roomAt[idx(x, y)] = room; }
  };

  for (const r of rooms) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) { carve(x, y, STYLE[r.floor] ?? 0, r.index); }
    }
  }

  if (FIELD) {
    for (let y = FIELD.y; y < FIELD.y + FIELD.h; y++) {
      for (let x = FIELD.x; x < FIELD.x + FIELD.w; x++) { carve(x, y, STYLE[FIELD.floor] ?? 0, -1); }
    }
  }

  /** Dig one straight road segment `w` tiles wide (only bare ground takes the road surface). */
  const dig = (x0, y0, x1, y1, w) => {
    const lo = -((w - 1) >> 1), hi = lo + w - 1;
    const [ax, bx] = x0 < x1 ? [x0, x1] : [x1, x0];
    const [ay, by] = y0 < y1 ? [y0, y1] : [y1, y0];
    for (let y = ay + lo; y <= by + hi; y++) {
      for (let x = ax + lo; x <= bx + hi; x++) {
        if (grid[idx(x, y)] !== FLOOR) { carve(x, y, STYLE.dirt, -1); }
      }
    }
  };

  const roads = (ROADS || []).map((road) => {
    const pts = road.pts;
    for (let i = 1; i < pts.length; i++) { dig(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], road.w || 3); }
    return { ...road, room: road.to ? rooms.find((r) => r.id === road.to) : null };
  });

  for (const [cx, cy, cw, ch] of COVER || []) {
    for (let y = cy; y < cy + ch; y++) {
      for (let x = cx; x < cx + cw; x++) { grid[idx(x, y)] = WALL; roomAt[idx(x, y)] = -1; }
    }
  }

  const shapes = roundCorners(W, H, grid, style, idx);

  const world = {
    W, H, grid, style, roomAt, rooms, hub, rng, roads, shapes,
    frontY: FRONT_LINE * TILE,
    borderX: BORDER * TILE,
    pxW: W * TILE, pxH: H * TILE,
    idx,
    isWall(tx, ty) {
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) { return true; }
      return grid[ty * W + tx] === WALL;
    },
    /** The solid outline of a rounded wall tile (convex, clockwise), or null for a plain square. */
    shape(tx, ty) { return shapes.get(ty * W + tx) || null; },
    isWallPx(x, y) {
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      if (!world.isWall(tx, ty)) { return false; }
      const poly = shapes.get(ty * W + tx);
      return !poly || insideConvex(poly, x, y);
    },
    roomAtPx(x, y) {
      const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) { return null; }
      const i = roomAt[ty * W + tx];
      return i >= 0 ? rooms[i] : null;
    },
    /** Neighbour bitmask: 1=N 2=E 4=S 8=W walls (used by the wall renderer). */
    wallMask(tx, ty) {
      return (world.isWall(tx, ty - 1) ? 1 : 0) | (world.isWall(tx + 1, ty) ? 2 : 0) |
             (world.isWall(tx, ty + 1) ? 4 : 0) | (world.isWall(tx - 1, ty) ? 8 : 0);
    },
  };

  world.spawn = { x: (SPAWN.x + 0.5) * TILE, y: (SPAWN.y + 0.5) * TILE, angle: SPAWN.angle };
  world.decor = buildDecor(world);
  return world;
}

/**
 * Rounds off every outside wall corner so hulls slide round doorways and
 * bends instead of snagging. A wall tile whose two neighbours (and the
 * diagonal between them) are open gets that corner cut to an arc: a full
 * tile radius when it is the tile's only open corner, half a tile when it
 * has two (the ends of thin walls and cover blocks).
 * Returns Map(tile index -> convex polygon [[x, y], ...] in world px).
 */
function roundCorners(W, H, grid, style, idx) {
  const open = (x, y) => x >= 0 && y >= 0 && x < W && y < H && grid[idx(x, y)] === FLOOR;
  const shapes = new Map();
  // corner order is clockwise on screen: NW, NE, SE, SW
  const CORNERS = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (grid[idx(x, y)] !== WALL) { continue; }
      const cut = CORNERS.map(([dx, dy]) => open(x + dx, y) && open(x, y + dy) && open(x + dx, y + dy));
      const n = cut.filter(Boolean).length;
      if (!n) { continue; }
      const r = n === 1 ? TILE : TILE / 2;
      // the cut-away bits show the ground of an open neighbour
      const k0 = cut.indexOf(true), [ndx] = CORNERS[k0];
      style[idx(x, y)] = style[open(x + ndx, y) ? idx(x + ndx, y) : idx(x, y + CORNERS[k0][1])];
      const poly = [];
      CORNERS.forEach(([dx, dy, ox, oy], k) => {
        const qx = (x + ox) * TILE, qy = (y + oy) * TILE;
        if (!cut[k]) { poly.push([qx, qy]); return; }
        const cx = qx - dx * r, cy = qy - dy * r;          // arc centre, inset from the corner
        const a0 = Math.PI + (k * Math.PI) / 2;            // NW arc runs 180°→270°, and so on round
        for (let i = 0; i <= 4; i++) {
          const a = a0 + (i / 4) * (Math.PI / 2);
          poly.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
        }
      });
      shapes.set(idx(x, y), poly);
    }
  }
  return shapes;
}

/** Point in a clockwise (screen) convex polygon. */
export function insideConvex(poly, x, y) {
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0) { return false; }
  }
  return true;
}

/** Where a room's target(s) stand, in tile coords (room centre + offsets). */
export function targetSpots(r) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return (r.targets || [{}]).map((t) => ({ tx: cx + (t.dx || 0), ty: cy + (t.dy || 0) }));
}

/** Painted arrows along roads that lead to a room, and the front line across the gate road. */
function buildDecor(world) {
  const out = [];
  const inAnyRoom = (tx, ty) => world.rooms.some(
    (r) => tx >= r.x - 1 && tx < r.x + r.w + 1 && ty >= r.y - 1 && ty < r.y + r.h + 1);
  for (const road of world.roads) {
    if (road.room) {
      for (let s = 1; s < road.pts.length; s++) {
        const [x0, y0] = road.pts[s - 1], [x1, y1] = road.pts[s];
        const len = Math.abs(x1 - x0) + Math.abs(y1 - y0);
        const dx = Math.sign(x1 - x0), dy = Math.sign(y1 - y0);
        const a = Math.atan2(dy, dx);
        for (let i = 1; i < len; i += 3) {
          const tx = x0 + dx * i, ty = y0 + dy * i;
          if (world.isWall(tx, ty) || inAnyRoom(tx, ty)) { continue; }
          out.push({ kind: 'chevron', x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE, a, c: road.room.accent, v: 0, s: 1 });
        }
      }
    }
    if (road.border) {
      // the Russian border: a red band across the road, its name on the far side
      const [, ry] = road.pts[0];
      out.push({ kind: 'border', x: BORDER * TILE, y: (ry + 0.5) * TILE, w: road.w * TILE });
      out.push({ kind: 'paint', x: (BORDER + 1.4) * TILE, y: (ry - 0.65) * TILE, text: 'РОССИЯ', c: '#c8102e' });
    }
    if (road.gate) {
      // the front line: a red dashed band across the gate road, with a word either side
      const gx = road.pts[0][0];
      out.push({ kind: 'frontline', x: (gx + 0.5) * TILE, y: FRONT_LINE * TILE, w: road.w * TILE });
      out.push({ kind: 'paint', x: (gx + 0.5) * TILE, y: (FRONT_LINE - 0.7) * TILE, text: 'FRONT', c: '#c8532d' });
      out.push({ kind: 'paint', x: (gx + 0.5) * TILE, y: (FRONT_LINE + 0.8) * TILE, text: 'REAR · SAFE', c: '#262a1d' });
    }
  }
  return out;
}
