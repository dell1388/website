/*
 * FIVE AGAINST FIVE, WITH OTHER PLAYERS
 * =====================================
 * You wait in the queue until somebody else does; then ten seconds are counted down, in which more can join. Two to ten players are dealt
 * over both sides and bots have the other seats. The browsers never talk to each other, only to a small server (garrison-live/server.mjs
 * has the messages and who decides what).
 *
 *   Live     the line to it: the queue, and coming back when the line was lost
 *   Seat     a tank that isn't yours: a player's, or a bot's. Each bot is worked out by one of the browsers, and that can change while the
 *            battle is on. Where it is this one, it is a Bot as ever. Else it goes where it is said to have been a tenth of a second or so
 *            ago, which leaves time for late news, so it moves as smoothly as any other
 *   Feed     the clock of one of the other browsers, as seen from here
 *   Duel     the battle: battle.js with Seats, and with health, kills, who is in which tank and the end from the server
 *
 * Your own tank, your aim and the bots you have been given are worked out here, tick by tick, exactly as offline: nothing waits for the
 * line. A shell that hits on the screen of whoever fired it has hit. What it does to somebody's health the server says, to all at once.
 */
import { Vector3 } from './vendor/three.js';
import { Battle, TIME, tierOf } from './battle.js';
import { Bot } from './bots.js';
import { MAPS } from './maps.js';
import { Model } from './tanks.js';
import { rounds, GLANCE, KINDS } from './shells.js';
import { BREAK } from './modules.js';
import { TONS } from './base/entities/ram.js';
import { PLAYER_TANKS } from './base/content/tanks.js';
import { M } from './block.js';
import { clamp, angleDelta } from './base/core/rng.js';
import { load, save } from './base/core/storage.js';

const $ = (id) => document.getElementById(id);
const SAME = 'garrison3d.sametier';
const VERSION = +new URL(import.meta.url).searchParams.get('v') || 0;
const ADDRESS = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/garrison-live/ws`;

/** `LOOK`: ticks between two words on what is seen from here of the other side (spotted.js). */
/** Ticks between two words on where the tanks are that are worked out here; ms: how far behind the others are shown at least and at most, and how long they go on by themselves when nothing comes. */
const EVERY = 3, LOOK = 6, BEHIND = [70, 400], GUESS = 220;
/** s without a word from the server before the line counts as lost, and how long to try to get it back. */
const SILENT = 3.5, TRY = 38;

/** What goes with each tank, as bits. */
const BITS = { left: 1, right: 2, rack: 4, fire: 8, sees: 16, loaded: 32 };
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, r4 = (v) => Math.round(v * 1e4) / 1e4, xyz = (v, f = r3) => [f(v.x), f(v.y), f(v.z)];
const UP = new Vector3(0, 1, 0), minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* ------------------------------------------------------------------ the line */

export class Live {
  constructor(game) { this.g = game; this.same = load(SAME) === '1' ? 1 : 0; this.state = 'off'; this.ws = null; this.since = 0; this.busy = 0; setInterval(() => this._paint(), 250); document.addEventListener('visibilitychange', () => { if (!document.hidden) { this._title(); } }); }

  get waiting() { return this.state === 'queue'; }
  toggle() { if (this.old) { location.reload(); return; } if (this.waiting) { this.quit(); this.g.say('Out of the queue', ''); } else { this.join(); } }

  /** START NOW is on the screen: E means that. */
  get asks() { return this.waiting && !!this.q && this.q.left !== null && !this.q.you; }
  /** As far as you are concerned it can start. */
  now() { if (this.asks) { this.q.you = 1; this.send({ t: 'now' }); this.g.audio.ui(); this._paint(); } }

  /** Into the queue. You can drive round meanwhile. */
  join() { if (this.state !== 'off' || this.g.battle || this.old) { return; } const { small, fielded } = this.g, due = small ? [] : Object.keys(MAPS).filter((id) => !fielded.has(id));                     // a phone has room for one map: it waits to hear which
    if (due.length) { this.g.field5(due, () => this.join()); return; } this.state = 'queue'; this.since = performance.now(); this.tries = 0; this.q = null; this._hello(); this._paint(); }

  _hello() { this.said = this.g.me.model; this._dial({ t: 'hello', v: VERSION, tank: this.said, same: this.same }); }
  /** Only against tanks of the tier of your own, or anybody. In the queue too: you keep your place. */
  only() { this.same = this.same ? 0 : 1; save(SAME, this.same); this._want(); this.g.audio.ui(); this._paint(); }
  _want() { if (this.waiting) { this.said = this.g.me.model; this.send({ t: 'want', tank: this.said, same: this.same }); } }

  /** Out of it, or done with the fight. */
  quit() { const ws = this.ws; this.ws = null; this.state = 'off'; clearTimeout(this.redial); if (ws) { try { if (ws.readyState === 1) { ws.send('{"t":"leave"}'); } ws.close(); } catch { /* closed already */ } } this._paint(); }

  _dial(first) {
    clearTimeout(this.redial); let ws; try { ws = this.ws = new WebSocket(ADDRESS); } catch { this._down(first); return; }
    ws.onopen = () => { if (ws === this.ws) { ws.send(JSON.stringify(first)); } };
    ws.onmessage = (e) => { if (ws !== this.ws) { return; } let m; try { m = JSON.parse(e.data); } catch { return; } this.up = true; this._hear(m); };
    ws.onclose = () => { if (ws === this.ws) { this.ws = null; this._down(first); } };
  }

  /** The line is gone, or never came about. */
  _down() {
    this.up = false; this.q = null; if (this.state === 'off') { return; }
    if (this.state === 'fight') { this.g.battle?.cut?.(); return; }
    // still in the queue: the server may have been restarted
    if (++this.tries > 20) { this.state = 'off'; this.g.say('No line to the queue', 'try again in a while'); this._paint(); return; }
    if (this.tries === 3) { this.g.say('No line to the queue', 'trying again'); }
    this.redial = setTimeout(() => { if (this.waiting) { this._hello(); } }, Math.min(8000, 700 * this.tries)); this._paint();
  }

  /** Back into the fight that is on. */
  again() { this._dial({ t: 'back', key: this.key }); }
  send(o) { if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(o)); return true; } return false; }

  _hear(m) {
    const { g } = this, b = g.battle;
    if (m.t === 'q') { this._news(m); return; }
    if (m.t === 'old') { this.old = true; this.quit(); g.say('Garrison has been updated', 'reload the page to play against others'); return; }
    if (m.t === 'full') { this.quit(); g.say('Too many players just now', 'try again in a while'); return; }
    if (m.t === 'pair') { this._found(m); return; }
    if (m.t === 'again' || m.t === 'late') { this.state = 'queue'; this.since = performance.now(); if (b?.net) { g.leave(); } if (m.t === 'late') { this.quit(); } if (!document.hidden) { g.play(); } g.say(m.t === 'again' ? 'They never came' : 'Too late', m.t === 'again' ? 'you are first in the queue' : 'the battle began without you'); this._paint(); return; }
    if (b?.net) { b.hear(m); g.unseen(); }
  }

  /** How it stands in the queue. */
  _news(m) {
    const { g } = this, was = this.q; this.busy = m.busy; this.tries = 0; this.q = { ...m, at: performance.now() };
    if (m.left !== null && (!was || was.left === null)) { g.say('Players found', 'ten seconds for others to join'); g.audio.fanfare(); if (document.hidden) { this._title(true); } } else if (m.left === null && was && was.left !== null) { g.say('Alone again', 'the others have left the queue'); this._title(false); }
    this._paint();
  }
  /** s until it starts, or null. */
  get soon() { const { q } = this; return !this.waiting || !q || q.left === null ? null : Math.max(0, q.left - (performance.now() - q.at) / 1000); }

  /** Somebody to fight. The others wait until the map is up here too. */
  _found(m) {
    const { g } = this, map = MAPS[m.map] ? m.map : 'steppe'; if (g.state === 'left') { this.quit(); return; }
    this.state = 'fight'; this.key = m.key;
    if (!g.fielded.has(map)) { g.field5([map], () => { if (this.state !== 'fight' || this.key !== m.key) { return; } if (this.ws) { this._found(m); } else { this.state = 'off'; this.join(); } }); return; }
    if (g.tree.open) { g.tree.toggle(false); } if (g.beasts.open) { g.beasts.toggle(false); } g.unfold(false);
    const no = m.who[m.you], side = no < 5 ? 0 : 1, own = m.deck[side][no % 5], mates = m.who.filter((n) => (n < 5) === (no < 5)).length - 1, foes = m.who.length - 1 - mates, lent = own !== g.me.model; this._lend(own);
    g.enter(new Duel(g, this, m)); this.send({ t: 'ready', time: TIME.fight }); g.audio.fanfare();
    const with3 = `${foes} ${foes === 1 ? 'player' : 'players'} against you${mates ? `, ${mates} with you` : ''}`; g.say(with3, `${MAPS[map].name} · ${lent ? `all in tanks of one tier: the ${g.me.spec.name} is lent to you` : 'bots have the other seats · last side standing'}`); if (document.hidden) { this._title(true); g.pause(); } this._paint();
  }

  /** A tank for this fight only; none: back into your own. */
  _lend(id) {
    const { me, scene, garage } = this.g; if (id === undefined) { id = this.own; this.own = null; if (!id || id === me.model) { return; } me.model3.root.visible = false; me.become(id, PLAYER_TANKS[id], garage.model(id)); me.model3.root.visible = true; this.g._named(); return; }
    this.own = me.model; if (id === me.model) { return; } const all = this.g.lent ||= {}, m = all[id] ||= new Model(id); if (!m.root.parent) { scene.add(m.root); }
    m.renew(); me.model3.root.visible = false; me.become(id, PLAYER_TANKS[id], m); m.root.visible = true; this.g._named();
  }

  _title(on) { this.name ||= document.title; document.title = on ? 'Players found · Garrison' : this.name; }

  /** The line under the clock, and the button on the card. */
  _paint() {
    if (!this.g.built) { return; } const el = $('queue'), go = $('duelGo'), b = this.g.battle, held = b?.net && b.wait, { q, soon, waiting } = this, s = soon === null ? null : Math.ceil(soon), put = (e, t) => { if (e.textContent !== t) { e.textContent = t; } };
    if (waiting && this.up && this.said !== this.g.me.model) { this._want(); }                                                  // another tank from the Motor Pool meanwhile
    const tier = ['I', 'II', 'III'][tierOf(this.g.me.model)], kind = this.same ? `TIER ${tier} PLAYERS` : 'PLAYERS';
    const text = !waiting ? held || '' : s === null ? `LOOKING FOR ${kind} · ${minutes((performance.now() - this.since) / 1000)}` : `${q.n} PLAYERS · STARTING IN ${s}`;
    const small = !waiting ? '' : !this.up || !q ? 'no line to the queue just now' : s !== null ? `${q.now} of ${q.n} ready${q.you ? ', you too' : ''} · ${q.only ? `others of tier ${tier}` : 'others'} can still join` : q.rest ? `${q.rest} ${q.rest === 1 ? 'waits' : 'wait'} for another tier` : this.busy ? `${this.busy} are in a battle now` : 'drive round meanwhile · Esc to leave the queue';
    el.classList.toggle('on', !!text); el.classList.toggle('waits', waiting); el.classList.toggle('soon', s !== null && !q.you); put(el.children[0], text); put(el.children[1], small);
    if (s !== null && s !== this.ticked && s <= 5) { this.g.audio.tick(0); } this.ticked = s;
    const only = `SAME TIER ONLY: ${this.same ? 'ON' : 'OFF'}`; put($('sameNow').children[1], only); $('sameNow').classList.toggle('yes', !!this.same); put($('sameGo'), only); $('sameGo').setAttribute('aria-pressed', !!this.same); $('sameGo').hidden = !!b;
    put(go, this.old ? 'RELOAD FOR 5v5' : waiting ? (s === null ? 'LEAVE THE QUEUE' : `LEAVE THE QUEUE · ${s}`) : '5v5 AGAINST PLAYERS'); go.hidden = !!b;
  }
}

/* ------------------------------------------------------------------ the other browsers' clocks */

class Feed {
  constructor() { this.clear(); }
  clear() { this.last = null; this.least = []; this.play = null; this.offset = 0; this.behind = undefined; }

  /** Word of theirs that they sent at `c` on their clock. How late the quickest came says how the clocks lie, and how much later others come how far behind to stay. False if it is out of date. */
  saw(c) {
    const at = performance.now(); if (this.last !== null && c <= this.last) { return false; } if (this.last !== null && c - this.last > 1500) { this.least = []; }
    this.last = c; this.least.push({ at, late: at - c }); while (this.least.length > 1 && at - this.least[0].at > 2500) { this.least.shift(); }
    const l = this.least.map((q) => q.late).sort((a, b) => a - b), min = l[0], most = l[Math.min(l.length - 1, Math.floor(l.length * 0.96))], b = clamp((most - min) * 1.25 + 60, ...BEHIND);
    // more at once, less bit by bit
    this.offset = min; this.behind = this.behind === undefined || b > this.behind ? b : this.behind + (b - this.behind) * 0.02; return true;
  }

  /** The moment on their clock that is shown now. It runs at the pace of ours, a little quicker or slower to get where it should be. */
  run(dt) {
    if (this.last === null) { return; } const want = performance.now() - this.offset - this.behind;
    if (this.play === null || Math.abs(want - this.play) > 700) { this.play = want; } else { this.play += dt * 1000 * (1 + clamp((want - this.play) * 0.004, -0.12, 0.12)); }
  }
}

/* ------------------------------------------------------------------ the other tanks */

export class Seat extends Bot {
  constructor(ground, def) { super(ground, def); this.letGo(); }

  /** From now on it is worked out in another browser. */
  letGo() {
    const { inside } = this; this.remote = true; this.past = []; this.drift = null; this.guessed = this.net ? [this.x, this.y, this.angle] : null;
    // over there it is mended and burns: here it only shows
    inside.step = () => { if (inside.flame) { inside.flame.left = inside.fire ? Math.max(inside.flame.left, 0.5) : 0; if (!inside.fire) { inside.flame = null; } } return 0; };
  }

  /** And from now on here, from where it is shown. How its gun and its insides are its last crew says in a moment (Duel._fill). */
  takeOn() {
    const loaded = !(this.reload > 0), { clip } = this.spec; this.remote = false; this.past = []; this.guessed = this.drift = null; delete this.inside.step; this.inside.clear(); this.push = [0, 0]; this.slide = null;
    this.left = clip ? clip.size : 0; this.reload = this.layT = loaded ? 0 : this.reloadTime * this.loads; this.known.clear(); this.spied?.clear(); this.seen = this.open = this.ducked = this.there = false; this.spot = this.hide = this.over = this.pick = this.next = this.stand = this.path = this.poor = null;
    this.good = this.dull = this.sure = this.stayT = this.alert = this.spotT = this.planT = this.weighT = this.gridT = this.spotAt = 0; this.quarry = this.rivals.find((t) => !t.dead) || this.rivals[0];
    let near = Infinity; this.legs.forEach((l, i) => { const d = Math.hypot(l.x - this.x, l.y - this.y); if (d < near) { near = d; this.leg = i; } });
  }

  /** `at`: [x, y, angle, yaw, lift, speed, bits, whom it is after] as they were at the time shown. */
  follow(at, dt) {
    const [x, y, angle, yaw, lift, speed, bits, whom] = at, on = (q) => (bits & q ? 1 : 0), i = this.inside;
    this.vx = dt > 0 ? (x - this.x) / dt : 0; this.vy = dt > 0 ? (y - this.y) / dt : 0; if (Math.hypot(this.vx, this.vy) > 500) { this.vx = this.vy = 0; }
    this.turnedBy = angleDelta(this.angle, angle); this.x = x; this.y = y; this.angle = angle; if (this.dead) { this.speed = 0; return; }
    this.yaw = yaw; this.lift = lift; this.speed = speed; this.turret = angle + yaw; this.throttle = Math.min(1, Math.abs(speed) / this.maxSpeed);
    // what has just been broken shows at once: the word on it from over there takes a moment
    if (!(this.freshT > 0)) { i.track[0] = on(BITS.left); i.track[1] = on(BITS.right); i.rack = on(BITS.rack); i.fire = on(BITS.fire); } else { this.freshT -= dt; }
    this.quarry = whom < 0 ? null : this.net.tank(whom); this.seen = !!on(BITS.sees) && !!this.quarry; this.reload = on(BITS.loaded) ? 0 : 9; this.skids = i.lame ? Math.abs(speed) : 0;
  }

  /** Where it was at `t` on its browser's clock, or null as long as nothing is known. */
  where(t) {
    const p = this.past; if (!p.length || t === null) { return null; } const last = p[p.length - 1]; let i = p.length - 1; while (i > 0 && p[i].c > t) { i--; }
    const a = p[i], b = p[i + 1], v = a.v; let out, late = false;
    if (!b || t <= a.c) {
      // nothing newer: a little further the same way, easing off
      const q = p[i - 1], on = b || !q ? 0 : clamp(t - a.c, 0, GUESS), k = q && on ? (on * (1 - on / (2 * GUESS))) / (a.c - q.c) : 0; late = on > 25;
      out = k ? [v[0] + (v[0] - q.v[0]) * k, v[1] + (v[1] - q.v[1]) * k, v[2] + angleDelta(q.v[2], v[2]) * k, ...v.slice(3)] : [...v];
    } else {
      const h = b.c - a.c, u = (t - a.c) / h, z = p[i - 1], y = p[i + 2], u2 = u * u, u3 = u2 * u, w = b.v;
      const curve = (j) => { const d = w[j] - v[j], m0 = z && a.c - z.c < 200 ? ((w[j] - z.v[j]) / (b.c - z.c)) * h : d, m1 = y && y.c - b.c < 200 ? ((y.v[j] - v[j]) / (y.c - a.c)) * h : d; return (2 * u3 - 3 * u2 + 1) * v[j] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * w[j] + (u3 - u2) * m1; }, turn = (j) => v[j] + angleDelta(v[j], w[j]) * u, n = u < 0.5 ? v : w;
      out = [curve(0), curve(1), turn(2), turn(3), v[4] + (w[4] - v[4]) * u, v[5] + (w[5] - v[5]) * u, n[6], n[7]];
    }
    // the guess was off, or it has changed hands: from where it is shown to where it should be bit by bit, not at once
    if (this.guessed && !late) { const g = this.guessed, dx = g[0] - out[0], dy = g[1] - out[1]; this.drift = Math.hypot(dx, dy) > 8 * M ? null : [dx, dy, angleDelta(out[2], g[2])]; }
    if (this.drift) { const o = this.drift; let most = 0; for (const j of [0, 1, 2]) { out[j] += o[j]; most = Math.max(most, Math.abs(o[j])); o[j] *= 0.86; } if (most < 0.01) { this.drift = null; } }
    this.guessed = late ? out : null; this.late = late; return out;
  }

  /** Where it is on this screen now. */
  shown() { return this.where(this.net.feeds[this.net.host[this.no]]?.play ?? null); }

  live(dt) { if (!this.remote) { return super.live(dt); } const at = this.shown(); if (at) { this.follow(at, dt); } this.lie(dt); this.train(dt); return null; }
  going() { return this.remote ? [this.vx, this.vy] : super.going(); }
  // while it is worked out elsewhere nothing here moves it
  shoved(...a) { if (!this.remote) { super.shoved(...a); } }
  nudge(...a) { if (!this.remote) { super.nudge(...a); } }
  rouse(by) { if (!this.remote) { super.rouse(by); } }
  hear(p) { if (!this.remote) { super.hear(p); } }
  setState(...a) { if (!this.remote) { super.setState(...a); } }
}

/* ------------------------------------------------------------------ the battle */

/** The five places of a side: a player's first. */
const PLACES = [2, 0, 1, 3, 4];

export class Duel extends Battle {
  constructor(game, live, { you, deck, who, host, map }) {
    const no = who[you], side = no < 5 ? 0 : 1, rest = [0, 1, 2, 3, 4].filter((i) => i !== no % 5);
    super(game, { map, us: rest.map((i) => deck[side][i]), at: rest.map((i) => PLACES[i]), seat: PLACES[no % 5], them: deck[1 - side], spots: PLACES, flip: side === 1, Crew: Seat });
    this.net = true; this.live = live; this.you = you; this.side = side; this.key = 'garrison3d.duels'; this.t = Infinity; this.first = side * 5; this.other = 5 - this.first; this.wait = 'WAITING FOR THE OTHERS'; this.ticks = 0;
    this.clock = 0; this.feeds = who.map(() => new Feed()); this.host = host; this.who = who; this.news = []; this.due = new Map(); this.ghosts = new Map(); this.n = 0; this.quiet = 0; this.lookT = 0; this.wrecks = [];
    game.me.no = no; game.allies.forEach((t, i) => { t.no = this.first + rest[i]; }); this.them.forEach((t, i) => { t.no = this.other + i; }); for (const t of game.crews) { t.net = this; } this.us.sort((a, b) => a.no - b.no); this._people();
  }

  /** Who is in which tank. */
  _people() {
    for (const t of this.g.crews) {
      const p = this.who.includes(t.no) && t.team !== 'player' && !t.dead; if (p === !!t.human) { continue; } t.human = p; if (p) { t.person = true; }
      t.tag.name.textContent = p ? `${t.spec.name} · player` : t.spec.name; t.tag.el.classList.toggle('rival', p);
    }
    this._pips();
  }

  /** Whose turn it is to work out what. `who` can put you into another tank: the one you asked for. */
  _dealt({ who, host }) {
    const { g, you } = this, was = this.host, before = this.who; this.host = host; this.who = who;
    for (const t of [...g.crews]) {
      if (t.team === 'player') { continue; } const mine = host[t.no] === you; if (mine === !t.remote) { if (t.remote && host[t.no] !== was[t.no]) { t.past = []; t.guessed = [t.x, t.y, t.angle]; t.drift = null; } continue; }
      if (mine) { t.takeOn(); t.since = this.clock; } else { if (!t.dead) { this._give(t); } t.letGo(); }
    }
    if (who[you] >= 0 && who[you] !== g.me.no) { super.take(this.tank(who[you])); this._report(); } else if (host[g.me.no] !== you && was[g.me.no] === you && !g.me.dead) { this._give(g.me); }
    const gone = before.filter((n, i) => i !== you && n >= 0 && who[i] < 0).length; if (gone && this.phase === 'fight' && !this.over) { g.say(gone > 1 ? 'Players have gone' : 'A player has gone', 'a bot drives on'); }
    this._people();
  }

  /** For whoever works it out next: how its gun and its insides are. */
  _give(t) { const i = t.inside, all = rounds(t.spec), shells = t.clipRefill ? t.spec.clip.size : t.clipLeft ?? t.left; this.live.send({ t: 'w', n: t.no, g: [r2(Math.max(0, t.reload)), t.team === 'player' ? shells || 0 : t.left || 0, Math.max(0, all.indexOf(t.round)), r2(i.track[0]), r2(i.track[1]), r2(i.rack), r2(i.fire), i.kits, i.by ? i.by.no ?? -1 : -1, i.lost || 0] }); }

  /** And how it was. */
  _fill({ n, g: q }) {
    const { g } = this, t = this.tank(n), i = t.inside; if (t.remote || t.dead) { return; } const [reload, shells, k, left, right, rack, fire, kits, by, lost] = q;
    i.track[0] = left; i.track[1] = right; i.rack = rack; i.kits = kits; if (fire > 0) { i.fire = fire; i.lost = lost; i.tickT = BREAK.fire.tick; i.by = this.tank(by); i.shell = null; i.flame ||= g.fx.burn(() => t.inside.hearth(), fire, 0.85, 0.06); }
    if (t.shotAt > (t.since ?? 0)) { return; } t.load3(rounds(t.spec)[k] || rounds(t.spec)[0]); if (t === g.me) { t.gun(reload, shells); g._armed(); } else { t.reload = t.layT = reload; t.left = shells; }
  }

  /** You want that tank. The server says who gets it. */
  take(bot) { this.live.send({ t: 't', n: bot.no }); }

  /** Back after the line was lost: where everybody is by now, your own tank too, which a bot has driven. */
  _back(m) {
    const { g } = this, { me } = g; this._news(true); this._sync(m.all); this.lostAt = null; this.wait = null; this.left = m.left; this.t = m.in; this.phase = m.in > 0 ? 'ready' : 'fight'; for (const f of this.feeds) { f.clear(); }
    m.at.forEach((q, n) => {
      const t = this.tank(n); if (!q || (t.dead && t.team === 'player')) { return; } const [, x, y, angle, yaw, lift] = q; Object.assign(t, { x, y, angle, wasA: angle, yaw, lift, turret: angle + yaw, speed: 0, vx: 0, vy: 0, held: null, slide: null, push: [0, 0], high: undefined }); if (t.past) { t.past = []; t.guessed = t.drift = null; }
    });
    if (!me.dead) { me.wide = me.spin = 0; me.pose(0); g.sway.at = null; me.since = this.clock; } this._dealt(m); this.live.send({ t: 'here' }); g.say('Back in it', '');
  }

  tank(no) { return no === null || no === undefined ? null : this.all.find((t) => t.no === no) || null; }
  get held() { return this.phase === 'ready' || this.phase === 'hold'; }
  get over() { return this.phase === 'over' || this.phase === 'done'; }

  /* ---------------------------------------------------------------- what the server says */

  hear(m) {
    this.quiet = 0;
    if (m.t === 's') { const f = this.feeds[m.o], { last } = f; if (!f.saw(m.c)) { return; } for (const q of m.k) { const t = this.tank(q[0]); if (t.remote && this.host[q[0]] === m.o) { if (last !== null && m.c - last > 1500) { t.past = []; } t.past.push({ c: m.c, v: q.slice(1) }); if (t.past.length > 60) { t.past.shift(); } } } return; }
    if (m.t === 'p') { if (this.phase === 'fight' && Math.abs(this.left - m.left) > 0.4) { this.left = m.left; } return; }
    // in the order they came: what others did when it is shown, what you did at once
    if ('fhbrx'.includes(m.t)) { this.news.push({ m, theirs: m.o !== this.you, at: performance.now() }); return; }
    if (m.t === 'e') { m.v.forEach((v, i) => { const t = this.tank(this.other + i); if (t) { t.vTo = v / 1000; } }); return; }
    if (m.t === 'w') { this._fill(m); return; }
    if (m.t === 'd') { this._dealt(m); return; }
    if (m.t === 'sync') { this._back(m); return; }
    if (m.t === 'go') { this._news(true); this._sync(m.all); this.left = m.left; this.phase = 'ready'; this.t = m.in; this.wait = null; this.lostAt = null; this._dealt(m); return; }
    if (m.t === 'end') { this._news(true); if (m.all) { this._sync(m.all); } this._ended(m); }
  }

  _hold() { if (this.over) { return; } this.phase = 'hold'; this.g.controls.firing = false; }

  /** Our own line is lost: try to get it back. */
  cut() { if (this.over) { return; } this._hold(); this.lostAt ??= performance.now(); this.dialT = 0.3; }

  _line(dt) {
    if (this.lostAt != null) {
      const s = (performance.now() - this.lostAt) / 1000; this.wait = `YOUR LINE IS LOST · TRYING AGAIN · ${Math.max(0, Math.ceil(TRY - s))}`;
      if (s > TRY) { this.lostAt = null; this._ended({ won: -2, why: 'cut' }); return; }
      if (!this.live.ws) { this.dialT -= dt; if (this.dialT <= 0) { this.dialT = 1; this.live.again(); } } return;
    }
    this.quiet += dt; if (this.quiet > SILENT && this.live.ws) { this.quiet = 0; const ws = this.live.ws; this.live.ws = null; ws.close(); this.cut(); }
  }

  /** Health, wrecks and scores as the server has them. */
  _sync(all) {
    all.forEach(([hp, out, damage, kills], no) => { const t = this.tank(no); if (!out) { t.hp = hp; } t.stat.damage = damage; t.stat.kills = kills; });
    // what fell while our line was lost, in the order it did
    for (const [t, [, by, how]] of all.map((q, no) => [this.tank(no), q[4]]).filter(([t, fell]) => fell && !t.dead).sort((a, b) => a[1][0] - b[1][0])) { this.past = [this.tank(by), how]; this._judged(() => this.g._harm(t, t.hp, UP.clone(), null)); this.past = null; }
  }

  _ended({ won, why }) {
    if (this.over) { return; } this.wait = null; const a = won === -1 ? 0 : won === this.side ? 1 : -1;
    const us = this.up(this.us), them = this.up(this.them), text = { out: a > 0 ? 'all five knocked out' : 'your whole team is out', none: 'nobody is left on either side', time: `time is up: ${us} tanks to ${them}`, health: `time is up: as many tanks, but ${a > 0 ? 'more' : 'they have more'} health left`, even: 'time is up: nothing between you', left: a > 0 ? (this.feeds.length > 2 ? 'no player is left on the other side' : 'the other player left') : 'everybody left', cut: 'your line was lost', over: 'your line was lost for too long' }[why] || '';
    this._close(why === 'over' || why === 'cut' ? -1 : a, text); this.live.quit(); if (document.hidden) { this.live._title(); }
  }

  /** What is seen from here, by you and the bots that are worked out here: `said` [tank, look]... The server puts it together with what the rest of your side sees. */
  seen(said) {
    const all = this.sights ||= new Map(); for (const [t, q] of said) { const o = all.get(t.no); all.set(t.no, { ...q, reveal: q.reveal || !!(o && o.reveal) }); } for (const no of all.keys()) { if (!said.some(([t]) => t.no === no)) { all.delete(no); } }
    if (++this.lookT % LOOK || this.over || !(this.t < Infinity)) { return; } this.live.send({ t: 'e', k: [...all].map(([no, q]) => [no, r3(q.rate), (q.sees ? 1 : 0) | (q.reveal ? 2 : 0) | (q.line ? 4 : 0)]) }); all.clear();
  }

  /** No verdict of our own. */
  _decide() {}
  tell(by, tk, n) { if (n > 0) { this.quietT = 0; } }

  /* ---------------------------------------------------------------- a tick */

  step(dt) {
    const { g } = this; this.clock += dt * 1000; if (!this.over) { this._line(dt); }
    for (const f of this.feeds) { f.run(dt); } this._news();
    for (const t of g.crews) { if (t.dead && t.remote) { const at = t.shown(); if (at) { t.follow(at, dt); } } }
    for (const w of [...this.wrecks]) { w.t -= dt; if (w.t <= 0) { this.wrecks.splice(this.wrecks.indexOf(w), 1); this.ground.wreck(w.tk); } }
    if (this.phase === 'ready' && this.t < Infinity) {
      const was = Math.ceil(this.t); this.t -= dt; if (this.t <= 0) { this.phase = 'fight'; g.say('Go', 'knock out all five'); g.audio.fanfare(); } else if (Math.ceil(this.t) !== was) { g.audio.tick(0); }
    } else if (this.phase === 'fight') { this.left = Math.max(0, this.left - dt); this._hush(dt); if (this.left <= 60 && !this.told.minute) { this.told.minute = true; g.say('One minute left', 'the side with more tanks wins'); } } else if (this.phase === 'over') { this.t -= dt; if (this.t <= 0) { this.phase = 'done'; this._result(); return; } }
    if (g.me.dead) { this._watch(dt); }
    this._prompt(); this._fade(dt);
    if (++this.ticks % EVERY === 0 && !this.over) { this._report(); }
  }

  /** Time that was never worked out, because this machine couldn't keep up: the clock goes on all the same. */
  skip(s) { this.clock += s * 1000; }

  /** Where the tanks are that are worked out here. A wreck only until it has come to rest. */
  _report() {
    const still = this.held, { me } = this.g, k = [];
    for (const t of this.all) {
      if (this.host[t.no] !== this.you || (t.dead && (t.lain = (t.lain || 0) + 1) > 30)) { continue; } const i = t.inside, at = t !== me && t.seen && t.quarry && !t.dead ? t.quarry.no : -1;
      k.push([t.no, r2(t.x), r2(t.y), r4(t.angle), r4(t.yaw), r4(t.lift), t.dead || (still && t !== me) ? 0 : r2(t.speed), (i.track[0] > 0 ? BITS.left : 0) | (i.track[1] > 0 ? BITS.right : 0) | (i.rack > 0 ? BITS.rack : 0) | (i.fire > 0 ? BITS.fire : 0) | (at >= 0 ? BITS.sees : 0) | (t.reload <= 0.8 ? BITS.loaded : 0), at]);
    }
    this.live.send({ t: 's', c: Math.round(this.clock), k });
  }

  /* ---------------------------------------------------------------- shells, seen from here */

  /** One that is worked out here fired. */
  fired(b) { b.sid = ++this.n; b.by.shotAt = this.clock; this.live.send({ t: 'f', c: Math.round(this.clock), s: b.sid, n: b.by.no, r: Math.max(0, rounds(b.by.spec).findIndex((q) => q.round === b.round && q.ammo === b.ammo)), p: xyz(b.p), v: xyz(b.v) }); }

  /** What you did is on its way to the server: remember what it was for when the word comes back. */
  _stash(d, tk) { const i = ++this.n; this.due.set(i, { cause: this.g.cause, d, row: this.g.logs.dealt.find((l) => l.tank === tk)?.hits[0] }); this.g.cause = null; if (this.due.size > 60) { this.due.delete(this.due.keys().next().value); } return i; }

  /** A shell of yours struck one of theirs. True: the rest is up to the server. */
  struck(tk, hit, b, r, crit) {
    if (this.judging) { return false; } const m = tk.model3, k = hit.plate.skin, inv = m.inv[k], side = hit.plate.thin.find((q) => q.track);
    if (crit.broke.length) { tk.freshT = 0.6; }
    const q = { k, p: xyz(hit.p.clone().applyMatrix4(inv)), n: xyz(hit.plate.n.clone().transformDirection(inv)), d: xyz(hit.d), a: r.result, m: r.name, f: r.face || '', mm: r3(r.mm || 0), sl: r3(r.slant || 0), sp: r3(r.spaced || 0), w: r3(Math.min(1e5, r.worth || 0)), ro: r3(r.roll || 0), th: r.thin.slice(0, 6).map((t) => [t.name, r3(t.mm)]), g: b.glanced ? 1 : 0, o: r.over ? 1 : 0, br: crit.broke.map((w) => (w === 'track' ? (side && side.track < 0 ? 'L' : 'R') : w)) };
    this.live.send({ t: 'h', c: Math.round(this.clock), i: this._stash(hit.d.clone(), tk), s: b.sid, n: tk.no, d: r.damage, q }); return true;
  }
  /** Its blast reached one. */
  blew(tk, n, b) { if (this.judging) { return false; } this.live.send({ t: 'b', c: Math.round(this.clock), i: this._stash(UP.clone(), tk), s: b.sid, n: tk.no, d: n }); return true; }
  /** You ran into one: `r` from Rams.meet, `hit` from press. */
  rammed(foe, r, hit) { const a = TONS[this.g.me.model] || 45, b = TONS[foe.model] || 45, j = (hit.closing * M * a) / (a + b); this.live.send({ t: 'r', c: Math.round(this.clock), n: foe.no, d: r.b, e: r.a, v: r3(r.speed), w: [r4(hit.nx), r4(hit.ny)], j: [r2(hit.nx * j), r2(hit.ny * j)] }); return true; }
  /** Fire took `n` off one. */
  burns(tk, n) { if (this.judging) { return false; } if (this.host[tk.no] === this.you) { this.live.send({ t: 'x', c: Math.round(this.clock), n: tk.no, d: n, by: tk.inside.by ? tk.inside.by.no : null }); } return true; }
  /** You drowned. */
  sank() { const { me } = this.g; if (this.sunk === me) { return; } this.sunk = me; this.live.send({ t: 'x', c: Math.round(this.clock), n: me.no, d: Math.ceil(me.hp), by: null }); }

  _judged(f) { this.judging = true; try { f(); } finally { this.judging = false; } }

  /** What has happened, one by one. `all`: don't wait for the moment it is shown. */
  _news(all = false) {
    while (this.news.length) {
      const { m, theirs, at } = this.news[0]; if (!all && theirs && !(this.feeds[m.o].play >= m.c) && performance.now() - at < 500) { return; }
      this.news.shift(); this._judged(() => this[`_${{ f: 'shot', h: 'hit', b: 'blast', r: 'crash', x: 'fire' }[m.t]}`](m));
    }
  }

  /** One that is worked out elsewhere fired: the shell to look at. What it hits is up to them. */
  _shot({ o, s, n, r, p, v }) {
    const { g } = this, by = this.tank(n), q = rounds(by.spec)[r] || rounds(by.spec)[0]; if (by.dead) { return; } g.spots.fired(by); by.load3(q); by.kickT = 1; const big = by.spec.gun / 105; by.kick(Math.cos(by.yaw) * 0.62 * Math.min(1, big), -Math.sin(by.yaw) * 0.75 * Math.min(1, big));
    const at = new Vector3(...p), way = new Vector3(...v), tip = by.model3.point('gun', [by.model3.d.muzzle, 0, 0]), b = { p: at, v: way, team: by.team, by, spec: by.spec, gun: by.spec.gun, ammo: q.ammo, skip: q.skip, round: q.round, pen: q.pen, damage: q.damage, life: 2.6, going: by.speed, mag: 0, from: at.clone(), tip, inside: tip.distanceTo(at), ghost: true };
    g.shells.push(b); this.ghosts.set(`${o}:${s}`, b); if (this.ghosts.size > 80) { this.ghosts.delete(this.ghosts.keys().next().value); }
    g.fx.muzzle(tip, way.clone().normalize(), b.gun); g.audio.enemyFire(by.spec, g._px(at)); g.shake += clamp(0.8 - g._px(at) / 1200, 0, 0.5);
  }

  /** The server has it: a shell hit. */
  _hit({ o, i, s, by, n, d, hp, q }) {
    const { g } = this, tk = this.tank(n), from = this.tank(by); if (tk.dead) { return; }
    if (o === this.you) { const w = this.due.get(i); this.due.delete(i); g.cause = w ? w.cause : null; this._put(w, tk, d, from, hp); this._harm(tk, d, w ? w.d : UP.clone(), from, hp); if (from !== g.me) { g.cause = null; } return; }
    const m = tk.model3, part = q.k === 'hull' ? m.body : m.turret, b = this.ghosts.get(`${o}:${s}`) || { ...rounds(from.spec)[0], v: new Vector3(...q.d), by: from, spec: from.spec, gun: from.spec.gun, team: from.team, from: from.model3.point('gun', [0, 0, 0]), ghost: true };
    const p = m.point(q.k === 'hull' ? 'body' : 'turret', q.p), way = new Vector3(...q.d).normalize(), nrm = new Vector3(...q.n).transformDirection(part.matrixWorld), thin = q.th.map(([name, mm]) => ({ name, mm })), broke = q.br.map((w) => (w === 'L' || w === 'R' ? 'track' : w));
    const plate = { skin: q.k, n: nrm, t: 0, name: q.m, face: q.f, mm: q.mm, off: q.sl, thin, deep: 0, back: null }, r = { ...plate, slant: q.sl, spaced: q.sp, worth: q.w, roll: q.ro || undefined, result: q.a, damage: d, over: !!q.o }; b.glanced = q.g ? b.glanced || {} : undefined;
    const x = tk.inside, F = BREAK; for (const w of q.br) { if (w === 'L') { x.track[0] = F.track.time; } else if (w === 'R') { x.track[1] = F.track.time; } else if (w === 'rack') { x.rack = F.rack.time; } else { x.fire = F.fire.time; x.tickT = F.fire.tick; x.lost = 0; x.by = from; x.shell = b; } } if (tk.remote && q.br.length) { tk.freshT = 0.6; }
    this._score(tk, d, from, hp);
    g._strike(tk, { plate, p, d: way, tank: tk }, b, { r, crit: { broke, more: 0 } });
    // off it goes, for the eye only
    if (q.a === 'ricochet' && !q.g && b.p) { b.p.copy(p).addScaledVector(nrm, 0.05); b.v.copy(way.multiplyScalar(b.v.length() * GLANCE.pace)); b.v.addScaledVector(nrm, -2 * b.v.dot(nrm)); b.glanced = tk; b.was = b.at = null; b.tip = b.p.clone(); b.trail = null; if (!g.shells.includes(b)) { g.shells.push(b); } } else { this._gone(b); }
  }
  _gone(b) { if (this.g.shells.includes(b)) { this.g.trails.end(b); this.g.shells = this.g.shells.filter((q) => q !== b); } }

  /** Off its health, as the server has it. */
  _harm(tk, n, d, by, hp, how) { if (tk.dead) { return; } this._score(tk, n, by, hp); this.g._harm(tk, n, d, by, how); }
  /** You were told of your hit when you saw it; the server knows better what it took, and whether that was the end. */
  _put(w, tk, n, by, hp) {
    const { g } = this, row = w && w.row, dead = hp < 1; if (!row || by !== g.me || (row.damage === n && !!row.dead === dead)) { return; }
    row.damage = n; row.dead = dead; g._list('dealt'); if (n) { g._note('note', `${n}${row.blast ? ' · BLAST' : ''}`, dead ? 'dealt kill' : 'dealt'); }
  }
  _score(tk, n, by, hp) { if (by && this.hostile(by, tk)) { by.stat.damage += n; if (hp < 1) { by.stat.kills++; } } tk.hp = hp >= 1 ? hp + n : Math.max(n, 1); }

  _blast({ o, i, s, by, n, d, hp }) {
    const { g } = this, tk = this.tank(n), from = this.tank(by), b = this.ghosts.get(`${o}:${s}`); if (tk.dead) { return; }
    if (o === this.you) { const w = this.due.get(i); this.due.delete(i); g.cause = w ? w.cause : null; this._put(w, tk, d, from, hp); this._harm(tk, d, UP.clone(), from, hp, 'blast'); if (from !== g.me) { g.cause = null; } return; }
    if (tk === g.me) { g._log('taken', from, from.spec.name, { blast: true, damage: d, dead: hp < 1, thin: [], ...(b ? { gun: `${b.spec.gun} mm ${KINDS[b.ammo].name} ${b.round}`, far: Math.hypot(tk.x / M - b.from.x, tk.y / M - b.from.z) } : {}) }); g._note('ouch', `${d} · BLAST`, 'taken'); } else { tk.rouse?.(from); }
    this._harm(tk, d, UP.clone(), from, hp, 'blast');
  }

  _crash({ o, a, n, d, e, v, w, j, hp, hpa }) {
    const { g } = this, { me } = g, A = this.tank(a), B = this.tank(n); if (A.dead || B.dead) { return; } const tons = [TONS[A.model] || 45, TONS[B.model] || 45], way = new Vector3(w[0], 0, w[1]), row = (damage, dead, t) => ({ ram: true, damage, dead, speed: v, tons: t, thin: [] });
    const it = A === me ? B : B === me ? A : null; if (it) { const [mine, its, m0, m1, dm, di] = A === me ? [e, d, tons[0], tons[1], hpa < 1, hp < 1] : [d, e, tons[1], tons[0], hp < 1, hpa < 1]; g._log('dealt', it, it.spec.name, row(its, di, [m0, m1])); g._log('taken', it, it.spec.name, row(mine, dm, [m1, m0])); g._note('note', `${its} · RAMMED`, di ? 'dealt kill' : 'dealt'); g._note('ouch', `${mine}`, 'taken'); }
    A.hitFlash3 = B.hitFlash3 = 1; if (!B.remote && o !== this.you) { B.shoved(...j); } if (B !== me) { B.rouse(A); } if (A !== me) { A.rouse(B); }
    this._harm(B, d, way, A, hp, 'ram'); this._harm(A, e, way.clone().negate(), B, hpa, 'ram');
  }

  _fire({ n, d, by, hp }) {
    const { g } = this, tk = this.tank(n), from = this.tank(by), x = tk.inside; if (tk.dead) { return; } this._score(tk, d, from, hp);
    if (from && x.shell && x.by === from) { g._burnt(tk, d); } else { g._harm(tk, d, UP.clone(), from, from ? 'fire' : 'drown'); }
  }

  /** One is out. If it was worked out elsewhere it may still roll a step to where it came to a stop over there. */
  lost(tk, by, how) { this._fell(tk, ...(this.past || [by, how])); if (tk.remote) { this.wrecks.push({ tk, t: 0.6 }); } else { this.ground.wreck(tk); } this._people(); }

  /* ---------------------------------------------------------------- what is said */

  paint() { if (this.t === Infinity || this.phase === 'hold') { const el = $('clock'); if (el.textContent !== '…') { el.textContent = '…'; } return; } super.paint(); }

  end() { if (this.live.state === 'fight') { this.live.quit(); } this._own(); this.live._lend(); super.end(); this.live._paint(); }
}
