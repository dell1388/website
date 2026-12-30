import { TILE } from './world.js';

/**
 * Navigation for the AI, on a grid of tile centres. A tile is drivable when a hull's
 * width of ground round its centre is clear, and it lies north of `maxY` (enemies never
 * cross into the rear); two neighbours are joined when a hull can drive straight between
 * them. Paths are A* over 8 directions, with a small toll for squeezing past things.
 * Nothing is worked out until a path first goes near it, so a big map costs nothing to load.
 */
export function buildNav(world, maxY) {
  const { W, H } = world;
  const ok = new Uint8Array(W * H);                     // 0 unknown, 1 yes, 2 no
  const toll = new Float32Array(W * H);
  const ring = (x, y, r, n) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      if (world.isBlockedPx(x + Math.cos(a) * r, y + Math.sin(a) * r)) { return false; }
    }
    return true;
  };
  const top = Math.min(H, maxY);
  const passable = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= top) { return false; }
    const i = y * W + x;
    if (!ok[i]) {
      const px = (x + 0.5) * TILE, py = (y + 0.5) * TILE;
      ok[i] = world.isBlockedPx(px, py) || !ring(px, py, 8, 6) || !ring(px, py, 16, 12) || !ring(px, py, 23, 18) ? 2 : 1;
      toll[i] = ok[i] === 1 && ring(px, py, 32, 20) && ring(px, py, 44, 24) ? 0 : 0.6;
    }
    return ok[i] === 1;
  };

  /** Nearest drivable tile to (tx, ty) within `rad` tiles, or null. */
  function snap(tx, ty, rad = 4) {
    if (passable(tx, ty)) { return [tx, ty]; }
    let best = null, bd = Infinity;
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (!passable(tx + dx, ty + dy)) { continue; }
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = [tx + dx, ty + dy]; }
      }
    }
    return best;
  }

  const g = new Float64Array(W * H), from = new Int32Array(W * H), stamp = new Uint32Array(W * H);
  let run = 0;
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

  // can a hull drive straight from a tile to its neighbour? worked out on first use
  const links = new Uint8Array(W * H * 8);              // 0 unknown, 1 yes, 2 no
  const linked = (x, y, k) => {
    const i = (y * W + x) * 8 + k;
    if (!links[i]) {
      const [dx, dy] = DIRS[k], n = 6, l = Math.hypot(dx, dy);
      let clear = true;
      for (let s = 1; s < n && clear; s++) {
        const px = (x + 0.5 + (dx * s) / n) * TILE, py = (y + 0.5 + (dy * s) / n) * TILE;
        for (const o of [-20, -10, 0, 10, 20]) { if (world.isBlockedPx(px - (dy / l) * o, py + (dx / l) * o)) { clear = false; break; } }
      }
      links[i] = clear ? 1 : 2;
    }
    return links[i] === 1;
  };

  /** Path in world px from (x0, y0) to (x1, y1): a list of tile centres, or null. */
  function path(x0, y0, x1, y1) {
    const s = snap(Math.floor(x0 / TILE), Math.floor(y0 / TILE), 3);
    const e = snap(Math.floor(x1 / TILE), Math.floor(y1 / TILE), 5);
    if (!s || !e) { return null; }
    run++;
    const si = s[1] * W + s[0], ei = e[1] * W + e[0];
    const heap = [];                                   // [f, index]
    const push = (f, i) => {
      heap.push([f, i]);
      let k = heap.length - 1;
      while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) { break; } [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1;
          let m = k;
          if (l < heap.length && heap[l][0] < heap[m][0]) { m = l; }
          if (r < heap.length && heap[r][0] < heap[m][0]) { m = r; }
          if (m === k) { break; }
          [heap[m], heap[k]] = [heap[k], heap[m]]; k = m;
        }
      }
      return top;
    };
    const h = (i) => {
      const dx = Math.abs((i % W) - e[0]), dy = Math.abs(((i / W) | 0) - e[1]);
      return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
    };
    stamp[si] = run; g[si] = 0; from[si] = -1;
    push(h(si), si);
    let found = false, guard = 0;
    while (heap.length && guard++ < 20000) {
      const [f, i] = pop();
      if (i === ei) { found = true; break; }
      if (f - h(i) > g[i] + 1e-6) { continue; }   // stale entry
      const x = i % W, y = (i / W) | 0;
      for (let k = 0; k < 8; k++) {
        const [dx, dy, c] = DIRS[k];
        const nx = x + dx, ny = y + dy;
        if (!passable(nx, ny) || !linked(x, y, k)) { continue; }
        const ni = ny * W + nx, ng = g[i] + c + toll[ni];
        if (stamp[ni] === run && ng >= g[ni]) { continue; }
        stamp[ni] = run; g[ni] = ng; from[ni] = i;
        push(ng + h(ni), ni);
      }
    }
    if (!found) { return null; }
    const out = [];
    for (let i = ei; i !== -1 && i !== si; i = from[i]) { out.push({ x: ((i % W) + 0.5) * TILE, y: (((i / W) | 0) + 0.5) * TILE }); }
    return out.reverse();
  }

  /**
   * Nearest drivable tile (breadth-first from x, y, up to `depth` steps) that
   * passes `test(px, py)`; returns its centre in px, or null.
   */
  function nearest(x, y, depth, test) {
    const s = snap(Math.floor(x / TILE), Math.floor(y / TILE), 3);
    if (!s) { return null; }
    run++;
    const q = [[s[0], s[1], 0]];
    stamp[s[1] * W + s[0]] = run;
    for (let k = 0; k < q.length; k++) {
      const [cx, cy, d] = q[k];
      const px = (cx + 0.5) * TILE, py = (cy + 0.5) * TILE;
      if (d > 0 && test(px, py)) { return { x: px, y: py }; }
      if (d >= depth) { continue; }
      for (let k2 = 0; k2 < 8; k2++) {
        const nx = cx + DIRS[k2][0], ny = cy + DIRS[k2][1];
        if (!passable(nx, ny) || stamp[ny * W + nx] === run || !linked(cx, cy, k2)) { continue; }
        stamp[ny * W + nx] = run;
        q.push([nx, ny, d + 1]);
      }
    }
    return null;
  }

  /** Something was put down or taken away at (x, y) px: look again at the ground `r` tiles round it. */
  function forget(x, y, r) {
    const cx = Math.floor(x / TILE), cy = Math.floor(y / TILE);
    for (let ty = Math.max(0, cy - r); ty <= Math.min(H - 1, cy + r); ty++) { for (let tx = Math.max(0, cx - r); tx <= Math.min(W - 1, cx + r); tx++) { const i = ty * W + tx; ok[i] = 0; links.fill(0, i * 8, i * 8 + 8); } }
  }

  return { passable, snap, path, nearest, forget };
}
