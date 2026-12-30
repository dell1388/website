/**
 * Triangles sorted into boxes within boxes, so that a line finds the first one it meets quickly.
 * Built from the corners of a mesh as it is drawn: what you see is what stops a shell.
 */
const LEAF = 6;

export class Tris {
  /** `pos`: nine numbers to a triangle. `runs`: [[end, kind]...], what each run of them belongs to. */
  constructor(pos, runs) {
    const n = pos.length / 9, p = this.pos = new Float32Array(pos), ids = new Uint32Array(n), mid = new Float32Array(n * 3);
    this.runs = runs; this.n = n;
    for (let i = 0; i < n; i++) { ids[i] = i; for (let k = 0; k < 3; k++) { mid[i * 3 + k] = (p[i * 9 + k] + p[i * 9 + 3 + k] + p[i * 9 + 6 + k]) / 3; } }
    const box = [], node = [];                                              // node: [first child or first triangle, how many triangles (0: it has children)]
    const build = (a, b) => {
      const me = node.length / 2, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], ml = [Infinity, Infinity, Infinity], mh = [-Infinity, -Infinity, -Infinity];
      for (let i = a; i < b; i++) { const t = ids[i]; for (let k = 0; k < 3; k++) { for (let c = 0; c < 9; c += 3) { const v = p[t * 9 + c + k]; if (v < lo[k]) { lo[k] = v; } if (v > hi[k]) { hi[k] = v; } } const v = mid[t * 3 + k]; if (v < ml[k]) { ml[k] = v; } if (v > mh[k]) { mh[k] = v; } } }
      box.push(...lo, ...hi); node.push(a, b - a);
      const k = mh[0] - ml[0] > mh[1] - ml[1] ? (mh[0] - ml[0] > mh[2] - ml[2] ? 0 : 2) : mh[1] - ml[1] > mh[2] - ml[2] ? 1 : 2;
      if (b - a <= LEAF || mh[k] - ml[k] < 1e-4) { return me; }
      const at = (ml[k] + mh[k]) / 2; let i = a, j = b - 1;
      while (i <= j) { if (mid[ids[i] * 3 + k] < at) { i++; } else { const q = ids[i]; ids[i] = ids[j]; ids[j--] = q; } }
      if (i === a || i === b) { i = (a + b) >> 1; }
      build(a, i); const right = build(i, b);
      node[me * 2] = right; node[me * 2 + 1] = 0;                                     // the left one comes right after it
      return me;
    };
    if (n) { build(0, n); }
    this.ids = ids; this.box = new Float32Array(box); this.node = new Uint32Array(node); this.stack = new Uint32Array(64);
  }

  /** The first triangle met from `o` along unit `d` within `max`, from either side: { t, n (towards you), kind } or null. */
  hit(o, d, max) {
    if (!this.n) { return null; }
    const { pos: p, box: b, node, ids, stack } = this, ox = o.x, oy = o.y, oz = o.z, dx = d.x, dy = d.y, dz = d.z;
    const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    let best = max, id = -1, top = 0; stack[top++] = 0;
    const enters = (i) => {
      const k = i * 6, x0 = (b[k] - ox) * ix, x1 = (b[k + 3] - ox) * ix, y0 = (b[k + 1] - oy) * iy, y1 = (b[k + 4] - oy) * iy, z0 = (b[k + 2] - oz) * iz, z1 = (b[k + 5] - oz) * iz;
      const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), far = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best);
      return near <= far + 1e-4 ? near : Infinity;
    };
    if (enters(0) === Infinity) { return null; }
    while (top) {
      const i = stack[--top], count = node[i * 2 + 1];
      if (!count) {
        const l = i + 1, r = node[i * 2], a = enters(l), c = enters(r);
        if (a < c) { if (c < best) { stack[top++] = r; } stack[top++] = l; } else { if (a < best) { stack[top++] = l; } if (c < Infinity) { stack[top++] = r; } }
        continue;
      }
      for (let q = node[i * 2], e = q + count; q < e; q++) {
        const t = ids[q] * 9, ax = p[t], ay = p[t + 1], az = p[t + 2], ux = p[t + 3] - ax, uy = p[t + 4] - ay, uz = p[t + 5] - az, vx = p[t + 6] - ax, vy = p[t + 7] - ay, vz = p[t + 8] - az;
        const hx = dy * vz - dz * vy, hy = dz * vx - dx * vz, hz = dx * vy - dy * vx, det = ux * hx + uy * hy + uz * hz;
        if (det > -1e-9 && det < 1e-9) { continue; }
        const f = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = f * (sx * hx + sy * hy + sz * hz);
        if (u < -1e-5 || u > 1.00001) { continue; }
        const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = f * (dx * qx + dy * qy + dz * qz);
        if (v < -1e-5 || u + v > 1.00001) { continue; }
        const l = f * (vx * qx + vy * qy + vz * qz);
        if (l >= 0 && l < best) { best = l; id = ids[q]; }
      }
    }
    if (id < 0) { return null; }
    const t = id * 9, ux = p[t + 3] - p[t], uy = p[t + 4] - p[t + 1], uz = p[t + 5] - p[t + 2], vx = p[t + 6] - p[t], vy = p[t + 7] - p[t + 1], vz = p[t + 8] - p[t + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = (Math.hypot(nx, ny, nz) || 1) * (nx * dx + ny * dy + nz * dz > 0 ? -1 : 1);
    return { t: best, n: [nx / l, ny / l, nz / l], kind: this.runs.find(([end]) => id < end)[1] };
  }
}
