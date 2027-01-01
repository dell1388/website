/*
 * HIT MARKERS
 * ===========
 * A small white X on the crosshair when a shell of yours goes through, and a red one when a tank is destroyed, however that came about. Nothing for a bounce, a
 * shot that was stopped, or damage without going through. No more than that, as the owner wants it (January 1, 2027): what a hit did stands in the hit log in
 * the corner (main.js). The damage and a word for it, left of the crosshair for yours
 * and below it for those on you, are still here, switched off: WORDS.
 */
/** Say what a hit did beside the crosshair: yours, those on you. */
export const WORDS = { dealt: false, taken: false };
/** What broke, in two words. */
export const CRIT = { track: 'TRACK BROKEN', rack: 'AMMO RACK HIT', fire: 'ON FIRE' };
const WORD = { through: 'PENETRATED', burst: 'NOT PENETRATED', stopped: 'BLOCKED', ricochet: 'RICOCHET', kill: 'DESTROYED' };
/** Hits this close together, s, on one tank with the same end are one: a gun that fires three times a second would be a blur. */
const TOGETHER = 0.8;
/** How long one is up, ms, and how many are. */
const UP = 1800, MOST = 3;

const el = (tag, cls, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const num = (n) => Math.round(n).toLocaleString('en-US');

/** What a hit came to. `h`: a line of the hit log. */
export const kindOf = (h, mine = true) => (mine && h.dead ? 'kill' : h.ram || h.blast || (h.damage && h.result === 'burst') ? 'burst' : h.damage || h.fire ? 'through' : h.broke && h.broke.length ? 'broke' : h.result === 'ricochet' ? 'ricochet' : 'stopped');

export class Hits {
  constructor() {
    this.mark = document.getElementById('hitmark'); this.box = { dealt: document.getElementById('hits'), taken: document.getElementById('ouch') }; this.up = { dealt: [], taken: [] };
    // twice: dark and wider underneath, to be seen on snow and on a shadow alike
    const x = '<path d="M-20 -20L-9 -9M9 -9L20 -20M9 9L20 20M-20 20L-9 9" />'; this.mark.innerHTML = `<g class="under">${x}</g>${x}`;
  }

  /** `which`: dealt or taken; `hit`: the line of the hit log it goes with, which may still be corrected: see again(). */
  show(which, tank, hit) {
    if (which === 'dealt' && (hit.dead || hit.result === 'through')) { this._flash(!!hit.dead); } if (!WORDS[which]) { return; }
    const all = this.up[which], last = all[0], now = performance.now(), kind = kindOf(hit, which === 'dealt');
    if (last && last.tank === tank && last.kind === kind && kind !== 'kill' && now - last.at < TOGETHER * 1000) { last.hits.push(hit); last.at = now; this._paint(which, last); this._start(which, last); } else { const one = { tank, hits: [hit], at: now, box: el('div', '') }; this._paint(which, one); this._put(which, one); }
  }

  /** The other player's side knew better what that hit took, or whether it was the end (live.js). */
  again(hit) {
    if (hit.dead) { this._flash(true); } if (!WORDS.dealt) { return; }
    const one = this.up.dealt.find((o) => o.hits.includes(hit)); if (!one) { this.show('dealt', null, hit); return; }
    const was = one.kind; this._paint('dealt', one); if (one.kind === 'kill' && was !== 'kill') { this._start('dealt', one); }
  }

  /** A word of another kind, where the hits on you are told. */
  tell(text) { const box = el('div', 'hit good'); box.append(el('b', '', text)); this._put('taken', { hits: [], box, at: 0 }); }

  _put(which, one) { const all = this.up[which]; all.unshift(one); this.box[which].prepend(one.box); while (all.length > MOST) { this._drop(which, all[all.length - 1]); } this._start(which, one); }
  _drop(which, one) { clearTimeout(one.end); one.box.remove(); this.up[which] = this.up[which].filter((o) => o !== one); }
  _start(which, one) { clearTimeout(one.end); one.end = setTimeout(() => this._drop(which, one), UP); one.box.classList.remove('on'); void one.box.offsetWidth; one.box.classList.add('on'); }

  _paint(which, one) {
    const { hits } = one, h = hits[hits.length - 1], kind = one.kind = kindOf(h, which === 'dealt'), sum = hits.reduce((s, q) => s + q.damage, 0), many = hits.length > 1 ? ` ×${hits.length}` : '', broke = h.dead ? [] : [...new Set(hits.flatMap((q) => q.broke || []))];
    const how = h.ram ? 'RAMMED' : h.blast ? 'BLAST' : '', word = kind === 'kill' ? [how, WORD.kill].filter(Boolean).join(' · ') : how || WORD[kind] || '';
    const what = h.name ? `${h.name}${h.mm && kind === 'stopped' ? ` · ${Math.round(h.mm)} mm` : ''}`.toUpperCase() : '';
    one.box.className = `hit ${kind}${one.box.classList.contains('on') ? ' on' : ''}`; one.box.replaceChildren();
    if (h.fire) { one.box.append(el('b', '', 'BURNT OUT')); if (kind === 'kill') { one.box.append(el('span', '', WORD.kill)); } return; }
    if (sum) { one.box.append(el('b', '', num(sum)), el('span', '', word + many)); } else if (kind !== 'broke') { one.box.append(el('b', '', WORD[kind] + many), el('span', '', what)); }
    for (const q of broke) { one.box.append(el(sum ? 'em' : 'b', 'part', CRIT[q])); }
  }

  _flash(dead) { const m = this.mark, now = performance.now(); if (dead) { this.red = now; } else if (now - this.red < 300) { return; } m.setAttribute('class', ''); void m.getBoundingClientRect(); m.setAttribute('class', dead ? 'on dead' : 'on'); }
}
