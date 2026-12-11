import { TILE, FLOOR } from './world.js';

/**
 * Tile navigation for the AI. A tile is drivable when it and its eight
 * neighbours are open ground (so a hull centred on it clears the walls) and
 * it lies north of `maxY` (enemies never cross into the rear). Paths are A*
 * over 8 directions, with a small toll for hugging walls.
 */
export function buildNav(world, maxY) {
  const { W, H, grid } = world;
  const ok = new Uint8Array(W * H);
  const toll = new Float32Array(W * H);
  const open = (x, y) => x >= 0 && y >= 0 && x < W && y < H && grid[y * W + x] === FLOOR;
  for (let y = 1; y < Math.min(H - 1, maxY); y++) {
    for (let x = 1; x < W - 1; x++) {
      let all = true;
      for (let dy = -1; dy <= 1 && all; dy++) { for (let dx = -1; dx <= 1; dx++) { if (!open(x + dx, y + dy)) { all = false; break; } } }
      if (!all) { continue; }
      ok[y * W + x] = 1;
      // one more ring of open ground makes it a cheaper lane
      let tight = 0;
      for (let dy = -2; dy <= 2; dy++) { for (let dx = -2; dx <= 2; dx++) { if (!open(x + dx, y + dy)) { tight++; } } }
      toll[y * W + x] = tight ? 0.35 : 0;
    }
  }
  const passable = (x, y) => x >= 0 && y >= 0 && x < W && y < H && ok[y * W + x] === 1;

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
      for (const [dx, dy, c] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (!passable(nx, ny)) { continue; }
        if (dx && dy && (!passable(x + dx, y) || !passable(x, y + dy))) { continue; }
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
      for (const [dx, dy] of DIRS) {
        const nx = cx + dx, ny = cy + dy;
        if (!passable(nx, ny) || stamp[ny * W + nx] === run) { continue; }
        stamp[ny * W + nx] = run;
        q.push([nx, ny, d + 1]);
      }
    }
    return null;
  }

  return { ok, passable, snap, path, nearest };
}
