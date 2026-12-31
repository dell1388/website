/*
 * THE RANGE
 * =========
 * Open ground in the meadows, behind the safe line, to try a gun on: every kind of tank the enemy has, standing at 40
 * to 200 m and turned different ways, and two that drive back and forth. None of them thinks or shoots, nothing here counts
 * for the score, and five seconds after one is knocked out it is back. In 3D only: the flat map's hedges, trees and
 * house on this ground are taken away as it is built. In the map's tiles, which are 5 m.
 */
import { Foe } from './crews.js';
import { M } from './block.js';
import { RANGE_BOX as BOX, inRange } from './country.js';
import { TILE } from './base/world/world.js';
import { KMH } from './base/content/tanks.js';
import { angleDelta, clamp, TAU } from './base/core/rng.js';
import { Mesh, BufferGeometry, Float32BufferAttribute, MeshLambertMaterial, CanvasTexture, SRGBColorSpace } from './vendor/three.js';

const LINE = 132, MID = 106, W = Math.PI;                       // W: facing the gun line
export const RANGE = { id: 'range', name: 'The Range', blurb: 'targets don\'t shoot back, and return after 5 s', at: [(BOX.x0 + BOX.x1) / 2, BOX.y1 - 3] };
export const BACK = 5;                                                                                          // s

const TARGETS = [
  ['pz4', 140, 103.6, W / 2], ['tiger1', 141, 109, W], ['tiger2', 148, 101.6, W - 0.7], ['jagdpanther', 148, 111.8, W], ['is4', 157, 105, W], ['isu152', 156.5, 113, -W / 2], ['obj268', 168, 102, W], ['leopard2', 172, 109, W],
  // [model, x, y, facing, y it drives to, km/h]
  ['leopard1', 152, 99, W / 2, 114, 45], ['panther', 163, 98.5, W / 2, 115, 30],
];

export { inRange };

/** Pads that take you there and back (pads.js): `go` is where, and which way you face. */
export const RIDES = [
  { id: 'to-range', label: 'To the range', blurb: 'the shooting range', accent: '#5f7d4a', x: 51.5, y: 107.6, go: [LINE - 1.4, MID, 0] },
  { id: 'fight', label: '5v5', blurb: 'you and four crews against five, on the steppe', accent: '#3c8f9c', x: 40.6, y: 107.6, go: [0, 0, 0], fight: true },
  { id: 'from-range', label: 'To the Motor Pool', blurb: 'the Motor Pool', accent: '#c98f4b', x: 129.6, y: 111.6, go: null },
].map((r) => ({ ...r, x: r.x * TILE, y: r.y * TILE, href: '#', state: 'idle', wait: 0, spent: false }));

/** A tank with nobody in it. */
export class Dummy extends Foe {
  constructor(block, [model, x, y, facing, to, kmh]) {
    super(block, { id: `range-${model}-${x}`, model, mode: 'guard', at: [x - 0.5, y - 0.5], facing });
    this.dummy = true; this.calm = 0;
    if (to) { this.beat = { a: y * TILE, b: to * TILE, x: x * TILE, v: kmh / KMH, way: 1 }; }
  }

  rouse() { /* nobody home */ }
  hurt(n) { super.hurt(n); this.calm = 0; }

  comeBack() {
    this.reset(); this.angle = this.turret = this.wasA = this.home.angle; this.yaw = 0; this.high = undefined; this.calm = 0;
    if (this.beat) { this.beat.way = 1; }
    this.renew(); this.pose(0);
    return true;
  }

  live(dt, player, crews, drawn = true) {
    const a0 = this.angle; this.seen = false; this.alert = 0;
    this.calm += dt; if (this.calm > 20 && this.hp < this.maxHp) { this.hp = this.maxHp; }                          // left alone: as new
    if (this.inside.lame) { this.throttle = 0; this.skid(dt); } else { this.slide = null; this.skids = 0; if (this.beat) { this._drive(dt); } }
    this._slip(dt); this.knock = 0; this.held = null; this.turnedBy = angleDelta(a0, this.angle);
    if (drawn) { this.pose(dt); }
    return null;
  }

  /** To the far end, and back in reverse. */
  _drive(dt) {
    const q = this.beat, gain = this.heft[2] * M, stop = (this.speed * this.speed) / (2 * gain);
    if (q.way > 0 && this.y + stop > q.b) { q.way = -1; } else if (q.way < 0 && this.y - stop < q.a) { q.way = 1; }
    const want = q.way * q.v; this.throttle = q.way * 0.7; this.speed += clamp(want - this.speed, -gain * dt, gain * dt);
    // hold the line it was given, whatever pushed it off
    const on = Math.PI / 2 + clamp((this.x - q.x) / 200, -0.5, 0.5) * (this.speed < 0 ? -1 : 1); this.angle = (this.angle + clamp(angleDelta(this.angle, on), -0.6 * dt, 0.6 * dt) + TAU) % TAU;
    this.vx = Math.cos(this.angle) * this.speed; this.vy = Math.sin(this.angle) * this.speed; this._move(this.vx * dt, this.vy * dt);
    this.turret = this.angle;
  }
}

export const buildTargetsOn = (block) => TARGETS.map((t) => new Dummy(block, t));

/** The gun line and a stripe every 50 m, painted on the ground and lying on it wherever it goes up or down. */
export function paintRange(scene, ground) {
  const lay = (x0, x1, y0, y1, k, draw) => {
    // across the picture is north to south, up it is away from the gun line
    const c = document.createElement('canvas'), w = (y1 - y0) * 5, h = (x1 - x0) * 5; c.width = w * k; c.height = h * k; const g = c.getContext('2d'); draw(g, c.width, c.height);
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
    const nu = Math.ceil(w / 2), nv = Math.max(1, Math.ceil(h / 1.5)), pos = [], uv = [], nor = [], idx = [];
    for (let j = 0; j <= nv; j++) { for (let i = 0; i <= nu; i++) { const x = x0 * 5 + (j / nv) * h, z = y0 * 5 + (i / nu) * w; pos.push(x, ground.height(x, z) + 0.05, z); uv.push(i / nu, j / nv); nor.push(0, 1, 0); if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + 1, d = a + nu + 1; idx.push(a, b, d + 1, a, d + 1, d); } } }
    const geo = new BufferGeometry(); geo.setIndex(idx); geo.setAttribute('position', new Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    const o = new Mesh(geo, new MeshLambertMaterial({ map, transparent: true, depthWrite: false, side: 2, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); o.receiveShadow = true; o.userData.town = true; scene.add(o); return map;
  };
  const ink = 'rgba(38,42,29,0.62)', type = (g, s) => { g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${s}px Oswald, sans-serif`; };
  const front = (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = ink; g.fillRect(0, 0, w, 7); type(g, 46); g.fillText('THE RANGE · THEY DON\'T SHOOT BACK', w / 2, h * 0.42); type(g, 26); g.fillText('KNOCK ONE OUT AND IT IS BACK IN 5 SECONDS', w / 2, h * 0.78); };
  let ctx = null; const map = lay(LINE, LINE + 1.4, MID - 5, MID + 5, 20, (g, w, h) => { ctx = [g, w, h]; front(g, w, h); });
  if (document.fonts && document.fonts.load) { document.fonts.load('600 46px Oswald').then(() => { front(...ctx); map.needsUpdate = true; }).catch(() => {}); }
  for (let d = 50; d <= 200; d += 50) {
    const x = LINE + d / 5;
    lay(x, x + 0.9, BOX.y0 + 1.5, BOX.y1 - 1.5, 12, (g, w, h) => { g.fillStyle = 'rgba(38,42,29,0.45)'; for (let u = 0; u < w; u += 60) { g.fillRect(u, h - 5, 36, 5); } type(g, 40); for (const u of [0.1, 0.5, 0.9]) { g.fillText(`${d} m`, w * u, h * 0.45); } });
  }
}
