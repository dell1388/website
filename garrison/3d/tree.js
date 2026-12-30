/** The tech tree's screen: seven rows of three, and beside them the tank you point at, on its turntable, with what it takes to get it. */
import { PLAYER_TANKS } from './base/content/tanks.js';
import { TREE, QUESTS, FREE } from './quests.js';
import { rounds, KINDS } from './shells.js';
import { Stand } from './beasts.js';
import { handling } from './crews.js';
import { DEEP, M } from './block.js';

const $ = (id) => document.getElementById(id), n = (v, d = 0) => v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const make = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) { e.className = cls; } e.append(...kids); return e; };
const TIERS = ['I', 'II', 'III'];

/** How far a quest is, in words: "1,240 of 3,000 damage blocked". */
export const tally = (quests, id) => { const q = QUESTS[id], [a, b] = quests.far(id); return b === 1 ? 'not yet' : `${n(a, a < b ? q.digits : 0)} of ${n(b)} ${q.unit}`; };

export class TreeScreen {
  constructor(game, quests) {
    this.g = game; this.quests = quests; this.root = $('tree'); this.card = $('treeCard'); this.stand = new Stand(game); this.cells = {};
    const grid = $('treeGrid'); grid.append(make('span', 'tree-corner'), ...TIERS.map((t, i) => make('span', 'tree-tier', `Tier ${t}`, make('small', '', i ? 'by quest' : 'free'))));
    for (const [nation, ids] of Object.entries(TREE)) {
      grid.append(make('span', 'tree-nation', nation));
      for (const id of ids) {
        const b = this.cells[id] = make('button', 'tree-cell', make('b', '', PLAYER_TANKS[id].name), make('span', ''), make('i', 'tree-bar', make('i', ''))); b.type = 'button';
        b.addEventListener('click', () => { this.show(id); this._down(); }); grid.append(b);
      }
    }
    this.root.querySelectorAll('[data-close]').forEach((e) => e.addEventListener('click', () => this.toggle(false)));
    this.root.addEventListener('click', (e) => { if (e.target === this.root) { this.toggle(false); } });
    this.root.addEventListener('keydown', (e) => this._keys(e)); addEventListener('resize', () => { if (this.open) { this.show(this.now); } });
  }

  get open() { return !this.root.classList.contains('hidden'); }

  toggle(on = !this.open, id = null) {
    if (on === this.open || this.g.state === 'left') { return; }
    if (on) { this.g.wasPlaying = this.g.state === 'play'; this.g.pause(); }
    this.root.classList.toggle('hidden', !on);
    if (on) { this.show(id || this.quests.now || this.g.me.model); this.cells[this.now].focus({ preventScroll: true }); }
    this.g.beastsOpen(on);
  }

  /** On a narrow screen the card lies under the tree: down to it. */
  _down() { const b = this.card.parentElement; if (b.scrollHeight > b.clientHeight + 8 && this.card.offsetTop > b.clientHeight / 2) { b.scrollTo({ top: b.scrollTop + this.card.getBoundingClientRect().top - b.getBoundingClientRect().top - 60, behavior: 'smooth' }); } }

  /** Arrows go from tank to tank. */
  _keys(e) {
    const way = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.code]; if (!way || !this.now) { return; }
    const rows = Object.values(TREE), r = rows.findIndex((q) => q.includes(this.now)), c = rows[r].indexOf(this.now), id = (rows[r + way[0]] || rows[r])[Math.max(0, Math.min(2, c + way[1]))];
    e.preventDefault(); this.show(id); this.cells[id].focus();
  }

  /** What each cell says. */
  paint() {
    const { quests, g } = this;
    for (const [id, b] of Object.entries(this.cells)) {
      const own = quests.yours(id), now = quests.now === id, q = QUESTS[id], [a, need] = q ? quests.far(id) : [1, 1];
      b.classList.toggle('own', own); b.classList.toggle('now', now); b.classList.toggle('mine', g.me.model === id); b.classList.toggle('on', id === this.now); b.setAttribute('aria-pressed', String(id === this.now));
      b.children[1].textContent = g.me.model === id ? 'you drive it' : own ? 'yours' : now ? `researching · ${Math.floor((a / need) * 100)}%` : a ? `locked · ${Math.floor((a / need) * 100)}%` : 'locked';
      b.children[2].firstChild.style.width = `${own ? 0 : (a / need) * 100}%`;
    }
  }

  show(id) {
    this.now = id; this.paint();
    const { quests, g } = this, s = PLAYER_TANKS[id], q = QUESTS[id], own = quests.yours(id), now = quests.now === id, pic = make('canvas', 'beast-pic'), rows = make('dl', 'tree-facts'), fact = (k, v) => rows.append(make('dt', '', k), make('dd', '', v));
    fact('Health', `${n(s.hp)} HP`); fact('Top speed', `${n((handling(s, id).top / M) * 3.6)} km/h`); fact('Damage', n(s.damage)); fact('Reload', s.clip ? `${s.clip.size} shells ${s.clip.gap} s apart, then ${s.reload} s` : `${s.reload} s`);
    fact('River', (s.ford || 0) >= DEEP ? 'can ford it' : 'too deep, use a bridge'); fact('Shells', rounds(s).map((r) => `${KINDS[r.ammo].name} ${r.pen} mm`).join(', ')); fact('Front armor', s.turret ? `hull ${s.hull[0]} mm, turret ${s.turret[0]} mm` : `${s.hull[0]} mm`);
    const go = make('button', 'tree-go'); go.type = 'button'; let quest = null;
    if (own) { go.textContent = g.me.model === id ? 'YOU DRIVE THIS ONE' : 'DRIVE IT'; go.disabled = g.me.model === id || g.me.dead || !!g.battle; if (g.battle && g.me.model !== id) { go.textContent = 'AFTER THE 5v5'; } go.addEventListener('click', () => { g.drive(id); this.toggle(false); if (g.state !== 'play') { g.play(); } }); } else {
      const [a, need] = quests.far(id), bar = make('i', 'tree-bar', make('i', '')); bar.firstChild.style.width = `${(a / need) * 100}%`; quest = make('div', 'tree-quest', make('b', '', q.text), bar, make('span', '', tally(quests, id)), ...(q.hint ? [make('small', '', q.hint)] : []));
      go.textContent = now ? 'RESEARCHING' : 'RESEARCH THIS'; go.disabled = now; go.addEventListener('click', () => { quests.pick(id); g.audio.ui(); this.show(id); });
    }
    this.card.replaceChildren(make('div', 'beast-head', make('h2', '', s.name), make('span', '', `${s.nation} · ${s.role}`)), pic, ...(quest ? [quest] : []), make('div', 'tree-act', go, make('small', '', own ? (FREE.includes(id) ? 'Free from the start.' : 'Unlocked.') : now ? 'Every fight counts toward it, in any tank.' : quests.now ? `You are researching the ${PLAYER_TANKS[quests.now].name}. What you have done for it is kept.` : 'One at a time. Any tank may do any quest.')), make('p', 'beast-tip', s.tip), rows);
    this.card.scrollTop = 0; this.stand.draw(pic, id);
  }

  step(dt) { if (this.open) { this.stand.step(dt); } }
}
