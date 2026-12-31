/*
 * HALF SEEN
 * =========
 * What is drawn of a tank between V1 and V3 (spotting.js): its real hull and turret in one dark grey, blurred, the more the less of it is seen. One
 * and the same thing all the way along V: the blur closes, the grey thickens, near the end the gun comes out, and the tank itself takes its place.
 *
 * Each picture every such tank is drawn once by itself into a small square, cut to where it stands on the screen: how much of each spot is hull or
 * turret, how much is gun, and how far off that is. That square is then laid over the scene, blurred on the way. It keeps its depth, so a wall or a hill
 * in front of the tank hides that much of it, haze and all, and nothing of it shines through.
 */
import { WebGLRenderTarget, PerspectiveCamera, Group, Mesh, BufferGeometry, Float32BufferAttribute, ShaderMaterial, Matrix4, Color, Vector2, Vector3 } from './vendor/three.js';
import { SPOT } from './spotting.js';

const SIZE = 256, SPAN = 8;                                              // px of the square; m before and behind the tank's middle that its depth is kept for
const INK = '#2c2f2c', HOT = '#ff7a3c';
/** How it goes along V: blur, as a share of the square; how solid the grey is, at each V; from where to where the gun comes out; until where the grey lies over the tank itself. */
const LOOK = { blur: 0.16, solid: [[0.08, 0.12], [0.3, 0.42], [0.5, 0.74], [0.65, 0.95], [0.72, 0]], gun: [0.45, 0.65], shimmer: 0.014 };
const along = (table, v) => { for (let i = 1; i < table.length; i++) { const [a, p] = table[i - 1], [b, q] = table[i]; if (v <= b) { return p + ((q - p) * Math.max(0, v - a)) / (b - a); } } return 0; };
const smooth = (a, b, v) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };

/** One coat of paint for the square: red where it is hull or turret, green where it is gun, blue how far off. */
const coat = (gun, mid) => new ShaderMaterial({
  uniforms: { mid }, vertexShader: 'varying float vZ; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vZ = -p.z; gl_Position = projectionMatrix * p; }',
  fragmentShader: `uniform float mid; varying float vZ; void main(){ gl_FragColor = vec4(${gun ? '0.0, 1.0' : '1.0, 0.0'}, clamp((vZ - mid) / ${(SPAN * 2).toFixed(1)} + 0.5, 0.0, 1.0), 1.0); }`,
});

class Pane {
  constructor(scene, face) {
    this.target = new WebGLRenderTarget(SIZE, SIZE, { generateMipmaps: true, minFilter: 1008, magFilter: 1006, stencilBuffer: false });          // trilinear: a wide blur reads a small copy
    const u = this.u = { map: { value: this.target.texture }, box: { value: [0, 0, 1, 1] }, blur: { value: 0 }, lod: { value: 0 }, px: { value: 0 }, solid: { value: 1 }, gun: { value: 0 }, shimmer: { value: 0 }, time: { value: 0 }, mid: { value: 0 }, depth: { value: new Vector2() }, ink: { value: new Color(INK) }, haze: { value: new Color() }, fog: { value: 0 }, hot: { value: 0 }, line: { value: new Color(HOT) } };
    this.mesh = new Mesh(face, new ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false,
      vertexShader: 'uniform vec4 box; varying vec2 vAt; void main(){ vAt = position.xy * 0.5 + 0.5; gl_Position = vec4(box.xy + position.xy * box.zw, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D map; uniform float blur, lod, px, solid, gun, shimmer, time, mid, fog, hot; uniform vec2 depth; uniform vec3 ink, haze, line; varying vec2 vAt;
        float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        vec4 about(vec2 at, float r, float l){ vec4 s = vec4(0.0); float w = 0.0;
          for (int i = 0; i < 20; i++) { float k = (float(i) + 0.5) / 20.0, a = float(i) * 2.39996, g = exp(-2.2 * k); s += textureLod(map, at + vec2(cos(a), sin(a)) * sqrt(k) * r, l) * g; w += g; } return s / w; }
        void main(){
          vec2 at = vAt + shimmer * vec2(n(vAt * 7.0 + vec2(0.0, time * 1.9)) - 0.5, n(vAt * 7.0 + vec2(9.0, -time * 2.3)) - 0.5) * 2.0;
          vec4 q = blur > 0.0005 ? about(at, blur, lod) : textureLod(map, at, 0.0);
          float it = q.r + q.g * gun, a = it * solid; vec3 c = mix(ink, haze, fog); vec4 z = q;
          if (hot > 0.0) {
            // pointed at: a line round it, but only in patches, as through a fence or a bush
            float r = blur * 0.8 + px * 2.6; vec4 o = about(at, r, max(lod, 1.0)); float all = o.r + o.g * gun, edge = smoothstep(0.06, 0.4, all) * (1.0 - smoothstep(0.35, 0.9, it));
            float gaps = smoothstep(0.46, 0.62, n(vAt * 15.0 + time * 0.12) * 0.6 + n(vAt * 34.0) * 0.4), k = edge * gaps * hot; c = mix(c, line, k); a = max(a, k); if (q.a < 0.02) { z = o; }
          }
          if (a < 0.004 || z.a < 0.002) discard;
          float off = max(0.5, mid + (z.b / z.a - 0.5) * ${(SPAN * 2).toFixed(1)} - 0.6);                  // a little nearer than it is, or its own ground would cut it
          gl_FragDepth = clamp(0.5 * (depth.x * -off + depth.y) / off + 0.5, 0.0, 1.0);
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.visible = false; scene.add(this.mesh);
  }
}

export class Ghosts {
  constructor(game) {
    this.g = game; this.panes = []; this.time = 0; this.cam = new PerspectiveCamera(); this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false; this.cut = new Matrix4(); this.mid = { value: 0 }; this.body = coat(false, this.mid); this.gun = coat(true, this.mid);
    this.face = new BufferGeometry(); this.face.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  }

  /** Its shapes once more, in plain paint, to stand wherever the model's own do. */
  _double(m) {
    if (m.double) { return m.double; } const g = new Group(); g.matrixWorldAutoUpdate = false; g.list = [];
    const add = (from, paint) => { const o = new Mesh(from.geometry, paint); o.frustumCulled = false; g.add(o); g.list.push([o, from]); };
    m.solids.forEach((s, i) => add(s, i === 2 ? this.gun : this.body)); add(m.cast, this.body); return (m.double = g);
  }

  /** The square on the screen it fits in, blur and all: [x, y, half width, half height] of the picture's -1 to 1, or null if it isn't in it. */
  _box(m) {
    const { cam } = this.g, { f, b, hw } = m.d.foot, up = m.d.roof + 0.3, l = [m.point('gun', [m.d.muzzle, 0, 0])]; for (const x of [f, -b]) { for (const y of [0, up]) { for (const z of [hw, -hw]) { l.push(m.point('root', [x, y, z])); } } }
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; const v = new Vector3();
    for (const p of l) { if (v.copy(p).applyMatrix4(cam.matrixWorldInverse).z > -cam.near) { return [0, 0, 1, 1]; } v.copy(p).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    const w = innerWidth / 2, h = innerHeight / 2, half = Math.max((x1 - x0) * w, (y1 - y0) * h) * 0.5 * 1.55 + 6, x = (x0 + x1) / 2, y = (y0 + y1) / 2, box = [x, y, half / w, half / h];
    return Math.abs(x) - box[2] > 1 || Math.abs(y) - box[3] > 1 ? null : box;
  }

  /** `foes`: those that could be drawn. `hot`: the one pointed at. */
  paint(foes, hot, dt) {
    const { g } = this, { gl, cam, scene } = g; this.time += dt; let n = 0; const from = SPOT.levels[0], full = SPOT.levels[2], end = LOOK.solid[LOOK.solid.length - 1][0];
    for (const f of foes) {
      const v = f.v; if (v < from || v >= end) { continue; } const m = f.model3, box = this._box(m); if (!box) { continue; }
      const p = this.panes[n] ||= new Pane(scene, this.face), u = p.u, less = Math.min(1, Math.max(0, 1 - (v - from) / (full - from))), side = box[2] * innerWidth, off = m.root.position.distanceTo(cam.position); n++;
      // the camera, looking through that square only
      const c = this.cam; c.matrixWorld.copy(cam.matrixWorld); c.matrixWorldInverse.copy(cam.matrixWorldInverse); this.cut.set(1 / box[2], 0, 0, -box[0] / box[2], 0, 1 / box[3], 0, -box[1] / box[3], 0, 0, 1, 0, 0, 0, 0, 1); c.projectionMatrix.multiplyMatrices(this.cut, cam.projectionMatrix); c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      this.mid.value = off; const d = this._double(m); for (const [o, like] of d.list) { o.geometry = like.geometry; o.matrixWorld.copy(like.matrixWorld); }
      this._begin(gl); gl.setRenderTarget(p.target); gl.render(d, c);
      const e = cam.projectionMatrix.elements, blur = LOOK.blur * less ** 1.4;
      u.box.value = box; u.blur.value = less > 0 ? Math.max(blur, (2.5 * less) / side) : 0; u.lod.value = Math.max(0, Math.log2(Math.max(1, u.blur.value * SIZE * 0.36))); u.px.value = 1 / side; u.solid.value = along(LOOK.solid, v); u.gun.value = smooth(...LOOK.gun, v); u.shimmer.value = LOOK.shimmer * (1 - smooth(0.2, 0.45, v)); u.time.value = this.time;
      u.mid.value = off; u.depth.value.set(e[10], e[14]); u.haze.value.copy(scene.fog.color); u.fog.value = Math.min(1, Math.max(0, (off - scene.fog.near) / (scene.fog.far - scene.fog.near))); u.hot.value = f === hot && f.lvl === 2 ? 1 : 0; p.mesh.visible = true;
    }
    for (let i = n; i < this.panes.length; i++) { this.panes[i].mesh.visible = false; }
    if (this.was) { gl.setRenderTarget(null); gl.setClearColor(this.was.color, this.was.alpha); gl.shadowMap.enabled = this.was.shadow; this.was = null; }
  }

  _begin(gl) { if (this.was) { return; } this.was = { color: gl.getClearColor(new Color()), alpha: gl.getClearAlpha(), shadow: gl.shadowMap.enabled }; gl.setClearColor(0x000000, 0); gl.shadowMap.enabled = false; }
}
