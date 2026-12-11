import { MAP, ROOMS, SPAWN, ROADS, FIELD, COVER, FRONT_LINE } from '../content/site.js';
import { makeRng } from '../core/rng.js';

export const TILE = 40;
export const WALL = 0;
export const FLOOR = 1;

export const STYLE = { stone: 0, wood: 1, grass: 2, dirt: 3, tile: 4, sand: 5 };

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

  const world = {
    W, H, grid, style, roomAt, rooms, hub, rng, roads,
    frontY: FRONT_LINE * TILE,
    pxW: W * TILE, pxH: H * TILE,
    idx,
    isWall(tx, ty) {
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) { return true; }
      return grid[ty * W + tx] === WALL;
    },
    isWallPx(x, y) { return world.isWall(Math.floor(x / TILE), Math.floor(y / TILE)); },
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
