/*
 * THE VALLEY, AS IT LOOKS
 * =======================
 * What is laid out in valley.js, for stage.js to put up: rock, snow, the river and its bridges, the mountains on the skyline.
 *
 * Midwinter, a clear cold noon with thin cloud. The snow is a shade darker than snow is, so that tanks, tracers and the sight stand out on it.
 */
import { layValley, bed, RIVER, WATER, SHOAL, DEPTH, TRACKS, SIZE, PAST, deep as depthAt, noise } from './valley.js';
import { makeRng, TAU } from './base/core/rng.js';
import { STAND, worn, M } from './block.js';
import { Grass } from './country.js';
import { Mesher, shade, mix, rgb } from './mesh.js';
import { ROUND } from './far.js';
import { placed } from './stage.js';
import { Group, Mesh, MeshLambertMaterial, MeshBasicMaterial, CanvasTexture, SRGBColorSpace, BufferGeometry, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from './vendor/three.js';

const SNOW = '#dfe4e8', ICE = '#c3d3da', ROCK = ['#75757a', '#6b6a6c', '#7d7974'], WOOD = '#574a3b', PLANK = '#74675a', WHITE = rgb(SNOW);
const HX = SIZE.w / 2, HZ = SIZE.h / 2;

/* ------------------------------------------------------------------ what the city has none of */

/** One of the things that stand elsewhere too (block.js), after a night of snow: it lies on whatever faces up. `dim`: how much darker it is under that. */
const snowed = (kind, dim = 0.85, thick = 1) => (a, b) => {
  const was = { m: b.m.tris, f: b.f.tris }; STAND[kind](a, b);
  for (const k of ['m', 'f']) { const { nor, col } = b[k]; for (let i = was[k] * 9; i < col.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1, t = thick * Math.max(0, Math.min(1, (nor[i + 1] / l - 0.45) * 2.6)); for (let j = 0; j < 3; j++) { col[i + j] = col[i + j] * dim * (1 - t) + WHITE[j] * t; } } }
};

const OWN = {
  bank: snowed('bank', 0.52), logs: snowed('logs', 0.72, 0.8), trunk: snowed('trunk', 0.75, 0.8), lowwall: snowed('lowwall', 0.8), rock: snowed('rock', 0.8), wreck: snowed('wreck', 1, 0.5),
  /** A length of a rock wall: rings of corners across it, joined up. Faceted, as rock breaks. */
  crag(a, b) {
    const { r, f, rng } = b, c = Math.cos(a.a), s = Math.sin(a.a), X = a.x / M, Z = a.y / M, R = a.rings.map((q) => q.map(([x, y, z], j) => [X + x * c - z * s, j === 0 || j === 8 ? -0.8 : y, Z + x * s + z * c])), tone = mix(ROCK[0], ROCK[a.tone > 0.5 ? 1 : 2], Math.abs(a.tone - 0.5) * 2);
    for (let i = 1; i < R.length; i++) {
      const A = R[i - 1], B = R[i], o = [(A[0][0] + A[8][0] + B[0][0] + B[8][0]) / 4, (A[4][1] + B[4][1]) * 0.18, (A[0][2] + A[8][2] + B[0][2] + B[8][2]) / 4];
      for (let j = 0; j < 8; j++) {
        const p = [A[j], A[j + 1], B[j + 1], B[j]], out = [p.reduce((v, q) => v + q[0], 0) / 4 - o[0], p.reduce((v, q) => v + q[1], 0) / 4 - o[1], p.reduce((v, q) => v + q[2], 0) / 4 - o[2]], k = shade(tone, rng.range(0.86, 1.1)), l = shade(tone, rng.range(0.86, 1.1));
        if (rng() < 0.5) { r.tri(p[0], p[1], p[2], out, k); r.tri(p[0], p[2], p[3], out, l); } else { r.tri(p[0], p[1], p[3], out, k); r.tri(p[1], p[2], p[3], out, l); }
      }
    }
    [[0, 1], [R.length - 1, R.length - 2]].forEach(([i, k], e) => { if (a.ends[e]) { r.fan(R[i], [R[i][4][0] - R[k][4][0], 0.2, R[i][4][2] - R[k][4][2]], shade(tone, 0.92)); } });
    for (const q of R) { for (const j of [0, 8]) { if (rng() < 0.8) { const t = q[j], k = rng.range(0.1, 1.6), w = [t[0] - q[4][0], t[2] - q[4][2]], l = Math.hypot(...w) || 1; f.stone(t[0] + (w[0] / l) * k, -0.1, t[2] + (w[1] / l) * k, rng.range(0.15, 0.6), mix(tone, SNOW, rng.range(0, 0.35)), rng); } } }
  },
  /** Three arches of cut stone, snow on the parapets. */
  bridge(a, b) {
    placed(a, b, ({ m, f, rng }) => {
      const L = a.w / M / 2, W = a.h / M / 2, n = 36, S = 26 / 3, low = (x) => { const u = (Math.abs(x) + S / 2) % S - S / 2; return Math.abs(x) > 13 ? -1.2 : Math.abs(u) > S / 2 - 0.8 ? -3.2 : -0.35 - 2.2 * (1 - Math.sqrt(Math.max(0, 1 - (u / (S / 2 - 0.8)) ** 2))); }, stone = '#8e8a82';
      for (let i = 0; i < n; i++) {
        const x0 = -L + (2 * L * i) / n, x1 = -L + (2 * L * (i + 1)) / n, y0 = low(x0), y1 = low(x1), c = shade('#a5a29b', rng.range(0.93, 1.04));
        m.quad([x0, 0.04, -W], [x1, 0.04, -W], [x1, 0.04, W], [x0, 0.04, W], [0, 1, 0], c); if (i > 3 && i < n - 4) { m.quad([x0, y0, -W], [x1, y1, -W], [x1, y1, W], [x0, y0, W], [0, -1, 0], shade(stone, 0.55)); }
        for (const s of [-1, 1]) { m.quad([x0, 0.04, s * W], [x1, 0.04, s * W], [x1, y1, s * W], [x0, y0, s * W], [0, 0, s], shade(stone, rng.range(0.9, 1.05))); }
      }
      for (const s of [-1, 1]) {
        for (let x = -L; x < L - 0.1; x += L / 6) { m.box(x, x + L / 6, -0.3, 0.92, s * W - 0.3, s * W + 0.3, shade(stone, rng.range(0.94, 1.08))); f.box(x + 0.02, x + L / 6 - 0.02, 0.92, 1.0 + rng() * 0.05, s * W - 0.26, s * W + 0.26, SNOW); }
        for (const x of [-L, -S / 2, S / 2, L]) { m.box(x - 0.45, x + 0.45, -0.3, 1.3, s * W - 0.42, s * W + 0.42, stone); f.box(x - 0.42, x + 0.42, 1.3, 1.42, s * W - 0.4, s * W + 0.4, SNOW); }
        for (const x of [-S * 1.5, -S / 2, S / 2, S * 1.5]) { m.box(x - 0.85, x + 0.85, -3.2, -0.6, s > 0 ? W : -W - 0.9, s > 0 ? W + 0.9 : -W, shade(stone, 0.85)); }
      }
    });
  },
  /** Trestles of tree trunks, a deck of planks, a rail to keep carts on it. */
  timber(a, b) {
    placed(a, b, ({ m, f, rng }) => {
      const L = a.w / M / 2, W = a.h / M / 2, n = 58; m.wood(() => {
        for (let i = 0; i < n; i++) { const x = -L + (2 * L * i) / n; m.box(x + 0.02, x + (2 * L) / n - 0.03, -0.14, 0.05 + rng() * 0.02, -W + rng.range(-0.12, 0.1), W + rng.range(-0.1, 0.12), shade(PLANK, rng.range(0.78, 1.1))); }
        for (const z of [-W + 0.8, -W / 3, W / 3, W - 0.8]) { m.box(-L, L, -0.62, -0.14, z - 0.22, z + 0.22, shade(WOOD, 0.85)); }
        for (const x of [-9, -3, 3, 9]) { for (const z of [-W + 0.6, -W / 3, W / 3, W - 0.6]) { m.box(x - 0.2, x + 0.2, -3.2, -0.6, z - 0.2, z + 0.2, shade(WOOD, rng.range(0.75, 1))); } m.box(x - 0.16, x + 0.16, -0.95, -0.6, -W + 0.3, W - 0.3, WOOD); }
        for (const s of [-1, 1]) { for (let x = -L + 0.3; x <= L; x += (2 * L - 0.6) / 10) { m.box(x - 0.12, x + 0.12, -0.3, 1.02, s * W - 0.12, s * W + 0.12, WOOD); } for (const y of [0.34, 0.8]) { m.box(-L, L, y, y + 0.2, s * W - 0.1, s * W + 0.1, shade(WOOD, 1.1)); } m.box(-L, L, 0.05, 0.3, s * W - 0.24, s * W + 0.04, shade(WOOD, 0.9)); }
      });
      for (const s of [-1, 1]) { f.box(-L, L, 1.0, 1.05, s * W - 0.1, s * W + 0.1, SNOW); for (let x = -L; x < L; x += 1.7) { const w = rng.range(0.5, 1.5), y = 0.075; f.quad([x, y, s * (W - 0.12)], [x + 1.7, y, s * (W - 0.12)], [x + 1.7, y, s * (W - 0.3 - w)], [x, y, s * (W - 0.3 - rng.range(0.5, 1.5))], [0, 1, 0], SNOW); } }
    });
  },
  /** A whitewashed chapel of rubble stone: steep shingles for the snow to slide off, a little bell tower. */
  chapel(a, b) {
    placed(a, b, ({ m }) => {
      const w = a.w / M / 2, h = a.h / M / 2, wall = '#c9c5ba', trim = '#8b877e', roof = '#5a4e43', H = 4.4, top = 9.2, e = 0.45;
      m.box(-w, w, -0.7, 0.5, -h, h, trim); m.box(-w + 0.12, w - 0.12, 0.5, H, -h + 0.12, h - 0.12, wall);
      for (const s of [-1, 1]) {
        const lo = [s * (w + e), H - 0.35], mid = [s * w * 0.42, H + (top - H) * 0.6]; for (const [p, q, c] of [[lo, mid, roof], [mid, [0, top], SNOW]]) { m.quad([p[0], p[1], -h - e], [p[0], p[1], h + e], [q[0], q[1], h + e], [q[0], q[1], -h - e], [s, 0.8, 0], c); m.quad([p[0], p[1] - 0.16, -h - e], [p[0], p[1] - 0.16, h + e], [q[0], q[1] - 0.16, h + e], [q[0], q[1] - 0.16, -h - e], [-s, -0.8, 0], shade(roof, 0.6)); }
        m.tri([-w + 0.12, H, s * (h - 0.12)], [w - 0.12, H, s * (h - 0.12)], [0, top - 0.25, s * (h - 0.12)], [0, 0, s], wall);
        for (const z of [-2.7, 0, 2.7]) { m.box(s * (w - 0.1) - 0.07, s * (w - 0.1) + 0.07, 1.7, 3.5, z - 0.35, z + 0.35, '#39424a'); m.box(s * (w - 0.08) - 0.12, s * (w - 0.08) + 0.12, 1.5, 1.7, z - 0.5, z + 0.5, trim); }
        for (const z of [-h + 0.4, h - 0.4]) { m.box(s * w - 0.35, s * w + 0.35, -0.7, 2.6, z - 0.4, z + 0.4, trim); }
      }
      const z = h - 1.7; m.box(-1.15, 1.15, H, 10.4, z - 1.15, z + 1.15, wall); m.box(-1.35, 1.35, 10.4, 10.65, z - 1.35, z + 1.35, trim);
      for (const [x, y] of [[1.16, 0], [-1.16, 0], [0, 1.16], [0, -1.16]]) { m.box(x - (x ? 0.04 : 0.4), x + (x ? 0.04 : 0.4), 8.5, 9.9, z + y - (y ? 0.04 : 0.4), z + y + (y ? 0.04 : 0.4), '#2f3438'); }
      m.loft([[-1.4, z - 1.4], [1.4, z - 1.4], [1.4, z + 1.4], [-1.4, z + 1.4]], 10.65, [[-0.55, z - 0.55], [0.55, z - 0.55], [0.55, z + 0.55], [-0.55, z + 0.55]], 13.1, roof, SNOW); m.loft([[-0.55, z - 0.55], [0.55, z - 0.55], [0.55, z + 0.55], [-0.55, z + 0.55]], 13.1, [[-0.05, z - 0.05], [0.05, z - 0.05], [0.05, z + 0.05], [-0.05, z + 0.05]], 15.6, mix(roof, SNOW, 0.55));
      m.box(-0.05, 0.05, 15.4, 16.9, z - 0.05, z + 0.05, '#3a3a3c'); m.box(-0.4, 0.4, 16.2, 16.3, z - 0.05, z + 0.05, '#3a3a3c');
      m.box(-0.75, 0.75, 0, 2.5, h - 0.1, h + 0.06, '#54412f'); m.box(-1, 1, 2.5, 2.75, h - 0.12, h + 0.12, trim); m.box(-1.3, 1.3, -0.5, 0.2, h, h + 1.3, trim);
    });
  },
  /** The sawmill: a long shed of upright boards on a stone footing, a lean-to over the saw, planks stacked against it. */
  sawmill(a, b) {
    placed(a, b, ({ m, f, rng }) => {
      const L = a.w / M / 2, W = a.h / M / 2, H = 4.6, top = 7.6; m.box(-L, L, -0.7, 0.7, -W, W, '#85817a');
      m.wood(() => {
        for (const s of [-1, 1]) { for (let x = -L + 0.1; x < L - 0.1; x += 0.62) { m.box(x, x + 0.58, 0.7, H, s * (W - 0.18) - 0.07, s * (W - 0.18) + 0.07, shade('#75644e', rng.range(0.74, 1.08))); } for (let z = -W + 0.1; z < W - 0.1; z += 0.62) { m.box(s * (L - 0.18) - 0.07, s * (L - 0.18) + 0.07, 0.7, H + (top - H) * (1 - Math.abs(z + 0.3) / W), z, z + 0.58, shade('#75644e', rng.range(0.74, 1.08))); } }
        for (const x of [-L * 0.5, L * 0.35]) { m.box(x - 1.6, x + 1.6, 0.4, 3.7, W - 0.16, W - 0.02, '#43382b'); }
        for (let i = 0; i < 5; i++) { m.box(-L + 1 + rng() * 0.3, -L + 6.4 + rng() * 0.3, 0.72 + i * 0.3, 0.98 + i * 0.3, -W - 0.02, -W + 0.3, shade('#b59a6c', rng.range(0.88, 1.08))); }
      });
      for (const s of [-1, 1]) { const y = H - 0.25, e = W + 0.55; m.quad([-L - 0.5, y, s * e], [L + 0.5, y, s * e], [L + 0.5, top, 0], [-L - 0.5, top, 0], [0, 1.3, s], SNOW); m.quad([-L - 0.5, y - 0.2, s * e], [L + 0.5, y - 0.2, s * e], [L + 0.5, top - 0.2, 0], [-L - 0.5, top - 0.2, 0], [0, -1.3, -s], '#463a2d'); m.quad([-L - 0.5, y, s * e], [L + 0.5, y, s * e], [L + 0.5, y - 0.2, s * e], [-L - 0.5, y - 0.2, s * e], [0, 0, s], '#cdd4d9'); }
      m.box(-0.3, 0.3, top - 0.5, top + 1.5, -0.3, 0.3, '#54565a'); f.box(-0.5, 0.5, top + 1.5, top + 1.6, -0.5, 0.5, '#46484c');
    });
  },
  /** A boulder in the river, ice round its foot and a cap of snow. */
  stone(a, b) {
    const { m, f, rng } = b, x = a.x / M, z = a.y / M, r = a.r / M, n = 8, t = a.a, ring = (k, y) => Array.from({ length: n }, (_, i) => { const q = t + (i / n) * TAU, j = r * k * rng.range(0.84, 1.1); return [x + Math.cos(q) * j, y + rng.range(-0.08, 0.08), z + Math.sin(q) * j]; }), H = r * rng.range(0.45, 0.8), R = [ring(1.25, -2.9), ring(1.05, WATER - 0.1), ring(0.9, WATER + H * 0.6), ring(0.5, WATER + H)];
    for (let k = 0; k < 3; k++) { for (let i = 0; i < n; i++) { const j = (i + 1) % n, o = [R[k][i][0] + R[k][j][0] - 2 * x, 0.5, R[k][i][2] + R[k][j][2] - 2 * z]; m.quad(R[k][i], R[k][j], R[k + 1][j], R[k + 1][i], o, k === 2 ? mix(ROCK[1], SNOW, 0.6) : shade(ROCK[1], rng.range(0.7, 0.95))); } } m.fan(R[3], [0, 1, 0], SNOW);
    const c = ring(1.6, 0).map(([u, , v]) => [u, WATER + 0.035, v]); f.fan(c, [0, 1, 0], ICE);
  },
};

/* ------------------------------------------------------------------ how it is painted */

const trace = (g, l) => { g.beginPath(); for (const p of l) { g.lineTo(p.x / M, p.y / M); } g.stroke(); };

/** The whole ground from above, `k` px to the metre: trodden snow, tracks, soot, what lies under the firs. What is finer than that, and the bare rock, the shader adds. */
function paint(art, k, trees) {
  const c = document.createElement('canvas'), W = SIZE.w + PAST * 2, H = SIZE.h + PAST * 2, rng = makeRng(78); c.width = Math.round(W * k); c.height = Math.round(H * k);
  const g = c.getContext('2d', { alpha: false }); g.setTransform(c.width / W, 0, 0, c.height / H, (c.width / W) * (PAST + HX), (c.height / H) * (PAST + HZ));          // metres from the middle from here on
  g.fillStyle = '#d6dbe0'; g.fillRect(-HX - PAST, -HZ - PAST, W, H);
  const blot = (x, y, r, t, a) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${t},${a})`); q.addColorStop(1, `rgba(${t},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 700; i++) { blot(rng.range(-HX - PAST, HX + PAST), rng.range(-HZ - PAST, HZ + PAST), rng.range(10, 50), rng.pick(['198,207,216', '226,229,231', '205,211,214', '232,232,228']), 0.5); }
  // where the snow is thin: dead grass and stones look through
  for (let i = 0; i < 420; i++) { const x = rng.range(-HX, HX), y = rng.range(-HZ, HZ); blot(x, y, rng.range(2, 9), rng.pick(['150,142,120', '128,124,114', '164,156,134']), rng.range(0.12, 0.38)); }
  for (const t of trees) { if (t.kind === 'fir') { blot(t.x - HX, t.z - HZ, t.r * 0.85, '112,108,98', 0.42); } }
  // the river: gravel and mud along the banks, dark under the water
  g.lineCap = 'round'; g.lineJoin = 'round'; for (const [w, s] of [[RIVER.hw * 2 + 5, 'rgba(176,180,180,0.5)'], [RIVER.hw * 2 + 1, 'rgba(120,116,108,0.75)'], [RIVER.hw * 2 - 4, '#6a675f'], [RIVER.hw * 2 - 10, '#4f5250']]) { g.lineWidth = w; g.strokeStyle = s; trace(g, RIVER.line); }
  // nobody has driven on past the edge, up the mountain
  g.save(); g.beginPath(); g.rect(-HX - 8, -HZ - 8, SIZE.w + 16, SIZE.h + 16); g.clip();
  for (const t of TRACKS) {
    g.strokeStyle = 'rgba(172,166,156,0.6)'; g.lineWidth = t.hw * 2 + 1.8; trace(g, t.line); g.strokeStyle = '#a9a196'; g.lineWidth = t.hw * 2 - 0.2; trace(g, t.line);
    g.strokeStyle = 'rgba(104,92,78,0.72)'; g.lineWidth = 0.8; for (const s of [-1.15, 1.15]) { g.beginPath(); for (const p of t.line) { g.lineTo(p.x / M - Math.sin(p.a) * s, p.y / M + Math.cos(p.a) * s); } g.stroke(); }
  }
  g.restore(); for (const t of TRACKS) { for (const p of t.line) { const x = p.x / M, y = p.y / M; if (Math.abs(x) > HX + 5 && Math.abs(x) < HX + 14) { blot(x, y, 9, '214,219,224', 1); } } }
  for (const a of art) {
    const x = a.x / M - HX, z = a.y / M - HZ;
    if (a.kind === 'crater') { blot(x, z, (a.r / M) * 2.6, '88,78,66', 0.55); blot(x, z, (a.r / M) * 1.5, '58,50,42', 0.85); } else if (a.kind === 'wreck') { blot(x, z, 7, '52,46,40', 0.85); } else if (a.kind === 'house' || a.kind === 'chapel' || a.kind === 'sawmill') { blot(x, z, Math.max(a.w, a.h) / M * 0.95, '140,130,114', 0.5); } else if (a.kind === 'crag') { blot(x, z, 11, '142,142,142', 0.42); } else if (a.kind === 'rock' || a.solid === 'low') { blot(x, z, 5, '130,126,118', 0.4); }
  }
  return c;
}

function soil(canvas) {
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  return worn(new MeshLambertMaterial({ map }), `
    { vec2 uv = vWp.xz; float w = length(fwidth(uv)), near = clamp(1.0 - w * 5.0, 0.0, 1.0), close = clamp(1.0 - w * 20.0, 0.0, 1.0);
      float big = vn(uv * 0.021 + 3.0), mid = vn(uv * 0.16), up = normalize(vWn).y;
      // the wind has laid it in ripples, and combed them
      float comb = vn(vec2(uv.x * 0.55 + uv.y * 0.2, uv.y * 2.1 - uv.x * 0.7)), k = 0.92 + 0.09 * big + 0.07 * mid + (comb - 0.5) * 0.13 * clamp(1.0 - w * 1.4, 0.0, 1.0) + (vn(uv * 6.0) - 0.5) * 0.10 * near + (vn(uv * 26.0) - 0.5) * 0.10 * close;
      diffuseColor.rgb *= k * vec3(0.93, 0.955, 1.0);
      // bare rock where it is too steep for snow to lie
      float steep = smoothstep(0.90, 0.78, up), lie = up + steep * ((vn(uv * 0.043 + 5.0) - 0.5) * 0.42 + (vn(uv * 0.17) - 0.5) * 0.24 + (vn(vec2(uv.x * 0.5 + uv.y * 0.3, vWp.y * 0.7)) - 0.5) * 0.26);
      float bare = smoothstep(0.77, 0.67, lie) * step(0.5, vWp.y);
      float band = vn(vec2((uv.x + uv.y) * 0.05, vWp.y * 0.42 + vn(uv * 0.05) * 3.0)), rock = 0.72 + 0.42 * band + (vn(uv * 0.9) - 0.5) * 0.3 * clamp(1.0 - w * 0.6, 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.185, 0.185, 0.195) * rock, bare * 0.94); }`);
}

/** The rock of the walls: beds of stone a little aslant, cracks, and snow wherever it can lie. */
function rock() {
  return worn(new MeshLambertMaterial({ vertexColors: true }), `
    { vec3 n = normalize(vWn); float side = dot(vWp.xz, normalize(vec2(-n.z, n.x) + 1e-5)); vec2 uv = vec2(side, vWp.y + side * 0.12); float w = length(fwidth(vWp)), near = clamp(1.0 - w * 4.0, 0.0, 1.0), some = clamp(1.0 - w * 1.0, 0.0, 1.0);
      float bed = vn(vec2(uv.x * 0.13, uv.y * 1.5)), fine = vn(vec2(uv.x * 0.6, uv.y * 5.0)), a = abs(vn(uv * vec2(0.9, 0.5)) - 0.5), b = abs(vn(uv * vec2(2.3, 1.2) + 7.0) - 0.5), crack = smoothstep(0.0, 0.07, a) * 0.6 + smoothstep(0.0, 0.06, b) * 0.4;
      diffuseColor.rgb *= (0.70 + 0.44 * bed + (fine - 0.5) * 0.34 * some) * mix(1.0, 0.62 + 0.38 * crack, some) * (1.0 + (vn(uv * 13.0) - 0.5) * 0.3 * near) * mix(vec3(1.06, 1.0, 0.92), vec3(0.94, 1.0, 1.06), vn(uv * 0.21 + 3.0));
      float lie = n.y + (vn(vWp.xz * 0.9) - 0.5) * 0.22 + (vn(vWp.xz * 4.0 + vWp.y) - 0.5) * 0.16 * some; float ledge = smoothstep(0.78, 0.9, fine) * smoothstep(0.12, 0.3, n.y) * 0.75 * some;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.735, 0.785) * (0.93 + 0.1 * vn(vWp.xz * 3.0)), clamp(smoothstep(0.60, 0.72, lie) + ledge, 0.0, 1.0)); }`);
}

/* ------------------------------------------------------------------ the river, and what lies beyond */

/** The river's top, a pale green over the fords and black where it is deep, and ice along the banks. */
function beyond(group) {
  const pos = [], nor = [], col = [], idx = [], line = RIVER.line, hw = RIVER.hw - 0.1, N = [-1, -0.5, 0, 0.5, 1], black = rgb('#24343c'), pale = rgb('#6d8583');
  line.forEach((p, i) => { const k = (depthAt(p.s / M) - SHOAL) / (DEPTH - SHOAL); N.forEach((v) => { const e = Math.min(1, k + 0) * (1 - v * v * 0.35); pos.push(p.x / M + HX - Math.sin(p.a) * hw * v, WATER, p.y / M + HZ + Math.cos(p.a) * hw * v); nor.push(0, 1, 0); col.push(...[0, 1, 2].map((j) => pale[j] + (black[j] - pale[j]) * e)); }); if (i) { const o = i * 5; for (let j = 0; j < 4; j++) { idx.push(o - 5 + j, o - 4 + j, o + j, o - 4 + j, o + 1 + j, o + j); } } });
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('color', new Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const water = new Mesh(g, worn(new MeshLambertMaterial({ vertexColors: true, side: 2, transparent: true, opacity: 0.9 }), `
    { vec2 p = vWp.xz; float w = length(fwidth(p)), far = clamp(w * 1.2, 0.0, 1.0), shoal = smoothstep(0.05, 0.16, diffuseColor.r), r = vn(vec2(p.x * 2.0 + p.y * 0.6, p.y * 0.55)) * 0.6 + vn(p * vec2(3.4, 1.7)) * 0.4;
      diffuseColor.rgb *= 0.72 + 0.6 * mix(r, 0.5, far); float foam = smoothstep(0.62, 0.8, vn(p * vec2(2.6, 1.0) + 4.0) * 0.6 + vn(p * vec2(6.0, 2.4)) * 0.4) * shoal; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.68, 0.70), foam * 0.8 * (1.0 - far * 0.6)); }`)); water.receiveShadow = true; water.renderOrder = 1; group.add(water);

  const m = new Mesher(), shelf = (s, side) => { const k = (depthAt(s) - SHOAL) / (DEPTH - SHOAL), n = noise(s / 5 + side * 40, 2.5) * 0.7 + noise(s / 1.7, side * 9 + 30.5) * 0.3; return Math.max(0, (n * 6.2 - 1.2) * k); };
  for (const side of [-1, 1]) { let was = null; for (let i = 0; i < line.length - 1; i++) { for (let q = 0; q < 4; q++) { const u = q / 4, p = line[i], o = line[i + 1], s = (p.s + (o.s - p.s) * u) / M, x = (p.x + (o.x - p.x) * u) / M + HX, z = (p.y + (o.y - p.y) * u) / M + HZ, a = p.a, at = (d) => [x - Math.sin(a) * d * side, WATER + 0.04, z + Math.cos(a) * d * side], now = [at(hw + 0.6), at(hw - shelf(s, side))]; if (was) { m.quad(was[0], now[0], now[1], was[1], [0, 1, 0], SNOW, SNOW, ICE, ICE); } was = now; } } }
  const ice = new Mesh(m.geometry(), new MeshLambertMaterial({ vertexColors: true })); ice.receiveShadow = true; group.add(ice);
  // the valley floor outside, where the river comes in and goes out
  const e = new Mesher(), F = { x0: -PAST, z0: -PAST, x1: SIZE.w + PAST, z1: SIZE.h + PAST }, R = ROUND, y = -0.6, flat = (a, b, c, d) => e.quad([a, y, b], [c, y, b], [c, y, d], [a, y, d], [0, 1, 0], '#cfd5da'); flat(F.x0 - R, F.z0 - R, F.x1 + R, F.z0 + 2); flat(F.x0 - R, F.z1 - 2, F.x1 + R, F.z1 + R); flat(F.x0 - R, F.z0, F.x0 + 2, F.z1); flat(F.x1 - 2, F.z0, F.x1 + R, F.z1); group.add(new Mesh(e.geometry(), new MeshLambertMaterial({ vertexColors: true })));
}

/** Mountains on the skyline, three ranges deep, each paler than the one before it. They go with the eye, like the sky: too far off to come any nearer. */
function skyline() {
  const g = new Group(), haze = rgb(AIR.haze), white = rgb('#eef2f6'), blue = rgb('#8297ab'), n = 420, rows = 7;
  for (const [r, h, k, salt] of [[590, 118, 0.42, 3], [578, 82, 0.58, 17], [566, 50, 0.74, 41]]) {
    const around = (f, i, z) => { const u = (i / n) * f, w = (u / f) ** 8; return noise(u, z) * (1 - w) + noise(u - f, z) * w; };            // meets itself where the circle closes
    const top = Array.from({ length: n }, (_, i) => h * (0.22 + 0.62 * (1 - Math.abs(around(17, i, salt) * 2 - 1)) + 0.26 * (1 - Math.abs(around(47, i, salt + 5) * 2 - 1)) + 0.09 * around(140, i, salt + 9)));
    const pos = [], col = [], idx = [];
    for (let q = 0; q <= rows; q++) { for (let i = 0; i <= n; i++) {
      const j = i % n, v = 1 - q / rows, y = q === rows ? -40 : top[j] * v, slip = Math.round((1 - v) * 9 * Math.sin(j * 0.37 + salt)), lean = top[(j + slip + 2 + n) % n] - top[(j + slip - 2 + n) % n], lit = Math.max(0, Math.min(1, 0.5 - lean / h * 2.6 + (around(140, i, salt + 20 + q * 0.7) - 0.5) * 0.7)), t = k * Math.max(0, Math.min(1, v * 1.35 - 0.12));
      const a = (i / n) * TAU; pos.push(Math.cos(a) * r, y, Math.sin(a) * r); for (let e = 0; e < 3; e++) { const c = blue[e] + (white[e] - blue[e]) * lit; col.push(haze[e] + (c - haze[e]) * t); }
      if (q && i < n) { const o = q * (n + 1) + i; idx.push(o - n - 1, o - n, o, o - n, o + 1, o); }
    } }
    const b = new BufferGeometry(); b.setAttribute('position', new Float32BufferAttribute(pos, 3)); b.setAttribute('color', new Float32BufferAttribute(col, 3)); b.setIndex(idx); const o = new Mesh(b, new MeshBasicMaterial({ vertexColors: true, fog: false, side: 2, depthWrite: false })); o.frustumCulled = false; o.renderOrder = -0.9 + (590 - r) * 1e-3; g.add(o);
  }
  return g;
}

/** Dead grass that stands out of the snow, thin and in patches. */
class Tufts extends Grass {
  _square(i, j) {
    const k = i * 4096 + j; let l = this.kept.get(k); if (l) { return l; } l = []; this.kept.set(k, l); const X = (i + 0.5) * 4, Z = (j + 0.5) * 4, w = this.world; if (X < 0 || Z < 0 || X > SIZE.w || Z > SIZE.h || noise(X / 23 + 60, Z / 23) < 0.52) { return l; }
    const rng = makeRng((i * 73856093 ^ j * 19349663) >>> 0 || 1), q = new Quaternion(), up = new Vector3(0, 1, 0);
    for (let t = 0; t < 2; t++) { const x = (i + rng()) * 4, z = (j + rng()) * 4, s = rng.range(0.5, 1.15), y = this.ground.height(x, z); if (rng() < 0.3 || this.ground.river(x, z) || w.trackGap(x - HX, z - HZ) < 0.3 || w._hit(x * M, z * M, () => true)) { continue; } l.push(new Matrix4().compose(new Vector3(x, y - 0.06, z), q.setFromAxisAngle(up, rng() * TAU), new Vector3(s, s, s)).toArray(new Float32Array(16))); }
    return l;
  }
}

/** The valley as a map: its ground seen from above, the slopes lit from the north-west, rock, water, and what stands there. */
function chart(block, canvas, art, trees, k) {
  const c = document.createElement('canvas'), h = block.ground.hill, W = SIZE.w, H = SIZE.h; c.width = W * k; c.height = H * k; const g = c.getContext('2d'), s = canvas.width / (W + PAST * 2);
  g.drawImage(canvas, PAST * s, PAST * s, W * s, H * s, 0, 0, c.width, c.height); g.fillStyle = 'rgba(232,234,230,0.4)'; g.fillRect(0, 0, c.width, c.height); g.setTransform(k, 0, 0, k, 0, 0);
  for (let z = 0; z < H; z += 2) { for (let x = 0; x < W; x += 2) { const l = (h(x + 3, z + 1) - h(x - 1, z + 1) + h(x + 1, z + 3) - h(x + 1, z - 1)) / 4, i = Math.abs(l); if (i > 0.025) { g.fillStyle = l > 0 ? `rgba(255,255,252,${Math.min(0.75, i * 2)})` : `rgba(52,66,84,${Math.min(0.55, i * 1.35)})`; g.fillRect(x, z, 2.05, 2.05); } } }
  const line = (l) => { g.beginPath(); for (const p of l) { g.lineTo(p.x / M + HX, p.y / M + HZ); } g.stroke(); }, fill = (p) => { g.beginPath(); for (const [x, y] of p) { g.lineTo(x / M, y / M); } g.fill(); };
  // what is behind the rock faces is out of the map
  g.fillStyle = 'rgba(96,106,116,0.75)'; for (const q of block.world.solids) { if (!q.low && !q.water && (q.x1 - q.x0) * (q.y1 - q.y0) > 9e4) { fill(q.poly); } }
  g.fillStyle = 'rgba(58,84,62,0.62)'; for (const t of trees) { if (t.x < 0 || t.z < 0 || t.x > W || t.z > H) { continue; } g.beginPath(); g.arc(t.x, t.z, 1.8, 0, 7); g.fill(); }
  g.lineCap = 'butt'; g.lineJoin = 'round'; g.strokeStyle = '#4f7284'; g.lineWidth = RIVER.hw * 2 + 1; line(RIVER.line); g.strokeStyle = '#6f97a8'; g.lineWidth = RIVER.hw * 2 - 2.5; line(RIVER.line);
  // the fords stand out: there you get across
  for (let i = 1; i < RIVER.line.length; i++) { const p = RIVER.line[i - 1], q = RIVER.line[i]; if (depthAt((p.s + q.s) / 2 / M) < 0.75) { g.strokeStyle = '#c9dde0'; g.lineWidth = RIVER.hw * 2 - 2.5; line([p, q]); } }
  g.strokeStyle = '#8d8069'; g.lineWidth = 3.6; for (const t of TRACKS) { line(t.line); } g.strokeStyle = '#f4efe0'; g.lineWidth = 2.4; for (const t of TRACKS) { line(t.line); }
  g.fillStyle = '#d9cfb4'; g.strokeStyle = '#4c4438'; g.lineWidth = 1; for (const a of art) { if (a.deck) { fill(a.poly); g.closePath(); g.stroke(); } }
  for (const a of art) { if (a.kind === 'crag') { g.fillStyle = '#5e636a'; const b = a.a ? -1 : 1; fill([...a.rings.map((r) => r[0]), ...[...a.rings].reverse().map((r) => r[8])].map(([x, , z]) => [a.x + x * b * M, a.y + z * b * M])); continue; } if (a.solid === null) { continue; } g.fillStyle = a.solid === 'low' ? '#9a7f4e' : a.kind === 'rock' || a.kind === 'wreck' ? '#6b6d70' : '#5b4236'; fill(a.poly); if (a.solid === 'low') { g.strokeStyle = '#9a7f4e'; g.lineWidth = 0.7; g.closePath(); g.stroke(); } }
  c.k = k; c.ox = 0; c.oz = 0; return c;
}

const AIR = { haze: '#bfc9d2', high: '#6f8ba6', warm: '#ffe9cc', sun: '#ffe9d0', sunny: 2.75, over: '#b9cde0', under: '#a7b2bd', day: 1.7, snow: true, sky: skyline };

export const valley = {
  id: 'valley', name: 'the valley', size: SIZE, past: PAST, air: AIR, lay: layValley, own: OWN, reaches: { crag: 1.5, bridge: 2, timber: 1, chapel: 3, sawmill: 1.5, house: 3, stone: 1.5 }, more: () => [], rock, paint, soil, beyond, chart,
  river: { water: WATER, bed }, deep: DEPTH - 0.05, grass: (block, small) => new Tufts(block.world, block.ground, block.group, small ? 200 : 900, small ? 28 : 42),
};
