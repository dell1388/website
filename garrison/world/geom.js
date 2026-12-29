/** Plane geometry for the city: polylines, convex outlines, overlap tests. Pixels throughout. */
import { TAU, clamp } from '../core/rng.js';

/** Catmull-Rom curve through `pts`, cut into pieces about `step` px long: [{x, y, a, s}] (a: heading, s: distance). */
export function smoothLine(pts, step = 40) {
  const out = [];
  const P = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    const n = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t
        + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3);
      out.push({ x: f(0), y: f(1) });
    }
  }
  const last = pts[pts.length - 1];
  out.push({ x: last[0], y: last[1] });
  return measure(out);
}

/** Give a line's points their heading (a) and distance along it (s). */
function measure(out) {
  let s = 0;
  out.forEach((p, i) => {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
    p.a = Math.atan2(b.y - a.y, b.x - a.x);
    if (i) { s += Math.hypot(p.x - out[i - 1].x, p.y - out[i - 1].y); }
    p.s = s;
  });
  out.total = s;
  out.box = bbox(out.map((p) => [p.x, p.y]));
  return out;
}

/** Smoothed lines laid end to end as one. */
export function joinLines(...lines) {
  const out = [];
  for (const l of lines) { for (const p of l) { const q = out[out.length - 1]; if (!q || Math.hypot(q.x - p.x, q.y - p.y) > 1) { out.push({ x: p.x, y: p.y }); } } }
  return measure(out);
}

/** Point at distance `s` along a smoothed line. */
export function pointAt(line, s) {
  let i = 1;
  while (i < line.length - 1 && line[i].s < s) { i++; }
  const a = line[i - 1], b = line[i], k = clamp((s - a.s) / ((b.s - a.s) || 1), 0, 1);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, a: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** At least how far a point is from a line: cheap, and often all you need to know. */
export function lineBeyond(line, x, y) {
  const b = line.box, dx = Math.max(b.x0 - x, 0, x - b.x1), dy = Math.max(b.y0 - y, 0, y - b.y1);
  return Math.hypot(dx, dy);
}

/** Nearest point on a line: { d, s, a }. */
export function nearLine(line, x, y) {
  let d2 = Infinity, at = 1, k = 0;
  for (let i = 1; i < line.length; i++) {
    // eight points on it can be no nearer than the first of them less the way there
    if (i % 8 === 1 && i + 7 < line.length) {
      const p = line[i - 1], reach = line[i + 7].s - p.s, ex = x - p.x, ey = y - p.y, e = Math.sqrt(ex * ex + ey * ey) - reach;
      if (e > 0 && e * e > d2) { i += 7; continue; }
    }
    const a = line[i - 1], b = line[i];
    const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1;
    let t = ((x - a.x) * vx + (y - a.y) * vy) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = x - a.x - vx * t, ey = y - a.y - vy * t, e2 = ex * ex + ey * ey;
    if (e2 < d2) { d2 = e2; at = i; k = t; }
  }
  const a = line[at - 1], b = line[at];
  return { d: Math.sqrt(d2), s: a.s + (b.s - a.s) * k, a: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** Rectangle turned by `a`, clockwise on screen. */
export function rectPoly(cx, cy, w, h, a = 0) {
  const c = Math.cos(a), s = Math.sin(a);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    .map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
}

export function discPoly(cx, cy, r, n = 10) {
  return Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * TAU) * r, cy + Math.sin((i / n) * TAU) * r]);
}

export function bbox(poly) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
}

/** Point in a clockwise (screen) convex polygon. */
export function insideConvex(poly, x, y) {
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0) { return false; }
  }
  return true;
}

/** Are two convex polygons closer than `gap`? (separating axes) */
export function tooClose(p, q, gap = 0) {
  for (const [a, b] of [[p, q], [q, p]]) {
    for (let i = 0; i < a.length; i++) {
      const [x0, y0] = a[i], [x1, y1] = a[(i + 1) % a.length];
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const nx = (y1 - y0) / l, ny = -(x1 - x0) / l;          // outward for clockwise outlines
      let min = Infinity;
      for (const [x, y] of b) { min = Math.min(min, (x - x0) * nx + (y - y0) * ny); }
      if (min >= gap) { return false; }
    }
  }
  return true;
}

/** Does a smoothed line come within `d` of a convex polygon (or cross it)? */
export function lineNear(poly, line, d) {
  const b = bbox(poly), l = line.box;
  if (b.x0 > l.x1 + d || b.x1 < l.x0 - d || b.y0 > l.y1 + d || b.y1 < l.y0 - d) { return false; }
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(len / 24));
    for (let k = 0; k < n;) {
      const e = nearLine(line, x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n).d;
      if (e <= d) { return true; }
      k += Math.max(1, Math.floor(((e - d) * n) / len));                // the line can't be nearer than that until then
    }
  }
  return line.some((p) => p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1 && insideConvex(poly, p.x, p.y));
}

/** Convex hull, clockwise on screen. */
export function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) { out.pop(); }
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}
