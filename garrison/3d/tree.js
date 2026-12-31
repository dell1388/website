/** The tech tree's screen: seven rows of three, and beside them the tank you point at, on its turntable, with what it takes to get it. */
import { PLAYER_TANKS } from './base/content/tanks.js';
import { TREE, QUESTS, FREE } from './quests.js';
import { sheet } from './stats.js';
import { Stand } from './beasts.js';
import { redeem } from './codes.js';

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
    const form = $('promo'), box = $('promoCode'), said = $('promoSaid'); box.addEventListener('input', () => { said.textContent = ''; });
    // what you type is for the box alone: it drives, mutes and shuts nothing
    for (const k of ['keydown', 'keyup']) { box.addEventListener(k, (e) => { if (e.code !== 'Escape') { e.stopPropagation(); } }); }
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); let r; try { r = await redeem(box.value, quests); } catch { r = { ok: false, text: "This browser can't check codes." }; }
      said.textContent = r.text; said.className = r.ok ? 'ok' : 'no'; if (r.ok) { box.value = ''; game.audio.hit(); this.show(this.now); } else { game.audio.denied(); }
    });
    this.root.querySelectorAll('[data-close]').forEach((e) => e.addEventListener('click', () => this.toggle(false)));
    this.root.addEventListener('click', (e) => { if (e.target === this.root) { this.toggle(false); } });
    this.root.addEventListener('keydown', (e) => this._keys(e)); addEventListener('resize', () => { if (this.open) { this.show(this.now); } });
  }

  get open() { return !this.root.classList.contains('hidden'); }

  toggle(on = !this.open, id = null) {
    if (on === this.open || this.g.state === 'left') { return; }
    if (on) { this.g.wasPlaying = this.g.state === 'play'; this.g.pause(); }
    this.root.classList.toggle('hidden', !on); $('promoSaid').textContent = $('promoCode').value = '';
    if (on) { this.show(id || this.quests.now || this.g.own); this.cells[this.now].focus({ preventScroll: true }); }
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
      b.classList.toggle('own', own); b.classList.toggle('now', now); b.classList.toggle('mine', g.own === id); b.classList.toggle('on', id === this.now); b.setAttribute('aria-pressed', String(id === this.now));
      b.children[1].textContent = g.own === id ? (g.battle ? 'your next game' : 'you drive it') : own ? 'yours' : now ? `researching · ${Math.floor((a / need) * 100)}%` : a ? `locked · ${Math.floor((a / need) * 100)}%` : 'locked';
      b.children[2].firstChild.style.width = `${own ? 0 : (a / need) * 100}%`;
    }
  }

  show(id) {
    this.now = id; this.paint();
    const { quests, g } = this, s = PLAYER_TANKS[id], q = QUESTS[id], own = quests.yours(id), now = quests.now === id, pic = make('canvas', 'beast-pic');
    const go = make('button', 'tree-go'); go.type = 'button'; let quest = null;
    if (own && g.battle) {
      // the one you fight in stays as it is
      go.textContent = g.own === id ? 'CHOSEN FOR NEXT GAME' : 'CHOOSE FOR NEXT GAME'; go.disabled = g.own === id; go.addEventListener('click', () => { g.choose(id); this.show(id); this.cells[id].focus({ preventScroll: true }); });
    } else if (own) { go.textContent = g.own === id ? 'YOU DRIVE THIS ONE' : 'DRIVE IT'; go.disabled = g.own === id || g.me.dead; go.addEventListener('click', () => { g.drive(id); this.toggle(false); if (g.state !== 'play') { g.play(); } }); } else {
      const [a, need] = quests.far(id), bar = make('i', 'tree-bar', make('i', '')); bar.firstChild.style.width = `${(a / need) * 100}%`; quest = make('div', 'tree-quest', make('b', '', q.text), bar, make('span', '', tally(quests, id)), ...(q.hint ? [make('small', '', q.hint)] : []));
      go.textContent = now ? 'RESEARCHING' : 'RESEARCH THIS'; go.disabled = now; go.addEventListener('click', () => { quests.pick(id); g.audio.ui(); this.show(id); });
    }
    this.card.replaceChildren(make('div', 'beast-head', make('h2', '', s.name), make('span', '', `${s.nation} · ${s.role}`)), pic, ...(quest ? [quest] : []), make('div', 'tree-act', go, make('small', '', own ? (FREE.includes(id) ? 'Free from the start.' : 'Unlocked.') : now ? 'Every fight counts toward it, in any tank.' : quests.now ? `You are researching the ${PLAYER_TANKS[quests.now].name}. What you have done for it is kept.` : 'One at a time. Any tank may do any quest.')), make('p', 'beast-tip', s.tip), ...this._facts(id));
    this.card.scrollTop = 0; this.stand.draw(pic, id);
  }

  /** All its numbers, in groups; beside each how far it is from the tank you drive. */
  _facts(id) {
    const mine = this.g.own, me = mine === id ? null : new Map(sheet(mine).flatMap((q) => q.rows).filter((r) => r.is !== undefined).map((r) => [r.name, r.is])), out = [];
    if (me) { out.push(make('p', 'tree-than', 'Beside a number: how it differs from your ', make('b', '', PLAYER_TANKS[mine].name), '.')); }
    for (const { title, note, shells, rows } of sheet(id)) {
      const part = make('section', 'tree-part', make('h3', '', title)); if (note) { part.append(make('small', '', note)); }
      if (shells) {
        const t = make('table', 'tree-shells', make('tr', '', ...['Shell', 'Goes through', 'Damage', 'Speed'].map((h) => make('th', '', h))));
        for (const r of shells) { t.append(make('tr', '', make('td', '', make('b', '', r.kind), ` ${r.name}`), make('td', '', `${n(r.pen)} mm`), make('td', '', n(r.damage)), make('td', '', `${n(r.speed)} m/s`))); } part.append(t);
      }
      const dl = make('dl', 'tree-facts');
      for (const r of rows) {
        const v = make('dd', '', r.says), was = me && r.is !== undefined ? me.get(r.name) : undefined;
        if (was !== undefined) { const d = r.is - was, k = r.digits || 0; if (Math.abs(d) >= 0.5 * 10 ** -k) { v.append(make('em', (r.less ? d < 0 : d > 0) ? 'up' : 'down', `${d > 0 ? '+' : '\u2212'}${n(Math.abs(d), k)}`)); } }
        if (r.more) { v.append(make('small', '', r.more)); } dl.append(make('dt', '', r.name), v);
      }
      if (rows.length) { part.append(dl); } out.push(part);
    }
    return out;
  }

  step(dt) { if (this.open) { this.stand.step(dt); } }
}
