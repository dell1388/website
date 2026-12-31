/*
 * GARRISON, FIVE AGAINST FIVE WITH A PLAYER ON EACH SIDE: the queue and the referee
 * =================================================================================
 * Two browsers never talk to each other, only to this, over /garrison-live/ws (nginx passes it on, see garrison-live.nix), so
 * neither can learn the other's address. There are no names, no accounts and no chat, and nothing is written down.
 *
 * Who decides what:
 *   the player's own browser   where its five tanks are (the player's and four bots'), what they fire, and what their shells hit:
 *                              so your tank and your aim are exactly as they are offline, and what you hit is what you saw
 *   this                       everybody's health, who is out, who gets the kill, how much time is left, who has won. Both screens
 *                              are told the same, in the same order
 *
 * Everything that comes in is treated as hostile: it has to be one of the messages below with numbers in their ranges, a shell must
 * have been fired by a tank that can fire it and that often, and can't do more than that gun does. Anything malformed ends the
 * connection. What goes on to the other side is put together anew from what was checked.
 *
 * Tanks are numbered 0 to 9: 0 to 4 are the west side's (0 is the player), 5 to 9 the east side's (5 is the player), who starts in it. Messages, `t` says which:
 *
 *   in   hello { v, tank }            into the queue; v: the version of the page
 *        back { key }                 the line was lost: back into the fight
 *        ready { time }               the battle is set up; how long it lasts, s
 *        s { c, d, k }                where my five are, 20 times a second; c: my clock, ms; d: the one I drive. Knocked out, a player may go on in
 *                                     another of the five that is still in one piece
 *        f { c, s, n, r, p, v }       my tank n fired shell s of kind r from p at v
 *        h { c, i, s, n, d, q }       shell s hit tank n for d; q: what it struck, to be shown and logged; i comes back
 *        b { c, i, s, n, d }          the blast of shell s beside tank n
 *        r { c, n, d, e, v, w, j }    I rammed tank n: d for it, e for me
 *        x { c, n, d, by }            my tank n burns (or drowned), by's doing
 *   out  q { busy } · old · full · pair { side, key, deck, map } · go { in, left, all, driven } · hold { left, all, driven } · p { left } · end { won, why, all }
 *        d { driven }                    driven: the tank each player is in
 *        s f h b r x, as above, with the tank's own number and what is left of its health
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { accept } from './socket.mjs';

const GAME = path.resolve(process.env.GARRISON || path.join(import.meta.dirname, '../garrison'));
const ORIGINS = (process.env.ORIGINS || 'https://benpewitt.com,https://www.benpewitt.com').split(',');
/** Connections in all and from one address (a household shares one), fights at once. */
const MOST = { conns: 120, each: 8, fights: 24 };
/** Messages a second, and how many may come at once after a stall. */
const RATE = { every: 90, burst: 450 };
/** All in s. load: to set the battle up; count: down to the start; again: down to going on after a stop; silent: without a word before a stop; wait: for somebody to come back, in all. */
const TIME = { load: 40, count: 5, again: 3, silent: 3, wait: 25, tick: 0.1, quiet: 15 };
const now = () => performance.now() / 1000, loud = process.env.LOUD ? (...a) => console.error(now().toFixed(2), ...a) : () => {};

/* ------------------------------------------------------------------ what the game knows */

/** The tanks and their numbers, read again when a deploy has changed them. */
const book = { v: 0, at: '' };
async function read() {
  const files = ['index.html', '3d/base/content/tanks.js', '3d/quests.js'].map((f) => path.join(GAME, f)), at = files.map((f) => fs.statSync(f).mtimeMs).join();
  if (at === book.at) { return book; }
  const load = (f) => import(`${pathToFileURL(f)}?at=${encodeURIComponent(at)}`), v = +fs.readFileSync(files[0], 'utf8').match(/main\.js\?v=(\d+)/)[1], { PLAYER_TANKS } = await load(files[1]), { TREE } = await load(files[2]);
  return Object.assign(book, { v, at, tanks: PLAYER_TANKS, tree: TREE });
}
const tier = (id) => Object.values(book.tree).map((t) => t.indexOf(id)).find((i) => i >= 0) ?? -1;

/** What is fought on (garrison/3d/maps.js has the same names). Drawn for both; each page makes it from its own files, which are the same: `v` says so. */
const MAPS = ['steppe', 'valley'];

/** Both drive the tier of the lower tank: the higher one gets its own nation's. The four bots are the same four on either side, so the sides are even. */
function deal(a, b) {
  const t = Math.min(tier(a), tier(b)), mine = [a, b].map((id) => Object.values(book.tree).find((l) => l.includes(id))[t]), pool = Object.values(book.tree).map((l) => l[t]).filter((id) => !mine.includes(id));
  for (let i = pool.length - 1; i > 0; i--) { const k = randomInt(i + 1); [pool[i], pool[k]] = [pool[k], pool[i]]; }
  return mine.map((id) => [id, ...pool.slice(0, 4)]);
}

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

const conns = new Set(), queue = [], fights = new Set(), keys = new Map(), results = new Map();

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
    if (!this.fight) { if (m.t === 'leave') { this.bye(); } return; }                                                       // a last word after the end
    try { this.fight.take(this, m); } catch (e) { console.error(e instanceof Junk ? `refused: ${m.t.slice(0, 5).replace(/\W/g, '')} ${e.message}` : `take: ${e.message}`); this.bye(1008); }
  }

  async _enter(m) {
    if (this.fight || queue.includes(this)) { throw new Junk('twice'); }
    if (m.t === 'back') { const f = keys.get(typeof m.key === 'string' ? m.key : ''); if (f && this.ws.open) { f.fight.back(this, f.side); } else { this.send(results.get(m.key) || { t: 'end', won: -1, why: 'over' }); } return; }
    await read(); if (!this.ws.open) { return; }
    if (int(m.v, 0, 1e6) !== book.v) { this.send({ t: 'old' }); return; }
    if (typeof m.tank !== 'string' || tier(m.tank) < 0) { throw new Junk('tank'); }
    this.tank = m.tank; queue.push(this); pairUp(); tellQueue();
  }
}

const leaveQueue = (c) => { const i = queue.indexOf(c); if (i >= 0) { queue.splice(i, 1); } };
let told = -1;
/** Those who wait hear how many are fighting. */
function tellQueue() { const busy = [...fights].filter((f) => f.phase !== 'over').length * 2; for (const c of queue) { if (c.told !== busy) { c.told = busy; c.send({ t: 'q', busy }); } } told = busy; }
function pairUp() { while (queue.length > 1 && fights.size < MOST.fights) { const [a, b] = queue.splice(0, 2); new Fight(randomInt(2) ? [a, b] : [b, a]); } }

/* ------------------------------------------------------------------ a fight */

class Fight {
  constructor(seats) {
    this.seats = seats; this.phase = 'load'; this.t = TIME.load; this.time = 600; this.ready = [false, false]; this.left = 0; this.patience = [TIME.wait, TIME.wait]; this.key = [0, 1].map(() => randomBytes(16).toString('hex')); this.driven = [0, 5]; this.pingT = 0;
    const deck = deal(seats[0].tank, seats[1].tank), map = process.env.MAP || MAPS[randomInt(MAPS.length)]; fights.add(this);
    this.tanks = deck.flat().map((id) => { const s = book.tanks[id]; return { id, s, rounds: [s.damage, ...(s.also || []).map((r) => r.damage)], hp: s.hp, out: false, damage: 0, kills: 0, x: null, y: 0, movedAt: 0, shots: new Map(), last: 0, rack: this._most(s), rackAt: now() }; });
    seats.forEach((c, side) => { c.fight = this; c.side = side; c.told = undefined; keys.set(this.key[side], { fight: this, side }); c.send({ t: 'pair', side, key: this.key[side], deck, map }); });
  }

  /** Shells it may have fired in a row, and how many a second it gets back: a fifth more than the gun can do, for what arrives bunched up. */
  _most(s) { return s.clip ? s.clip.size + 1 : Math.max(2, Math.ceil(1.5 / s.reload)); }
  _pace(s) { return 1.2 * (s.clip ? s.clip.size / (s.reload + s.clip.gap * (s.clip.size - 1)) : 1 / s.reload); }

  tell(o, extra) { const s = JSON.stringify(o); for (const c of this.seats) { c?.send(s, extra); } }
  get all() { return this.tanks.map((t) => [Math.round(t.hp), t.out ? 1 : 0, Math.round(t.damage), t.kills]); }

  /* ---------------------------------------------------------------- who is there */

  lost(c) {
    loud('lost', c.side, this.phase);
    if (this.seats[c.side] !== c) { return; }
    if (this.phase === 'over') { this.seats[c.side] = null; return; }
    if (c.quit) { this.seats[c.side] = null; if (this.phase === 'load') { this._again(c.side); } else { this.end(1 - c.side, 'left'); } return; }
    if (this.phase === 'load') { this.seats[c.side] = null; this._again(c.side); return; }
    this.seats[c.side] = null; this._hold();
  }

  /** Somebody never got as far as the start: the other one goes back to the head of the queue. */
  _again(gone) {
    const c = this.seats[1 - gone]; this._shut();
    if (c && c.ws.open) { c.fight = null; c.told = undefined; c.send({ t: 'again' }); queue.unshift(c); pairUp(); tellQueue(); }
  }

  back(c, side) {
    loud('back', side);
    if (this.phase === 'over' || this.phase === 'load') { c.send({ t: 'end', won: -1, why: 'over' }); return; }
    const old = this.seats[side]; if (old) { old.fight = null; old.bye(); }
    c.fight = this; c.side = side; this.seats[side] = c; for (const t of this._mine(side)) { t.x = null; }
    this._hold();
  }

  /** Everything stops until both are there. */
  _hold() {
    loud('hold', this.phase, this.seats.map((c) => c && (now() - c.heard).toFixed(1)));
    if (this.phase !== 'hold') { this.phase = 'hold'; this.heldAt = now(); }
    this.seats.forEach((c, i) => c?.send({ t: 'hold', left: Math.max(0, Math.ceil(this.patience[1 - i])), all: this.all, driven: this.driven }));
  }
  _there(i) { const c = this.seats[i]; return !!c && c.ws.open && now() - c.heard < 1; }

  _go(secs) { this.phase = 'count'; this.t = secs; this.tell({ t: 'go', in: secs, left: this.left, all: this.all, driven: this.driven }); }

  step(dt) {
    this.pingT -= dt; if (this.pingT <= 0) { this.pingT = 0.25; this.tell({ t: 'p', left: +this.left.toFixed(2) }, true); }
    if (this.phase === 'load') { this.t -= dt; if (this.t <= 0) { const late = this.ready[0] ? 1 : 0, c = this.seats[late]; this.seats[late] = null; if (c) { c.fight = null; c.heard = now(); c.send({ t: 'late' }); } this._again(late); } return; }
    if (this.phase === 'hold') {
      const there = [0, 1].map((i) => this._there(i)); if (there[0] && there[1]) { this._go(TIME.again); return; }
      there.forEach((ok, i) => { if (!ok) { this.patience[i] -= dt; } });
      const gone = this.patience.map((p) => p <= 0); if (gone[0] || gone[1]) { this.end(gone[0] && gone[1] ? -1 : gone[0] ? 1 : 0, 'lost'); } return;
    }
    for (const i of [0, 1]) { const c = this.seats[i]; if (c && now() - c.heard > TIME.silent) { this._hold(); return; } }
    if (this.phase === 'count') { this.t -= dt; if (this.t <= 0) { this.phase = 'fight'; } return; }
    this.left = Math.max(0, this.left - dt); if (this.left <= 0) { this._timeUp(); }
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
    for (const c of this.seats) { if (c) { c.fight = null; c.heard = now(); } } for (const k of this.key) { results.set(k, last); setTimeout(() => results.delete(k), 60000).unref(); } pairUp(); tellQueue(); }
  _shut() { this.phase = 'over'; fights.delete(this); for (const k of this.key) { keys.delete(k); } }

  /* ---------------------------------------------------------------- what they say */

  take(c, m) {
    const { side } = c, first = side * 5, c0 = m.c;
    if (m.t === 'leave') { c.quit = true; c.bye(); return; }
    if (m.t === 'ready') { if (this.phase !== 'load' || this.ready[side]) { return; } this.time = Math.min(this.time, num(m.time, 30, 3600)); this.ready[side] = true; if (this.ready[0] && this.ready[1]) { this.left = this.time; this._go(TIME.count); } return; }
    if (this.phase === 'load') { return; }
    const other = this.seats[1 - side];
    if (m.t === 's') { const k = list(m.k, 5, (q) => { const [x, y, a, w, l, v, f] = list(q, 7, (z) => z); return [num(x, -FAR, FAR), num(y, -FAR, FAR), num(a, -10, 10), num(w, -10, 10), num(l, -2, 2), num(v, -2000, 2000), int(f, 0, 255)]; }); clock(c0); this._drives(side, first + int(m.d, 0, 4)); this._moved(first, k); other?.send({ t: 's', c: c0, k }, true); return; }
    if (m.t === 'f') { this._fired(other, first, clock(c0), int(m.s, 0, 1e9), int(m.n, 0, 4), int(m.r, 0, 3), list(m.p, 3, (v) => num(v, -FAR, FAR)), list(m.v, 3, (v) => num(v, -3000, 3000))); return; }
    if (m.t === 'h' || m.t === 'b') { const s = int(m.s, 0, 1e9), n = int(m.n, 0, 9), d = int(m.d, 0, 20000), i = int(m.i, 0, 1e9); this._hit(m.t, side, clock(c0), i, s, n, d, m.t === 'h' ? struck(m.q) : null); return; }
    if (m.t === 'r') { this._ram(side, clock(c0), int(m.n, 0, 9), int(m.d, 0, 20000), int(m.e, 0, 20000), num(m.v, 0, 400), list(m.w, 2, unit), list(m.j, 2, (v) => num(v, -2000, 2000))); return; }
    if (m.t === 'x') { this._burn(side, clock(c0), int(m.n, 0, 4), int(m.d, 0, 20000), m.by === null ? null : int(m.by, 0, 9)); return; }
    throw new Junk('unknown');
  }

  /** From a wreck into another of the side's tanks. One that has just been knocked out isn't to be had: its driver hears of that in a moment, and looks for the next. */
  _drives(side, n) { if (n === this.driven[side] || !this.tanks[this.driven[side]].out || this.tanks[n].out) { return; } this.driven[side] = n; this.tell({ t: 'd', driven: this.driven }); }

  /** Nobody gets anywhere faster than a tank can drive. */
  _moved(first, k) {
    const t = now();
    k.forEach((q, i) => { const tk = this.tanks[first + i]; if (tk.x !== null) { const far = Math.hypot(q[0] - tk.x, q[1] - tk.y), most = 700 * Math.min(5, t - tk.movedAt) + 160; if (far > most) { throw new Junk('leap'); } } tk.x = q[0]; tk.y = q[1]; tk.movedAt = t; });
  }

  _fired(other, first, c, s, n, r, p, v) {
    const tk = this.tanks[first + n], t = now(); if (r >= tk.rounds.length) { throw new Junk('round'); }
    if (this.phase === 'hold' || (this.phase === 'count' && this.t > 1) || (tk.out && t - tk.last > 0.8)) { return; }
    tk.rack = Math.min(this._most(tk.s), tk.rack + (t - tk.rackAt) * this._pace(tk.s)); tk.rackAt = t; if (tk.rack < 1) { return; } tk.rack--;
    if (tk.x !== null && Math.hypot(p[0] * 8 - tk.x, p[2] * 8 - tk.y) > 400) { return; }
    for (const q of [...tk.shots.keys()]) { if (t - tk.shots.get(q).at > 6) { tk.shots.delete(q); } } if (tk.shots.size > 40 || this._shot(first, s)) { return; }
    tk.shots.set(s, { at: t, by: first + n, damage: tk.rounds[r], hits: 0, more: false, felt: new Set() }); other?.send({ t: 'f', c, s, n: first + n, r, p, v });
  }
  _shot(first, s) { for (const t of this.tanks.slice(first, first + 5)) { const q = t.shots.get(s); if (q) { return q; } } return null; }

  /** Take `d` off tank `n`, `by`'s doing. What it really took, which is what both are told, or null if it was out already. */
  _harm(n, d, by) {
    const tk = this.tanks[n]; if (tk.out) { return null; }
    const real = d && tk.hp - d < 1 ? Math.ceil(tk.hp) : d; tk.hp = Math.max(0, tk.hp - d); tk.out = tk.hp < 1; if (tk.out) { tk.hp = 0; tk.last = now(); }
    if (by !== null && (by < 5) !== (n < 5)) { this.tanks[by].damage += real; if (tk.out) { this.tanks[by].kills++; } } return real;
  }

  _hit(kind, side, c, i, s, n, d, q) {
    const shot = this._shot(side * 5, s); if (!shot || (n < 5) === (side === 0) || this.phase === 'over' || now() - shot.at > 6) { return; }
    // straight through, and half as much again if its ammunition goes up: no gun does more
    if (d > Math.ceil(shot.damage * 1.1 * 1.5) + 2) { throw new Junk('damage'); }
    if (kind === 'h') { if (shot.hits > 1 || (shot.hits === 1 && !shot.more)) { return; } shot.hits++; shot.more = q.a === 'ricochet'; if (shot.more && d) { throw new Junk('damage'); } } else { if (shot.felt.has(n)) { return; } shot.felt.add(n); }
    d = this._harm(n, d, shot.by); if (d === null) { return; } const tk = this.tanks[n];
    this.tell({ t: kind, c, i, s, by: shot.by, n, d, hp: tk.hp, out: tk.out ? 1 : 0, ...(q ? { q } : {}) }); if (tk.out) { this._judge(); }
  }

  /** Only the tanks the players are in ram, and one crash is one, whoever says so first. */
  _ram(side, c, n, d, e, v, w, j) {
    const a = this.driven[side], t = now(), A = this.tanks[a], B = this.tanks[n]; if ((n < 5) === (side === 0) || this.phase !== 'fight' || A.out || B.out || A.x === null || B.x === null) { return; }
    if (Math.max(d, e) > 4000) { throw new Junk('damage'); } if (Math.hypot(A.x - B.x, A.y - B.y) > 240) { return; }
    const met = A.met ||= new Map(), pair = B.met ||= new Map(); if (t - (met.get(n) ?? -9) < 2.5) { return; } met.set(n, t); pair.set(a, t);
    d = this._harm(n, d, a); e = this._harm(a, e, n);
    this.tell({ t: 'r', c, a, n, d, e, v, w, j, hp: B.hp, out: B.out ? 1 : 0, hpa: A.hp, outa: A.out ? 1 : 0 }); if (A.out || B.out) { this._judge(); }
  }

  _burn(side, c, n, d, by) {
    const at = side * 5 + n, tk = this.tanks[at]; if (this.phase === 'over' || (by !== null && (by < 5) === (side === 0)) || (d = this._harm(at, d, by)) === null) { return; }
    this.tell({ t: 'x', c, n: at, d, by, hp: tk.hp, out: tk.out ? 1 : 0 }); if (tk.out) { this._judge(); }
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
  beat += dt; if (beat < 5) { return; } beat = 0;
  for (const c of [...conns]) { if (Date.now() - c.ws.seen > TIME.quiet * 1000) { c.ws.drop(); } else if (!c.fight && !queue.includes(c) && t - c.heard > 10) { c.bye(); } else { c.ws.ping(); } }
}, TIME.tick * 1000);

process.on('uncaughtException', (e) => { console.error('uncaught:', e.message); });
await read();
if (process.env.LISTEN_FDS) { server.listen({ fd: 3 }); } else { server.listen(process.env.PORT ? +process.env.PORT : process.env.SOCKET || 8790); }
console.log(`garrison live: page version ${book.v}`);
