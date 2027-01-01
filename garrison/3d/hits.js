/*
 * HIT MARKERS
 * ===========
 * What a hit did, at a glance. Yours: a mark round the crosshair, and left of it the damage with a word for what happened (over it hangs
 * the marker of the tank you hit, right of it the rangefinder answers). Theirs, on you: the same words below the crosshair, without the mark. The hit log
 * in the corner (main.js) has the rest.
 *
 * The marks differ in shape and not only in color. Each is four strokes round the middle, on the diagonals:
 *
 *   through   an X, green                  it went through
 *   burst     a short X, yellow            it hurt without going through: HE on a plate, a blast close by, a crash
 *   stopped   a diamond of bars, pale      the armor held
 *   ricochet  four strokes bent off, pale  it skipped off
 *   broke     only the ring, orange        nothing but a track, the ammo rack or a fire. With damage as well, the ring goes round the X
 *   kill      a long, thick X, red         destroyed
 */
/** What broke, in two words. */
export const CRIT = { track: 'TRACK BROKEN', rack: 'AMMO RACK HIT', fire: 'ON FIRE' };
/** One stroke of each mark, lying to the right of the middle: it is turned to the four diagonals. */
const STROKE = { through: 'M20 0H36', burst: 'M20 0H26.5', stopped: 'M27 -16V16', ricochet: 'M37 -5L23.5 -3L33 8', broke: '', kill: 'M15 0H44' };
const WORD = { through: 'PENETRATED', burst: 'NOT PENETRATED', stopped: 'BLOCKED', ricochet: 'RICOCHET', kill: 'DESTROYED' };
/** Hits this close together, s, on one tank with the same end are one: a gun that fires three times a second would be a blur. */
const TOGETHER = 0.8;
/** How long one is up, ms, and how many are. */
const UP = 1800, MOST = 3;

const el = (tag, cls, text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
const num = (n) => Math.round(n).toLocaleString('en-US');

/** Which of the marks a hit gets. `h`: a line of the hit log. */
export const kindOf = (h, mine = true) => (mine && h.dead ? 'kill' : h.ram || h.blast || (h.damage && h.result === 'burst') ? 'burst' : h.damage || h.fire ? 'through' : h.broke && h.broke.length ? 'broke' : h.result === 'ricochet' ? 'ricochet' : 'stopped');

export class Hits {
  constructor() {
    this.mark = document.getElementById('hitmark'); this.box = { dealt: document.getElementById('hits'), taken: document.getElementById('ouch') }; this.up = { dealt: [], taken: [] };
    const four = (d) => [45, 135, 225, 315].map((a) => `<path transform="rotate(${a})" d="${d}" />`).join(''), ring = '<circle r="46" pathLength="8" />';
    // everything twice: dark and wider underneath, to be seen on snow and on a shadow alike
    this.mark.innerHTML = Object.entries(STROKE).map(([k, d]) => `<g class="${k}"><g class="under">${four(d)}</g>${four(d)}</g>`).join('') + `<g class="ring"><g class="under">${ring}</g>${ring}</g>`;
  }

  /** `which`: dealt or taken; `hit`: the line of the hit log it goes with, which may still be corrected: see again(). */
  show(which, tank, hit) {
    const all = this.up[which], last = all[0], now = performance.now(), kind = kindOf(hit, which === 'dealt');
    if (last && last.tank === tank && last.kind === kind && kind !== 'kill' && now - last.at < TOGETHER * 1000) { last.hits.push(hit); last.at = now; this._paint(which, last); this._start(which, last); } else { const one = { tank, hits: [hit], at: now, box: el('div', '') }; this._paint(which, one); this._put(which, one); }
    if (which === 'dealt') { this._flash(kind, !!(hit.broke && hit.broke.length) && !hit.dead); }
  }

  /** The other player's side knew better what that hit took, or whether it was the end (live.js). */
  again(hit) {
    const one = this.up.dealt.find((o) => o.hits.includes(hit)); if (!one) { this.show('dealt', null, hit); return; }
    const was = one.kind; this._paint('dealt', one); if (one.kind === 'kill' && was !== 'kill') { this._start('dealt', one); this._flash('kill', false); }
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

  _flash(kind, broke) { const m = this.mark; m.setAttribute('class', ''); void m.getBoundingClientRect(); m.setAttribute('class', `on ${kind}${broke || kind === 'broke' ? ' broke' : ''}`); }
}
