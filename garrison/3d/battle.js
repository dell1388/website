/*
 * FIVE AGAINST FIVE
 * =================
 * You and four crews of your own against five others, on one of the grounds of maps.js, until one side has no tank left or the time is up. Both
 * sides drive tanks of the tech tree, all of the tier of yours, with the same numbers as when you drive them. Nothing mends its
 * armor and nobody comes back. While it lasts the rest of Garrison stands still, out of sight, and goes on afterwards where it was.
 *
 * Knocked out, you look on over a friend's turret, and can take that tank over from its crew: the next one too, until none is left.
 *
 * What the crews of both sides make of it is in bots.js; the line-ups, who has won and what is said about it are here. main.js
 * has the shells, the hits and the picture; it asks here who is against whom. live.js makes the same battle one between two players.
 */
import { Bot, PACE } from './bots.js';
import { Player } from './crews.js';
import { Model } from './tanks.js';
import { TREE, nationOf } from './quests.js';
import { SOLO } from './gunnery.js';
import { M } from './block.js';
import { PLAYER_TANKS } from './base/content/tanks.js';
import { TILE } from './base/world/world.js';
import { enter, leave } from './stage.js';
import { MAPS } from './maps.js';
import { CLASSES } from './spotting.js';
import { loadJSON, saveJSON } from './base/core/storage.js';

const $ = (id) => document.getElementById(id);
const KEY = 'garrison3d.fights';
/** The kill feed: how many at once, for how long, how long going (s); and what is said between the two names. */
const FEED = { most: 5, stay: 9, fade: 1 };
const HOW = { shot: 'shot', blast: 'blew up', ram: 'rammed', fire: 'burned' };

/** All in seconds: before the start, the whole of it, how long it goes on once it is decided, and how quiet it may get before crews are told where to look. */
export const TIME = { ready: 5, fight: 480, over: 3.5, quiet: 30 };

/** The mark of a tank's class, as over the tanks and on the map. */
const mark = (t) => { const ns = 'http://www.w3.org/2000/svg', e = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path'); e.setAttribute('viewBox', '-10 -10 20 20'); e.setAttribute('class', 'cls'); p.setAttribute('d', CLASSES[t.spec.cls].path); e.append(p); return e; };

export const tierOf = (id) => TREE[nationOf(id)].indexOf(id);
const mix = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };
/** What a tank is worth to its side, roughly: what a crew does with it a second, and a little for how long it lasts. As simulated fights had it (December 2026). */
const worth = (id) => { const s = PLAYER_TANKS[id], pace = s.clip ? (s.clip.size * s.damage) / (s.reload * PACE.clip + Math.max(PACE.least, s.clip.gap * 1.5) * (s.clip.size - 1)) : s.damage / (Math.max(PACE.least, s.reload * PACE.calm * 1.15)); return pace * s.hp ** 0.3; };

/** Yours, and theirs: all of one tier, nobody twice on a side, and of a handful of ways to deal them the most even. */
export function lineUp(mine) {
  const pool = Object.values(TREE).map((t) => t[tierOf(mine)]), sum = (l) => l.reduce((s, id) => s + worth(id), 0); let best = null;
  for (let i = 0; i < 16; i++) {
    const us = mix(pool.filter((id) => id !== mine)).slice(0, 4), them = mix(pool).slice(0, 5), off = Math.abs(sum([mine, ...us]) - sum(them));
    if (!best || off < best.off) { best = { us, them, off }; }
  }
  return best;
}

/* ------------------------------------------------------------------ the fight */

export class Battle {
  /** `plan`: { map, flip }, one of MAPS and whether you start in the east; and for a battle with other players in it (live.js) the line-ups, where each of `us` and `them` and you yourself stand, and what the other tanks are made of. */
  constructor(game, plan = {}) {
    const g = this.g = game, { me } = g; this.mine = me; this.phase = 'ready'; this.t = TIME.ready; this.left = TIME.fight; this.quietT = 0; this.told = {};
    const ground = this.ground = enter(g, MAPS[plan.map] || MAPS.steppe), { west: WEST, east: EAST } = ground.starts;
    // the rest of Garrison waits
    this.kept = { foes: g.foes, tanks: g.tanks, logs: g.logs };
    for (const f of g.foes) { f.near = f.visible = false; f.model3.root.visible = false; f.tag.el.style.opacity = f.tag.arrow.style.opacity = 0; }
    g.pads.all.visible = false; g.pads.here = null; g.shells = []; g.fx.douse(); g.logs = { dealt: [], taken: [] }; g._list('dealt'); g._list('taken');

    const deal = plan.us ? plan : lineUp(me.model), west = (side) => (side === 'ally') !== !!plan.flip, used = new Map();
    const body = (id) => { const all = (g.bodies ||= {})[id] ||= [], i = used.get(id) || 0; used.set(id, i + 1); if (!all[i]) { all[i] = new Model(id); g.scene.add(all[i].root); } all[i].renew(); return all[i]; };
    const crew = (id, side, n, spot) => new (plan.Crew || Bot)(ground, { id, side, n, at: (west(side) ? WEST : EAST)[spot], body: body(id) });
    g.allies = deal.us.map((id, i) => crew(id, 'ally', i, (plan.at || [0, 1, 3, 4])[i])); g.foes = deal.them.map((id, i) => crew(id, 'enemy', i, plan.spots ? plan.spots[i] : i));
    this.us = [me, ...g.allies]; this.them = [...g.foes]; this.all = [...this.us, ...this.them]; g.tanks = this.all; for (const t of this.all) { t.slower = 1; }
    for (const b of g.crews) { b.join(this.against(b), this.beside(b), this.all); Object.assign(b, { tag: g._tag() }); b.tag.name.textContent = b.spec.name; b.tag.el.classList.toggle('ally', b.ally); }
    me.stat = { damage: 0, kills: 0 }; const [x, y, angle] = (plan.flip ? EAST : WEST)[plan.seat ?? 2]; me.spawn = { x: x * TILE, y: y * TILE, angle }; me.block = ground; me.world = ground.world; this._home();
    this.feed = []; $('feed').replaceChildren(); document.body.classList.add('battle'); this._pips(); this.paint();
  }

  /** You, set down where you start and as good as new. */
  _home() {
    const { g } = this, { me } = g; me.home(); me.shield = 0; me.knock = 0; me.exposedT = 0; me.airT = undefined; me.wide = 0;
    g.look.yaw = me.angle; g.look.pitch = -0.06; g.side.yaw = g.side.pitch = 0; g.reach = undefined; g.far = null; g.sway.at = null; g.marks.lift(); g.letGo = true; g.showT = 0; g.struck = null; g.lands = null; g.controls.toggled = g.controls.hold = false;
  }

  /** Whom a tank may hurt, and who is with it. */
  against(t) { return t.team === 'enemy' ? this.us : this.them; }
  beside(t) { return t.team === 'enemy' ? this.them : this.us; }
  hostile(a, b) { return (a.team === 'enemy') !== (b.team === 'enemy'); }
  up(side) { return side.filter((t) => !t.dead).length; }

  /** Nobody moves or fires yet. */
  get held() { return this.phase === 'ready'; }

  step(dt) {
    const { g } = this;
    if (this.phase === 'ready') {
      const was = Math.ceil(this.t); this.t -= dt; if (this.t <= 0) { this.phase = 'fight'; g.say('Go', 'knock out all five'); g.audio.fanfare(); } else if (Math.ceil(this.t) !== was) { g.audio.tick(0); }
    } else if (this.phase === 'fight') {
      this.left = Math.max(0, this.left - dt); this._hush(dt); const us = this.up(this.us), them = this.up(this.them);
      if (this.left <= 60 && !this.told.minute) { this.told.minute = true; g.say('One minute left', 'the side with more tanks wins'); }
      if (!us || !them || !this.left) { this._decide(us, them); }
    } else if (this.phase === 'over') { this.t -= dt; if (this.t <= 0) { this.phase = 'done'; this._result(); } }
    if (g.me.dead) { this._watch(dt); }
    this._prompt(); this._fade(dt);
  }

  /** Nobody has been hurt for a while: each crew hears of the nearest of the others. */
  _hush(dt) {
    const { g } = this; this.quietT += dt;
    if (this.quietT > TIME.quiet) { this.quietT = TIME.quiet - 8; for (const b of g.crews) { if (!b.dead) { const near = this.against(b).filter((t) => !t.dead).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0]; if (near) { b.hear({ x: near.x, y: near.y, vx: 0, vy: 0 }); } } } }
  }

  /** More tanks; else more of their health. */
  _decide(us, them) {
    const health = (l) => Math.round((100 * l.reduce((s, t) => s + (t.dead ? 0 : Math.max(0, t.hp)), 0)) / l.reduce((s, t) => s + t.maxHp, 0)), a = us - them || health(this.us) - health(this.them);
    let why = !us && !them ? 'nobody is left on either side' : !them ? 'all five knocked out' : !us ? 'your whole team is out' : us !== them ? `time is up: ${us} tanks to ${them}` : a ? 'time is up: as many tanks, but more health left' : 'time is up: nothing between you';
    if (a < 0 && us && us === them) { why = 'time is up: as many tanks, but they have more health left'; }
    this._close(a, why);
  }

  /** That was it: won if `a` is over 0, lost if it is under. */
  _close(a, why) {
    this.won = a > 0 ? 1 : a < 0 ? -1 : 0; this.why = why;
    this.phase = 'over'; this.t = TIME.over; const key = this.key || KEY, q = this.tally = { won: 0, lost: 0, drawn: 0, ...loadJSON(key) }; q[this.won > 0 ? 'won' : this.won < 0 ? 'lost' : 'drawn']++; saveJSON(key, q);
    this.g.say(this.word, this.why); if (this.won > 0) { this.g.audio.fanfare(); } else { this.g.audio.denied(); }
  }
  get word() { return this.won > 0 ? 'Victory' : this.won < 0 ? 'Defeat' : 'Draw'; }

  /** `by` took `n` off `tk`; `dead`: that was the end of it. */
  tell(by, tk, n, dead) {
    if (this.phase === 'over' || !this.hostile(by, tk)) { return; }
    this.quietT = 0; by.stat.damage += n; if (dead) { by.stat.kills++; }
  }

  /** A tank is out, `by`'s doing or nobody's: a wreck in the way, to be driven round. */
  lost(tk, by, how) { this._fell(tk, by, how); this.ground.wreck(tk); this._pips(); }

  /** The kill feed: who knocked out whom, the newest at the bottom, each for FEED.stay seconds. Named as it was at that moment: you may be in another tank later. */
  _fell(tk, by, how) {
    const li = document.createElement('li'), name = (t) => { const e = document.createElement('b'); e.textContent = t.team === 'player' ? `${t.spec.name} (you)` : t.spec.name; e.className = this.us.includes(t) ? 'us' : 'them'; return e; }, word = document.createElement('span');
    word.textContent = by ? HOW[how] : how === 'drown' ? 'drowned' : 'knocked out'; li.append(...(by ? [name(by), word, name(tk)] : [name(tk), word])); if (by && by.team === 'player') { li.className = 'mine'; } else if (tk.team === 'player') { li.className = 'me'; }
    $('feed').append(li); this.feed.push({ li, t: FEED.stay }); while (this.feed.length > FEED.most) { this.feed.shift().li.remove(); }
  }
  _fade(dt) { for (const f of this.feed) { f.t -= dt; if (f.t < FEED.fade) { f.li.style.opacity = Math.max(0, f.t / FEED.fade).toFixed(2); } } while (this.feed.length && this.feed[0].t <= 0) { this.feed.shift().li.remove(); } }

  /** Knocked out, you look on over a friend's turret. */
  _watch(dt) {
    const { g } = this, up = g.allies.filter((t) => !t.dead), asked = this.asked; this.asked = false; if (asked) { this.waitT = 0; } this.waitT = (this.waitT ?? 2.5) - dt; const tap = g.controls.takeFire(), next = tap && !this.pressed; this.pressed = tap;
    if (this.waitT > 0 || !up.length) { return; }
    if (asked && this.free) { this.take(this.watch); return; } if (asked && this.watch) { this.goneT = 0; } const on = asked && this.watch && this.watch.human && up.some((t) => !t.human);          // not that one: is there a bot's?
    if (!this.watch || (this.watch.dead && (this.goneT = (this.goneT ?? 1.5) - dt) <= 0) || (next && !this.watch.dead) || on) {
      this.goneT = undefined; const i = up.indexOf(this.watch), order = [...up.slice(i + 1), ...up.slice(0, i + 1)]; this.watch = ((!this.watch || on) && order.find((t) => !t.human)) || order[0]; g.look.yaw = this.watch.angle; g.look.pitch = -0.12; g.sway.at = null; g.reach = undefined; g.showT = 0;
      g.say(this.watch.spec.name, this.watch.human ? 'a player · you are looking on' : 'you are looking on');
    }
  }

  /** You want the tank you look on over. Heard at the next tick. */
  ask() { if (this.g.me.dead) { this.asked = true; this.askedAt = performance.now(); } }
  /** Can you have it? Not if somebody is in it. */
  get free() { return this.phase === 'fight' && !!this.watch && !this.watch.dead && !this.watch.human; }

  /**
   * `bot`'s tank is yours, just as it is. Your last one stays behind as a wreck, in that crew's place among your friends; the order of the
   * sides stays, since the other player's screen knows tanks by their number (live.js). Your own one, for later, is `this.mine`.
   */
  take(bot) {
    const { g } = this, was = g.me, me = new Player(this.ground, bot.model, bot.spec, was.spawn, bot.model3, bot); me.base = { ...bot.stat };
    for (const l of [this.us, this.all]) { l[l.indexOf(bot)] = me; } g.allies[g.allies.indexOf(bot)] = was; g.me = me;
    Object.assign(was, { tag: bot.tag, ally: true, near: true }); bot.tag.el.style.opacity = bot.tag.arrow.style.opacity = 0;
    // to everybody else nothing has changed: it is the same tank
    for (const b of g.crews) { if (b.quarry === bot) { b.quarry = me; } if (b.hitBy && b.hitBy.t === bot) { b.hitBy.t = me; } const k = b.known && b.known.get(bot); if (k) { b.known.delete(bot); b.known.set(me, k); } const v = b.spied && b.spied.get(bot); if (v) { b.spied.delete(bot); b.spied.set(me, v); } }
    for (const s of g.shells) { if (s.by === bot) { s.by = me; } }
    this.watch = null; this.waitT = this.goneT = undefined; g.controls.takeFire(); g.controls.hold = g.controls.down('KeyZ'); g.controls.toggled = this.askedAt !== undefined && g.sightT >= this.askedAt; g.letGo = true;
    me.model3.outline('#262a1d', 1.3); me.model3.ring(true); me.model3.fineLines(true); g.zoomOf = null; g.wasV = undefined; g.wasLoading = false; g.lands = null; g.struck = null; g.redT = 0; g.showT = 0; g._named(); this._pips(); g.audio.ui();
    g.say(me.spec.name, 'yours now · its crew is out of it');
  }

  /** What you have done, in all the tanks you have had. */
  get yours() { const n = { kills: 0, damage: 0 }; for (const t of this.us) { if (t.team === 'player') { for (const k of ['kills', 'damage']) { n[k] += t.stat[k] - (t.base ? t.base[k] : 0); } } } return n; }

  /** The button while you look on: whose tank it is, and what is left of it. */
  _prompt() {
    const { g } = this, w = this.watch, on = g.me.dead && this.free, el = $('take'), many = on && this.up(this.us) > 1; if (this.looks !== on) { this.looks = on; el.classList.toggle('on', on); document.body.classList.toggle('looking', on); $('tFire').textContent = on ? 'NEXT' : 'FIRE'; }
    if (!on) { return; } const what = `TAKE OVER THE ${w.spec.name.toUpperCase()}`, left = `${Math.ceil(w.hp).toLocaleString('en-US')} of ${w.maxHp.toLocaleString('en-US')} HP${many ? ` · ${g.controls.touch ? 'NEXT' : 'fire'} for another` : ''}`;
    if (el.children[1].textContent !== what) { el.children[1].textContent = what; } if (el.children[2].textContent !== left) { el.children[2].textContent = left; }
  }

  /** Back in the tank you came in. */
  _own() {
    const { g } = this, now = g.me; if (now === this.mine) { return; } now.inside.clear(); now.model3.root.visible = false; this.mine.tag.el.remove(); this.mine.tag.arrow.remove(); this.mine.tag = null; this.mine.ally = false;
    g.allies = g.allies.filter((t) => t !== this.mine); g.me = this.mine; g.me.model3.root.visible = true; g._named();
  }

  /* ---------------------------------------------------------------- what is said */

  /** Ten marks over the picture, one a tank: what class it is, and whether it still fights. */
  _pips() { for (const [id, side] of [['usPips', this.us], ['themPips', this.them]]) { $(id).replaceChildren(...side.map((t) => { const e = document.createElement('i'); e.className = `${t.dead ? 'out' : ''}${t === this.g.me || t.human ? ' me' : ''}`; e.title = `${t.spec.name}, ${CLASSES[t.spec.cls].name}${t.dead ? ', knocked out' : ''}`; e.append(mark(t)); return e; })); } }

  /** Both teams as lists, the most damage on top, into two boxes: while Tab is held, and at the end. */
  list(...ids) {
    const el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) { e.className = cls; } return e; };
    [['Your team', this.us], ['Theirs', this.them]].forEach(([name, side], i) => {
      const rows = [...side].sort((a, b) => b.stat.damage - a.stat.damage);
      $(ids[i]).replaceChildren(el('b', name, 'head'), el('b', 'damage', 'head'), el('b', 'kills', 'head'), ...rows.flatMap((t) => {
        const c = `${t.team === 'player' ? 'me' : ''}${t.dead ? ' out' : ''}`, who = el('span', '', c); who.append(mark(t), t.team === 'player' ? `${t.spec.name} (you)` : t.person ? `${t.spec.name} (a player)` : t.spec.name);
        return [who, el('span', Math.round(t.stat.damage).toLocaleString('en-US'), c), el('span', `${t.stat.kills}`, c)];
      }));
    });
  }

  paint() {
    const s = Math.ceil(this.phase === 'ready' ? this.t : this.left), text = this.phase === 'ready' ? `${s}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, el = $('clock');
    if (el.textContent !== text) { el.textContent = text; el.classList.toggle('low', this.phase === 'fight' && this.left < 31); }
  }

  _result() {
    const { g } = this, q = this.tally;
    $('resultWord').textContent = this.word; $('resultWhy').textContent = `${this.why} · ${q.won} won, ${q.lost} lost${q.drawn ? `, ${q.drawn} drawn` : ''} so far`;
    this.list('usTable', 'themTable');
    g.pause(); document.body.classList.add('settled'); $('result').classList.remove('hidden'); $('again').focus({ preventScroll: true });
  }

  /** Everything back as it was before. */
  end() {
    this._own(); this.watch = null; this._prompt(); const { g } = this, { me } = g; g.list(false); for (const b of g.crews) { b.inside.clear(); b.model3.root.visible = false; b.tag.el.remove(); b.tag.arrow.remove(); }
    this.feed = []; $('feed').replaceChildren(); this.ground.clear(); leave(g); g.foes = this.kept.foes; g.allies = []; g.tanks = this.kept.tanks; g.logs = this.kept.logs; g._list('dealt'); g._list('taken');
    g.battle = null; g.shells = []; g.fx.douse(); g.pads.all.visible = true; me.spawn = g.start; me.block = g.block; me.world = g.block.world; me.slower = SOLO; this._home(); me.shield = 2;
    document.body.classList.remove('battle', 'settled'); $('result').classList.add('hidden'); g.fit();
  }
}
