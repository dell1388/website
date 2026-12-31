/*
 * THE STEPPE, STOOD UP
 * ====================
 * The ground of the 5v5 (laid out in field.js) as something to drive on, look at and shoot over. It answers to the same calls as
 * the city (block.js), so main.js needn't know which of the two it is in: `raise` makes it, once, the first time somebody
 * wants a fight, and `enter` and `leave` put the one away and the other in its place. The rest of Garrison isn't touched by any of it.
 *
 * Late autumn: dry grass, black ploughland, the first snow in the hollows.
 */
import { layField, RAIL, TRACKS, FIELDS, SIZE, PAST, STEEP, PLACES } from './field.js';
import { pointAt, nearLine, insideConvex, rectPoly, bbox } from './base/world/geom.js';
import { makeRng, TAU } from './base/core/rng.js';
import { STAND, FINE, REACH, masonry, worn, metres, M } from './block.js';
import { Trees, Grass, woods } from './country.js';
import { Mesher, shade, mix } from './mesh.js';
import { Tris } from './solid.js';
import { Group, Mesh, MeshLambertMaterial, MeshBasicMaterial, BufferGeometry, Float32BufferAttribute, CanvasTexture, SRGBColorSpace, Matrix4, Quaternion, Vector3 } from './vendor/three.js';

const CELL = 40, BUMP = 0.75, SNOW = '#e6e5e0', DARK = '#332e27', STRAW = '#b39a5c', PLAIN = '#a39a82';
const HX = SIZE.w / 2, HZ = SIZE.h / 2;
/** m the eye reaches here, on a computer, and where the haze begins: further than in the city, there is more to see. A phone keeps what it has. */
const AIR = { reach: 420, near: 110 };

/* ------------------------------------------------------------------ the ground under it all */

function terrain(hill, art) {
  // craters are holes, filed by 8 m squares
  const S = 8, files = new Map(), key = (x, z) => Math.floor(x / S) * 4096 + Math.floor(z / S), none = [];
  for (const q of art) {
    if (q.kind !== 'crater') { continue; } const c = { x: q.x / M, z: q.y / M, r: q.r / M, d: -Math.min(0.62, (q.r / M) * 0.19) }, R = c.r * 1.45;
    for (let i = Math.floor((c.x - R) / S); i <= Math.floor((c.x + R) / S); i++) { for (let j = Math.floor((c.z - R) / S); j <= Math.floor((c.z + R) / S); j++) { const k = i * 4096 + j; if (!files.has(k)) { files.set(k, []); } files.get(k).push(c); } }
  }
  const g = {
    hill, top: -99, river: () => 0, water: () => 0,
    height: (x, z) => hill(x, z) + g.dent(x, z), land: (x, z) => hill(x, z) + g.dent(x, z), surface: (x, z) => hill(x, z) + g.dent(x, z),
    /** Its bumps and holes alone. */
    dent(x, z) {
      let h = (Math.sin(x * 0.21 + z * 0.13) + Math.sin(z * 0.27 - x * 0.09 + 2)) * 0.05;
      for (const q of files.get(key(x, z)) || none) {
        const dx = x - q.x, dz = z - q.z, k = Math.sqrt(dx * dx + dz * dz) / q.r;
        if (k < 1) { h += q.d * (1 - k * k) + 0.12 * k * k; } else if (k < 1.45) { h += 0.12 * (1 - (k - 1) / 0.45); }
      }
      return h;
    },
    normal(x, z) { const e = 0.3, y = g.height(x, z), gx = (g.height(x + e, z) - y) / e, gz = (g.height(x, z + e) - y) / e, l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; },
    /** How far a line from `o` along unit `d` goes before it meets the ground, up to `max` m; -1 if it doesn't. Squares it passes well over are skipped whole. */
    meet(o, d, max) {
      const flat = Math.hypot(d.x, d.z), closing = (STEEP + 0.08) * flat - d.y, over = (t) => o.y + d.y * t - g.height(o.x + d.x * t, o.z + d.z * t), { big, ox, oz } = hill;
      let t = 0; if (o.y > hill.top + BUMP) { if (d.y >= 0) { return -1; } t = (hill.top + BUMP - o.y) / d.y; }
      const end = d.y > 1e-6 ? Math.min(max, (hill.top + BUMP - o.y) / d.y) : max;
      for (let last = t; t <= end;) {
        const x = o.x + d.x * t, z = o.z + d.z * t, y0 = o.y + d.y * t;
        // out of this square: how far, and does the line stay over the highest in it?
        const u = (x - ox) / big, v = (z - oz) / big, a = u - Math.floor(u), b = v - Math.floor(v), tx = d.x > 1e-9 ? ((1 - a) * big) / d.x : d.x < -1e-9 ? (a * big) / -d.x : 1e9, tz = d.z > 1e-9 ? ((1 - b) * big) / d.z : d.z < -1e-9 ? (b * big) / -d.z : 1e9, out = Math.min(tx, tz, end - t + 0.01);
        if (Math.min(y0, y0 + d.y * out) > hill.peak(x, z) + BUMP) { last = t; t += Math.max(0, out) + 0.02; continue; }
        const y = y0 - g.height(x, z);
        if (y < 0) { let a = last, b = t; for (let i = 0; i < 9; i++) { const k = (a + b) / 2; if (over(k) < 0) { b = k; } else { a = k; } } return b; }
        last = t; t += Math.max(0.6, (y - BUMP) / Math.max(0.01, closing));
      }
      return -1;
    },
  };
  return g;
}

/* ------------------------------------------------------------------ what the city has none of */

/** Put up `make` as if it stood at the origin, facing east, then where `a` says. */
function placed(a, b, make) {
  const t = { m: new Mesher(), f: new Mesher(), t: new Mesher(), rng: b.rng, ground: { height: () => 0 } }; make(t); const c = Math.cos(a.a), s = Math.sin(a.a), x = a.x / M, z = a.y / M;
  for (const k of ['m', 'f', 't']) {
    const { pos, nor, col, grp } = t[k], to = b[k];
    for (let i = 0; i < pos.length; i += 3) { to.pos.push(x + pos[i] * c - pos[i + 2] * s, pos[i + 1], z + pos[i] * s + pos[i + 2] * c); to.nor.push(nor[i] * c - nor[i + 2] * s, nor[i + 1], nor[i] * s + nor[i + 2] * c); }
    for (const v of col) { to.col.push(v); } for (const g of grp) { to.grp.push(g); }
  }
}

const RISE = 0.22;                                                              // m: rails over the ballast
const OWN = {
  wagon(a, b) { placed(a, b, (t) => STAND.wagon({ x: 0, y: 0, w: a.w, h: a.h, type: a.type }, t)); },
  /** A straw rick, as they are built by hand: steep sides, a roof to shed the rain, slumped a little. */
  rick(a, b) {
    placed(a, b, ({ m, f, rng }) => {
      const L = a.w / M / 2, W = a.h / M / 2, n = 7, ring = (k, y, w) => Array.from({ length: n * 2 }, (_, i) => { const u = i < n ? i / (n - 1) : 1 - (i - n) / (n - 1), v = i < n ? -1 : 1, e = u === 0 || u === 1 ? 0.8 : 1; return [(u * 2 - 1) * L * k * (y ? rng.range(0.97, 1.02) : 1), y ? y * rng.range(0.96, 1.05) : -0.2, v * W * w * e * (y ? rng.range(0.94, 1.03) : 1)]; });
      const R = [ring(1, 0, 1), ring(1.0, 1.1, 1.0), ring(0.98, 2.1, 0.92), ring(0.9, 2.9, 0.55), ring(0.82, 3.35, 0.12)];
      m.wood(() => { for (let r = 0; r < R.length - 1; r++) { for (let i = 0; i < n * 2; i++) { const j = (i + 1) % (n * 2), c = shade(r > 1 ? '#a18a55' : STRAW, rng.range(0.86, 1.1)), o = [R[r][i][0] + R[r][j][0], r > 1 ? W * 2 : 0.3, R[r][i][2] + R[r][j][2]], d = r === 3 ? mix(c, SNOW, rng.range(0.2, 0.75)) : c; m.quad(R[r][i], R[r][j], R[r + 1][j], R[r + 1][i], o, shade(c, r ? 1 : 0.8), shade(c, r ? 1 : 0.8), d, d); } } m.fan(R[4], [0, 1, 0], SNOW); });
      for (let i = 0; i < 10; i++) { f.stone(rng.range(-1.1, 1.1) * L, -0.05, (rng() < 0.5 ? -1 : 1) * W * rng.range(1, 1.3), rng.range(0.15, 0.4), STRAW, rng); }
    });
  },
  /** Posts and three rails. */
  fence(a, b) {
    placed(a, b, ({ m, rng }) => {
      const L = a.w / M / 2, n = Math.max(2, Math.round(L)); m.wood(() => {
        for (let i = 0; i <= n; i++) { const x = -L + (2 * L * i) / n; m.box(x - 0.08, x + 0.08, -0.3, rng.range(1.2, 1.4), -0.08, 0.08, '#5b4a35', { tilt: rng.range(-0.05, 0.05) }); }
        for (const y of [0.35, 0.72, 1.08]) { for (let i = 0; i < n; i++) { if (rng() < 0.1) { continue; } const x = -L + (2 * L * i) / n; m.box(x - 0.1, x + (2 * L) / n + 0.1, y + rng.range(-0.04, 0.04), y + 0.13, 0.06, 0.12, shade('#75644b', rng.range(0.85, 1.12))); } }
      });
    });
  },
  /** The village church: whitewashed brick, a drum and an onion dome of weathered shingles. */
  church(a, b) {
    placed(a, b, ({ m }) => {
      const w = a.w / M / 2, h = a.h / M / 2, white = '#d8d2c2', trim = '#bdb5a2', roof = '#59635f', dome = '#4e6a63', H = 6.2;
      m.box(-w, w, -0.5, 0.6, -h, h, trim); m.box(-w + 0.15, w - 0.15, 0.6, H, -h + 0.15, h - 0.15, white); m.box(-w - 0.15, w + 0.15, H, H + 0.35, -h - 0.15, h + 0.15, trim);
      const e = [[-w, -h], [w, -h], [w, h], [-w, h]]; e.forEach((p, i) => { const q = e[(i + 1) % 4], n = [(p[0] + q[0]) / 2, 3, (p[1] + q[1]) / 2]; m.quad([p[0], H + 0.35, p[1]], [q[0], H + 0.35, q[1]], [q[0] * 0.3, H + 2.6, q[1] * 0.3], [p[0] * 0.3, H + 2.6, p[1] * 0.3], n, roof, roof, mix(roof, SNOW, 0.6), mix(roof, SNOW, 0.6)); });
      m.drum(0, 0, 1.7, H + 1.9, H + 5.4, white, 10); m.drum(0, 0, 1.85, H + 5.3, H + 5.6, trim, 10);
      [[1.25, 5.6, 2.0, 6.5], [2.0, 6.5, 1.95, 7.3], [1.95, 7.3, 1.1, 8.5], [1.1, 8.5, 0.35, 9.5], [0.35, 9.5, 0.08, 10.6]].forEach(([r0, y0, r1, y1], i) => m.drum(0, 0, r0, H + y0, H + y1, shade(dome, 1 + i * 0.05), 10, r1));
      m.box(-0.05, 0.05, H + 10.5, H + 12.1, -0.05, 0.05, '#a98d4d'); m.box(-0.05, 0.05, H + 11.45, H + 11.55, -0.45, 0.45, '#a98d4d'); m.box(-0.05, 0.05, H + 11.0, H + 11.1, -0.28, 0.28, '#a98d4d');
      for (const s of [-1, 1]) { for (const z of [-4.2, -1.2, 1.8, 4.6]) { m.box(s * (w - 0.13) - 0.06, s * (w - 0.13) + 0.06, 2.0, 4.3, z - 0.42, z + 0.42, '#39424a'); m.box(s * (w - 0.1) - 0.1, s * (w - 0.1) + 0.1, 4.3, 4.55, z - 0.6, z + 0.6, trim); } }
      for (let i = 0; i < 6; i++) { const q = (i / 6) * TAU + 0.4; m.box(1.62, 1.74, H + 3.0, H + 4.7, -0.22, 0.22, '#39424a', { turn: q }); }
      m.box(-0.8, 0.8, 0, 2.7, h - 0.12, h + 0.05, '#5a4632'); m.box(-1.1, 1.1, 2.7, 3.0, h - 0.15, h + 0.12, trim); m.box(-1.6, 1.6, -0.4, 0.25, h, h + 1.6, trim);
    });
  },
  /** A length of the line: sleepers close by, two rails as far as you can see. */
  rails(a, b) {
    const { at, rng } = a, W = 0.76; for (let i = 1; i < at.length; i++) { const p = at[i - 1], q = at[i]; for (const s of [-W, W]) {
      const P = (o, e, y) => [o.x - Math.sin(o.a) * (s + e), y, o.z + Math.cos(o.a) * (s + e)], c = '#7a6a5c', t = '#a59e93';
      b.t.quad(P(p, -0.05, RISE + 0.13), P(q, -0.05, RISE + 0.13), P(q, 0.05, RISE + 0.13), P(p, 0.05, RISE + 0.13), [0, 1, 0], t); for (const e of [-0.05, 0.05]) { b.t.quad(P(p, e, 0.02), P(q, e, 0.02), P(q, e, RISE + 0.13), P(p, e, RISE + 0.13), [-Math.sin(p.a) * e, 0, Math.cos(p.a) * e], c); }
    } }
    b.f.wood(() => { for (const p of a.ties) { if (b.rng() < 0.05) { continue; } b.f.box(-0.12, 0.12, -0.1, RISE - 0.02, -1.3, 1.3, shade('#54473a', b.rng.range(0.8, 1.15)), { turn: p.a + b.rng.range(-0.03, 0.03), at: [p.x, 0, p.z] }); } });
  },
};
const REACHES = { ...REACH, wagon: 7, rick: 5, fence: 6, church: 8, house: 3, rails: 2 };

/* ------------------------------------------------------------------ how it is painted */

/** The whole ground from above, `k` px to the metre: fields, tracks, soot. What is finer than that the shader adds. */
function paint(art, k) {
  const c = document.createElement('canvas'), W = SIZE.w + PAST * 2, H = SIZE.h + PAST * 2, rng = makeRng(77); c.width = Math.round(W * k); c.height = Math.round(H * k);
  const g = c.getContext('2d', { alpha: false }); g.setTransform(c.width / W, 0, 0, c.height / H, (c.width / W) * (PAST + HX), (c.height / H) * (PAST + HZ));          // metres from the middle from here on
  g.fillStyle = '#9a9073'; g.fillRect(-HX - PAST, -HZ - PAST, W, H);
  // the grass isn't one colour
  for (let i = 0; i < 900; i++) { const x = rng.range(-HX - PAST, HX + PAST), y = rng.range(-HZ - PAST, HZ + PAST), r = rng.range(8, 44), q = g.createRadialGradient(x, y, 0, x, y, r), t = rng.pick(['140,127,94', '168,156,118', '122,119,88', '150,134,102', '178,167,134']); q.addColorStop(0, `rgba(${t},0.5)`); q.addColorStop(1, `rgba(${t},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
  const FIELD = [['#b1a072', '#9b8a5e', 0.9], ['#62564a', '#51463b', 1.0], ['#7f8461', '#6f7554', 0.8]];
  for (const [x, z, w, h, kind, a] of FIELDS) {
    const [base, row, wide] = FIELD[kind]; g.save(); g.translate(x, z); g.rotate(a); g.beginPath();
    for (let i = 0; i < 40; i++) { const q = i / 40, s = q < 0.3 ? [q / 0.3, 0] : q < 0.5 ? [1, (q - 0.3) / 0.2] : q < 0.8 ? [1 - (q - 0.5) / 0.3, 1] : [0, 1 - (q - 0.8) / 0.2]; g.lineTo((s[0] - 0.5) * w + rng.range(-1, 1), (s[1] - 0.5) * h + rng.range(-1, 1)); }
    g.fillStyle = base; g.fill(); g.clip(); g.strokeStyle = row; g.lineWidth = wide; g.beginPath(); for (let v = -h / 2; v < h / 2; v += 2.6) { g.moveTo(-w / 2, v); g.lineTo(w / 2, v); } g.stroke();
    for (let i = 0; i < 26; i++) { const u = rng.range(-w, w) / 2, v = rng.range(-h, h) / 2, r = rng.range(4, 16), q = g.createRadialGradient(u, v, 0, u, v, r); q.addColorStop(0, rng() < 0.5 ? 'rgba(60,50,38,0.16)' : 'rgba(226,214,176,0.16)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(u - r, v - r, r * 2, r * 2); }
    g.restore();
  }
  // the bank of the line: cinders and gravel, its sides grown over
  const trace = (l) => { g.beginPath(); for (const p of l) { g.lineTo(p.x / M, p.y / M); } g.stroke(); }; g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = 'rgba(120,110,84,0.55)'; g.lineWidth = 17; trace(RAIL.line); g.strokeStyle = 'rgba(112,104,92,0.75)'; g.lineWidth = 9; trace(RAIL.line); g.strokeStyle = '#817a6e'; g.lineWidth = 6; trace(RAIL.line);
  for (const t of TRACKS) {
    g.strokeStyle = 'rgba(140,122,92,0.55)'; g.lineWidth = t.hw * 2 + 1.6; trace(t.line); g.strokeStyle = '#93805f'; g.lineWidth = t.hw * 2 - 0.4; trace(t.line);
    g.strokeStyle = 'rgba(92,76,56,0.8)'; g.lineWidth = 0.75; for (const s of [-1.15, 1.15]) { g.beginPath(); for (const p of t.line) { g.lineTo(p.x / M - Math.sin(p.a) * s, p.y / M + Math.cos(p.a) * s); } g.stroke(); }
  }
  const soot = (x, y, r, k) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(48,40,31,${0.75 * k})`); q.addColorStop(0.45, `rgba(76,65,50,${0.5 * k})`); q.addColorStop(1, 'rgba(90,78,60,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (const a of art) {
    const x = a.x / M - HX, z = a.y / M - HZ;
    if (a.kind === 'crater') { soot(x, z, (a.r / M) * 1.9, 1); } else if (a.kind === 'wreck') { soot(x, z, 7, 0.9); } else if (a.kind === 'house' || a.kind === 'church') { soot(x, z, Math.max(a.w, a.h) / M * 0.95, 0.35); } else if (a.kind === 'rick') { const q = g.createRadialGradient(x, z, 2, x, z, 8); q.addColorStop(0, 'rgba(186,167,116,0.9)'); q.addColorStop(1, 'rgba(186,167,116,0)'); g.fillStyle = q; g.fillRect(x - 8, z - 8, 16, 16); }
  }
  return c;
}

function soil(canvas) {
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  return worn(new MeshLambertMaterial({ map }), `
    { vec2 uv = vWp.xz; float w = length(fwidth(uv)), near = clamp(1.0 - w * 5.0, 0.0, 1.0), close = clamp(1.0 - w * 20.0, 0.0, 1.0);
      float big = vn(uv * 0.021 + 3.0), mid = vn(uv * 0.16), up = normalize(vWn).y;
      float k = 0.86 + 0.14 * big + 0.16 * mid + (vn(uv * 1.3) - 0.5) * 0.22 * clamp(1.0 - w * 1.2, 0.0, 1.0) + (vn(vec2(uv.x * 7.0 + uv.y * 2.0, uv.y * 6.0)) - 0.5) * 0.34 * near + (vn(uv * 24.0) - 0.5) * 0.26 * close;
      diffuseColor.rgb *= k;
      float bare = smoothstep(0.965, 0.93, up + (mid - 0.5) * 0.03); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.195, 0.135) * k, bare * 0.45);
      // the first snow: in the hollows, on slopes the sun doesn't reach, and thin everywhere else
      float lie = vn(uv * 0.034 + 11.0) * 0.55 + vn(uv * 0.13) * 0.28 + vn(uv * 0.7) * 0.17, shade = clamp((-vWn.x * 0.3 - vWn.z) * 1.6, -0.25, 0.3), low = clamp((0.4 - vWp.y) * 0.05, -0.03, 0.16);
      float snow = smoothstep(0.60, 0.67, lie + shade * 0.35 + low) * (0.75 + 0.25 * vn(uv * 3.1)); snow *= 1.0 - 0.5 * smoothstep(0.5, 0.7, vn(uv * 2.3 + 5.0)) * near;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.745, 0.74) * (0.93 + 0.1 * vn(uv * 5.0)), snow * 0.86); }`);
}

/** The ground in squares: fine ones near by, plain ones far off, and only those past the edge. */
function land(block, mat) {
  const { ground, group } = block, x0 = -PAST, z0 = -PAST, W = SIZE.w + PAST * 2, H = SIZE.h + PAST * 2, nx = Math.round(W / 56), nz = Math.round(H / 56), w = W / nx, h = H / nz;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const X = x0 + i * w, Z = z0 + j * h, wild = X + w < 0 || Z + h < 0 || X > SIZE.w || Z > SIZE.h, far = X + w < -60 || Z + h < -60 || X > SIZE.w + 60 || Z > SIZE.h + 60;
      const mesh = (step, y) => {
        const u = Math.round(w / step), v = Math.round(h / step), pos = [], nor = [], uv = [], idx = [], e = 0.35, row = u + 3;
        // one more ring than it needs, hung down: no crack shows where a fine square meets a plain one
        for (let q = -1; q <= v + 1; q++) {
          for (let p = -1; p <= u + 1; p++) {
            const a = Math.max(0, Math.min(u, p)) / u, b = Math.max(0, Math.min(v, q)) / v, px = X + w * a, pz = Z + h * b, y0 = y(px, pz), gx = (y(px + e, pz) - y(px - e, pz)) / e / 2, gz = (y(px, pz + e) - y(px, pz - e)) / e / 2, l = Math.hypot(gx, 1, gz);
            pos.push(px, y0 - (p < 0 || q < 0 || p > u || q > v ? 0.8 : 0), pz); nor.push(-gx / l, 1 / l, -gz / l); uv.push((px + PAST) / W, 1 - (pz + PAST) / H);
            if (p <= u && q <= v) { const o = (q + 1) * row + p + 1; idx.push(o, o + row, o + 1, o + 1, o + row, o + row + 1); }
          }
        }
        const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx);
        const o = new Mesh(g, mat); o.receiveShadow = true; o.matrixAutoUpdate = false; group.add(o); return o;
      };
      block.jobs.push({ x: X + w / 2, z: Z + h / 2, run() { block.tiles.push({ x: X + w / 2, z: Z + h / 2, near: wild ? null : mesh(1.2, ground.land), off: mesh(far ? 7 : 2.5, ground.hill) }); } });
    }
  }
}

/** Level ground from there to where the haze closes, and woods on the skyline. */
function beyond(group) {
  const m = new Mesher(), rng = makeRng(8), F = { x0: -PAST, z0: -PAST, x1: SIZE.w + PAST, z1: SIZE.h + PAST }, R = 520, y = -1.12, q = (a, b, c, d) => m.quad([a, y, b], [c, y, b], [c, y, d], [a, y, d], [0, 1, 0], PLAIN);
  q(F.x0 - R, F.z0 - R, F.x1 + R, F.z0 + 2); q(F.x0 - R, F.z1 - 2, F.x1 + R, F.z1 + R); q(F.x0 - R, F.z0, F.x0 + 2, F.z1); q(F.x1 - 2, F.z0, F.x1 + R, F.z1);
  const cx = SIZE.w / 2, cz = SIZE.h / 2, rx = (F.x1 - F.x0) / 2, rz = (F.z1 - F.z0) / 2;
  for (let i = 0; i < 260; i++) { const a = (i / 260) * TAU, c = Math.cos(a), s = Math.sin(a), e = Math.min(rx / Math.abs(c || 1e-6), rz / Math.abs(s || 1e-6)) + rng.range(-20, 70); if (Math.sin(a * 5 + 1) + Math.sin(a * 11) < -0.5) { continue; } woods(m, rng, cx + c * e, cz + s * e, 1.7); }
  const o = new Mesh(m.geometry(), new MeshLambertMaterial({ vertexColors: true })); o.matrixAutoUpdate = false; group.add(o);
}

/** Dry steppe grass, thicker than in the city's outskirts, thin on ploughland. */
class Tufts extends Grass {
  _square(i, j) {
    const k = i * 4096 + j; let l = this.kept.get(k); if (l) { return l; } l = []; this.kept.set(k, l);
    const rng = makeRng((i * 73856093 ^ j * 19349663) >>> 0 || 1), q = new Quaternion(), up = new Vector3(0, 1, 0), X = (i + 0.5) * 4 - HX, Z = (j + 0.5) * 4 - HZ, w = this.world, rail = nearLine(RAIL.line, X * M, Z * M).d / M;
    const f = FIELDS.find(([x, z, w, h, , a]) => { const dx = X - x, dz = Z - z, c = Math.cos(a), s = Math.sin(a); return Math.abs(dx * c + dz * s) < w / 2 && Math.abs(dz * c - dx * s) < h / 2; }), n = f ? [2, 0, 1][f[4]] : rail < 6 ? 0 : 5;
    for (let t = 0; t < n; t++) {
      const x = (i + rng()) * 4, z = (j + rng()) * 4, s = rng.range(0.7, 1.5) * (f ? 0.6 : 1); if (rng() < 0.2 || w.trackGap(x - HX, z - HZ) < 0.3 || w._hit(x * M, z * M, () => true)) { continue; }
      l.push(new Matrix4().compose(new Vector3(x, this.ground.height(x, z) - 0.02, z), q.setFromAxisAngle(up, rng() * TAU), new Vector3(s, s, s)).toArray(new Float32Array(16)));
    }
    return l;
  }
}

/* ------------------------------------------------------------------ all of it */

/** Once a visit: the block the fight is fought on, as buildBlock() makes the city's. `scene` gets it, unseen until enter(). */
export function raise(scene, small) {
  const { world, art, trees, height, starts } = layField(), group = new Group(), ground = terrain(height, art); group.visible = false; scene.add(group);
  const area = { x0: 0, y0: 0, x1: world.pxW, y1: world.pxH }, block = { world, area, far: { x0: -PAST * M, y0: -PAST * M, x1: (SIZE.w + PAST) * M, y1: (SIZE.h + PAST) * M }, prisms: [], group, cells: [], tiles: [], jobs: [], small, ground, starts, fires: [] };
  // the line in lengths of 24 m
  const L = RAIL.line, rails = [], step = (s) => { const p = pointAt(L, s * M); return { x: p.x / M + HX, z: p.y / M + HZ, a: p.a }; };
  for (let s = 0; s < L.total / M - 24; s += 24) { const at = [0, 6, 12, 18, 24].map((d) => step(s + d)), mid = at[2]; if (mid.x < -PAST + 30 || mid.z < -PAST + 30 || mid.x > SIZE.w + PAST - 30 || mid.z > SIZE.h + PAST - 30) { continue; } rails.push({ kind: 'rails', x: mid.x * M, y: mid.z * M, seed: (s * 0.137) % 1, at, ties: Array.from({ length: 34 }, (_, i) => step(s + (i + 0.5) * (24 / 34))), box: bbox(at.map((p) => [p.x * M, p.z * M])) }); }

  const squares = new Map(), stone = masonry(), put = { ...STAND, ...OWN };
  for (const a of [...art, ...rails]) {
    if (!put[a.kind] && !FINE[a.kind]) { continue; }
    const i = Math.floor(a.x / M / CELL), j = Math.floor(a.y / M / CELL), k = i * 1000 + j; if (!squares.has(k)) { squares.set(k, { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, things: [], box: [Infinity, Infinity, -Infinity, -Infinity], tris: null }); }
    const q = squares.get(k), b = a.box, o = REACHES[a.kind] ?? 1.5; q.things.push(a); q.box = [Math.min(q.box[0], b.x0 / M - o), Math.min(q.box[1], b.y0 / M - o), Math.max(q.box[2], b.x1 / M + o), Math.max(q.box[3], b.y1 / M + o)];
  }
  block.squares = [...squares.values()];
  for (const q of block.squares) {
    const job = { x: q.x, z: q.z, run() {
      const b = { m: new Mesher(), f: new Mesher(), t: new Mesher(), ground: { height: ground.dent }, rng: null }, runs = [];
      for (const a of q.things) { b.rng = makeRng(Math.floor(a.seed * 1e9) || 1); put[a.kind]?.(a, b); runs.push([b.m.tris, a.kind]); FINE[a.kind]?.(a, b); }
      b.m.drape(ground.hill, runs); b.f.drape(ground.hill); b.t.drape(ground.hill); q.tris = new Tris(b.m.pos, runs);
      const add = (m, cast) => { if (!m.tris) { return null; } const o = new Mesh(m.geometry(), stone); o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; group.add(o); return o; };
      block.cells.push({ x: q.x, z: q.z, main: add(b.m, true), fine: add(b.f, false), thin: add(b.t, false) });
    } };
    block.jobs.push(job); q.make = () => { const i = block.jobs.indexOf(job); if (i >= 0) { block.jobs.splice(i, 1); job.run(); } return q.tris; };
  }
  const canvas = paint(art, small ? 1.3 : 2.6); land(block, soil(canvas)); beyond(group);
  // country.js tells its trees apart by number: see Trees
  const KIND = { bare: ['tree', undefined, (n) => n], birch: ['pine', 'steppe', (n) => n % 420], fir: ['pine', 'steppe', (n) => 420 + (n % 580)], pine: ['pine', 'forest', (n) => 180 + (n % 820)], pole: ['pole', undefined, (n) => n] };
  block.trees = new Trees(trees.map((t) => { const [kind, out, n] = KIND[t.kind]; return { kind, out, x: t.x * M, y: t.z * M, r: t.r * M, n: n(t.n) }; }), ground, group, [], (a) => a.n);
  block.grass = new Tufts(world, ground, group, small ? 500 : 2000, small ? 30 : 46);
  for (const a of art) { if (a.kind === 'wreck' && a.seed < 0.3) { block.fires.push({ x: a.x / M, z: a.y / M, y: ground.height(a.x / M, a.y / M) + 1.2, k: 0.55 }); } }
  block.plan = chart(block, canvas, art, trees, small ? 1.5 : 2);
  block.line = border(block);

  block.work = (x, z, ms, reach = Infinity) => {
    const until = performance.now() + ms; do { let best = -1, near = Infinity; for (let i = 0; i < block.jobs.length; i++) { const j = block.jobs[i], d = Math.hypot(j.x - x, j.z - z); if (d < near) { near = d; best = i; } } if (best < 0 || near > reach) { return false; } block.jobs.splice(best, 1)[0].run(); } while (performance.now() < until);
    return true;
  };
  block.show = (x, z, far, fine, cone) => {
    const within = (c) => !cone || (c.x - x) * cone.x + (c.z - z) * cone.z > -60;
    for (const c of block.cells) { const d = Math.hypot(c.x - x, c.z - z); if (c.main) { c.main.visible = d < far + 30; } if (c.thin) { c.thin.visible = d < far; } if (c.fine) { c.fine.visible = d < fine * (c.fine.visible ? 1.1 : 1) && within(c); } }
    for (const t of block.tiles) { const d = Math.hypot(t.x - x, t.z - z), n = !!t.near && d < (Math.min(fine, 260) + 40) * (t.near.visible ? 1.08 : 1) && within(t); if (t.near) { t.near.visible = n; } t.off.visible = !n && d < far + 60; }
    block.trees.show(x, z, Math.min(far, fine), far, cone); block.grass.show(x, z);
  };
  /** A tank that burnt out here: the crews go round it. */
  block.wreck = (t) => { world.wrecks.push(t.corners()); world.nav.forget(t.x, t.y, 3); };
  block.clear = () => { const gone = world.wrecks.splice(0); for (const [p, , q] of gone) { world.nav.forget((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 3); } };
  // what is round the two starts at once, the rest while the clock runs down
  for (const [x, y] of [starts.west[2], starts.east[2]]) { block.work(x * 5, y * 5, small ? 250 : 200, 130); }
  group.traverse((o) => { o.matrixAutoUpdate = false; });
  return block;
}

/** A red line on the ground, dashed, where the fight ends. */
function border(block) {
  const pos = [], idx = [], g = block.ground, W = 0.28, e = block.world.edge;
  const side = (x0, z0, x1, z1) => {
    const l = Math.hypot(x1 - x0, z1 - z0), c = (x1 - x0) / l, s = (z1 - z0) / l;
    for (let a = 0; a < l; a += 4) { for (let q = 0; q < 2.4; q += 0.8) { const i = pos.length / 3; for (const [u, v] of [[a + q, -W], [a + q, W], [a + q + 0.8, W], [a + q + 0.8, -W]]) { const x = x0 + c * u - s * v, z = z0 + s * u + c * v; pos.push(x, g.height(x, z) + 0.06, z); } idx.push(i, i + 1, i + 2, i, i + 2, i + 3); } }
  };
  const [x0, y0, x1, y1] = [e.x0, e.y0, e.x1, e.y1].map((q) => q / M); side(x0, y0, x1, y0); side(x1, y0, x1, y1); side(x1, y1, x0, y1); side(x0, y1, x0, y0);
  const geo = new BufferGeometry(); geo.setIndex(idx); geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  const o = new Mesh(geo, new MeshBasicMaterial({ color: '#c8432d', side: 2, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); block.group.add(o); return o;
}

/** The steppe as a map: its own ground seen from above, the hills lit from the north-west, and what stands on it. */
function chart(block, canvas, art, trees, k) {
  const c = document.createElement('canvas'), h = block.ground.hill; c.width = SIZE.w * k; c.height = SIZE.h * k; const g = c.getContext('2d'), s = canvas.width / (SIZE.w + PAST * 2);
  g.drawImage(canvas, PAST * s, PAST * s, SIZE.w * s, SIZE.h * s, 0, 0, c.width, c.height); g.fillStyle = 'rgba(222,212,184,0.45)'; g.fillRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, 0, 0);
  for (let z = 0; z < SIZE.h; z += 2) { for (let x = 0; x < SIZE.w; x += 2) { const l = (h(x + 3, z + 1) - h(x - 1, z + 1) + h(x + 1, z + 3) - h(x + 1, z - 1)) / 4, i = Math.abs(l); if (i > 0.025) { g.fillStyle = l > 0 ? `rgba(255,252,240,${Math.min(0.6, i * 1.7)})` : `rgba(60,48,30,${Math.min(0.55, i * 1.5)})`; g.fillRect(x, z, 2.05, 2.05); } } }
  g.fillStyle = 'rgba(66,88,54,0.6)'; for (const t of trees) { if (t.kind === 'pole' || t.x < 0 || t.z < 0 || t.x > SIZE.w || t.z > SIZE.h) { continue; } g.beginPath(); g.arc(t.x, t.z, 1.7, 0, 7); g.fill(); }
  const line = (l) => { g.beginPath(); for (const p of l) { g.lineTo(p.x / M + HX, p.y / M + HZ); } g.stroke(); };
  g.strokeStyle = '#efe7d0'; g.lineWidth = 3; for (const t of TRACKS) { line(t.line); } g.strokeStyle = '#4c4438'; g.lineWidth = 2.6; line(RAIL.line); g.strokeStyle = '#e9e2cd'; g.lineWidth = 1.2; g.setLineDash([5, 5]); line(RAIL.line); g.setLineDash([]);
  for (const a of art) { if (a.solid === null) { continue; } g.fillStyle = a.solid === 'low' ? '#a0834c' : a.kind === 'rick' ? '#c9a14a' : a.kind === 'rock' || a.kind === 'wreck' ? '#6d6a5c' : '#4f5340'; g.beginPath(); for (const [x, y] of a.poly) { g.lineTo(x / M, y / M); } g.fill(); if (a.solid === 'low') { g.strokeStyle = '#a0834c'; g.lineWidth = 0.7; g.closePath(); g.stroke(); } }
  c.k = k; c.ox = 0; c.oz = 0; return c;
}

/* ------------------------------------------------------------------ there and back */

/** Out of the city and onto the steppe. `g` is the game. Returns the block it is on from now on. */
export function enter(g) {
  const b = g.field ||= raise(g.scene, g.small);
  g.away = { block: g.block, plan: g.plan, fires: g.fx.fires, reach: g.reachM, near: g.scene.fog.near, hid: g.scene.children.filter((o) => o.visible && (o === g.block.group || o.userData.town)) };
  for (const o of g.away.hid) { o.visible = false; } b.group.visible = true; g.garage.hide();
  g.block = g.fx.block = b; g.fx.fires = b.fires.map((f) => ({ ...f, t: 0, forever: true })); g.plan = b.plan; g.marks.on(b.ground);
  if (!g.small && g.reachM >= 330) { g.reachM = AIR.reach; g.scene.fog.near = AIR.near; g.scene.fog.far = AIR.reach + 10; } g.showT = 0;
  return b;
}

export function leave(g) {
  const w = g.away; if (!w) { return; } g.away = null; g.field.group.visible = false; for (const o of w.hid) { o.visible = true; }
  g.block = g.fx.block = w.block; g.fx.fires = w.fires; g.plan = w.plan; g.marks.on(w.block.ground);
  // if this machine had to see less far out there, it does here too
  g.reachM = Math.min(w.reach, g.reachM); g.scene.fog.near = w.near; g.scene.fog.far = g.reachM + 10; g.showT = 0;
}

/** Names on the big map. X, Y: from px to its own. */
export function names(c, X, Y, u) {
  c.textAlign = 'center'; c.lineJoin = 'round'; c.font = `600 ${Math.max(9, 13 * u)}px Oswald, sans-serif`;
  for (const [name, x, z] of PLACES) { const a = X((x + HX) * M), b = Y((z + HZ) * M); c.strokeStyle = 'rgba(239,233,214,0.85)'; c.lineWidth = 4; c.strokeText(name, a, b); c.fillStyle = '#262a1d'; c.fillText(name, a, b); }
}
