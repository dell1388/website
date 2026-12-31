/*
 * WHAT IS YOURS
 * =============
 * Seven nations, three tanks each. The first of each is free; every other has a quest. You pick one tank to
 * research and only its quest counts, but what you have done for another is kept. Any order, any nation: a tank
 * need not wait for the one before it, and any tank may do any quest.
 *
 * main.js tells what happens in a fight (tell()); this counts it and keeps it in the browser. Range targets never count.
 * What is saved names tanks, not places in the tree, so the tree can grow without anybody losing anything.
 */
import { loadJSON, saveJSON } from './base/core/storage.js';

export const TREE = {
  USSR: ['t3457', 'is3', 'is7'], USA: ['locust', 'sheridan', 'hstvl'], France: ['amx13', 'char25', 'amx50'], Sweden: ['pvkv', 'ikv103', 'strv103'],
  Italy: ['sahariano', 'breda', 'of40'], UK: ['sarc', 'conway', 'fv4005'], Germany: ['puma', 'tiger2', 'maus'],
};
export const FREE = Object.values(TREE).map((t) => t[0]);
export const nationOf = (id) => Object.keys(TREE).find((n) => TREE[n].includes(id));

/** How fast counts as fast, how far as far, and how soon as soon. */
export const FAST = 40, FAR = 250, SOON = 30;                 // km/h, m, s

/** The quests: what is counted (`tell`'s first word), how much of it, and how it reads. `run`: the best so far, not a sum. */
export const QUESTS = {
  is3: { count: 'blocked', need: 3000, text: 'Block 3,000 damage with your armor', unit: 'damage blocked' },
  is7: { count: 'ricochet', need: 15, text: 'Make 15 shells ricochet off you', unit: 'ricochets' },
  sheridan: { count: 'km', need: 10, text: 'Drive 10 km', unit: 'km driven', digits: 1 },
  hstvl: { count: 'hit', need: 150, text: 'Land 150 hits', unit: 'hits' },
  char25: { count: 'damage', need: 5000, text: 'Deal 5,000 damage in all', unit: 'damage' },
  amx50: { count: 'magazine', need: 3, run: true, text: 'Destroy 3 tanks with one magazine', unit: 'with one magazine', hint: 'Only a tank with an autoloader has one: the AMX-13 or the Char 25t.' },
  ikv103: { count: 'flank', need: 10, text: 'Land 10 hits on side or rear armor', unit: 'side and rear hits' },
  strv103: { count: 'far', need: 3, text: `Destroy 3 tanks from over ${FAR} m`, unit: 'from afar' },
  breda: { count: 'fast', need: 8, text: `Destroy 8 tanks while doing ${FAST} km/h or more`, unit: 'on the move', hint: 'It is your speed when you fire that counts.' },
  of40: { count: 'soon', need: 3, run: true, text: `Destroy 3 tanks within ${SOON} seconds`, unit: `within ${SOON} s` },
  conway: { count: 'still', need: 5, text: 'Destroy 5 tanks while standing still', unit: 'standing still', hint: 'You have to stand still when you fire. Turning on the spot is fine.' },
  fv4005: { count: 'oneshot', need: 1, text: 'Destroy a Tiger I with a single shell', unit: 'Tigers', hint: 'It has to be unhurt before. The Sheridan can do it, though not every time.' },
  tiger2: { count: 'kill', need: 10, text: 'Destroy 10 tanks', unit: 'tanks' },
  maus: { count: 'boss', need: 1, text: 'Destroy the Leopard 2A7+, the boss in the forest', unit: 'bosses' },
};

const KEY = 'garrison3d.tree', KMH = 0.45;

export class Quests {
  /** `won(id)`: a quest is done. `moved()`: something counted. */
  constructor({ won, moved }) {
    const s = loadJSON(KEY) || {}; this.won = won; this.moved = moved;
    this.open = new Set(Array.isArray(s.open) ? s.open : []); this.have = s.have && typeof s.have === 'object' ? s.have : {}; this.now = QUESTS[s.now] && !this.open.has(s.now) ? s.now : null;
    this.used = new Set(Array.isArray(s.used) ? s.used : []);                    // promo codes (codes.js)
    this.mag = {}; this.kills = []; this.unsaved = 0; this.owed = [];
    // a quest made easier since: whoever has done enough of it already has it, and hears so once under way
    for (const [id, q] of Object.entries(QUESTS)) { if (!this.open.has(id) && (this.have[id] || 0) >= q.need) { this.open.add(id); this.owed.push(id); if (this.now === id) { this.now = null; } } }
    if (this.owed.length) { this.save(); }
  }

  save() { this.unsaved = 0; saveJSON(KEY, { open: [...this.open], have: this.have, now: this.now, ...(this.used.size ? { used: [...this.used] } : {}) }); }
  /** All of them, whatever their quests; what was done for those stays noted. Returns how many are new. */
  unlockAll() { const more = Object.keys(QUESTS).filter((id) => !this.open.has(id)); for (const id of more) { this.open.add(id); } this.owed = []; this.now = null; this.save(); this.moved(); return more.length; }
  get all() { return Object.keys(QUESTS).every((id) => this.open.has(id)); }
  yours(id) { return FREE.includes(id) || this.open.has(id); }
  /** How far a quest has got: [done, needed]. */
  far(id) { const q = QUESTS[id]; return [Math.min(q.need, this.have[id] || 0), q.need]; }
  /** Research this one from now on. */
  pick(id) { if (!QUESTS[id] || this.yours(id)) { return; } this.now = id; this.mag = {}; this.kills = []; this.save(); this.moved(); }

  /** Something happened: `n` of `what`. */
  tell(what, n = 1) {
    while (this.owed.length) { this.moved(); this.won(this.owed.pop()); }
    const id = this.now, q = QUESTS[id]; if (!q || q.count !== what || !(n > 0)) { return; }
    const was = this.have[id] || 0, is = q.run ? Math.max(was, n) : was + n; if (is === was) { return; }
    this.have[id] = is;
    if (is >= q.need) { this.open.add(id); this.now = null; this.save(); this.moved(); this.won(id); return; }
    // driving ticks sixty times a second: written down now and then
    if (what === 'km') { this.unsaved += n; if (this.unsaved > 0.2) { this.save(); this.moved(); } } else { this.save(); this.moved(); }
  }

  /** You destroyed `foe`. `b`: the shell that did it or lit the fire, null for a crash. `whole`: it was unhurt, and the shell itself killed it. `far`: m. */
  killed(foe, { b, whole, far, now, speed }) {
    const v = Math.abs(b ? b.going : speed) * KMH; this.kills = [...this.kills.filter((t) => now - t <= SOON), now];
    this.tell('kill'); this.tell('soon', this.kills.length); if (foe.spec.boss) { this.tell('boss'); }
    if (v >= FAST) { this.tell('fast'); } if (b && v < 1) { this.tell('still'); } if (b && far > FAR) { this.tell('far'); }
    if (b && b.mag) { if (this.mag.id !== b.mag) { this.mag = { id: b.mag, n: 0 }; } this.tell('magazine', ++this.mag.n); }
    if (whole && foe.model === 'tiger1') { this.tell('oneshot'); }
  }
}
