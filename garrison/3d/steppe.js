/*
 * THE STEPPE, AS IT LOOKS
 * =======================
 * What is laid out in field.js, for stage.js to put up: the wagons and ricks, how the ground is painted, the big map.
 *
 * Late autumn: dry grass, black ploughland, the first snow in the hollows.
 */
import { layField, RAIL, TRACKS, FIELDS, SIZE, PAST } from './field.js';
import { pointAt, nearLine, bbox } from './base/world/geom.js';
import { makeRng, TAU } from './base/core/rng.js';
import { STAND, worn, M } from './block.js';
import { Grass, woods } from './country.js';
import { Mesher, shade, mix } from './mesh.js';
import { placed } from './stage.js';
import { Mesh, MeshLambertMaterial, CanvasTexture, SRGBColorSpace, Matrix4, Quaternion, Vector3 } from './vendor/three.js';

const SNOW = '#e6e5e0', STRAW = '#b39a5c', PLAIN = '#a39a82';
const HX = SIZE.w / 2, HZ = SIZE.h / 2;

/* ------------------------------------------------------------------ what the city has none of */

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
const REACHES = { wagon: 7, rick: 5, fence: 6, church: 8, house: 3, rails: 2 };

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

/** The line in lengths of 24 m. */
function rails() {
  const L = RAIL.line, out = [], step = (s) => { const p = pointAt(L, s * M); return { x: p.x / M + HX, z: p.y / M + HZ, a: p.a }; };
  for (let s = 0; s < L.total / M - 24; s += 24) { const at = [0, 6, 12, 18, 24].map((d) => step(s + d)), mid = at[2]; if (mid.x < -PAST + 30 || mid.z < -PAST + 30 || mid.x > SIZE.w + PAST - 30 || mid.z > SIZE.h + PAST - 30) { continue; } out.push({ kind: 'rails', x: mid.x * M, y: mid.z * M, seed: (s * 0.137) % 1, at, ties: Array.from({ length: 34 }, (_, i) => step(s + (i + 0.5) * (24 / 34))), box: bbox(at.map((p) => [p.x * M, p.z * M])) }); }
  return out;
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

/** m the eye reaches here, on a computer, and where the haze begins: further than in the city, there is more to see. A phone keeps what it has. */
export const steppe = {
  id: 'steppe', name: 'the steppe', size: SIZE, past: PAST, air: { reach: 420, near: 110 }, lay: layField, own: OWN, reaches: REACHES, more: rails, paint, soil, beyond, chart,
  grass: (block, small) => new Tufts(block.world, block.ground, block.group, small ? 500 : 2000, small ? 30 : 46),
};
