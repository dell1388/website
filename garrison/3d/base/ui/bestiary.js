import { PLAYER_TANKS, ENEMY_TANKS, KMH, ROLL } from '../content/tanks.js';
import { drawModel, hullBox } from '../render/models.js';
import { plate } from '../entities/armor.js';
import { TONS } from '../entities/ram.js';
import { rounds, KINDS, SKIP, FLAT } from '../../shells.js';

const $ = (s) => document.querySelector(s);
const PX = 8;                                              // px of world to the metre
const DEG = 180 / Math.PI;
const n = (v) => Math.round(v).toLocaleString('en-US');

/** An element with a class and children (text or elements). Everything here is built this way, never from HTML text. */
const make = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) { e.className = cls; } e.append(...kids); return e; };

/** Damage a minute with every shell through, a whole clip and its refill counted as one. */
const perMinute = (s) => (s.clip ? (s.damage * s.clip.size * 60) / (s.clip.gap * (s.clip.size - 1) + s.reload) : (s.damage * 60) / s.reload);

/** The front plate as a shell from dead ahead meets it. */
function front(spec, part) {
  const p = plate(spec, part, 'front');
  if (p.slant * DEG > SKIP.capped[2]) { return `leans back ${Math.round(p.lean * DEG)}°: AP from ahead skips off`; }
  return p.lean ? `leans back ${Math.round(p.lean * DEG)}°: worth ${n(p.worth)} mm from ahead` : 'upright';
}

/**
 * The bestiary: every tank in the game, yours and theirs, with its picture and the numbers the
 * game really uses (content/tanks.js). Open it with B, the TANKS button or the menu.
 */
export class Bestiary {
  constructor(game) {
    this.game = game;
    this.root = $('#bestiary'); this.list = $('#bestiaryList'); this.card = $('#bestiaryCard');
    if (!this.root || !this.list || !this.card) { this.root = null; return; }
    this.all = [
      ...Object.entries(PLAYER_TANKS).map(([id, spec]) => ({ id, spec, group: 'Yours' })),
      ...Object.entries(ENEMY_TANKS).map(([id, spec]) => ({ id, spec, group: spec.nation === 'USSR' ? 'Soviet' : 'German', enemy: true })),
    ];
    this.top = {};
    for (const [k, f] of Object.entries(MEASURES)) { this.top[k] = Math.max(...this.all.map((t) => f(t.spec))); }
    let group = '';
    for (const t of this.all) {
      if (t.group !== group) { group = t.group; this.list.append(make('h3', '', group)); }
      t.btn = make('button', 'beast', t.spec.name);
      t.btn.type = 'button';
      t.btn.addEventListener('click', () => this.show(t));
      this.list.append(t.btn);
    }
    $('#tanksBtn')?.addEventListener('click', (e) => { this.toggle(true); e.currentTarget.blur(); });
    this.root.querySelectorAll('[data-close]').forEach((e) => e.addEventListener('click', () => this.toggle(false)));
    this.root.addEventListener('click', (e) => { if (e.target === this.root) { this.toggle(false); } });
  }

  get open() { return !!this.root && !this.root.classList.contains('hidden'); }

  toggle(on) {
    if (!this.root || on === this.open || (on && this.game.overlays.leaving)) { return; }
    if (on) { this.game.overlays.setPaused(false); this.show(this.now || this.all.find((t) => t.id === this.game.tank.model && !t.enemy)); }
    this.root.classList.toggle('hidden', !on);
    this.game.paused = on;
    if (on) { this.now.btn.focus({ preventScroll: true }); }
  }

  show(t) {
    this.now = t;
    for (const q of this.all) { q.btn.classList.toggle('on', q === t); q.btn.setAttribute('aria-pressed', String(q === t)); }
    t.btn.scrollIntoView({ block: 'nearest', inline: 'center' });
    const s = t.spec, casemate = s.turret && s.fixedTurret;
    const pic = make('canvas', 'beast-pic');
    const rows = make('dl', 'beast-stats');
    const row = (name, value, key, note) => {
      const dd = make('dd', '', make('b', '', value));
      if (note) { dd.append(make('small', '', note)); }
      if (key) { const bar = make('i', 'beast-bar'), fill = make('i', ''); fill.style.width = `${Math.max(2, Math.sqrt(MEASURES[key](s) / this.top[key]) * 100)}%`; bar.append(fill); dd.append(bar); }
      rows.append(make('dt', '', name), dd);
    };
    row('Health', `${n(s.hp)} HP`, 'hp');
    row('Damage', n(s.damage), 'damage', `per shell that goes through, give or take ${ROLL * 100}%`);
    row('Reload', s.clip ? `${s.clip.size} shells, ${s.clip.gap} s apart` : `${s.reload} s`, null, s.clip ? `then ${s.reload} s for a new clip` : '');
    row('Damage a minute', n(perMinute(s)), 'dpm', 'if every shell goes through');
    for (const [i, r] of rounds(s).entries()) { const K = KINDS[r.ammo]; row(i ? '' : t.enemy ? 'Shell' : 'Shells', `${K.name} ${r.round}`, i ? null : 'pen', `${r.pen} mm, ${n(r.damage)} damage, ${n(r.shell)} m/s, skips off from ${Math.max(FLAT, SKIP[r.skip][0])}°, always past ${SKIP[r.skip][2]}°: ${K.say}`); }
    row('Gun', `${s.gun} mm`);
    row('Hull', `${s.hull.join(' / ')} mm`, null, `front / side / rear, front ${front(s, 'hull')}`);
    if (s.turret) { row(casemate ? 'Casemate' : 'Turret', `${s.turret.join(' / ')} mm`, null, `front / side / rear, front ${front(s, 'turret')}`); }
    else { row('Turret', 'none', null, 'behind half cover, half the shells pass clean over it'); }
    row('Top speed', `${n(s.speed * KMH)} km/h`, 'speed');
    row('Weight', `${TONS[t.id]} t`, null, 'in a crash the lighter tank comes off worse');
    row('Camouflage', `${n(s.camo * 100)}%`, null, 'how much harder it is to spot than its size makes it');
    if (!t.enemy) { row('Spots at', `${s.view} m`, null, 'a common tank standing in the open; farther if it drives, fires or you use the sight'); }
    if (t.enemy) {
      const mine = this.game.enemies.filter((e) => e.model === t.id), places = [...new Set(mine.map((e) => this._place(e)))];
      const sight = Math.max(...mine.map((e) => e.ai.sight), s.ai.sight || 840);
      row('Sees', `${n(sight / PX)} m`, null, s.ai.range ? `likes to fight from ${n(s.ai.range / PX)} m` : 'never leaves its post');
      row('Aim', `${(s.ai.spread * DEG).toFixed(1)}° off`, null, `a typical shot: ${(s.ai.spread * 100).toFixed(1)} m wide at 100 m`);
      row('On the map', `${mine.length}`, null, places.join(', '));
    }
    this.card.replaceChildren(
      make('div', 'beast-head', make('h2', '', s.name), make('span', '', `${s.nation} · ${s.role || s.kind}`)),
      pic, make('p', 'beast-tip', s.tip), rows,
    );
    this.card.scrollTop = 0;
    this._draw(pic, t.id, s);
  }

  _place(e) {
    const w = this.game.world, c = w.countryAt(e.home.x, e.home.y);
    if (w.inLair(e.home)) { return 'the Lair'; }
    return c ? c.name.replace('The ', 'the ') : w.isEast(e.home) ? 'Россия' : 'the Ruins';
  }

  /** The tank from above, as big as fits, nose to the right. */
  _draw(c, id, s) {
    const w = 460, h = 150, k = Math.min(2, window.devicePixelRatio || 1), g = c.getContext('2d');
    c.width = w * k; c.height = h * k;
    if (!g) { return; }
    const b = hullBox(id), nose = Math.max(b.f, s.muzzle), z = Math.min((w - 40) / (nose + b.b), (h - 26) / (b.hw * 2));
    g.scale(k, k); g.translate(w / 2 - ((nose - b.b) / 2) * z, h / 2); g.scale(z, z);
    drawModel(g, id, { x: 0, y: 0, angle: 0, turret: 0 });
  }
}

const MEASURES = { hp: (s) => s.hp, damage: (s) => s.damage, dpm: perMinute, pen: (s) => s.pen, speed: (s) => s.speed };
