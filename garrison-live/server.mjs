/*
 * GARRISON, FIVE AGAINST FIVE WITH PLAYERS IN IT: the queue and the referee
 * =========================================================================
 * Two to ten browsers that never talk to each other, only to this, over /garrison-live/ws (nginx passes it on, see garrison-live.nix),
 * so none can learn another's address. There are no names, no accounts and no chat, and nothing is written down.
 *
 * The queue: with two in it a countdown starts, and whoever comes before it is over is in too, up to ten. It is cut short when
 * everybody in it has pressed "start now". Somebody can ask for his own tier only: those he waits with are then all of it. Players are dealt over both sides as evenly as it goes; bots have the other seats.
 *
 * Who decides what:
 *   a player's own browser     where its own tank is and those of the bots it has been given, what they fire, and what their shells hit:
 *                              so your tank and your aim are exactly as they are offline, and what you hit is what you saw
 *   this                       who is in which tank and which browser works out which bot; everybody's health, who is out, who gets the
 *                              kill, how much time is left, who has won. All screens are told the same, in the same order
 *
 * Nothing waits for anybody: while a player's line is lost another browser lets a bot drive that tank, and gives it back later. Somebody
 * who stays away too long, or leaves, has given it up. A side with no player left has lost.
 *
 * Everything that comes in is treated as hostile: it has to be one of the messages below with numbers in their ranges, a shell must
 * have been fired by a tank that can fire it and that often, and can't do more than that gun does. Anything malformed ends the
 * connection. What goes on to the others is put together anew from what was checked.
 *
 * Tanks are numbered 0 to 9: 0 to 4 are the west side's, 5 to 9 the east side's. Players are numbered as they come. Messages, `t` says which:
 *
 *   in   hello { v, tank, same }      into the queue; v: the version of the page; same: only with players whose own tank is of that tier
 *        want { tank, same }          another tank, or a change of mind. The place in the queue stays
 *        now { }                      as far as I am concerned it can start
 *        back { key }                 the line was lost: back into the fight
 *        ready { time }               the battle is set up; how long it lasts, s
 *        here { }                     sync has been heard
 *        s { c, k }                   where the tanks are that I work out, 20 times a second; c: my clock, ms
 *        f { c, s, n, r, p, v }       tank n of mine fired shell s of kind r from p at v
 *        h { c, i, s, n, d, q }       shell s hit tank n for d; q: what it struck, to be shown and logged; i comes back
 *        b { c, i, s, n, d }          the blast of shell s beside tank n
 *        r { c, n, d, e, v, w, j }    I rammed tank n: d for it, e for me
 *        x { c, n, d, by }            tank n of mine burns (or drowned), by's doing
 *        e { k }                      what my own tanks see of the other side: [tank, how well, bits: 1 sees it, 2 close enough to give it away, 4 a clear line]...
 *        t { n }                      I'm knocked out and want bot n's tank. The first to ask has it
 *        w { n, g }                   tank n is somebody else's to work out now: how its gun and its insides are, for them
 *   out  q { busy, n, now, you, only, rest, left } · old · full · pair { you, key, deck, who, host, map } · again · late · p { left } · end { won, why, all }
 *        go { in, left, all, who, host } · sync { in, left, all, who, host, at }: you are back, and at: where everybody is
 *        e { v }                      how well my side sees each of the other's five, in thousandths. Nobody hears it of the side he is against
 *        d { who, host }              who: the tank each player is in, or -1; host: the player who works each tank out
 *        s f h b r x w, as above, with o, the player it comes from, and what is left of the tank's health
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { accept, pack } from './socket.mjs';

const GAME = path.resolve(process.env.GARRISON || path.join(import.meta.dirname, '../garrison'));
const ORIGINS = (process.env.ORIGINS || 'https://benpewitt.com,https://www.benpewitt.com').split(',');
/** Connections in all and from one address (a household shares one), fights at once. */
const MOST = { conns: 120, each: 12, fights: 24, players: 10 };
/** Messages a second, and how many may come at once after a stall. */
const RATE = { every: 90, burst: 450 };
/** All in s. muster: the countdown in the queue; load: to set the battle up; count: down to the start; silent: without a word before a bot drives for you; wait: for you to come back, in all. */
const TIME = { muster: 10, load: 35, count: 5, silent: 3, wait: 40, tick: 0.1, quiet: 15 };
const now = () => performance.now() / 1000, loud = process.env.LOUD ? (...a) => console.error(now().toFixed(2), ...a) : () => {};

/* ------------------------------------------------------------------ what the game knows */

/** The tanks and their numbers, read again when a deploy has changed them. */
const book = { v: 0, at: '' };
async function read() {
  const files = ['index.html', '3d/base/content/tanks.js', '3d/quests.js', '3d/spotting.js'].map((f) => path.join(GAME, f)), at = files.map((f) => fs.statSync(f).mtimeMs).join();
  if (at === book.at) { return book; }
  const load = (f) => import(`${pathToFileURL(f)}?at=${encodeURIComponent(at)}`), v = +fs.readFileSync(files[0], 'utf8').match(/main\.js\?v=(\d+)/)[1], { PLAYER_TANKS } = await load(files[1]), { TREE } = await load(files[2]), spotting = await load(files[3]);
  return Object.assign(book, { v, at, tanks: PLAYER_TANKS, tree: TREE, spotting });
}
const tier = (id) => Object.values(book.tree).map((t) => t.indexOf(id)).find((i) => i >= 0) ?? -1;

/** What is fought on (garrison/3d/maps.js has the same names). Drawn for all; each page makes it from its own files, which are the same: `v` says so. */
const MAPS = ['steppe', 'valley', 'vineyard'];

/** Everybody drives the tier of the lowest tank: a higher one gets its own nation's. Bots have the other seats, from the same list on either side, so the sides are as even as can be. */
function deal(players) {
  const all = Object.values(book.tree), t = Math.min(...players.map((p) => tier(p.tank))), deck = [[], []]; for (const p of players) { p.n = p.side * 5 + deck[p.side].length; deck[p.side].push(all.find((l) => l.includes(p.tank))[t]); }
  const mix = (l) => { for (let i = l.length - 1; i > 0; i--) { const k = randomInt(i + 1); [l[i], l[k]] = [l[k], l[i]]; } return l; }, pool = all.map((l) => l[t]), taken = deck.flat(), bots = [...mix(pool.filter((id) => !taken.includes(id))), ...mix(pool.filter((id) => taken.includes(id)))];
  for (const d of deck) { for (const id of [...bots.filter((q) => !d.includes(q)), ...bots]) { if (d.length < 5) { d.push(id); } } } return deck;
}
const mixed = (l) => { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const k = randomInt(i + 1); [a[i], a[k]] = [a[k], a[i]]; } return a; };

/* ------------------------------------------------------------------ what may come in */

class Junk extends Error {}
const num = (v, a, b) => { if (typeof v !== 'number' || !(v >= a && v <= b)) { throw new Junk('number'); } return v; };
const int = (v, a, b) => { if (!Number.isInteger(v)) { throw new Junk('whole'); } return num(v, a, b); };
const list = (v, n, f) => { if (!Array.isArray(v) || v.length !== n) { throw new Junk('list'); } return v.map(f); };
const few = (v, n, f) => { if (!Array.isArray(v) || v.length > n) { throw new Junk('list'); } return v.map(f); };
const word = (v) => { if (typeof v !== 'string' || !/^[\p{L}\p{N} .,'’()/+-]{1,48}$/u.test(v)) { throw new Junk('word'); } return v; };
const one = (v, of) => { if (!of.includes(v)) { throw new Junk('kind'); } return v; };
const FAR = 1e5, unit = (v) => num(v, -1.01, 1.01), clock = (v) => int(v, 0, 1e9);

/** What a shell met: [skin, where on it, which way that faces, which way the shell flew], what came of it, the plate, and what broke. All only for show. */
const struck = (q) => ({
  k: one(q?.k, ['hull', 'turret']), p: list(q.p, 3, (v) => num(v, -20, 20)), n: list(q.n, 3, unit), d: list(q.d, 3, unit), a: one(q.a, ['through', 'stopped', 'ricochet', 'burst']), m: word(q.m), f: one(q.f, ['front', 'side', 'rear', 'roof', 'belly', '']),
  mm: num(q.mm, 0, 5000), sl: num(q.sl, 0, 3.2), sp: num(q.sp, 0, 1e5), w: num(q.w, 0, 1e5), ro: num(q.ro, 0, 5000), th: few(q.th, 6, (t) => { const [m, mm] = list(t, 2, (v) => v); return [word(m), num(mm, 0, 5000)]; }),
  g: int(q.g, 0, 1), o: int(q.o, 0, 1), br: few(q.br, 4, (v) => one(v, ['L', 'R', 'rack', 'fire'])),
});

/* ------------------------------------------------------------------ the queue */

const conns = new Set(), fights = new Set(), keys = new Map(), results = new Map();

class Conn {
  constructor(ws, from) {
    this.ws = ws; this.from = from; this.words = RATE.burst; this.at = now(); this.heard = now(); this.busy = Promise.resolve(); conns.add(this);
    ws.onmessage = (m) => this._hear(m); ws.onclose = () => { conns.delete(this); leaveQueue(this); this.fight?.lost(this); };
  }

  send(o, extra) { this.ws.send(o, extra); }
  bye(code) { this.ws.close(code); }

  _hear(text) {
    const t = now(); this.words = Math.min(RATE.burst, this.words + (t - this.at) * RATE.every) - 1; this.at = this.heard = t; if (this.words < 0) { this.bye(1008); return; } if (text === null) { return; }
    let m; try { m = JSON.parse(text); if (!m || typeof m !== 'object' || typeof m.t !== 'string') { throw new Junk('shape'); } } catch { this.bye(1007); return; }
    if (m.t === 'hello' || m.t === 'back') { this.busy = this.busy.then(() => this._enter(m)).catch((e) => { if (!(e instanceof Junk)) { console.error('enter:', e.message); } this.bye(1008); }); return; }
    if (!this.fight) { if (m.t === 'leave') { this.bye(); } else if (m.t === 'now' && this.group && !this.now) { this.now = true; muster(); } else if (m.t === 'want' && this.group) { try { this._want(m); again(this); } catch { this.bye(1008); return; } muster(); } return; }                                                       // a last word after the end
    try { this.fight.take(this, m); } catch (e) { console.error(e instanceof Junk ? `refused: ${m.t.slice(0, 5).replace(/\W/g, '')} ${e.message}` : `take: ${e.message}`); this.bye(1008); }
  }

  async _enter(m) {
    if (this.fight || this.group) { throw new Junk('twice'); }
    if (m.t === 'back') { const f = keys.get(typeof m.key === 'string' ? m.key : ''); if (f && this.ws.open) { f.fight.back(this, f.p); } else { this.send(results.get(m.key) || { t: 'end', won: -1, why: 'over' }); } return; }
    await read(); if (!this.ws.open) { return; }
    if (int(m.v, 0, 1e6) !== book.v) { this.send({ t: 'old' }); return; }
    this._want(m); this.now = false; place(this); muster();
  }

  /** Its tank, and whether it wants only players with one of that tier. */
  _want(m) { if (typeof m.tank !== 'string' || tier(m.tank) < 0) { throw new Junk('tank'); } this.same = !!int(m.same, 0, 1); this.tank = m.tank; this.tier = tier(m.tank); }
}

/**
 * Who waits together: { list, left }, left being s to go, or null with nobody to fight. Whoever wants only his own tier goes with players of that tier
 * alone, and from then on nobody else comes to them. So there can be several at once, and each starts when it can.
 */
let groups = [];
const fits = (g, c) => g.list.length < MOST.players && ((!c.same && !g.list.some((q) => q.same)) || g.list.every((q) => q.tier === c.tier));
const drop = (c) => { const g = c.group; c.group = null; if (g) { g.list.splice(g.list.indexOf(c), 1); } };
const place = (c) => { let g = groups.find((q) => q !== c.group && q.list.length && fits(q, c)); if (!g) { if (c.group) { return; } groups.push(g = { list: [], left: null }); } drop(c); c.group = g; g.list.push(c); };
/** His tank or his wish has changed: he stays if he still fits in, and looks for others if not. */
const again = (c) => { const g = c.group, i = g.list.indexOf(c); if (g.list.length < 2) { return; } g.list.splice(i, 1); if (fits(g, c)) { g.list.splice(i, 0, c); } else { c.group = null; c.now = false; place(c); } };
const leaveQueue = (c) => { if (c.group) { drop(c); muster(); } };

/** Somebody came, went, changed his mind or is ready. */
function muster() {
  for (const g of [...groups]) { if (g.list.length === 1) { place(g.list[0]); } } groups = groups.filter((g) => g.list.length);
  for (const g of [...groups]) {
    if (g.list.length < 2 || fights.size >= MOST.fights) { g.left = null; if (g.list.length < 2) { g.list[0].now = false; } continue; }
    g.left ??= TIME.muster; if (g.left <= 0 || g.list.length === MOST.players || g.list.every((c) => c.now)) { groups.splice(groups.indexOf(g), 1); for (const c of g.list) { c.group = null; } new Fight(g.list); }
  }
  tellQueue();
}
/** Those who wait hear how many they are together, how many of them are ready, whether it is one tier only, how many wait apart from them, and how many are fighting. */
function tellQueue(all = false) {
  const busy = [...fights].reduce((n, f) => n + f.players.filter((p) => !p.gone).length, 0), total = groups.reduce((n, g) => n + g.list.length, 0);
  for (const g of groups) {
    const n = g.list.length, now = g.list.filter((c) => c.now).length, only = g.list.some((c) => c.same) ? 1 : 0;
    for (const c of g.list) { const say = `${busy} ${n} ${now} ${only} ${total} ${g.left === null}`; if (all || c.told !== say) { c.told = say; c.send({ t: 'q', busy, n, now, you: c.now ? 1 : 0, only, rest: total - n, left: g.left === null ? null : +g.left.toFixed(1) }); } }
  }
}

/* ------------------------------------------------------------------ a fight */

class Fight {
  constructor(conns) {
    const first = randomInt(2); this.phase = 'load'; this.t = TIME.load; this.time = 600; this.left = 0; this.pingT = 0;
    this.players = mixed(conns).map((c, i) => ({ c, i, tank: c.tank, side: (i + first) % 2, n: 0, key: randomBytes(16).toString('hex'), ready: false, here: true, gone: false, patience: TIME.wait }));
    const deck = deal(this.players); fights.add(this);
    this.falls = 0; this.tanks = deck.flat().map((id) => { const s = book.tanks[id]; return { id, s, rounds: [s.damage, ...(s.also || []).map((r) => r.damage)], hp: s.hp, out: false, damage: 0, kills: 0, x: null, y: 0, row: null, fell: 0, movedAt: 0, track: new book.spotting.Track(), host: -1, was: -1, wasT: 0, last: 0, rack: this._most(s), rackAt: now() }; });
    this.shots = this.players.map(() => new Map()); this._share(); const map = process.env.MAP || MAPS[randomInt(MAPS.length)];
    for (const p of this.players) { p.c.fight = this; p.c.p = p; p.c.told = undefined; keys.set(p.key, { fight: this, p }); p.c.send({ t: 'pair', you: p.i, key: p.key, deck, who: this.who, host: this.host, map }); }
  }

  /** Shells it may have fired in a row, and how many a second it gets back: four fifths more than the gun can do, for what arrives bunched up. */
  _most(s) { return s.clip ? s.clip.size + 1 : Math.max(2, Math.ceil(2.25 / s.reload)); }
  _pace(s) { return 1.8 * (s.clip ? s.clip.size / (s.reload + s.clip.gap * (s.clip.size - 1)) : 1 / s.reload); }

  /** `but`: the one who doesn't need telling. */
  tell(o, extra, but) { const f = pack(o); for (const p of this.players) { if (p.c && p !== but) { p.c.ws.put(f, extra); } } }
  get all() { return this.tanks.map((t) => [Math.round(t.hp), t.out ? 1 : 0, Math.round(t.damage), t.kills, t.fell]); }
  get who() { return this.players.map((p) => (p.here ? p.n : -1)); }
  get host() { return this.tanks.map((t) => t.host); }

  /* ---------------------------------------------------------------- who is there */

  /** Which browser works out which tank: your own yours, a bot's somebody's on its side, and only if nobody is there any other's. What needn't change hands doesn't. True if something did. */
  _share() {
    const here = this.players.filter((p) => p.here); if (!here.length) { return false; } const was = this.host, load = (p) => this.tanks.filter((t) => t.host === p.i && !t.out).length;
    this.tanks.forEach((t, n) => { t.host = here.find((p) => p.n === n)?.i ?? t.host; });
    this.tanks.forEach((t, n) => {
      if (here.some((p) => p.n === n)) { return; } const side = n < 5 ? 0 : 1, mates = here.filter((p) => p.side === side), h = this.players[t.host]; if (h?.here && (h.side === side || !mates.length)) { return; }
      t.host = -1; t.host = (mates.length ? mates : here).reduce((a, b) => (load(b) < load(a) ? b : a)).i;
    });
    let any = false; this.tanks.forEach((t, n) => { if (t.host !== was[n]) { any = true; t.was = was[n]; t.wasT = now(); } }); return any;
  }
  _deal() { this._share(); if (this.phase !== 'load' && this.phase !== 'over') { this.tell({ t: 'd', who: this.who, host: this.host }); } }

  /** A side that nobody is left on. True if that was the end of it. */
  _empty() {
    const left = [0, 1].map((s) => this.players.some((p) => p.side === s && !p.gone)); if (left[0] && left[1]) { return false; }
    if (this.phase === 'load') { this._again(); } else { this.end(left[0] ? 0 : left[1] ? 1 : -1, 'left'); } return true;
  }
  _gone(p) { p.gone = true; p.here = false; keys.delete(p.key); }

  lost(c) {
    const { p } = c; loud('lost', p.i, this.phase); if (p.c !== c) { return; } p.c = null; p.here = false; if (this.phase === 'over') { return; }
    if (c.quit || this.phase === 'load') { this._gone(p); if (this._empty()) { return; } } this._deal(); tellQueue();
  }

  /** Too few ever got as far as the start: the others go back to the head of the queue. */
  _again() {
    this._shut(); const l = this.players.filter((p) => p.c && !p.gone).map((p) => p.c).filter((c) => c.ws.open); for (const c of l) { c.fight = null; c.told = undefined; c.now = false; c.send({ t: 'again' }); } l.forEach(place); muster();
  }

  back(c, p) {
    loud('back', p.i); if (this.phase === 'over' || p.gone) { c.send({ t: 'end', won: -1, why: 'over' }); return; }
    const old = p.c; if (old) { old.fight = null; old.bye(); } c.fight = this; c.p = p; p.c = c; c.heard = now(); this._here(p);
  }

  /** There again: what is what, and the tank is in its own hands. */
  _here(p) {
    p.here = p.deaf = true; this._share(); for (const t of this.tanks) { if (t.host === p.i) { t.x = null; } }
    p.c.send({ t: 'sync', in: this.phase === 'count' ? this.t : 0, left: this.left, all: this.all, who: this.who, host: this.host, at: this.tanks.map((t) => t.row) }); this.tell({ t: 'd', who: this.who, host: this.host }, false, p);
  }

  _go(secs) { this.phase = 'count'; this.t = secs; this._share(); this.tell({ t: 'go', in: secs, left: this.left, all: this.all, who: this.who, host: this.host }); }

  step(dt) {
    this.pingT -= dt; if (this.pingT <= 0) { this.pingT = 0.25; this.tell({ t: 'p', left: +this.left.toFixed(2) }, true); }
    if (this.phase === 'load') {
      this.t -= dt; const wait = this.players.filter((p) => !p.gone && !p.ready); if (wait.length && this.t > 0) { return; }
      // whoever still isn't there stays behind
      for (const p of wait) { const { c } = p; this._gone(p); p.c = null; if (c) { c.fight = null; c.heard = now(); c.send({ t: 'late' }); } } if (!this._empty()) { this.left = this.time; this._go(TIME.count); } return;
    }
    let moved = false;
    for (const p of this.players) {
      if (p.here && now() - p.c.heard > TIME.silent) { loud('silent', p.i); p.here = false; moved = true; }
      if (!p.here && !p.gone) { p.patience -= dt; if (p.patience <= 0) { const { c } = p; this._gone(p); moved = true; if (c) { p.c = null; c.fight = null; c.heard = now(); c.send({ t: 'end', won: -1, why: 'over' }); } } }
    }
    if (moved) { if (this._empty()) { return; } this._deal(); tellQueue(); }
    if (!this.players.some((p) => p.here)) { return; }                                                                           // nobody there to work anything out
    this._watch(dt); if (this.phase === 'count') { this.t -= dt; if (this.t <= 0) { this.phase = 'fight'; } return; }
    this.left = Math.max(0, this.left - dt); if (this.left <= 0) { this._timeUp(); }
  }

  /** How well each side sees each tank of the other: from the best look anybody on it has had just now, by the game's own rules (spotting.js). Only that side is told. */
  _watch(dt) {
    const t = now(); this.watchT = (this.watchT || 0) + dt; const again = this.watchT > 0.5; if (again) { this.watchT = 0; }
    for (const side of [0, 1]) {
      const mine = this.players.filter((p) => p.here && p.side === side), first = side ? 0 : 5;
      for (let n = first; n < first + 5; n++) { const tk = this.tanks[n]; if (!tk.out) { tk.track.step(dt, book.spotting.best(mine.filter((p) => p.sights && t - p.sightsAt < 0.6 && p.sights.has(n)).map((p) => p.sights.get(n)))); } }
      const v = this.tanks.slice(first, first + 5).map((tk) => Math.round(tk.track.v * 1000)), say = v.join(); if (!again && say === (this.told ||= [])[side]) { continue; } this.told[side] = say;
      const f = pack({ t: 'e', v }); for (const p of mine) { p.c.ws.put(f, true); }
    }
  }

  /* ---------------------------------------------------------------- who has won */

  _mine(side) { return this.tanks.slice(side * 5, side * 5 + 5); }
  _up(side) { return this._mine(side).filter((t) => !t.out).length; }

  _judge() { const a = this._up(0), b = this._up(1); if (a && b) { return; } this.end(a ? 0 : b ? 1 : -1, a || b ? 'out' : 'none'); }

  /** More tanks; else more of their health. As in battle.js. */
  _timeUp() {
    const up = [this._up(0), this._up(1)], health = [0, 1].map((s) => { const l = this._mine(s); return Math.round((100 * l.reduce((n, t) => n + (t.out ? 0 : t.hp), 0)) / l.reduce((n, t) => n + t.s.hp, 0)); }), a = up[0] - up[1] || health[0] - health[1];
    this.end(a > 0 ? 0 : a < 0 ? 1 : -1, up[0] !== up[1] ? 'time' : a ? 'health' : 'even');
  }

  end(won, why) { if (this.phase === 'over') { return; } loud('end', won, why); this._shut(); const last = { t: 'end', won, why, all: this.all }; this.tell(last);
    // they hang up themselves: to close first could cut the last word off. And for a minute whoever missed it can still ask
    for (const p of this.players) { if (p.c) { p.c.fight = null; p.c.heard = now(); } if (!p.gone) { results.set(p.key, last); setTimeout(() => results.delete(p.key), 60000).unref(); } } muster(); }
  _shut() { this.phase = 'over'; fights.delete(this); for (const p of this.players) { keys.delete(p.key); } }

  /* ---------------------------------------------------------------- what they say */

  take(c, m) {
    const { p } = c, c0 = m.c;
    if (m.t === 'leave') { c.quit = true; c.bye(); return; }
    if (m.t === 'now') { return; }                                                                                              // pressed as it began
    if (m.t === 'ready') { if (this.phase !== 'load' || p.ready) { return; } this.time = Math.min(this.time, num(m.time, 30, 3600)); p.ready = true; return; }
    if (this.phase === 'load') { return; }
    if (!p.here) { this._here(p); return; }                                                                                     // a word from somebody taken for lost
    // until it has heard where things stand by now, what it says is about how they were
    if (m.t === 'here') { p.deaf = false; return; } if (p.deaf) { return; }
    if (m.t === 's') {
      if (!Array.isArray(m.k) || m.k.length > 10) { throw new Junk('list'); } clock(c0);
      const k = m.k.map((q) => { const [n, x, y, a, w, l, v, f, at] = list(q, 9, (z) => z); return [int(n, 0, 9), num(x, -FAR, FAR), num(y, -FAR, FAR), num(a, -10, 10), num(w, -10, 10), num(l, -2, 2), num(v, -2000, 2000), int(f, 0, 255), int(at, -1, 9)]; }).filter((q) => this.tanks[q[0]].host === p.i);
      this._moved(k); this.tell({ t: 's', o: p.i, c: c0, k }, true, p); return;
    }
    if (m.t === 'f') { this._fired(p, clock(c0), int(m.s, 0, 1e9), int(m.n, 0, 9), int(m.r, 0, 3), list(m.p, 3, (v) => num(v, -FAR, FAR)), list(m.v, 3, (v) => num(v, -3000, 3000))); return; }
    if (m.t === 'h' || m.t === 'b') { const s = int(m.s, 0, 1e9), n = int(m.n, 0, 9), d = int(m.d, 0, 20000), i = int(m.i, 0, 1e9); this._hit(m.t, p, clock(c0), i, s, n, d, m.t === 'h' ? struck(m.q) : null); return; }
    if (m.t === 'r') { this._ram(p, clock(c0), int(m.n, 0, 9), int(m.d, 0, 20000), int(m.e, 0, 20000), num(m.v, 0, 400), list(m.w, 2, unit), list(m.j, 2, (v) => num(v, -2000, 2000))); return; }
    if (m.t === 'x') { this._burn(p, clock(c0), int(m.n, 0, 9), int(m.d, 0, 20000), m.by === null ? null : int(m.by, 0, 9)); return; }
    if (m.t === 'e') {
      const k = few(m.k, 5, (q) => { const [n, rate, bits] = list(q, 3, (z) => z); return [int(n, 0, 9), { rate: num(rate, 0, 2), sees: !!(int(bits, 0, 7) & 1), reveal: !!(bits & 2), line: !!(bits & 4) }]; }); if (k.some(([n]) => (n < 5) === (p.side === 0))) { throw new Junk('side'); }
      p.sights = new Map(k); p.sightsAt = now(); return;
    }
    if (m.t === 't') { this._takes(p, int(m.n, 0, 9)); return; }
    if (m.t === 'w') { const n = int(m.n, 0, 9), g = list(m.g, 10, (v) => num(v, -1, 20000)), t = this.tanks[n]; if (t.was === p.i && now() - t.wasT < 3) { t.was = -1; this.players[t.host]?.c?.send({ t: 'w', n, g }); } return; }
    throw new Junk('unknown');
  }

  /** From a wreck into the tank of a bot on the same side: the first to ask has it. One that has just been knocked out isn't to be had. */
  _takes(p, n) { const t = this.tanks[n]; if (!this.tanks[p.n].out || t.out || (n < 5) !== (p.side === 0) || this.phase !== 'fight' || this.players.some((q) => q.n === n && !q.gone)) { return; } p.n = n; this._deal(); }

  /** Nobody gets anywhere faster than a tank can drive. */
  _moved(k) {
    const t = now();
    for (const q of k) { const tk = this.tanks[q[0]]; if (tk.x !== null) { const far = Math.hypot(q[1] - tk.x, q[2] - tk.y), most = 700 * Math.min(5, t - tk.movedAt) + 160; if (far > most) { throw new Junk('leap'); } } tk.x = q[1]; tk.y = q[2]; tk.movedAt = t; tk.row = q; }
  }

  _fired(o, c, s, n, r, p, v) {
    const tk = this.tanks[n], t = now(), mine = this.shots[o.i]; if (r >= tk.rounds.length) { throw new Junk('round'); }
    if (tk.host !== o.i || (this.phase === 'count' && this.t > 1) || (tk.out && t - tk.last > 0.8)) { return; }
    tk.rack = Math.min(this._most(tk.s), tk.rack + (t - tk.rackAt) * this._pace(tk.s)); tk.rackAt = t; if (tk.rack < 1) { return; } tk.rack--;
    if (tk.x !== null && Math.hypot(p[0] * 8 - tk.x, p[2] * 8 - tk.y) > 400) { return; }
    for (const [q, w] of mine) { if (t - w.at > 6) { mine.delete(q); } } if (mine.size > 200 || mine.has(s)) { return; }
    tk.track.shot(); mine.set(s, { at: t, by: n, damage: tk.rounds[r], hits: 0, more: false, felt: new Set() }); this.tell({ t: 'f', o: o.i, c, s, n, r, p, v }, false, o);
  }

  /** Take `d` off tank `n`, `by`'s doing. What it really took, which is what both are told, or null if it was out already. */
  _harm(n, d, by, how) {
    const tk = this.tanks[n]; if (tk.out) { return null; }
    const real = d && tk.hp - d < 1 ? Math.ceil(tk.hp) : d; tk.hp = Math.max(0, tk.hp - d); tk.out = tk.hp < 1; if (tk.out) { tk.hp = 0; tk.last = now(); tk.fell = [++this.falls, by ?? -1, how]; }
    if (by !== null && (by < 5) !== (n < 5)) { this.tanks[by].damage += real; if (tk.out) { this.tanks[by].kills++; } } return real;
  }

  _hit(kind, o, c, i, s, n, d, q) {
    const shot = this.shots[o.i].get(s); if (!shot || (n < 5) === (shot.by < 5) || this.phase === 'over' || now() - shot.at > 6) { return; }
    // straight through, and half as much again if its ammunition goes up: no gun does more
    if (d > Math.ceil(shot.damage * 1.1 * 1.5) + 2) { throw new Junk('damage'); }
    if (kind === 'h') { if (shot.hits > 1 || (shot.hits === 1 && !shot.more)) { return; } shot.hits++; shot.more = q.a === 'ricochet'; if (shot.more && d) { throw new Junk('damage'); } } else { if (shot.felt.has(n)) { return; } shot.felt.add(n); }
    d = this._harm(n, d, shot.by, kind === 'h' ? 'shot' : 'blast'); if (d === null) { return; } const tk = this.tanks[n];
    this.tell({ t: kind, o: o.i, c, i, s, by: shot.by, n, d, hp: tk.hp, out: tk.out ? 1 : 0, ...(q ? { q } : {}) }); if (tk.out) { this._judge(); }
  }

  /** Only the tanks the players are in ram, and one crash is one, whoever says so first. */
  _ram(o, c, n, d, e, v, w, j) {
    const a = o.n, t = now(), A = this.tanks[a], B = this.tanks[n]; if ((n < 5) === (a < 5) || this.phase !== 'fight' || A.out || B.out || A.x === null || B.x === null) { return; }
    if (Math.max(d, e) > 4000) { throw new Junk('damage'); } if (Math.hypot(A.x - B.x, A.y - B.y) > 240) { return; }
    const met = A.met ||= new Map(), pair = B.met ||= new Map(); if (t - (met.get(n) ?? -9) < 2.5) { return; } met.set(n, t); pair.set(a, t);
    d = this._harm(n, d, a, 'ram'); e = this._harm(a, e, n, 'ram');
    this.tell({ t: 'r', o: o.i, c, a, n, d, e, v, w, j, hp: B.hp, out: B.out ? 1 : 0, hpa: A.hp, outa: A.out ? 1 : 0 }); if (A.out || B.out) { this._judge(); }
  }

  _burn(o, c, n, d, by) {
    const tk = this.tanks[n]; if (tk.host !== o.i || (by !== null && (by < 5) === (n < 5)) || (d = this._harm(n, d, by, by === null ? 'drown' : 'fire')) === null) { return; }
    this.tell({ t: 'x', o: o.i, c, n, d, by, hp: tk.hp, out: tk.out ? 1 : 0 }); if (tk.out) { this._judge(); }
  }
}

/* ------------------------------------------------------------------ the door */

const server = http.createServer((q, r) => { r.writeHead(426, { 'content-type': 'text/plain' }); r.end('garrison live\n'); });
server.on('upgrade', (req, raw, head) => {
  raw.on('error', () => raw.destroy());
  const no = (code) => { raw.end(`HTTP/1.1 ${code}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); }, from = String(req.headers['x-live-from'] || '').replace(/^((?:[0-9a-f]*:){4}).*$/i, '$1');            // an IPv6 home has a whole /64
  if (!ORIGINS.includes(req.headers.origin)) { return no('403 Forbidden'); }
  const ws = accept(req, raw); if (!ws) { return no('400 Bad Request'); }
  if (conns.size >= MOST.conns || [...conns].filter((c) => c.from === from).length >= MOST.each) { ws.send({ t: 'full' }); setTimeout(() => ws.close(1013), 1000); return; }
  new Conn(ws, from); if (head.length) { ws._read(head); }
});
server.headersTimeout = 5000; server.requestTimeout = 5000; server.maxConnections = MOST.conns + 40;

let last = now(), beat = 0;
setInterval(() => {
  const t = now(), dt = Math.min(1, t - last); last = t; for (const f of [...fights]) { try { f.step(dt); } catch (e) { console.error('step:', e.message); f.end(-1, 'even'); } }
  let over = false, tick = false; for (const g of groups) { if (g.left !== null) { const was = Math.ceil(g.left); g.left -= dt; over ||= g.left <= 0; tick ||= Math.ceil(g.left) !== was; } } if (over) { muster(); } else if (tick) { tellQueue(true); }
  beat += dt; if (beat < 5) { return; } beat = 0;
  for (const c of [...conns]) { if (Date.now() - c.ws.seen > TIME.quiet * 1000) { c.ws.drop(); } else if (!c.fight && !c.group && t - c.heard > 10) { c.bye(); } else { c.ws.ping(); } }
}, TIME.tick * 1000);

process.on('uncaughtException', (e) => { console.error('uncaught:', e.message); });
await read();
if (process.env.LISTEN_FDS) { server.listen({ fd: 3 }); } else { server.listen(process.env.PORT ? +process.env.PORT : process.env.SOCKET || 8790); }
console.log(`garrison live: page version ${book.v}`);
