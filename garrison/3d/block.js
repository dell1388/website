/*
 * THE BLOCK
 * =========
 * One corner of the real map (garrison/content/site.js, laid out by garrison/world/), stood up in
 * 3D: the same streets and the same houses in the same places, 8 px to the metre. What the 2D game
 * knows only as an outline gets a height here, so a shell can go over a low wall and not a house.
 *
 * x is east and z is south, as on the map; y is up.
 */
import { buildWorld, TILE } from '../world/world.js';
import { buildNav } from '../world/nav.js';
import { rectPoly, bbox, insideConvex, pointAt } from '../world/geom.js';
import { CITY as TOWN, CHASE_LINE } from '../content/site.js';
import { TONES as MAP_TONES } from '../render/palette.js';
import { Ground } from '../render/ground.js';
import { makeRng, TAU, clamp } from '../core/rng.js';
import { Mesher, shade, mix } from './mesh.js';
import { Group, Mesh, MeshLambertMaterial, MeshBasicMaterial, BufferGeometry, Float32BufferAttribute, CanvasTexture, SRGBColorSpace } from './vendor/three.js';

export const M = 8;                                     // px to the metre
const FLOOR = 3.2;                                      // m from one storey to the next
const T = TILE;
/** The map's wall colours, dustier: what reads well as a small flat shape shouts as a house. */
const TONES = MAP_TONES.map((t) => t.map((c) => { const [r, g, b] = mix(c, '#9a9182', 0.3), l = r * 0.3 + g * 0.6 + b * 0.1; return [r, g, b].map((v) => l + (v - l) * 0.86); }));

/** The part of the map you can drive, in the city's tiles, and how much more is only scenery. */
const AREA = { x: 36, y: 13.4, w: 30, h: 24.2 };
const SCENERY = 11;

export function buildBlock({ sharp = 2 } = {}) {
  const world = buildWorld();
  const x0 = (AREA.x + TOWN.x) * T, y0 = (AREA.y + TOWN.y) * T, x1 = x0 + AREA.w * T, y1 = y0 + AREA.h * T;
  const area = { x0, y0, x1, y1 }, far = { x0: x0 - SCENERY * T, y0: y0 - SCENERY * T, x1: x1 + SCENERY * T, y1: y1 + SCENERY * T };
  const inside = (b, a) => b.x1 > a.x0 && b.x0 < a.x1 && b.y1 > a.y0 && b.y0 < a.y1;
  world.offMap = (x, y) => x < x0 + 6 || y < y0 + 6 || x > x1 - 6 || y > y1 - 6;

  const rng = makeRng(1942);
  const art = world.art.filter((a) => inside(a.box, far));
  const banks = barricades(world, area, rng);
  world.nav = buildNav(world, CHASE_LINE - 1);

  const block = { world, area, far, prisms: [], fires: [], ground: null };
  const ground = block.ground = terrain(art, area);
  const build = { rng, ground, prisms: block.prisms, world, cells: new Map() };
  for (const a of art) { STAND[a.kind]?.(a, build); }
  for (const b of banks) { heap({ poly: b, tone: 4, tall: 2.5, steep: true }, build); }
  litter(art, build);
  block.fires = world.fires.filter((f) => f.x > far.x0 && f.x < far.x1 && f.y > far.y0 && f.y < far.y1).map((f) => ({ x: f.x / M, z: f.y / M, y: topAt(block, f.x / M, f.y / M), k: f.k }));

  const group = new Group();
  const stone = masonry();
  for (const m of build.cells.values()) {
    const mesh = new Mesh(m.geometry(), stone);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.add(...land(world, art, area, far, ground, sharp), skyline(far));
  group.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  block.group = group;
  return block;
}

/* ------------------------------------------------------------------ what stops a shell */

const prism = (poly, h, kind, low = false) => {
  const p = poly.map(([x, y]) => [x / M, y / M]), b = bbox(p);
  return { poly: p, h, kind, low, x0: b.x0, z0: b.y0, x1: b.x1, z1: b.y1 };
};

function topAt(block, x, z) {
  let h = 0;
  for (const p of block.prisms) { if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1 && insideConvex(p.poly, x, z)) { h = Math.max(h, p.h * 0.6); } }
  return h;
}

/**
 * The first thing standing in the way of a straight line, from `o` along unit `d` for `max` m:
 * { t, x, y, z, nx, ny, nz, prism } or null. `prism` is null where it is the ground.
 */
export function ray(block, o, d, max, { ground = true, skipLow = false } = {}) {
  let best = max, hit = null, n = null;
  const ex = o.x + d.x * max, ez = o.z + d.z * max;
  const ax = Math.min(o.x, ex), bx = Math.max(o.x, ex), az = Math.min(o.z, ez), bz = Math.max(o.z, ez);
  for (const p of block.prisms) {
    if (p.x1 < ax || p.x0 > bx || p.z1 < az || p.z0 > bz || (skipLow && p.low)) { continue; }
    let near = -Infinity, end = Infinity, nx = 0, nz = 0;
    const q = p.poly;
    for (let i = 0; i < q.length; i++) {
      const [px, pz] = q[i], [rx, rz] = q[(i + 1) % q.length];
      const ox = rz - pz, oz = -(rx - px);                                  // outward: outlines run clockwise on the map
      const dist = (o.x - px) * ox + (o.z - pz) * oz, rate = d.x * ox + d.z * oz;
      if (Math.abs(rate) < 1e-9) { if (dist > 0) { near = Infinity; break; } continue; }
      const t = -dist / rate;
      if (rate < 0) { if (t > near) { near = t; nx = ox; nz = oz; } } else if (t < end) { end = t; }
    }
    if (near > end || end < 0 || near > best) { continue; }
    if (near >= 0 && o.y + d.y * near < p.h) {
      best = near; hit = p; const l = Math.hypot(nx, nz) || 1; n = [nx / l, 0, nz / l];
    } else if (d.y < 0) {
      const t = (p.h - o.y) / d.y;
      if (t >= Math.max(0, near) && t < end && t < best) { best = t; hit = p; n = [0, 1, 0]; }
    }
  }
  if (ground && d.y < 0.02) {
    // walk down to it in steps; it is nearly flat
    const g = block.ground;
    if (o.y + d.y * best < 1.2) {
      let t = d.y < -1e-4 ? clamp((0.7 - o.y) / d.y, 0, best) : 0, last = t;
      for (; t <= best; t += 0.6) {
        if (o.y + d.y * t < g.height(o.x + d.x * t, o.z + d.z * t)) {
          let a = last, b = t;
          for (let i = 0; i < 8; i++) { const c = (a + b) / 2; if (o.y + d.y * c < g.height(o.x + d.x * c, o.z + d.z * c)) { b = c; } else { a = c; } }
          best = b; hit = 'ground'; n = [0, 1, 0]; break;
        }
        last = t;
        if (d.y > -1e-4 && t > 60) { break; }
      }
    }
  }
  if (!hit) { return null; }
  return { t: best, x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best, nx: n[0], ny: n[1], nz: n[2], prism: hit === 'ground' ? null : hit };
}

/** Rubble across every street that leaves the area, and along whatever else of its edge is open. */
function barricades(world, a, rng) {
  const out = [], step = 6 * M, thick = 3.2 * M;
  const sides = [[a.x0, a.y0, a.x1, a.y0, 0, 1], [a.x0, a.y1, a.x1, a.y1, 0, -1], [a.x0, a.y0, a.x0, a.y1, 1, 0], [a.x1, a.y0, a.x1, a.y1, -1, 0]];
  for (const [ax, ay, bx, by, nx, ny] of sides) {
    const len = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / len, dy = (by - ay) / len;
    for (let s = step / 2; s < len; s += step) {
      const x = ax + dx * s + nx * thick * 0.4, y = ay + dy * s + ny * thick * 0.4;
      const ends = [-1, 0, 1].map((k) => world._hit(x + dx * k * step * 0.4, y + dy * k * step * 0.4, (q) => !q.low));
      if (ends.every(Boolean)) { continue; }
      const p = rectPoly(x, y, step * rng.range(1.0, 1.14), thick * rng.range(0.9, 1.2), Math.atan2(dy, dx) + rng.range(-0.06, 0.06));
      world.addSolid(p); out.push(p);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ the ground */

function terrain(art, area) {
  const dents = [], a = { x0: area.x0 / M, z0: area.y0 / M, x1: area.x1 / M, z1: area.y1 / M };
  for (const q of art) {
    if (q.kind === 'crater') { dents.push({ x: q.x / M, z: q.y / M, r: q.r / M, d: -Math.min(0.62, (q.r / M) * 0.17) }); }
    if (q.kind === 'rubble') { dents.push({ x: q.x / M, z: q.y / M, r: (q.r / M) * 0.9, d: 0.22 }); }
  }
  // filed by 8 m squares: this is asked for tens of thousands of times
  const S = 8, files = new Map();
  for (const q of dents) {
    const R = q.r * 1.45;
    for (let i = Math.floor((q.x - R) / S); i <= Math.floor((q.x + R) / S); i++) { for (let j = Math.floor((q.z - R) / S); j <= Math.floor((q.z + R) / S); j++) { const k = i * 4096 + j; if (!files.has(k)) { files.set(k, []); } files.get(k).push(q); } }
  }
  const none = [];
  return {
    height(x, z) {
      const edge = Math.min(x - a.x0, a.x1 - x, z - a.z0, a.z1 - z);
      if (edge <= 0) { return 0; }
      let h = (Math.sin(x * 0.21 + z * 0.13) + Math.sin(z * 0.27 - x * 0.09 + 2)) * 0.05;
      for (const q of files.get(Math.floor(x / S) * 4096 + Math.floor(z / S)) || none) {
        const dx = x - q.x, dz = z - q.z, R = q.r * 1.45;
        if (dx > R || dx < -R || dz > R || dz < -R) { continue; }
        const k = Math.hypot(dx, dz) / q.r;
        if (q.d > 0) { if (k < 1) { h += q.d * (1 - k * k); } }
        else if (k < 1) { h += q.d * (1 - k * k) + 0.09 * k * k; }
        else if (k < 1.45) { h += 0.09 * (1 - (k - 1) / 0.45); }
      }
      return h * Math.min(1, edge / 4);
    },
  };
}

/** Fine value noise and wear, worked out in the shader from where a point is, so nothing looks smooth up close. */
const NOISE = `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }`;

function worn(material, body) {
  material.customProgramCacheKey = () => body;
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = position; vWn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vWn;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${body}`);
  };
  return material;
}

function masonry() {
  return worn(new MeshLambertMaterial({ vertexColors: true }), `
    { float up = abs(vWn.y);
      vec2 uv = up > 0.6 ? vWp.xz : vec2(dot(vWp.xz, normalize(vec2(-vWn.z, vWn.x) + 1e-5)), vWp.y);
      float far = clamp(1.0 - length(fwidth(uv)) * 9.0, 0.0, 1.0);
      float stain = vn(uv * 0.45) * 0.55 + vn(uv * 1.7 + 9.0) * 0.45;
      float k = 0.80 + 0.36 * stain + (vn(uv * 9.0) - 0.5) * 0.16 * far;
      if (up < 0.12) {
        vec2 b = vec2(uv.x / 0.62, uv.y / 0.27); b.x += 0.5 * mod(floor(b.y), 2.0); vec2 f = fract(b);
        float bare = smoothstep(0.46, 0.60, vn(uv * 0.33 + 31.0));
        float gap = max(step(0.90, f.x), step(0.84, f.y));
        k *= mix(1.0, mix(0.94 + 0.16 * h21(floor(b)), 0.70, gap), far * (0.25 + 0.75 * bare));
        k *= 0.74 + 0.26 * smoothstep(0.0, 1.6, vWp.y);
      }
      diffuseColor.rgb *= k; }`);
}

/** The 2D game's own ground painting, laid on the bumps. */
function land(world, art, area, far, ground, sharp) {
  const flat = new Set(['floor', 'rubble', 'chevron', 'track', 'redstar', 'ring', 'glow', 'river', 'rails', 'bridge', 'scorch']);
  const painter = new Ground({ ...world, art: art.filter((a) => flat.has(a.kind)) });
  const c = document.createElement('canvas');
  c.width = Math.round((far.x1 - far.x0) * sharp); c.height = Math.round((far.y1 - far.y0) * sharp);
  const g = c.getContext('2d', { alpha: false });
  const sx = c.width / (far.x1 - far.x0), sy = c.height / (far.y1 - far.y0);
  g.setTransform(sx, 0, 0, sy, -far.x0 * sx, -far.y0 * sy);
  painter.paint(g, far.x0, far.y0, far.x1, far.y1);
  setts(g, world, far); scorch(g, art);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  const mat = worn(new MeshLambertMaterial({ map }), `
    { vec2 uv = vWp.xz; float w = length(fwidth(uv)), near = clamp(1.0 - w * 7.0, 0.0, 1.0);
      float k = 0.90 + 0.20 * vn(uv * 0.8) + (vn(uv * 6.0) - 0.5) * 0.26 * near + (vn(uv * 23.0) - 0.5) * 0.24 * clamp(1.0 - w * 22.0, 0.0, 1.0);
      diffuseColor.rgb *= k * 0.94; }`);

  const F = { x0: far.x0 / M, z0: far.y0 / M, x1: far.x1 / M, z1: far.y1 / M }, A = { x0: area.x0 / M, z0: area.y0 / M, x1: area.x1 / M, z1: area.y1 / M };
  const patch = (ax, az, bx, bz, nx, nz, hill) => {
    const pos = [], nor = [], uv = [], idx = [];
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = ax + ((bx - ax) * i) / nx, z = az + ((bz - az) * j) / nz, e = 0.3;
        pos.push(x, hill ? ground.height(x, z) : 0, z);
        if (hill) { const gx = (ground.height(x + e, z) - ground.height(x - e, z)) / (2 * e), gz = (ground.height(x, z + e) - ground.height(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz); nor.push(-gx / l, 1 / l, -gz / l); } else { nor.push(0, 1, 0); }
        uv.push((x - F.x0) / (F.x1 - F.x0), 1 - (z - F.z0) / (F.z1 - F.z0));
        if (i < nx && j < nz) { const q = j * (nx + 1) + i; idx.push(q, q + nx + 1, q + 1, q + 1, q + nx + 1, q + nx + 2); }
      }
    }
    const b = new BufferGeometry();
    b.setAttribute('position', new Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new Float32BufferAttribute(nor, 3)); b.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    b.setIndex(idx);
    const m = new Mesh(b, mat); m.receiveShadow = true;
    return m;
  };
  const out = [], W = A.x1 - A.x0, H = A.z1 - A.z0, nx = 4, nz = 3;
  for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { const w = W / nx, h = H / nz; out.push(patch(A.x0 + i * w, A.z0 + j * h, A.x0 + (i + 1) * w, A.z0 + (j + 1) * h, Math.round(w / 0.8), Math.round(h / 0.8), true)); } }
  out.push(patch(F.x0, F.z0, F.x1, A.z0, 1, 1), patch(F.x0, A.z1, F.x1, F.z1, 1, 1), patch(F.x0, A.z0, A.x0, A.z1, 1, 1), patch(A.x1, A.z0, F.x1, A.z1, 1, 1));
  // and plain ground out to where the haze takes over
  const plain = new Mesher(), R = 420, cx = (F.x0 + F.x1) / 2, cz = (F.z0 + F.z1) / 2;
  plain.quad([cx - R, -0.9, cz - R], [cx + R, -0.9, cz - R], [cx + R, -0.9, cz + R], [cx - R, -0.9, cz + R], [0, 1, 0], '#b9b2a2');
  out.push(new Mesh(plain.geometry(), new MeshLambertMaterial({ vertexColors: true })));
  return out;
}

/** Paving stones on the streets: at eye level the map's stripes aren't enough. */
function setts(g, world, far) {
  const c = document.createElement('canvas'), rng = makeRng(5); c.width = c.height = 128;
  const q = c.getContext('2d');
  for (let j = 0; j < 16; j++) { for (let i = 0; i < 16; i++) { const v = rng(); q.fillStyle = v < 0.5 ? `rgba(40,36,30,${0.05 + v * 0.3})` : `rgba(235,228,212,${(v - 0.5) * 0.36})`; q.fillRect(i * 8 + (j % 2) * 4, j * 8, 7, 7); q.fillStyle = 'rgba(34,31,26,0.34)'; q.fillRect(i * 8 + (j % 2) * 4 + 7, j * 8, 1, 8); q.fillRect(i * 8, j * 8 + 7, 8, 1); } }
  const pat = g.createPattern(c, 'repeat'); pat.setTransform(new DOMMatrix().scale(0.26));
  g.lineCap = 'butt'; g.strokeStyle = pat;
  for (const r of world.roads) { if (r.dirt || r.line.box.x1 < far.x0 || r.line.box.x0 > far.x1 || r.line.box.y1 < far.y0 || r.line.box.y0 > far.y1) { continue; } g.lineWidth = r.hw * 2 - 3; g.beginPath(); for (const p of r.line) { g.lineTo(p.x, p.y); } g.stroke(); }
}

/** Craters are real holes here; they only need their soot. */
function scorch(g, art) {
  for (const a of art) {
    if (a.kind !== 'crater') { continue; }
    const r = a.r * 1.9, q = g.createRadialGradient(a.x, a.y, 0, a.x, a.y, r);
    for (const [k, c] of [[0, 'rgba(52,45,36,0.72)'], [0.38, 'rgba(70,61,49,0.62)'], [0.56, 'rgba(104,93,76,0.4)'], [0.72, 'rgba(120,109,91,0.2)'], [1, 'rgba(120,109,91,0)']]) { q.addColorStop(k, c); }
    g.fillStyle = q; g.fillRect(a.x - r, a.y - r, r * 2, r * 2);
    const rng = makeRng(Math.floor(a.seed * 1e9) || 1); g.strokeStyle = 'rgba(66,57,45,0.22)'; g.lineWidth = a.r * 0.12;
    for (let i = 0; i < 11; i++) { const t = (i / 11) * TAU + rng() * 0.4, l = rng.range(1.2, 2.2) * a.r; g.beginPath(); g.moveTo(a.x + Math.cos(t) * a.r * 0.8, a.y + Math.sin(t) * a.r * 0.8); g.lineTo(a.x + Math.cos(t) * l, a.y + Math.sin(t) * l); g.stroke(); }
  }
}

/** The rest of the city, as shapes in the haze. */
function skyline(far) {
  const m = new Mesher(), rng = makeRng(7), cx = (far.x0 + far.x1) / 2 / M, cz = (far.y0 + far.y1) / 2 / M, rx = (far.x1 - far.x0) / 2 / M, rz = (far.y1 - far.y0) / 2 / M;
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * TAU + rng() * 0.05, k = rng.range(1.02, 1.9), c = Math.cos(a), s = Math.sin(a), e = Math.min(rx / Math.abs(c || 1e-6), rz / Math.abs(s || 1e-6));
    const x = cx + c * (e * k + 10), z = cz + s * (e * k + 10), w = rng.range(8, 20), d = rng.range(8, 14), h = rng.range(5, 13), tone = shade(TONES[rng.int(0, 4)][0], 0.62);
    m.box(-w / 2, 0, 0, h, -d / 2, d / 2, tone, { turn: a + 1.57 + rng.range(-0.3, 0.3), at: [x, 0, z] });
    m.box(0, w / 2, 0, h * rng.range(0.4, 1.1), -d / 2, d / 2, tone, { turn: a + 1.57, at: [x, 0, z] });
  }
  return new Mesh(m.geometry(), new MeshLambertMaterial({ vertexColors: true }));
}

/* ------------------------------------------------------------------ what stands on it */

/** Meshes are cut up by 40 m squares, so what is behind you isn't drawn. */
const cell = (b, x, z) => { const k = `${Math.floor(x / 40)},${Math.floor(z / 40)}`; let m = b.cells.get(k); if (!m) { m = new Mesher(); b.cells.set(k, m); } return m; };

const DARK = '#332e27', STEEL = '#5b5a52', RUST = '#7a4a33', WOOD = '#4c3a2a';

/**
 * A stretch of house front from p to q (m), `out` its outer side: bays of windows, floor by
 * floor, up to a broken edge that wanders between `lo` and `hi`.
 */
function front(m, rng, p, q, out, { lo, hi, thick = 0.5, tone, windows = 0.8, base = 0 }) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(L / 2.9)), w = L / n, ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L;
  const [face, light, dark] = TONES[tone] || TONES[4];
  const P = (s, y, d = 0) => [p[0] + ux * s - out[0] * d, y, p[1] + uz * s - out[1] * d];
  const O = [out[0], 0, out[1]], I = [-out[0], 0, -out[1]], R = [ux, 0, uz], L_ = [-ux, 0, -uz], UP = [0, 1, 0], DN = [0, -1, 0];
  let h = rng.range(lo, hi);
  const tops = Array.from({ length: n }, () => { h = clamp(h + rng.pick([-1, -0.5, 0, 0, 0.4, 0.9]) * FLOOR * 0.55, lo, hi); return h; });
  let edge = 0;                                                          // height of the bay before, at the join
  for (let i = 0; i < n; i++) {
    const s0 = i * w, s1 = s0 + w, H = tops[i], tint = rng.range(0.92, 1.06);
    const paint = (y) => shade(face, tint * (y < 0.1 ? 0.72 : 1));
    const inner = shade(dark, 0.62);
    for (let f = 0; f * FLOOR < H - 0.2; f++) {
      const y0 = f * FLOOR + (f ? 0 : base), y1 = Math.min(H, (f + 1) * FLOOR), whole = y1 - f * FLOOR > FLOOR - 0.02;
      if (whole && rng() < windows) {
        const ww = Math.min(1.25, w * 0.46), a = s0 + (w - ww) / 2, b = a + ww, sill = f ? y0 + 0.85 : f * FLOOR + 1.05, lint = f * FLOOR + 2.6, soot = rng() < 0.45 ? shade(face, 0.42) : paint(9);
        const c0 = paint(y0), c1 = paint(9);
        m.quad(P(s0, y0), P(a, y0), P(a, y1), P(s0, y1), O, c0, c0, c1, c1); m.quad(P(b, y0), P(s1, y0), P(s1, y1), P(b, y1), O, c0, c0, c1, c1);
        m.quad(P(a, y0), P(b, y0), P(b, sill), P(a, sill), O, c0, c0, c1, c1); m.quad(P(a, lint), P(b, lint), P(b, y1), P(a, y1), O, soot, soot, c1, c1);
        for (const [x, y, x2, y2] of [[s0, y0, a, y1], [b, y0, s1, y1], [a, y0, b, sill], [a, lint, b, y1]]) { m.quad(P(x, y, thick), P(x2, y, thick), P(x2, y2, thick), P(x, y2, thick), I, inner); }
        const rev = shade(dark, 0.85);
        m.quad(P(a, sill), P(a, sill, thick), P(a, lint, thick), P(a, lint), R, rev); m.quad(P(b, sill), P(b, sill, thick), P(b, lint, thick), P(b, lint), L_, rev);
        m.quad(P(a, sill), P(b, sill), P(b, sill, thick), P(a, sill, thick), UP, light); m.quad(P(a, lint), P(b, lint), P(b, lint, thick), P(a, lint, thick), DN, rev);
        // a sill that juts out, and on the ground floor darkness behind
        m.quad(P(a - 0.12, sill, -0.12), P(b + 0.12, sill, -0.12), P(b + 0.12, sill, 0), P(a - 0.12, sill, 0), UP, light);
        m.quad(P(a - 0.12, sill - 0.14, -0.12), P(b + 0.12, sill - 0.14, -0.12), P(b + 0.12, sill, -0.12), P(a - 0.12, sill, -0.12), O, light);
        if (!f || rng() < 0.35) { m.quad(P(a, sill, thick * 0.8), P(b, sill, thick * 0.8), P(b, lint, thick * 0.8), P(a, lint, thick * 0.8), O, DARK); }
      } else {
        const hl = whole ? y1 : clamp(H + rng.range(-0.7, 0.5), y0 + 0.1, y1 + 0.4), hr = whole ? y1 : clamp(H + rng.range(-0.7, 0.5), y0 + 0.1, y1 + 0.4), xm = s0 + w * rng.range(0.3, 0.7), hm = whole ? y1 : clamp(H + rng.range(-0.9, 0.6), y0 + 0.1, y1 + 0.4);
        const c0 = paint(y0), c1 = paint(9);
        for (const [a, ha, b, hb] of [[s0, hl, xm, hm], [xm, hm, s1, hr]]) {
          m.quad(P(a, y0), P(b, y0), P(b, hb), P(a, ha), O, c0, c0, c1, c1); m.quad(P(a, y0, thick), P(b, y0, thick), P(b, hb, thick), P(a, ha, thick), I, inner);
          if (!whole) { m.quad(P(a, ha), P(b, hb), P(b, hb, thick), P(a, ha, thick), UP, shade(light, 0.9)); }
        }
      }
      if (whole && f) { m.quad(P(s0, y0 - 0.12, -0.1), P(s1, y0 - 0.12, -0.1), P(s1, y0 + 0.12, -0.1), P(s0, y0 + 0.12, -0.1), O, light); m.quad(P(s0, y0 + 0.12, -0.1), P(s1, y0 + 0.12, -0.1), P(s1, y0 + 0.12), P(s0, y0 + 0.12), UP, light); }
    }
    if (Math.abs(H % FLOOR) < 0.21 || H % FLOOR > FLOOR - 0.03) { m.quad(P(s0, H), P(s1, H), P(s1, H, thick), P(s0, H, thick), UP, light); }
    // the broken end of a wall that stands higher than its neighbour
    if (H > edge) { m.quad(P(s0, Math.max(0, edge - 0.9)), P(s0, Math.max(0, edge - 0.9), thick), P(s0, H, thick), P(s0, H), L_, dark); }
    if (H < edge) { m.quad(P(s0, Math.max(0, H - 0.9)), P(s0, Math.max(0, H - 0.9), thick), P(s0, edge, thick), P(s0, edge), R, dark); }
    edge = H;
  }
  m.quad(P(L, 0), P(L, 0, thick), P(L, edge, thick), P(L, edge), R, dark);
  return Math.min(...tops);
}

const metres = (poly) => poly.map(([x, y]) => [x / M, y / M]);
const middle = (p) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

/** A pile: steep enough at the foot that what you see is what stops you. */
function heap({ poly, tone = 4, tall, steep }, b) {
  const p = metres(poly), [cx, cz] = middle(p), m = cell(b, cx, cz), rng = b.rng, [face, , dark] = TONES[tone] || TONES[4];
  const size = Math.min(...p.map(([x, z]) => Math.hypot(x - cx, z - cz))), H = tall || clamp(size * 0.7, 2.4, 3.6);
  const pts = [];
  p.forEach(([x, z], i) => { const [qx, qz] = p[(i + 1) % p.length], n = Math.max(1, Math.round(Math.hypot(qx - x, qz - z) / 1.6)); for (let k = 0; k < n; k++) { pts.push([x + ((qx - x) * k) / n, z + ((qz - z) * k) / n]); } });
  const rings = [[1.02, 0], [0.86, 0.55], [0.6, 0.86], [0.28, 1]].map(([k, h], r) => pts.map(([x, z]) => {
    const j = r ? rng.range(0.9, 1.06) : 1;
    return [cx + (x - cx) * k * j, h * H * (r ? rng.range(0.78, 1.1) : 1) - (r ? 0 : 0.2), cz + (z - cz) * k * j];
  }));
  const dust = '#8f8779', col = () => mix(rng.pick([face, dark, dust, '#a59d8e', '#6d665a']), dust, 0.62);
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length, c = shade(col(), r ? 1 : 0.86), o = [rings[r][i][0] - cx, 1.5, rings[r][i][2] - cz];
      m.tri(rings[r][i], rings[r][j], rings[r + 1][j], o, c); m.tri(rings[r][i], rings[r + 1][j], rings[r + 1][i], o, shade(col(), r ? 1 : 0.9));
    }
  }
  m.fan(rings[3], [0, 1, 0], mix(face, dust, 0.5));
  for (let i = 0; i < pts.length * 1.6; i++) {
    const [x, z] = rng.pick(pts), k = rng.range(0.35, 1.03), y = k > 0.86 ? 0 : H * (k > 0.6 ? 0.6 : 0.85);
    m.stone(cx + (x - cx) * k, y, cz + (z - cz) * k, rng.range(0.2, 0.6), col(), rng);
  }
  for (let i = 0; i < 4; i++) {
    const [x, z] = rng.pick(pts), k = rng.range(0.2, 0.7), l = rng.range(1.6, 3.6);
    m.box(-l / 2, l / 2, -0.09, 0.09, -0.12, 0.12, rng() < 0.6 ? WOOD : RUST, { turn: rng() * TAU, tilt: rng.range(0.3, 1.0), at: [cx + (x - cx) * k, H * 0.9, cz + (z - cz) * k] });
  }
  b.prisms.push(prism(poly, H * (steep ? 0.85 : 0.78), 'rubble'));
}

const STAND = {
  house(a, b) {
    const p = metres(a.poly), c = middle(p), m = cell(b, c[0], c[1]), rng = makeRng(Math.floor(a.seed * 1e9) || 1);
    if (a.open) { return; }                                     // its walls come by themselves
    const small = Math.min(a.w, a.h) / M < 9, floors = small ? 2 : rng.pick([2, 3, 3, 4]), lo = FLOOR * (small ? 1.05 : 1.3), hi = floors * FLOOR + 0.6;
    p.forEach((q, i) => {
      const r = p[(i + 1) % 4], l = Math.hypot(r[0] - q[0], r[1] - q[1]);
      front(m, rng, q, r, [(r[1] - q[1]) / l, -(r[0] - q[0]) / l], { lo, hi, tone: a.tone });
    });
    // what is left of the floors inside, and a chimney
    const at = (u, v, y) => [c[0] + (p[1][0] - p[0][0]) * u + (p[2][0] - p[1][0]) * v, y, c[1] + (p[1][1] - p[0][1]) * u + (p[2][1] - p[1][1]) * v];
    m.quad(at(-0.48, -0.48, 1), at(0.48, -0.48, 1.4), at(0.48, 0.48, 0.9), at(-0.48, 0.48, 1.5), [0, 1, 0], '#6a6255');
    for (let f = 1; f * FLOOR < lo; f++) {
      const u = rng() < 0.5 ? -0.48 : rng.range(-0.1, 0.1), y = f * FLOOR;
      if (rng() < 0.75) { m.quad(at(u, -0.48, y), at(u + 0.5, -0.48, y), at(u + 0.45, 0.48, y), at(u, 0.48, y), [0, 1, 0], '#575045'); m.quad(at(u, -0.48, y - 0.3), at(u + 0.5, -0.48, y - 0.3), at(u + 0.45, 0.48, y - 0.3), at(u, 0.48, y - 0.3), [0, -1, 0], '#3a352d'); }
    }
    if (!small) { const q = at(rng.range(-0.3, 0.3), rng.range(-0.3, 0.3), 0); m.box(-0.55, 0.55, 0, hi + rng.range(0.6, 2.2), -0.4, 0.4, TONES[a.tone]?.[2] || '#6e6a60', { turn: a.a, at: q }); }
    b.prisms.push(prism(a.poly, lo + 0.8, 'house'));
  },
  wall(a, b) {
    const p = metres(a.poly), c = middle(p), m = cell(b, c[0], c[1]), rng = makeRng(Math.floor(a.seed * 1e9) || 1);
    const t = Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]), l = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) || 1;
    const lo = a.broken ? 3.5 : 3.1, hi = a.broken ? 7.6 : 4.4;
    front(m, rng, p[0], p[1], [(p[1][1] - p[0][1]) / l, -(p[1][0] - p[0][0]) / l], { lo, hi, thick: t, tone: a.tone, windows: a.broken ? 0.7 : 0.35 });
    b.prisms.push(prism(a.poly, lo, 'wall'));
  },
  heap(a, b) { heap(a, b); },
  bags(a, b) {
    const m = cell(b, a.x / M, a.y / M), n = Math.round(a.w / M / 0.8), rng = b.rng;
    for (let r = 0; r < 4; r++) {
      for (let i = r % 2 ? 0.5 : 0; i < n - (r % 2 ? 0.5 : 0); i++) {
        if (r === 3 && rng() < 0.3) { continue; }
        for (const k of r < 2 ? [-1, 1] : [0]) {
          const s = (i + 0.5) * 0.8 - (n * 0.8) / 2, o = k * (0.5 - r * 0.1), c = Math.cos(a.a), sn = Math.sin(a.a);
          m.box(-0.38, 0.38, 0, 0.29, -0.27 - (r < 2 ? 0.14 : 0.1), 0.27 + (r < 2 ? 0.14 : 0.1), shade('#a3946c', rng.range(0.78, 1.1)), { turn: a.a + rng.range(-0.12, 0.12), at: [a.x / M + s * c - o * sn, r * 0.28 + b.ground.height(a.x / M, a.y / M) - 0.05, a.y / M + s * sn + o * c] });
        }
      }
    }
    b.prisms.push(prism(a.poly, 1.12, 'bags', true));
  },
  lowwall(a, b) {
    const m = cell(b, a.x / M, a.y / M), rng = b.rng, L = a.w / M, n = Math.max(2, Math.round(L / 1.4));
    for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n - 0.5) * L; m.box(-L / n / 2, L / n / 2, -0.2, rng.range(0.85, 1.2), -a.h / M / 2, a.h / M / 2, shade('#8f897c', rng.range(0.85, 1.08)), { turn: a.a, at: [a.x / M + Math.cos(a.a) * s, 0, a.y / M + Math.sin(a.a) * s] }); }
    b.prisms.push(prism(a.poly, 1.0, 'wall', true));
  },
  trap(a, b) {
    const m = cell(b, a.x / M, a.y / M), at = [a.x / M, 0.55, a.y / M];
    for (let i = 0; i < 3; i++) { m.box(-1.15, 1.15, -0.09, 0.09, -0.09, 0.09, RUST, { turn: (i * TAU) / 3 + a.seed * 6, tilt: 0.62, at }); }
    b.prisms.push(prism(rectPoly(a.x, a.y, 13, 13), 1.2, 'steel', true));
  },
  wreck(a, b) {
    const m = cell(b, a.x / M, a.y / M), o = { turn: a.a, at: [a.x / M, b.ground.height(a.x / M, a.y / M), a.y / M] }, c = '#37302a';
    m.box(-3.1, 3.1, 0.45, 1.45, -1.05, 1.05, c, o); m.box(-3.2, 3.2, 0.1, 0.95, -1.7, -1.1, '#2a2622', o); m.box(-3.3, 2.6, 0.1, 0.95, 1.1, 1.7, '#2a2622', o);
    m.box(-3.0, 2.2, 1.0, 1.25, -1.72, 1.72, '#443a31', o);
    m.box(-1.2, 1.1, 1.45, 2.05, -1.0, 1.0, '#3d342c', { ...o, turn: a.a + 0.5 }); m.box(1.1, 4.0, 1.62, 1.8, -0.09, 0.09, c, { ...o, turn: a.a + 0.5, tilt: -0.05 });
    b.prisms.push(prism(a.poly, 1.75, 'steel'));
  },
  tower(a, b) {
    const m = cell(b, a.x / M, a.y / M), x = a.x / M, z = a.y / M, r = a.r / M;
    m.drum(x, z, r, 0, 14, TONES[0][0], 12, r * 0.86); for (const y of [4, 9, 13.6]) { m.drum(x, z, r * 1.02, y, y + 0.5, TONES[0][2], 12); }
    m.drum(x, z, r * 1.3, 14, 19, '#8d877a', 12, r * 1.36); m.drum(x, z, r * 1.45, 19, 22.5, '#5c564b', 12, 0.4);
    b.prisms.push(prism(Array.from({ length: 12 }, (_, i) => [a.x + Math.cos((i / 12) * TAU) * a.r, a.y + Math.sin((i / 12) * TAU) * a.r]), 22, 'house'));
  },
  silos(a, b) {
    const m = cell(b, a.x / M, a.y / M);
    for (let i = 0; i < 4; i++) { m.drum(a.x / M - 9 + i * 6, a.y / M, 3.1, 0, 24 - (i === 3 ? 7 : 0), '#9a958a', 12); }
    m.box(-12, 8, 24, 28, -3, 3, '#7f7a70', { at: [a.x / M, 0, a.y / M] });
    b.prisms.push(prism(a.poly, 24, 'house'));
  },
  tree(a, b) {
    const m = cell(b, a.x / M, a.y / M), rng = makeRng(Math.floor(a.seed * 1e9) || 1), x = a.x / M, z = a.y / M, H = rng.range(4, 7);
    m.drum(x, z, 0.2, -0.2, H, '#3d352c', 6, 0.1);
    for (let i = 0; i < 7; i++) { const l = rng.range(1, 2.6); m.box(0, l, -0.05, 0.05, -0.05, 0.05, '#463d33', { turn: rng() * TAU, tilt: rng.range(0.3, 1), at: [x, H * rng.range(0.4, 0.95), z] }); }
  },
  pillar(a, b) { const m = cell(b, a.x / M, a.y / M); m.drum(a.x / M, a.y / M, a.r / M, 0, 4.4, TONES[3][0], 10); b.prisms.push(prism(rectPoly(a.x, a.y, a.r * 1.8, a.r * 1.8), 4.4, 'wall')); },
  stump(a, b) { const m = cell(b, a.x / M, a.y / M); m.drum(a.x / M, a.y / M, a.r / M, 0, 9, TONES[3][2], 12, (a.r / M) * 0.9); b.prisms.push(prism(rectPoly(a.x, a.y, a.r * 1.8, a.r * 1.8), 9, 'house')); },
};

/** Bricks underfoot, where the map has rubble, and at the foot of the houses. */
function litter(art, b) {
  const rng = b.rng;
  for (const a of art) {
    if (a.kind === 'rubble') {
      const t = TONES[a.tone] || TONES[4], x = a.x / M, z = a.y / M, m = cell(b, x, z);
      for (let i = 0; i < 6 + a.r / 2; i++) { const q = rng() * TAU, d = (a.r / M) * Math.sqrt(rng()) * 1.1, px = x + Math.cos(q) * d, pz = z + Math.sin(q) * d; m.stone(px, b.ground.height(px, pz) - 0.04, pz, rng.range(0.08, 0.3), mix(rng.pick(t), '#8f8779', 0.3), rng); }
    }
    if ((a.kind === 'house' && !a.open) || a.kind === 'wall') {
      const p = metres(a.poly), t = TONES[a.tone] || TONES[4];
      p.forEach((q, i) => {
        const r = p[(i + 1) % 4], l = Math.hypot(r[0] - q[0], r[1] - q[1]);
        for (let s = rng() * 2; s < l; s += rng.range(0.7, 3)) { const o = rng.range(0.1, 0.9), x = q[0] + ((r[0] - q[0]) * s) / l + ((r[1] - q[1]) / l) * o, z = q[1] + ((r[1] - q[1]) * s) / l - ((r[0] - q[0]) / l) * o; cell(b, x, z).stone(x, b.ground.height(x, z) - 0.05, z, rng.range(0.1, 0.38), mix(rng.pick(t), '#8f8779', 0.35), rng); }
      });
    }
  }
}

/** A small plan of the block, drawn once: for the corner of the screen. */
export function planOf(block, size) {
  const { area: a, world } = block, k = size / Math.max(a.x1 - a.x0, a.y1 - a.y0), c = document.createElement('canvas');
  c.width = Math.round((a.x1 - a.x0) * k); c.height = Math.round((a.y1 - a.y0) * k);
  const g = c.getContext('2d');
  g.fillStyle = '#d9d1b7'; g.fillRect(0, 0, c.width, c.height);
  g.setTransform(k, 0, 0, k, -a.x0 * k, -a.y0 * k);
  g.strokeStyle = '#efe9d6'; g.lineCap = 'round';
  for (const r of world.roads) { g.lineWidth = r.hw * 2; g.beginPath(); for (const p of r.line) { g.lineTo(p.x, p.y); } g.stroke(); }
  g.setTransform(k * M, 0, 0, k * M, -a.x0 * k, -a.y0 * k);
  for (const p of block.prisms) { g.fillStyle = p.low ? '#a08c5c' : '#5a5e4b'; g.beginPath(); for (const [x, z] of p.poly) { g.lineTo(x, z); } g.fill(); }
  c.k = k * M; c.ox = a.x0 / M; c.oz = a.y0 / M;
  return c;
}
