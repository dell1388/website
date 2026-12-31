/*
 * FIVE AGAINST FIVE
 * =================
 * You and four crews of your own against five others, on the steppe (field.js), until one side has no tank left or the time is up. Both
 * sides drive tanks of the tech tree, all of the tier of yours, with the same numbers as when you drive them. Nothing mends its
 * armor and nobody comes back. While it lasts the rest of Garrison stands still, out of sight, and goes on afterwards where it was.
 *
 *   Bot      a crew that fights either side: the enemy's way of thinking (base/entities/enemy.js), with a choice of whom to go for
 *   Battle   the line-ups, the ground, who has won, and what is said about it
 *
 * main.js has the shells, the hits and the picture; it asks here who is against whom. live.js makes the same battle one between two players.
 */
import { Foe, handling } from './crews.js';
import { Model } from './tanks.js';
import { TREE, nationOf } from './quests.js';
import { M } from './block.js';
import { PLAYER_TANKS } from './base/content/tanks.js';
import { TILE } from './base/world/world.js';
import { enter, leave } from './steppe.js';
import { LANES } from './field.js';
import { clamp } from './base/core/rng.js';
import { loadJSON, saveJSON } from './base/core/storage.js';

const $ = (id) => document.getElementById(id);
const KEY = 'garrison3d.fights';

/** All in seconds: before the start, the whole of it, how long it goes on once it is decided, and how quiet it may get before crews are told where to look. */
export const TIME = { ready: 5, fight: 480, over: 3.5, quiet: 30 };

/** By which of the three ways each of a side sets out. */
const LANE_OF = [0, 0, 1, 2, 2];

/** How each kind goes about it: m it likes to fight at, and whether it slides about while it does. */
const WAYS = { Light: [45, true], Medium: [60], Autoloader: [60], Heavy: [40], 'Tank destroyer': [120], Sniper: [130], 'Heavy hitter': [90] };
/** How good the crews are: `spread` stretches the time between shells with the distance (crews.js), `calm` stretches it anyway, `least` s is as fast as any of them fires, `most` times the gun's own pace as slow. A player who aims does better. */
const HANDS = { spread: 0.035, calm: 2.8, least: 1.9, most: 5 };
/** Everybody takes this many times as long to load here as outside (the owner, December 2026). Between two shells of one clip it is as ever. */
export const SLOW = 1.5;
const SIGHT = 250;                                                           // m

const tierOf = (id) => TREE[nationOf(id)].indexOf(id);
const mix = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };
/** What a tank is worth to its side, roughly: what a crew does with it a second, and a little for how long it lasts. As simulated fights had it (December 2026). */
const worth = (id) => { const s = PLAYER_TANKS[id], pace = s.clip ? (s.clip.size * s.damage) / (s.reload * 1.5 * SLOW + Math.max(HANDS.least, s.clip.gap * 1.5) * (s.clip.size - 1)) : s.damage / (Math.max(HANDS.least, s.reload * HANDS.calm) * SLOW); return pace * s.hp ** 0.3; };

/** Yours, and theirs: all of one tier, nobody twice on a side, and of a handful of ways to deal them the most even. */
export function lineUp(mine) {
  const pool = Object.values(TREE).map((t) => t[tierOf(mine)]), sum = (l) => l.reduce((s, id) => s + worth(id), 0); let best = null;
  for (let i = 0; i < 16; i++) {
    const us = mix(pool.filter((id) => id !== mine)).slice(0, 4), them = mix(pool).slice(0, 5), off = Math.abs(sum([mine, ...us]) - sum(them));
    if (!best || off < best.off) { best = { us, them, off }; }
  }
  return best;
}

/* ------------------------------------------------------------------ a crew */

export class Bot extends Foe {
  /** side: 'ally' or 'enemy'; at: [x, y, facing] and way: points, in tiles; body: the model to use. */
  constructor(ground, { id, side, n, at, way, body }) {
    const spec = PLAYER_TANKS[id], h = handling(spec, id), [range, strafe] = WAYS[spec.kind] || WAYS.Medium, tile = ([x, y]) => [x - 0.5, y - 0.5];
    super(ground, {
      id: `${side}-${n}`, model: id, spec, body, mode: 'patrol', facing: at[2], route: [at, ...way].map(tile),
      heft: [h.pivot / 1.9, h.traverse, 3.7 * (h.power / 18) ** 0.4, h.top / spec.speed], ai: { sight: SIGHT * M, range: range * M, retreat: 0.3, spread: HANDS.spread, strafe: !!strafe },
    });
    this.team = side; this.ally = side === 'ally'; this.reload = 0;
    this.quarry = null; this.nextT = Math.random() * 0.1; this.weighT = 0; this.turnOf = n; this.left = spec.clip ? spec.clip.size : 0; this.stat = { damage: 0, kills: 0 };
  }

  /** `rivals` and `friends`: tanks. `field`: all ten. */
  join(rivals, friends, field) { this.rivals = rivals; this.friends = friends; this.field = field; this.quarry = rivals[this.turnOf % rivals.length]; }

  /** Whom to go for. While it sees nobody it looks for each of them in turn; when it sees somebody it stays with them, unless another is a good deal nearer. */
  _choose(dt) {
    const up = this.rivals.filter((t) => !t.dead), q = this.quarry; if (!up.length) { return; }
    if (!q.dead && this.seen) {
      this.weighT -= dt; if (this.weighT > 0) { return; } this.weighT = 1.2;
      const far = (t) => Math.hypot(t.x - this.x, t.y - this.y), t = up.reduce((a, b) => (far(b) < far(a) ? b : a));
      if (t !== q && far(t) < far(q) * 0.7) { this.spotAt = 0; if (this._spot(this.world, t)) { this.quarry = t; } this.spotAt = 0; }
      return;
    }
    this.nextT -= dt; if (this.nextT > 0 && !q.dead) { return; } this.nextT = 0.11;
    this.turnOf = (this.turnOf + 1) % up.length; this.quarry = up[this.turnOf]; this.spotAt = 0; this.lookT = 0;
  }

  /** Its turn. Returns a shell when it fires. */
  live(dt) {
    this._choose(dt);
    this.calmT = 0;                                                    // no mending
    const shot = super.live(dt, this.quarry, this.friends, true);
    this.vx = Math.cos(this.angle) * this.speed; this.vy = Math.sin(this.angle) * this.speed;
    // it sees somebody, is loaded and still can't get a shot off: come round
    this.waits = !shot && this.seen && this.reload <= 0 && !(this.layT > 0) ? (this.waits || 0) + dt : 0; if (this.waits > 2) { this.blockT = Math.max(this.blockT || 0, 3); }
    if (shot) {
      const { clip } = this.spec; this.layT = clamp(this.layT * HANDS.calm, HANDS.least, Math.max(this.reloadTime, 1.2) * HANDS.most) * this.slower;
      if (clip) { this.left--; if (this.left > 0) { this.reload = this.layT = Math.max(HANDS.least, clip.gap * 1.5); } else { this.left = clip.size; this.reload = this.layT = this.reloadTime * this.loads * 1.5; } }
    }
    return shot;
  }

  /** Somebody hit it: if it was busy with nobody, that is the one to go for. */
  rouse(by) { if (this.dead) { return; } if (!this.seen && !by.dead) { this.quarry = by; } super.rouse(by); }

  /** Its own, still in one piece, and every wreck: a shell would stop there. */
  _inWay(o, d, l) { this.others = this.field.filter((t) => t.dead || t.team === this.team || (this.ally && t.team === 'player')); return super._inWay(o, d, l); }

  /** Hurt, it takes cover once. Then it fights on. */
  setState(s) { if (this.state === 'retreat' && s !== 'retreat') { this.ai.retreat = 0; } super.setState(s); }

  _leashed() { return false; }
  comeBack() { return false; }
}

/* ------------------------------------------------------------------ the fight */

export class Battle {
  /** `plan`, for a battle against a player (live.js): the line-ups, where each of `them` stands, `flip` for you in the east, and what their tanks are made of. */
  constructor(game, plan = {}) {
    const g = this.g = game, { me } = g; this.phase = 'ready'; this.t = TIME.ready; this.left = TIME.fight; this.quietT = 0; this.told = {};
    const ground = this.ground = enter(g), { west: WEST, east: EAST } = ground.starts;
    // the rest of Garrison waits
    this.kept = { foes: g.foes, tanks: g.tanks, logs: g.logs };
    for (const f of g.foes) { f.near = f.visible = false; f.model3.root.visible = false; f.tag.el.style.opacity = f.tag.arrow.style.opacity = 0; }
    g.pads.all.visible = false; g.pads.here = null; g.shells = []; g.fx.douse(); g.logs = { dealt: [], taken: [] }; g._list('dealt'); g._list('taken');

    const deal = plan.us ? plan : lineUp(me.model), west = (side) => (side === 'ally') !== !!plan.flip, lanes = [0, 1, 2], used = new Map();
    const body = (id) => { const all = (g.bodies ||= {})[id] ||= [], i = used.get(id) || 0; used.set(id, i + 1); if (!all[i]) { all[i] = new Model(id); g.scene.add(all[i].root); } all[i].renew(); return all[i]; };
    const crew = (id, side, n, spot) => {
      // out by its own way, back by another
      const from = west(side) ? WEST : EAST, to = west(side) ? EAST : WEST, way = (l) => (west(side) ? LANES[l] : [...LANES[l]].reverse()), out = LANE_OF[spot], home = mix(lanes.filter((l) => l !== out))[0];
      return new (side === 'enemy' && plan.Foe ? plan.Foe : Bot)(ground, { id, side, n, at: from[spot], way: [...way(out), to[out * 2], ...[...way(home)].reverse()], body: body(id) });
    };
    g.allies = deal.us.map((id, i) => crew(id, 'ally', i, [0, 1, 3, 4][i])); g.foes = deal.them.map((id, i) => crew(id, 'enemy', i, plan.spots ? plan.spots[i] : i));
    this.us = [me, ...g.allies]; this.them = [...g.foes]; this.all = [...this.us, ...this.them]; g.tanks = this.all; for (const t of this.all) { t.slower = SLOW; }
    for (const b of g.crews) { b.join(this.against(b), this.beside(b), this.all); Object.assign(b, { tag: g._tag(), eyeT: Math.random() * 0.1, seenT: -99 }); b.tag.name.textContent = b.spec.name; b.tag.el.classList.toggle('ally', b.ally); }
    me.stat = { damage: 0, kills: 0 }; const [x, y, angle] = (plan.flip ? EAST : WEST)[2]; me.spawn = { x: x * TILE, y: y * TILE, angle }; me.block = ground; me.world = ground.world; this._home();
    document.body.classList.add('battle'); this._pips(); this.paint();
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
    this.quietT = 0; by.stat.damage += Math.min(n, Math.ceil(tk.hp)); if (dead) { by.stat.kills++; }
  }

  /** A tank is out: a wreck in the way, to be driven round. */
  lost(tk) { this.ground.wreck(tk); this._pips(); }

  /** Knocked out, you look on over a friend's turret. */
  _watch(dt) {
    const { g } = this, up = g.allies.filter((t) => !t.dead); this.waitT = (this.waitT ?? 2.5) - dt; const tap = g.controls.takeFire(), next = tap && !this.pressed; this.pressed = tap;
    if (this.waitT > 0 || !up.length) { return; }
    if (!this.watch || (this.watch.dead && (this.goneT = (this.goneT ?? 1.5) - dt) <= 0) || (next && !this.watch.dead)) {
      this.goneT = undefined; const i = up.indexOf(this.watch); this.watch = up[(i + 1) % up.length]; g.look.yaw = this.watch.angle; g.look.pitch = -0.12; g.sway.at = null; g.reach = undefined; g.showT = 0;
      g.say(this.watch.spec.name, up.length > 1 ? 'you are looking on · fire for the next one' : 'you are looking on');
    }
  }

  /* ---------------------------------------------------------------- what is said */

  /** Ten marks over the picture, one a tank. */
  _pips() { for (const [id, side] of [['usPips', this.us], ['themPips', this.them]]) { $(id).replaceChildren(...side.map((t) => { const e = document.createElement('i'); e.className = `${t.dead ? 'out' : ''}${t === this.g.me || t.rival ? ' me' : ''}`; e.title = t.spec.name; return e; })); } }

  paint() {
    const s = Math.ceil(this.phase === 'ready' ? this.t : this.left), text = this.phase === 'ready' ? `${s}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, el = $('clock');
    if (el.textContent !== text) { el.textContent = text; el.classList.toggle('low', this.phase === 'fight' && this.left < 31); }
  }

  _result() {
    const { g } = this, q = this.tally, el = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) { e.className = cls; } return e; };
    $('resultWord').textContent = this.word; $('resultWhy').textContent = `${this.why} · ${q.won} won, ${q.lost} lost${q.drawn ? `, ${q.drawn} drawn` : ''} so far`;
    const table = (id, name, side) => { const rows = [...side].sort((a, b) => b.stat.damage - a.stat.damage); $(id).replaceChildren(el('b', name, 'head'), el('b', 'damage', 'head'), el('b', 'kills', 'head'), ...rows.flatMap((t) => { const c = `${t === g.me ? 'me' : ''}${t.dead ? ' out' : ''}`; return [el('span', t === g.me ? `${t.spec.name} (you)` : t.rival ? `${t.spec.name} (the player)` : t.spec.name, c), el('span', Math.round(t.stat.damage).toLocaleString('en-US'), c), el('span', `${t.stat.kills}`, c)]; })); };
    table('usTable', 'Your team', this.us); table('themTable', 'Theirs', this.them);
    g.pause(); document.body.classList.add('settled'); $('result').classList.remove('hidden'); $('again').focus({ preventScroll: true });
  }

  /** Everything back as it was before. */
  end() {
    const { g } = this, { me } = g; for (const b of g.crews) { b.inside.clear(); b.model3.root.visible = false; b.tag.el.remove(); b.tag.arrow.remove(); }
    this.ground.clear(); leave(g); g.foes = this.kept.foes; g.allies = []; g.tanks = this.kept.tanks; g.logs = this.kept.logs; g._list('dealt'); g._list('taken');
    g.battle = null; g.shells = []; g.fx.douse(); g.pads.all.visible = true; me.spawn = g.start; me.block = g.block; me.world = g.block.world; me.slower = 1; this._home(); me.shield = 2;
    document.body.classList.remove('battle', 'settled'); $('result').classList.add('hidden'); g.fit();
  }
}
