/*
 * WHAT SHELLS LEAVE ON A TANK
 * ===========================
 * A mark for every hit, by what the shell was and what became of it, as big as its caliber makes it:
 *
 *   hole, dart     it went through: black, with a bright lip of torn metal. Long where the plate was met at a slant
 *   gouge, nick    the armor held: a bright dent with the paint burst off round it, nothing black in the middle
 *   scrape         it skipped off: a long bright furrow along its way
 *   star, blown    HE: soot thrown out in rays, and a ragged hole if it went through
 *   jet, splash    HEAT: a small hole, or a pit, in a ring of soot and copper
 *   smear, stove   HESH: a broad grey smear, stove in if it went through
 *   punch          the clean hole in a skirt that it passed on its way to the armor
 *
 * A mark is not a picture hung in front of the plate. The shell is followed to the first drawn face in its way, and the faces round that spot are cut out
 * and worn a second time with the mark on them: so it lies on curves, corners and bolts alike, and goes where its part goes, hull, turret or gun. All marks
 * of a part are one mesh. The pictures are worked out once, color in one and the slope of the metal in another, so the sun falls into a hole.
 */
import { Mesh, BufferGeometry, BufferAttribute, MeshLambertMaterial, CanvasTexture, SRGBColorSpace, Vector3, Matrix4 } from './vendor/three.js';
import { KINDS } from './shells.js';
import { CELLS, paint, clamp, step } from './scarart.js';

/**
 * m across for a gun of 1 m, and the least and most; `long`: how many times as long as wide; `way`: laid along the shell's path. About as big as the real thing:
 * the hole itself comes out as wide as the shell, a dart's a third of it. They are there to be found, not to catch the eye (the owner, January 2027).
 */
const SIZE = {
  hole: { by: 4.4, least: 0.17, most: 0.85, way: true }, dart: { by: 1.9, least: 0.12, most: 0.3, way: true }, gouge: { by: 3.7, least: 0.15, most: 0.7, way: true }, nick: { by: 1.8, least: 0.12, most: 0.3, way: true },
  scrape: { by: 1.5, least: 0.07, most: 0.28, long: 5, way: true }, star: { by: 6.5, least: 0.3, most: 1.2 }, blown: { by: 6.5, least: 0.3, most: 1.2 }, jet: { by: 3.4, least: 0.2, most: 0.6 }, splash: { by: 3.4, least: 0.2, most: 0.6 },
  smear: { by: 3.6, least: 0.3, most: 0.7 }, stove: { by: 3.9, least: 0.3, most: 0.75 }, punch: { by: 2.5, least: 0.1, most: 0.48, way: true },
};
/** The oldest make room: on one tank. */
const MOST = 28;

/** Which mark a hit leaves. */
export function kindOf(result, ammo) {
  const through = result === 'through'; if (result === 'ricochet') { return 'scrape'; }
  return { he: through ? 'blown' : 'star', heat: through ? 'jet' : 'splash', hesh: through ? 'stove' : 'smear', apfsds: through ? 'dart' : 'nick' }[ammo] || (through ? 'hole' : 'gouge');
}

/* ------------------------------------------------------------------ the pictures: scarart.js */

let art = null;
/** The two pictures, as the graphics card has them. They are empty until the worker is through, `art.done` says when. */
export function paintings() {
  if (art) { return art; }
  const px = matchMedia('(pointer: coarse)').matches ? 128 : 256, n = px * 4, made = [0, 1].map((i) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = i ? '#808000' : '#3c3730'; g.fillRect(0, 0, n, n); const t = new CanvasTexture(c); t.flipY = false; t.anisotropy = 4; return { g, t }; }); made[0].t.colorSpace = SRGBColorSpace;
  const fill = (all) => [all.color, all.lie].forEach((d, i) => { made[i].g.putImageData(new ImageData(d, n, n), 0, 0); made[i].t.needsUpdate = true; });
  art = { color: made[0].t, lie: made[1].t };
  art.done = new Promise((ok) => {
    const here = () => { fill(paint(px)); ok(); };
    try { const w = new Worker(new URL(`./scarart.js${new URL(import.meta.url).search}`, import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { fill(data); ok(); w.terminate(); }; w.onerror = () => { w.terminate(); here(); }; w.postMessage(px); } catch { here(); }
  });
  return art;
}

/* ------------------------------------------------------------------ the marks of one tank */

/** Cut a flat outline of corners [x, y, z, nx, ny, nz] down to -1 to 1 along axis `k`. */
function cut(poly, k) {
  for (const s of [1, -1]) {
    const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], p = 1 - s * a[k], q = 1 - s * b[k]; if (p >= 0) { out.push(a); } if (p >= 0 !== q >= 0) { const t = p / (p - q); out.push(a.map((v, j) => v + (b[j] - v) * t)); } } poly = out; if (poly.length < 3) { return null; }
  }
  return poly;
}

export class Scars {
  /** `parts`: [{ group, geometry }]: what is drawn of the tank, each on the part it rides on. */
  constructor(look, parts) { this.list = []; this.parts = parts.map(({ group, geometry }) => { const mesh = new Mesh(new BufferGeometry(), this.paint ||= coat(look)); mesh.visible = false; mesh.receiveShadow = true; mesh.renderOrder = 1; group.add(mesh); return { group, geometry, mesh }; }); }

  /**
   * The first drawn faces a line meets, nearest first: { t, part, n }. `o` and `d` in the world, no farther than `far` m. Only faces turned toward it count.
   */
  _meets(o, d, far) {
    const out = [], inv = new Matrix4(), p = new Vector3(), v = new Vector3();
    for (const part of this.parts) {
      const a = part.geometry.attributes.position?.array; if (!a) { continue; } inv.copy(part.group.matrixWorld).invert(); p.copy(o).applyMatrix4(inv); v.copy(d).transformDirection(inv);
      for (let i = 0; i < a.length; i += 9) {
        const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2], wx = a[i + 6] - a[i], wy = a[i + 7] - a[i + 1], wz = a[i + 8] - a[i + 2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, k = nx * v.x + ny * v.y + nz * v.z; if (k > -1e-9) { continue; }
        const sx = a[i] - p.x, sy = a[i + 1] - p.y, sz = a[i + 2] - p.z, t = (sx * nx + sy * ny + sz * nz) / k; if (t < 0 || t > far) { continue; }
        const qx = v.y * sz - v.z * sy, qy = v.z * sx - v.x * sz, qz = v.x * sy - v.y * sx, b = -(wx * qx + wy * qy + wz * qz) / k, c = (ux * qx + uy * qy + uz * qz) / k; if (b < -1e-4 || c < -1e-4 || b + c > 1.0001) { continue; }
        out.push({ t, part, n: [nx, ny, nz] });
      }
    }
    return out.sort((a, b) => a.t - b.t);
  }

  /** A hit at `p`, on a plate that faces `n`, by a shell going `d`: all in the world. `sheets`: how many it passed first that were no track. */
  add(p, n, d, { result, ammo, gun, sheets = 0 }) {
    const way = d.clone().normalize(), back = 0.5, from = p.clone().addScaledVector(way, -back), kind = kindOf(result, ammo); let all = this._meets(from, way, back + 1.1), tilt = way;
    // the drawn shape can lie a little inside the one that stops shells: then straight down onto it
    if (!all.length) { tilt = n.clone().negate(); all = this._meets(p.clone().addScaledVector(n, 0.5), tilt, 1.6); if (!all.length) { return; } }
    const o = tilt === way ? from : p.clone().addScaledVector(n, 0.5), next = sheets && result !== 'ricochet' ? all.find((q) => q.t > all[0].t + 0.1) : null; if (!next) { this._put(kind, all[0], o, tilt, way, gun); return; }
    // solid shot punches the sheet and does its work behind it; the others go off on the sheet, and only what goes through marks the armor
    if (KINDS[ammo]?.solid) { this._put('punch', all[0], o, tilt, way, gun); this._put(kind, next, o, tilt, way, gun); } else { this._put(kindOf('stopped', ammo), all[0], o, tilt, way, gun); if (result === 'through') { this._put('dart', next, o, tilt, way, gun); } }
  }

  _put(kind, { t, part, n }, o, along, way, gun) {
    const s = SIZE[kind], inv = new Matrix4().copy(part.group.matrixWorld).invert(), at = o.clone().addScaledVector(along, t).applyMatrix4(inv), N = new Vector3(...n).normalize(), v = way.clone().transformDirection(inv);
    const wide = clamp((s.by * gun) / 1000, s.least, s.most), slant = Math.min(1, Math.abs(N.dot(v))), long = wide * (s.long || (s.way ? clamp(1 / Math.max(0.3, slant), 1, 1.7) : 1));
    const U = v.clone().addScaledVector(N, -v.dot(N)); if (!s.way || U.length() < 0.15) { const a = Math.random() * 6.283, e = Math.abs(N.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0), x = e.cross(N).normalize(), y = N.clone().cross(x); U.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a)); } U.normalize();
    const V = N.clone().cross(U), flip = Math.random() < 0.5 ? -1 : 1, deep = clamp(Math.max(wide, long * 0.5) * 0.5, 0.08, 0.5); if (kind === 'scrape') { at.addScaledVector(U, long * 0.36); }
    const cells = CELLS[kind], cell = cells[Math.floor(Math.random() * cells.length)], ax = [U, V, N].map((e, k) => { const h = [long / 2, wide / 2, deep][k]; return [e.x / h, e.y / h, e.z / h, -(e.x * at.x + e.y * at.y + e.z * at.z) / h]; }), a = part.geometry.attributes.position.array, g = part.geometry.attributes.normal.array, pos = [], nor = [], uv = [], dir = [], R = Math.hypot(long / 2, wide / 2, deep);
    for (let i = 0; i < a.length; i += 9) {
      if (Math.min(a[i], a[i + 3], a[i + 6]) > at.x + R || Math.max(a[i], a[i + 3], a[i + 6]) < at.x - R || Math.min(a[i + 1], a[i + 4], a[i + 7]) > at.y + R || Math.max(a[i + 1], a[i + 4], a[i + 7]) < at.y - R || Math.min(a[i + 2], a[i + 5], a[i + 8]) > at.z + R || Math.max(a[i + 2], a[i + 5], a[i + 8]) < at.z - R) { continue; }
      const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2], wx = a[i + 6] - a[i], wy = a[i + 7] - a[i + 1], wz = a[i + 8] - a[i + 2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, face = (nx * N.x + ny * N.y + nz * N.z) / (Math.hypot(nx, ny, nz) || 1); if (face < 0.12) { continue; }
      // each corner: where it is in the mark's own box, its place, its normal
      let poly = [0, 3, 6].map((k) => { const x = a[i + k], y = a[i + k + 1], z = a[i + k + 2]; return [...ax.map((e) => e[0] * x + e[1] * y + e[2] * z + e[3]), x, y, z, g[i + k], g[i + k + 1], g[i + k + 2]]; });
      for (const k of [0, 1, 2]) { poly = poly && cut(poly, k); } if (!poly) { continue; }
      for (let c = 1; c < poly.length - 1; c++) { for (const q of [poly[0], poly[c], poly[c + 1]]) { pos.push(q[3], q[4], q[5]); nor.push(q[6], q[7], q[8]); uv.push(((cell % 4) + 0.5 + q[0] * 0.5) / 4, ((cell >> 2) + 0.5 + q[1] * flip * 0.5) / 4, step(0.12, 0.5, face) * (1 - step(0.6, 1, Math.abs(q[2])))); dir.push(U.x, U.y, U.z, flip); } }
      if (pos.length > 9000) { break; }
    }
    if (!pos.length) { return; } this.list.push({ part, pos, nor, uv, dir }); let old = null; if (this.list.length > MOST) { old = this.list.shift(); } this._sew(part); if (old && old.part !== part) { this._sew(old.part); }
  }

  /** All marks of a part into one mesh. */
  _sew(part) {
    const all = this.list.filter((m) => m.part === part), g = new BufferGeometry(); part.mesh.geometry.dispose(); part.mesh.geometry = g; part.mesh.visible = all.length > 0;
    for (const [name, key, size] of [['position', 'pos', 3], ['normal', 'nor', 3], ['at', 'uv', 3], ['along', 'dir', 4]]) { const out = new Float32Array(all.reduce((s, m) => s + m[key].length, 0)); let i = 0; for (const m of all) { out.set(m[key], i); i += m[key].length; } g.setAttribute(name, new BufferAttribute(out, size)); } g.computeBoundingSphere();
  }

  clear() { if (!this.list.length) { return; } this.list = []; for (const p of this.parts) { this._sew(p); } }
}

/** The paint of the marks: lit as the plate under them is, burnt black and flashing with it. */
function coat(look) {
  const m = new MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }); m.customProgramCacheKey = () => 'tank scars';
  m.onBeforeCompile = (s) => {
    const { color, lie } = paintings(); Object.assign(s.uniforms, { uChar: look.char, uFlash: look.flash, uColor: { value: color }, uLie: { value: lie } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 at; attribute vec4 along; varying vec3 vAt; varying vec4 vAlong;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = at; vAlong = vec4(normalMatrix * along.xyz, along.w);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec4 vAlong; uniform sampler2D uColor, uLie; uniform float uChar, uFlash;')
      .replace('#include <map_fragment>', `// a mark only a few pixels across fades out: it would flicker
        vec3 lie = texture2D(uLie, vAt.xy).rgb; vec2 wide = fwidth(vAt.xy) * 4.0; diffuseColor = vec4(texture2D(uColor, vAt.xy).rgb, lie.b * vAt.z * (1.0 - smoothstep(0.16, 0.45, min(wide.x, wide.y)))); if (diffuseColor.a < 0.01) discard;
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, diffuseColor.rgb * 0.3, uChar), vec3(1.0, 0.93, 0.8), uFlash);`)
      .replace('#include <normal_fragment_maps>', `{ vec3 T = normalize(vAlong.xyz - normal * dot(normal, vAlong.xyz)), B = cross(normal, T) * vAlong.w; vec2 q = lie.rg * 2.0 - 1.0; normal = normalize(T * q.x + B * q.y + normal * sqrt(max(0.05, 1.0 - dot(q, q)))); }`);
  };
  return m;
}
