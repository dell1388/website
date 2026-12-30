/*
 * THE PAGE PADS
 * =============
 * One in every room, as on the 2D map and counted by the same rules (entities/target.js): stand on it for
 * three seconds and its page opens. Here each has a column of light over it, so it can be found from the street.
 */
import { buildTargets, onPad, markVisited, PAD_R, PAD_WAIT } from './base/entities/target.js';
import { M } from './block.js';
import { Group, Mesh, CircleGeometry, CylinderGeometry, MeshBasicMaterial, ShaderMaterial, CanvasTexture, SRGBColorSpace, Color, DoubleSide, AdditiveBlending, Vector3 } from './vendor/three.js';

export { PAD_WAIT };
const R = PAD_R / M;

/** What is painted on the ground: a ring, and a star (it opens a page), an arrow (it takes you elsewhere on the map), a friend's logo or boards. */
function paint(t) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), map = new CanvasTexture(c), shut = t.locked || !t.href; map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
  const draw = (logo) => {
    g.setTransform(1, 0, 0, 1, 128, 128); g.clearRect(-128, -128, 256, 256);
    g.fillStyle = shut ? '#6c675a' : '#262a1d'; g.beginPath(); g.arc(0, 0, 126, 0, 7); g.fill();
    g.fillStyle = shut ? '#8d8778' : t.accent; g.beginPath(); g.arc(0, 0, 116, 0, 7); g.fill();
    g.fillStyle = '#efe9d6'; g.beginPath(); g.arc(0, 0, 92, 0, 7); g.fill();
    if (shut) {
      g.strokeStyle = '#7c6848'; g.lineWidth = 26; g.beginPath(); g.moveTo(-60, -52); g.lineTo(60, 52); g.moveTo(60, -52); g.lineTo(-60, 52); g.stroke();
    } else if (logo) {
      const k = Math.min(130 / logo.width, 130 / logo.height); g.drawImage(logo, (-logo.width * k) / 2, (-logo.height * k) / 2, logo.width * k, logo.height * k);
    } else {
      const star = Array.from({ length: 10 }, (_, i) => { const q = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 30 : 78; return [Math.cos(q) * r, 6 + Math.sin(q) * r]; }), arrow = [[0, 62], [58, 2], [24, 2], [24, -58], [-24, -58], [-24, 2], [-58, 2]];
      g.fillStyle = '#262a1d'; g.beginPath(); for (const [x, y] of t.go ? arrow : star) { g.lineTo(x, y); } g.fill();
    }
    map.needsUpdate = true;
  };
  draw();
  if (t.logo) { const i = new Image(); i.onload = () => { if (!i.width) { i.width = i.height = 200; } draw(i); }; i.src = t.logo; }
  return map;
}

export class Pads {
  constructor(block, scene, labels, rides = []) {
    // the pad in the boss's lair opens this very page, so it is not put up here
    this.block = block; this.list = [...buildTargets(block.world).filter((t) => t.id !== 'lair.garrison'), ...rides]; this.dim = { value: 1 };
    const flat = new CircleGeometry(R, 40); flat.rotateX(-Math.PI / 2);
    const tall = new CylinderGeometry(R * 0.93, R * 0.93, 26, 32, 1, true); tall.translate(0, 13, 0);
    this.all = new Group(); scene.add(this.all);
    for (const t of this.list) {
      const x = t.x / M, z = t.y / M, y = block.ground.height(x, z), shut = t.locked || !t.href;
      const disc = new Mesh(flat, new MeshBasicMaterial({ map: paint(t), transparent: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); disc.position.set(x, y + 0.07, z); disc.renderOrder = 1;
      t.glow = { value: 0 };
      const beam = new Mesh(tall, new ShaderMaterial({
        transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false, uniforms: { color: { value: new Color(t.accent) }, k: t.glow, dim: this.dim },
        vertexShader: 'varying float h; varying float dist; void main(){ h = position.y / 26.0; vec4 p = modelViewMatrix * vec4(position, 1.0); dist = -p.z; gl_Position = projectionMatrix * p; }',
        fragmentShader: 'uniform vec3 color; uniform float k, dim; varying float h; varying float dist; void main(){ float a = pow(1.0 - h, 2.2) * (0.20 + 0.06 * k) + 0.4 * smoothstep(0.05, 0.0, h); a *= dim * (0.12 + 0.88 * smoothstep(12.0, 40.0, dist)); a *= 1.0 - 0.65 * smoothstep(60.0, 320.0, dist); gl_FragColor = vec4(color * 1.5, a);\n#include <colorspace_fragment>\n}',
      }));
      beam.position.set(x, y + 0.05, z); beam.visible = !shut; beam.renderOrder = 6;
      this.all.add(disc, beam);
      t.at = new Vector3(x, y + 4.6, z); t.mesh = [disc, beam]; t.shut = !!shut;
      const el = t.el = document.createElement('div'); el.className = `sign${shut ? ' shut' : ''}`; el.style.setProperty('--c', t.accent); el.innerHTML = `<b></b><span></span>`; el.firstChild.textContent = t.label; labels.append(el);
    }
  }

  /** `say` what happens: tick(n), open(t), shut(t), and the one you stand on, if any. */
  step(dt, me, on) {
    let here = null;
    for (const t of this.list) {
      t.glow.value += ((t === this.here ? 1 : 0) - t.glow.value) * Math.min(1, dt * 6);
      if (t.state === 'done') { continue; }
      if (!onPad(t, me)) { t.wait = 0; t.spent = false; continue; }
      here = t;
      if (t.spent) { continue; }
      if (t.shut) { t.spent = true; on.shut(t); continue; }
      const left = Math.ceil(PAD_WAIT - t.wait), first = !t.wait;
      t.wait += dt;
      if (t.wait >= PAD_WAIT) { t.spent = true; if (t.go) { on.go(t); } else { t.state = 'done'; markVisited(t); on.open(t); } } else if (first || Math.ceil(PAD_WAIT - t.wait) < left) { on.tick(PAD_WAIT - left); }
    }
    this.here = here;
    return here;
  }

  /** Back from a page: the tank is still on its pad, and has to drive off before that counts again. */
  back() { for (const t of this.list) { if (t.state === 'done') { t.state = 'idle'; t.wait = 0; t.spent = true; } } }

  /** Names over the ones that are near, or that you are looking at. */
  label(me, dir, screen, playing, scoped) {
    this.dim.value = scoped ? 0.35 : 1;
    for (const t of this.list) {
      const x = t.x / M - me.x / M, z = t.y / M - me.y / M, d = Math.hypot(x, z), ahead = (x * dir.x + z * dir.z) / (d || 1);
      const p = playing && t !== this.here && (d < 75 || (d < 230 && ahead > 0.985)) && screen(t.at);
      t.el.style.opacity = p ? (d < 75 ? 1 : 0.75) : 0;
      if (p) { t.el.style.transform = `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) translate(-50%, -100%)`; const near = d < 32, n = near ? (t.shut ? t.locked || 'sealed' : `${t.blurb || t.label} · stand here 3 s${t.go ? '' : ` to ${t.external ? 'visit' : 'enter'}`}`) : `${Math.round(d)} m`; if (t.far !== n) { t.far = n; t.el.lastChild.textContent = n; t.el.classList.toggle('near', near); } }
    }
  }
}
