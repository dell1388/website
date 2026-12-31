/*
 * THE PEAK
 * ========
 * What the forest's mountain (MOUNTAIN, hills.js) goes on to past the edge of the map: crags no tank could climb, there to be
 * looked at, seen through the haze from far off. They start where the map ends, at its own height. Shells stop at them.
 */
import { Mesh, MeshLambertMaterial, BufferGeometry, Float32BufferAttribute, Color } from './vendor/three.js';
import { MOUNTAIN } from './hills.js';

const DEEP = 260, HALF = 235, S = 6;                        // m it goes on for, m to either side, m between its points
const TOPS = [[96, -6, 128, 78], [132, 66, 92, 70], [118, -84, 80, 70], [62, 40, 52, 42], [54, -50, 44, 44], [170, 10, 105, 90]];          // [m past the edge, m aside, m high, m wide]

const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
/** Sharp along the top, as rock breaks. */
const crag = (x, y) => (1 - Math.abs(noise(x, y) * 2 - 1)) * 0.62 + (1 - Math.abs(noise(x * 2.3 + 9, y * 2.3) * 2 - 1)) * 0.38;

/** `edge`: m, where the map ends in the east. */
export function peak(ground, edge) {
  const Z = MOUNTAIN.y * 5, nx = Math.round(DEEP / S), nz = Math.round((HALF * 2) / S), at = [], pos = [], col = [], c = new Color();
  for (let j = 0; j <= nz; j++) {
    const z0 = Z - HALF + j * S, foot = ground.hill(edge - 2, z0);
    for (let i = 0; i <= nx; i++) {
      const s = i * S, w = i && i < nx && j && j < nz ? S * 0.32 : 0, x = edge - 1 + s + (hash(i, j) - 0.5) * w * 2, z = z0 + (hash(j, i + 40) - 0.5) * w * 2, aside = z - Z;
      let y = 0; for (const [a, b, h, r] of TOPS) { const d = Math.hypot(s - a, (aside - b) * 0.9) / r; if (d < 2.2) { y = Math.max(y, h * Math.max(0, 1 - d * 0.62) ** 1.25); } }
      const in_ = Math.min(1, s / 46), out = Math.min(1, (DEEP - s) / 60) * Math.min(1, (HALF - Math.abs(aside)) / 50);
      y = (y * (0.62 + 0.55 * crag(x * 0.021, z * 0.021)) + 5 * (noise(x * 0.09, z * 0.09) - 0.4)) * in_ * out;
      at.push([x, foot * Math.max(0, 1 - s / 150) * Math.max(0, 1 - s / 400) + y - 2.6 * (1 - Math.max(0, 1 - s / 30)) - 0.15, z]);
    }
  }
  const face = (a, b, d) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], up = Math.abs(n[1]) / Math.hypot(...n);
    const y = (a[1] + b[1] + d[1]) / 3, t = hash(a[0] * 3.1, a[2] * 1.7), snow = up + (t - 0.5) * 0.16 + Math.min(0.08, y * 0.0012) > 0.76;
    c.set(snow ? '#e3e0d6' : t > 0.6 ? '#7e7a72' : t > 0.25 ? '#706d67' : '#8b867b').multiplyScalar(0.94 + t * 0.1);
    for (const p of [a, b, d]) { pos.push(...p); col.push(c.r, c.g, c.b); }
  };
  for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) { const o = j * (nx + 1) + i, a = at[o], b = at[o + 1], d = at[o + nx + 1], e = at[o + nx + 2]; if ((i + j) % 2) { face(a, d, b); face(b, d, e); } else { face(a, d, e); face(a, e, b); } } }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('color', new Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const mat = new MeshLambertMaterial({ vertexColors: true });
  // the haze takes it later than the ground before it, but wholly by the time the eye reaches no further
  mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar * 1.6, vFogDepth));\n#endif'); };
  const m = new Mesh(g, mat); m.receiveShadow = false; m.castShadow = false; m.matrixAutoUpdate = false;
  return m;
}
