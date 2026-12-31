/*
 * THE MOTOR POOL
 * ==============
 * A bay for each nation, with the tank of its line you drove last: shoot one and you drive it, as on the 2D map. The
 * tech tree (tree.js) puts another in. There is one model of each, which goes where its tank goes.
 */
import { PLAYER_TANKS, REPLACED } from './base/content/tanks.js';
import { MOTOR_POOL } from './base/content/site.js';
import { TILE } from './base/world/world.js';
import { PLAIN } from './far.js';
import { rectPoly, bbox } from './base/world/geom.js';
import { load, save, loadJSON, saveJSON } from './base/core/storage.js';
import { TREE, nationOf } from './quests.js';
import { Model } from './tanks.js';
import { M } from './block.js';
import { rounds, KINDS } from './shells.js';
import { Mesh, BufferGeometry, Float32BufferAttribute, MeshLambertMaterial, CanvasTexture, SRGBColorSpace, Vector3 } from './vendor/three.js';

const KEY = 'garrison3d.tank', LAST = 'garrison3d.bays';

/** What you drove last, here or on the 2D map, if it is yours; else the T-34-57. */
export function lastTank(quests) {
  for (const k of [load(KEY), load('garrison.tank')]) { const id = REPLACED[k] || k; if (PLAYER_TANKS[id] && quests.yours(id)) { return id; } }
  return 't3457';
}

export class Garage {
  constructor(block, scene, labels, mine, quests) {
    this.block = block; this.world = block.world; this.scene = scene; this.quests = quests; this.models = {};
    this.last = loadJSON(LAST) || {}; this.last[nationOf(mine)] = mine;
    this.bays = MOTOR_POOL.map((b) => {
      const o = { ...b, x: (b.x + 0.5) * TILE, y: (b.y + 0.5) * TILE, el: document.createElement('div') }; o.el.className = 'sign bay'; o.el.innerHTML = '<b></b><span></span><em></em>'; labels.append(o.el);
      return o;
    });
    for (const b of this.bays) { this._stand(b, quests.yours(this.last[b.nation]) ? this.last[b.nation] : TREE[b.nation][0]); }
    this._paint(scene);
    this.park(mine);
  }

  /** The one model there is of a tank, made when it is first asked for. */
  model(id) {
    if (!this.models[id]) { const m = this.models[id] = new Model(id); this.scene.add(m.root); m.root.visible = false; m.rim.uniforms.size.value.set(innerWidth, innerHeight); }
    return this.models[id];
  }

  /** This tank in that bay. */
  _stand(b, id) {
    const s = PLAYER_TANKS[id], m = this.model(id); if (b.model && b.model !== id) { this.models[b.model].root.visible = false; }
    b.model = id; b.spec = s;
    // what a shell or the gun's mark needs to know of it: near enough a tank
    b.parked = { bay: b, model3: m, spec: s, parked: true };
    b.el.children[0].textContent = s.name; b.el.children[1].textContent = `${s.nation} · ${s.kind}`; b.el.children[2].textContent = `${s.hp.toLocaleString('en-US')} HP · ${s.damage.toLocaleString('en-US')} damage · ${rounds(s).map((r) => KINDS[r.ammo].name).join(', ')}`;
    b.at = new Vector3(b.x / M, m.d.roof + 1.5, b.y / M);
  }

  /** Stand every tank but yours in its bay: solid, and there to be shot at. */
  park(mine) {
    const home = this.bays.find((b) => b.nation === nationOf(mine)); if (home.model !== mine) { this._stand(home, mine); } this.last[home.nation] = mine;
    this.mine = mine; const out = this.bays.filter((b) => b !== home);
    this.list = out.map((b) => b.parked);
    this.world.parked = out.map((bay) => {
      const { f, b, hw } = Object.fromEntries(Object.entries(this.models[bay.model].d.foot).map(([k, v]) => [k, v * M])), c = Math.cos(bay.angle), s = Math.sin(bay.angle), o = (f - b) / 2, poly = rectPoly(bay.x + c * o, bay.y + s * o, f + b, hw * 2, bay.angle);
      const m = this.models[bay.model], x = bay.x / M, z = bay.y / M;
      m.renew(); m.root.position.set(x, this.block.ground.height(x, z), z); m.root.rotation.set(0, -bay.angle, 0); m.body.rotation.set(0, 0, 0); if (m.d.tips) { m.tilt(0, 0); } m.root.visible = true; m.outline('#262a1d', 1.3); m.settle();
      return { bay, poly, ...bbox(poly) };
    });
  }

  keep(id) { save(KEY, id); saveJSON(LAST, this.last); }

  show(x, z, zoom, far) { for (const p of this.list) { const d = Math.hypot(p.bay.x / M - x, p.bay.y / M - z); p.near = p.model3.root.visible = d < far; p.model3.fineLines(d < 75 * zoom, d < 42 * zoom); p.model3.plain(d > PLAIN * zoom, true); } }

  /** You are elsewhere (steppe.js). */
  hide() { for (const p of this.list) { p.near = p.model3.root.visible = false; } }

  label(me, screen, playing, aimed) {
    for (const b of this.bays) {
      const d = Math.hypot(b.x - me.x, b.y - me.y) / M, p = playing && b.model !== this.mine && d < 42 && screen(b.at);
      b.el.style.opacity = p ? 1 : 0; b.el.classList.toggle('full', d < 13 || aimed === b.parked); if (p) { b.el.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%)`; }
    }
  }

  /** Bay lines and one instruction on the floor. */
  _paint(scene) {
    const x0 = Math.min(...this.bays.map((b) => b.x)) / M - 6, x1 = Math.max(...this.bays.map((b) => b.x)) / M + 6, y = this.bays[0].y / M, z0 = y - 6, z1 = y + 19, k = 12, c = document.createElement('canvas');
    c.width = (x1 - x0) * k; c.height = (z1 - z0) * k; const g = c.getContext('2d');
    g.strokeStyle = 'rgba(38,42,29,0.62)'; g.lineWidth = 3; g.setLineDash([14, 9]);
    for (const b of this.bays) { g.save(); g.translate((b.x / M - x0) * k, (b.y / M - z0) * k); g.rotate(b.angle); g.strokeRect(-4.9 * k, -2.5 * k, 9.8 * k, 5 * k); g.restore(); }
    const text = () => { g.setLineDash([]); g.fillStyle = 'rgba(38,42,29,0.55)'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = "600 34px Oswald, sans-serif"; if ('letterSpacing' in g) { g.letterSpacing = '7px'; } g.fillText('SHOOT A TANK TO TAKE IT', c.width / 2, 16.4 * k); };
    text();
    const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
    const geo = new BufferGeometry(); geo.setAttribute('position', new Float32BufferAttribute([x0, 0, z0, x0, 0, z1, x1, 0, z1, x1, 0, z0], 3)); geo.setAttribute('normal', new Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); geo.setAttribute('uv', new Float32BufferAttribute([0, 1, 0, 0, 1, 0, 1, 1], 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    const o = new Mesh(geo, new MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); o.position.y = this.block.ground.height((x0 + x1) / 2, y) + 0.05; o.receiveShadow = true; o.renderOrder = 1; o.userData.town = true; scene.add(o);
  }
}
