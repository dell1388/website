/** The bestiary of the 2D game, its numbers and all, with the tank itself turning on a stand instead of a drawing. */
import { Bestiary } from './base/ui/bestiary.js';
import { Model } from './tanks.js';
import { Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, Color } from './vendor/three.js';

/** A tank turning on a stand, drawn into a canvas of a page. Rendered with the game's own renderer, in a corner of its canvas, and copied out. */
export class Stand {
  constructor(game) {
    this.g3 = game; this.turn = 0.7; this.kept = {};
    this.scene = new Scene(); this.scene.background = new Color('#d8cfb4');
    const sun = new DirectionalLight('#ffdcae', 3.2); sun.position.set(6, 9, 7); this.scene.add(new HemisphereLight('#c3cfd6', '#94876f', 1.9), sun);
    this.cam = new PerspectiveCamera(26, 2.4, 0.5, 80);
  }

  draw(c, id) {
    c.width = 920; c.height = 380; this.pic = c;
    if (this.model) { this.scene.remove(this.model.root); }
    this.model = this.kept[id] ||= new Model(id); this.model.renew(); this.model.root.position.set(0, 0, 0); this.scene.add(this.model.root); this.model.settle();
    this.model.outline('#262a1d', 1.5); this.model.rim.uniforms.size.value.set(920, 380);
  }

  /** The game's picture is drawn over it next. */
  step(dt) {
    if (!this.pic || !this.model) { return; }
    this.turn += dt * 0.5;
    const gl = this.g3.gl, k = gl.getPixelRatio(), W = Math.min(920, innerWidth * k), H = Math.min(380, innerHeight * k), d = this.model.d, long = Math.max(8.4, d.trunnion[0] + d.ring[0] + d.muzzle + 4.2), r = long * 1.36;
    this.cam.aspect = W / H; this.cam.position.set(Math.cos(this.turn) * r + 0.9, 3.9, Math.sin(this.turn) * r); this.cam.lookAt(0.9, 1.25, 0); this.cam.updateProjectionMatrix();
    const shadow = gl.shadowMap.enabled; gl.shadowMap.enabled = false;
    gl.setViewport(0, 0, W / k, H / k); gl.setScissor(0, 0, W / k, H / k); gl.setScissorTest(true); gl.render(this.scene, this.cam); gl.setScissorTest(false); gl.setViewport(0, 0, innerWidth, innerHeight); gl.shadowMap.enabled = shadow;
    const c = gl.domElement; this.pic.getContext('2d').drawImage(c, 0, c.height - H, W, H, 0, 0, this.pic.width, this.pic.height);
  }
}

export class Beasts extends Bestiary {
  constructor(game) {
    const g = game;
    super({ overlays: { leaving: false, setPaused: () => { g.wasPlaying = g.state === 'play'; g.pause(); } }, get tank() { return g.me; }, get enemies() { return g.foes.filter((f) => !f.dummy); }, world: g.block.world, set paused(v) { g.beastsOpen(v); }, get paused() { return g.state !== 'play'; } });
    this.stand = new Stand(game);
  }

  show(t) {
    super.show(t);
    if (t.enemy && !this.game.enemies.some((e) => e.model === t.id)) { const last = this.card.querySelector('.beast-stats dd:last-child'); last.textContent = ''; const b = document.createElement('b'), s = document.createElement('small'); b.textContent = 'not yet'; s.textContent = 'lives in the outskirts'; last.append(b, s); }
  }

  /** The 2D game's picture has this canvas; here it is where the turntable is copied to. */
  _draw(c, id) { this.stand?.draw(c, id); }

  step(dt) { if (this.open) { this.stand.step(dt); } }
}
