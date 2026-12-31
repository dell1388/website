/*
 * FIVE AGAINST FIVE, WITH A PLAYER ON EACH SIDE
 * =============================================
 * You wait in the queue until somebody else does, and each of you leads four bots. The two browsers never talk to each other, only
 * to a small server (garrison-live/server.mjs has the messages and who decides what).
 *
 *   Live     the line to it: the queue, and coming back when the line was lost
 *   Remote   one of the other side's tanks. It is driven over there; here it goes where it is said to have been a tenth of a second
 *            or so ago, which leaves time for late news, so it moves as smoothly as any other
 *   Duel     the battle: battle.js with the other side's tanks Remote, and with health, kills and the end from the server
 *
 * Your own tank, your aim and your bots are worked out here, tick by tick, exactly as offline: nothing waits for the line. A shell
 * that hits on the screen of whoever fired it has hit. What it does to somebody's health the server says, to both at once.
 */
import { Vector3 } from './vendor/three.js';
import { Battle, TIME } from './battle.js';
import { Bot } from './bots.js';
import { MAPS } from './maps.js';
import { Model } from './tanks.js';
import { rounds, GLANCE, KINDS } from './shells.js';
import { BREAK } from './modules.js';
import { TONS } from './base/entities/ram.js';
import { PLAYER_TANKS } from './base/content/tanks.js';
import { M } from './block.js';
import { clamp, angleDelta } from './base/core/rng.js';

const $ = (id) => document.getElementById(id);
const VERSION = +new URL(import.meta.url).searchParams.get('v') || 0;
const ADDRESS = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/garrison-live/ws`;

/** Ticks between two words on where your five are; ms: how far behind the others are shown at least and at most, and how long they go on by themselves when nothing comes. */
const EVERY = 3, BEHIND = [70, 400], GUESS = 220;
/** s without a word from the server before the line counts as lost, and how long to try to get it back. */
const SILENT = 3.5, TRY = 28;

/** What goes with each tank, as bits. */
const BITS = { left: 1, right: 2, rack: 4, fire: 8, sees: 16, loaded: 32 };
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, r4 = (v) => Math.round(v * 1e4) / 1e4, xyz = (v, f = r3) => [f(v.x), f(v.y), f(v.z)];
const UP = new Vector3(0, 1, 0), minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* ------------------------------------------------------------------ the line */

export class Live {
  constructor(game) { this.g = game; this.state = 'off'; this.ws = null; this.since = 0; this.busy = 0; setInterval(() => this._paint(), 250); document.addEventListener('visibilitychange', () => { if (!document.hidden) { this._title(); } }); }

  get waiting() { return this.state === 'queue'; }
  toggle() { if (this.old) { location.reload(); return; } if (this.waiting) { this.quit(); this.g.say('Out of the queue', ''); } else { this.join(); } }

  /** Into the queue. You can drive round meanwhile. */
  join() { if (this.state !== 'off' || this.g.battle || this.old) { return; } const { small, fielded } = this.g, due = small ? [] : Object.keys(MAPS).filter((id) => !fielded.has(id));                     // a phone has room for one map: it waits to hear which
    if (due.length) { this.g.field5(due, () => this.join()); return; } this.state = 'queue'; this.since = performance.now(); this.tries = 0; this._dial({ t: 'hello', v: VERSION, tank: this.g.me.model }); this._paint(); }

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
    this.up = false; if (this.state === 'off') { return; }
    if (this.state === 'fight') { this.g.battle?.cut?.(); return; }
    // still in the queue: the server may have been restarted
    if (++this.tries > 20) { this.state = 'off'; this.g.say('No line to the queue', 'try again in a while'); this._paint(); return; }
    if (this.tries === 3) { this.g.say('No line to the queue', 'trying again'); }
    this.redial = setTimeout(() => { if (this.waiting) { this._dial({ t: 'hello', v: VERSION, tank: this.g.me.model }); } }, Math.min(8000, 700 * this.tries)); this._paint();
  }

  /** Back into the fight that is on. */
  again() { this._dial({ t: 'back', key: this.key }); }
  send(o) { if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(o)); return true; } return false; }

  _hear(m) {
    const { g } = this, b = g.battle;
    if (m.t === 'q') { this.busy = m.busy; this.tries = 0; this._paint(); return; }
    if (m.t === 'old') { this.old = true; this.quit(); g.say('Garrison has been updated', 'reload the page to play against others'); return; }
    if (m.t === 'full') { this.quit(); g.say('Too many players just now', 'try again in a while'); return; }
    if (m.t === 'pair') { this._found(m); return; }
    if (m.t === 'again' || m.t === 'late') { this.state = 'queue'; this.since = performance.now(); if (b?.net) { g.leave(); } if (m.t === 'late') { this.quit(); } if (!document.hidden) { g.play(); } g.say(m.t === 'again' ? 'They never came' : 'Too late', m.t === 'again' ? 'you are first in the queue' : 'the other player is back in the queue'); this._paint(); return; }
    if (b?.net) { b.hear(m); g.unseen(); }
  }

  /** Somebody to fight. The other side waits until the map is up here too. */
  _found(m) {
    const { g } = this, map = MAPS[m.map] ? m.map : 'steppe'; if (g.state === 'left') { this.quit(); return; }
    this.state = 'fight'; this.key = m.key;
    if (!g.fielded.has(map)) { g.field5([map], () => { if (this.state !== 'fight' || this.key !== m.key) { return; } if (this.ws) { this._found(m); } else { this.state = 'off'; this.join(); } }); return; }
    if (g.tree.open) { g.tree.toggle(false); } if (g.beasts.open) { g.beasts.toggle(false); } g.unfold(false);
    const own = m.deck[m.side][0], lent = own !== g.me.model; this._lend(own);
    g.enter(new Duel(g, this, m)); this.send({ t: 'ready', time: TIME.fight }); g.audio.fanfare();
    g.say('Player found', lent ? `${MAPS[map].name} · both in tanks of one tier: the ${g.me.spec.name} is lent to you` : `${MAPS[map].name} · each of you leads four · last side standing`); if (document.hidden) { this._title(true); g.pause(); } this._paint();
  }

  /** A tank for this fight only; none: back into your own. */
  _lend(id) {
    const { me, scene, garage } = this.g; if (id === undefined) { id = this.own; this.own = null; if (!id || id === me.model) { return; } me.model3.root.visible = false; me.become(id, PLAYER_TANKS[id], garage.model(id)); me.model3.root.visible = true; this.g._named(); return; }
    this.own = me.model; if (id === me.model) { return; } const all = this.g.lent ||= {}, m = all[id] ||= new Model(id); if (!m.root.parent) { scene.add(m.root); }
    m.renew(); me.model3.root.visible = false; me.become(id, PLAYER_TANKS[id], m); m.root.visible = true; this.g._named();
  }

  _title(on) { this.name ||= document.title; document.title = on ? 'Player found · Garrison' : this.name; }

  /** The line under the clock, and the button on the card. */
  _paint() {
    if (!this.g.built) { return; } const el = $('queue'), go = $('duelGo'), b = this.g.battle, held = b?.net && b.wait, text = this.waiting ? `LOOKING FOR A PLAYER · ${minutes((performance.now() - this.since) / 1000)}` : held || '', small = this.waiting ? (!this.up ? 'no line to the queue just now' : this.busy ? `${this.busy} are in a battle now` : 'drive round meanwhile · Esc to leave the queue') : '';
    el.classList.toggle('on', !!text); if (el.children[0].textContent !== text) { el.children[0].textContent = text; } if (el.children[1].textContent !== small) { el.children[1].textContent = small; }
    const say = this.old ? 'RELOAD FOR 5v5' : this.waiting ? 'LEAVE THE QUEUE' : '5v5 AGAINST A PLAYER'; if (go.textContent !== say) { go.textContent = say; } go.hidden = !!b;
  }
}

/* ------------------------------------------------------------------ the other side's tanks */

export class Remote extends Bot {
  constructor(ground, def) {
    super(ground, def); this.remote = true; const inside = this.inside;
    // over there it is mended and burns: here it only shows
    inside.step = () => { if (inside.flame) { inside.flame.left = inside.fire ? Math.max(inside.flame.left, 0.5) : 0; if (!inside.fire) { inside.flame = null; } } return 0; };
  }

  /** `at`: [x, y, angle, yaw, lift, speed, bits] as they were at the time shown. */
  follow(at, dt) {
    const [x, y, angle, yaw, lift, speed, bits] = at, on = (q) => (bits & q ? 1 : 0), i = this.inside;
    this.vx = dt > 0 ? (x - this.x) / dt : 0; this.vy = dt > 0 ? (y - this.y) / dt : 0; if (Math.hypot(this.vx, this.vy) > 500) { this.vx = this.vy = 0; }
    this.turnedBy = angleDelta(this.angle, angle); this.x = x; this.y = y; this.angle = angle; if (this.dead) { this.speed = 0; return; }
    this.yaw = yaw; this.lift = lift; this.speed = speed; this.turret = angle + yaw; this.throttle = Math.min(1, Math.abs(speed) / this.maxSpeed);
    // what you have just broken shows at once: the word on it from over there takes a moment
    if (!(this.freshT > 0)) { i.track[0] = on(BITS.left); i.track[1] = on(BITS.right); i.rack = on(BITS.rack); i.fire = on(BITS.fire); } else { this.freshT -= dt; }
    this.seen = !!on(BITS.sees); this.reload = on(BITS.loaded) ? 0 : 9; this.skids = i.lame ? Math.abs(speed) : 0;
  }

  live(dt) { const at = this.net.where(this.no); if (at) { this.follow(at, dt); } this.lie(dt); this.train(dt); return null; }
  going() { return [this.vx, this.vy]; }
  // nothing here moves it: that is done over there
  shoved() {} nudge() {} rouse() {} hear() {} setState() {}
}

/* ------------------------------------------------------------------ the battle */

export class Duel extends Battle {
  constructor(game, live, { side, deck, map }) {
    super(game, { map, us: deck[side].slice(1), them: deck[1 - side], spots: [2, 0, 1, 3, 4], flip: side === 1, Foe: Remote });
    this.net = true; this.live = live; this.side = side; this.key = 'garrison3d.duels'; this.t = Infinity; this.first = side * 5; this.other = 5 - this.first; this.wait = 'WAITING FOR THE OTHER PLAYER'; this.ticks = 0;
    this.clock = 0; this.past = []; this.play = null; this.least = []; this.news = []; this.due = new Map(); this.ghosts = new Map(); this.n = 0; this.quiet = 0; this.wrecks = [];
    this.us.forEach((t, i) => { t.no = this.first + i; }); this.them.forEach((t, i) => { t.no = this.other + i; t.net = this; t.quarry = game.me; });
    this._rides(this.them[0]);
  }

  /** The tank the other player is in. */
  _rides(t) {
    if (!t || !t.remote || t === this.rival) { return; } const was = this.rival; if (was) { was.tag.name.textContent = was.spec.name; was.tag.el.classList.remove('rival'); }
    this.rival = t; t.rival = true; t.tag.name.textContent = `${t.spec.name} · player`; t.tag.el.classList.add('rival'); this._pips();
  }

  /** Another of your tanks is yours to drive: their crews are after you in it now, and the server hears of it at once. */
  take(bot) { super.take(bot); for (const t of this.them) { t.quarry = this.g.me; } this._report(); }

  tank(no) { return no === null || no === undefined ? null : this.all.find((t) => t.no === no); }
  get held() { return this.phase === 'ready' || this.phase === 'hold'; }
  get over() { return this.phase === 'over' || this.phase === 'done'; }

  /* ---------------------------------------------------------------- what the server says */

  hear(m) {
    this.quiet = 0;
    if (m.t === 's') { this._saw(m); return; }
    if (m.t === 'p') { if (this.phase === 'fight' && Math.abs(this.left - m.left) > 0.4) { this.left = m.left; } return; }
    // in the order they came: what they did when it is shown, what you did at once
    if ('fhbrx'.includes(m.t)) { const by = m.t === 'x' ? m.n : m.t === 'r' ? m.a : m.t === 'f' ? m.n : m.by; this.news.push({ m, theirs: by >= this.other && by < this.other + 5, at: performance.now() }); return; }
    // who is in which tank. Yours you know best: the server hears of it with every word on where your five are
    if (m.driven) { this._rides(this.tank(m.driven[1 - this.side])); }
    if (m.t === 'd') { return; }
    if (m.t === 'go') { this._news(true); this._sync(m.all); this.left = m.left; this.phase = 'ready'; this.t = m.in; this.wait = null; this.lostAt = null; return; }
    if (m.t === 'hold') { this._news(true); this._sync(m.all); this._hold(); this.waitS = m.left; return; }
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
    if (this.phase === 'hold') { this.waitS = Math.max(0, (this.waitS ?? 20) - dt); this.wait = `THE OTHER PLAYER'S LINE IS LOST · ${Math.ceil(this.waitS)}`; }
    this.quiet += dt; if (this.quiet > SILENT && this.live.ws) { this.quiet = 0; const ws = this.live.ws; this.live.ws = null; ws.close(); this.cut(); }
  }

  /** Health, wrecks and scores as the server has them. */
  _sync(all) {
    all.forEach(([hp, out, damage, kills], no) => { const t = this.tank(no); if (out && !t.dead) { this._judged(() => this.g._harm(t, t.hp, UP.clone(), null)); } else if (!out) { t.hp = hp; } t.stat.damage = damage; t.stat.kills = kills; });
  }

  _ended({ won, why }) {
    if (this.over) { return; } this.wait = null; const a = won === -1 ? 0 : won === this.side ? 1 : -1;
    const us = this.up(this.us), them = this.up(this.them), text = { out: a > 0 ? 'all five knocked out' : 'your whole team is out', none: 'nobody is left on either side', time: `time is up: ${us} tanks to ${them}`, health: `time is up: as many tanks, but ${a > 0 ? 'more' : 'they have more'} health left`, even: 'time is up: nothing between you', left: 'the other player left', lost: a > 0 ? 'the other player lost the line' : a ? 'your line was lost' : 'both lines were lost', cut: 'your line was lost', over: 'your line was lost for too long' }[why] || '';
    this._close(why === 'over' || why === 'cut' ? -1 : a, text); this.live.quit(); if (document.hidden) { this.live._title(); }
  }

  /** No verdict of our own. */
  _decide() {}
  tell(by, tk, n) { if (n > 0) { this.quietT = 0; } }

  /* ---------------------------------------------------------------- a tick */

  step(dt) {
    const { g } = this; this.clock += dt * 1000; if (!this.over) { this._line(dt); }
    this._run(dt); this._news();
    for (const t of this.them) { if (t.dead) { const at = this.where(t.no); if (at) { t.follow(at, dt); } } }
    for (const w of [...this.wrecks]) { w.t -= dt; if (w.t <= 0) { this.wrecks.splice(this.wrecks.indexOf(w), 1); this.ground.wreck(w.tk); } }
    if (this.phase === 'ready' && this.t < Infinity) {
      const was = Math.ceil(this.t); this.t -= dt; if (this.t <= 0) { this.phase = 'fight'; g.say('Go', this.begun ? 'both of you are back' : 'knock out all five'); this.begun = true; g.audio.fanfare(); } else if (Math.ceil(this.t) !== was) { g.audio.tick(0); }
    } else if (this.phase === 'fight') { this.left = Math.max(0, this.left - dt); this._hush(dt); if (this.left <= 60 && !this.told.minute) { this.told.minute = true; g.say('One minute left', 'the side with more tanks wins'); } } else if (this.phase === 'over') { this.t -= dt; if (this.t <= 0) { this.phase = 'done'; this._result(); return; } }
    if (g.me.dead) { this._watch(dt); }
    this._prompt();
    if (++this.ticks % EVERY === 0 && !this.over) { this._report(); }
  }

  /** Time that was never worked out, because this machine couldn't keep up: the clock goes on all the same. */
  skip(s) { this.clock += s * 1000; }

  /** Where your five are. */
  _report() {
    const still = this.held;
    this.live.send({ t: 's', c: Math.round(this.clock), d: this.g.me.no - this.first, k: this.us.map((t) => { const i = t.inside, seen = t !== this.g.me && t.seen && t.quarry === this.rival; return [r2(t.x), r2(t.y), r4(t.angle), r4(t.yaw), r4(t.lift), t.dead || (still && t !== this.g.me) ? 0 : r2(t.speed), (i.track[0] > 0 ? BITS.left : 0) | (i.track[1] > 0 ? BITS.right : 0) | (i.rack > 0 ? BITS.rack : 0) | (i.fire > 0 ? BITS.fire : 0) | (seen ? BITS.sees : 0) | (t.reload <= 0.8 ? BITS.loaded : 0)]; }) });
  }

  /* ---------------------------------------------------------------- where the others are */

  /** Word of where they were at `c` on their clock. How late the quickest came says how the clocks lie, and how much later others come how far behind to stay. */
  _saw({ c, k }) {
    const at = performance.now(), last = this.past[this.past.length - 1]; if (last && c <= last.c) { return; }
    if (last && c - last.c > 1500) { this.past = []; }
    this.past.push({ c, k }); if (this.past.length > 60) { this.past.shift(); } this.least.push({ at, late: at - c }); while (this.least.length > 1 && at - this.least[0].at > 2500) { this.least.shift(); }
    const l = this.least.map((q) => q.late).sort((a, b) => a - b), min = l[0], most = l[Math.min(l.length - 1, Math.floor(l.length * 0.96))], b = clamp((most - min) * 1.25 + 60, ...BEHIND);
    // more at once, less bit by bit
    this.offset = min; this.behind = this.behind === undefined || b > this.behind ? b : this.behind + (b - this.behind) * 0.02;
  }

  /** The moment on their clock that is shown now. It runs at the pace of ours, a little quicker or slower to get where it should be. */
  _run(dt) {
    if (!this.past.length) { return; } const want = performance.now() - this.offset - this.behind;
    if (this.play === null || Math.abs(want - this.play) > 700) { this.play = want; } else { this.play += dt * 1000 * (1 + clamp((want - this.play) * 0.004, -0.12, 0.12)); }
    this.shown = null;
  }

  /** Tank `no` at that moment. */
  where(no) {
    if (!this.past.length || this.play === null) { return null; } this.shown ||= this._at(this.play); return this.shown[no - this.other];
  }

  _at(t) {
    const p = this.past, last = p[p.length - 1]; let i = p.length - 1; while (i > 0 && p[i].c > t) { i--; }
    const a = p[i], b = p[i + 1]; let out, late = false;
    if (!b || t <= a.c) {
      // nothing newer: a little further the same way, easing off
      const q = p[i - 1], on = b || !q ? 0 : clamp(t - a.c, 0, GUESS), k = q && on ? (on * (1 - on / (2 * GUESS))) / (a.c - q.c) : 0; late = on > 25;
      out = a.k.map((v, n) => (k ? [v[0] + (v[0] - q.k[n][0]) * k, v[1] + (v[1] - q.k[n][1]) * k, v[2] + angleDelta(q.k[n][2], v[2]) * k, v[3], ...v.slice(4)] : [...v]));
    } else {
      const h = b.c - a.c, u = (t - a.c) / h, z = p[i - 1], y = p[i + 2], u2 = u * u, u3 = u2 * u;
      out = a.k.map((v, n) => {
        const w = b.k[n], curve = (j) => { const d = w[j] - v[j], m0 = z && a.c - z.c < 200 ? ((w[j] - z.k[n][j]) / (b.c - z.c)) * h : d, m1 = y && y.c - b.c < 200 ? ((y.k[n][j] - v[j]) / (y.c - a.c)) * h : d; return (2 * u3 - 3 * u2 + 1) * v[j] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * w[j] + (u3 - u2) * m1; }, turn = (j) => v[j] + angleDelta(v[j], w[j]) * u;
        return [curve(0), curve(1), turn(2), turn(3), v[4] + (w[4] - v[4]) * u, v[5] + (w[5] - v[5]) * u, u < 0.5 ? v[6] : w[6]];
      });
    }
    // the guess was off: from where it is shown to where it should be bit by bit, not at once
    if (this.guessed && !late) { this.off = out.map((v, n) => { const g = this.guessed[n], dx = g[0] - v[0], dy = g[1] - v[1]; return Math.hypot(dx, dy) > 8 * M ? [0, 0, 0] : [dx, dy, angleDelta(v[2], g[2])]; }); }
    if (this.off) { let most = 0; out.forEach((v, n) => { const o = this.off[n]; for (const j of [0, 1, 2]) { v[j] += o[j]; most = Math.max(most, Math.abs(o[j])); o[j] *= 0.86; } }); if (most < 0.01) { this.off = null; } }
    this.guessed = late ? out : null; return out;
  }

  /* ---------------------------------------------------------------- shells, seen from here */

  /** One of yours fired. */
  fired(b) { b.sid = ++this.n; this.live.send({ t: 'f', c: Math.round(this.clock), s: b.sid, n: b.by.no - this.first, r: Math.max(0, rounds(b.by.spec).findIndex((q) => q.round === b.round && q.ammo === b.ammo)), p: xyz(b.p), v: xyz(b.v) }); }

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
  /** Fire took `n` off one of yours. */
  burns(tk, n) { if (this.judging) { return false; } if (tk.no >= this.first && tk.no < this.first + 5) { this.live.send({ t: 'x', c: Math.round(this.clock), n: tk.no - this.first, d: n, by: tk.inside.by ? tk.inside.by.no : null }); } return true; }
  /** You drowned. */
  sank() { const { me } = this.g; if (this.sunk === me) { return; } this.sunk = me; this.live.send({ t: 'x', c: Math.round(this.clock), n: me.no - this.first, d: Math.ceil(me.hp), by: null }); }

  _judged(f) { this.judging = true; try { f(); } finally { this.judging = false; } }

  /** What has happened, one by one. `all`: don't wait for the moment it is shown. */
  _news(all = false) {
    while (this.news.length) {
      const { m, theirs, at } = this.news[0]; if (!all && theirs && !(this.play >= m.c) && performance.now() - at < 500) { return; }
      this.news.shift(); this._judged(() => this[`_${{ f: 'shot', h: 'hit', b: 'blast', r: 'crash', x: 'fire' }[m.t]}`](m));
    }
  }

  /** One of theirs fired: the shell to look at. What it hits is up to them. */
  _shot({ s, n, r, p, v }) {
    const { g } = this, by = this.tank(n), q = rounds(by.spec)[r] || rounds(by.spec)[0]; if (by.dead) { return; } by.load3(q); by.kickT = 1; const big = by.spec.gun / 105; by.kick(Math.cos(by.yaw) * 0.62 * Math.min(1, big), -Math.sin(by.yaw) * 0.75 * Math.min(1, big));
    const at = new Vector3(...p), way = new Vector3(...v), tip = by.model3.point('gun', [by.model3.d.muzzle, 0, 0]), b = { p: at, v: way, team: 'enemy', by, spec: by.spec, gun: by.spec.gun, ammo: q.ammo, skip: q.skip, round: q.round, pen: q.pen, damage: q.damage, life: 2.6, going: by.speed, mag: 0, from: at.clone(), tip, inside: tip.distanceTo(at), ghost: true };
    g.shells.push(b); this.ghosts.set(s, b); if (this.ghosts.size > 40) { this.ghosts.delete(this.ghosts.keys().next().value); }
    g.fx.muzzle(tip, way.clone().normalize(), b.gun); g.audio.enemyFire(by.spec, g._px(at)); g.shake += clamp(0.8 - g._px(at) / 1200, 0, 0.5);
  }

  /** The server has it: a shell hit. */
  _hit({ i, s, by, n, d, hp, q }) {
    const { g } = this, tk = this.tank(n), from = this.tank(by); if (tk.dead) { return; }
    if (tk.remote) { const w = this.due.get(i); this.due.delete(i); g.cause = w ? w.cause : null; this._put(w, tk, d, from, hp); this._harm(tk, d, w ? w.d : UP.clone(), from, hp); if (from !== g.me) { g.cause = null; } return; }
    const m = tk.model3, part = q.k === 'hull' ? m.body : m.turret, b = this.ghosts.get(s) || { ...rounds(from.spec)[0], v: new Vector3(...q.d), by: from, spec: from.spec, team: 'enemy', from: from.model3.point('gun', [0, 0, 0]), ghost: true };
    const p = m.point(q.k === 'hull' ? 'body' : 'turret', q.p), way = new Vector3(...q.d).normalize(), nrm = new Vector3(...q.n).transformDirection(part.matrixWorld), thin = q.th.map(([name, mm]) => ({ name, mm })), broke = q.br.map((w) => (w === 'L' || w === 'R' ? 'track' : w));
    const plate = { skin: q.k, n: nrm, t: 0, name: q.m, face: q.f, mm: q.mm, off: q.sl, thin, deep: 0, back: null }, r = { ...plate, slant: q.sl, spaced: q.sp, worth: q.w, roll: q.ro || undefined, result: q.a, damage: d, over: !!q.o }; b.glanced = q.g ? b.glanced || {} : undefined;
    const x = tk.inside, F = BREAK; for (const w of q.br) { if (w === 'L') { x.track[0] = F.track.time; } else if (w === 'R') { x.track[1] = F.track.time; } else if (w === 'rack') { x.rack = F.rack.time; } else { x.fire = F.fire.time; x.tickT = F.fire.tick; x.lost = 0; x.by = from; x.shell = b; } }
    this._score(tk, d, from, hp);
    g._strike(tk, { plate, p, d: way, tank: tk }, b, { r, crit: { broke, more: 0 } });
    // off it goes, for the eye only
    if (q.a === 'ricochet' && !q.g && b.p) { b.p.copy(p).addScaledVector(nrm, 0.05); b.v.copy(way.multiplyScalar(b.v.length() * GLANCE.pace)); b.v.addScaledVector(nrm, -2 * b.v.dot(nrm)); b.glanced = tk; b.was = b.at = null; b.tip = b.p.clone(); b.trail = null; if (!g.shells.includes(b)) { g.shells.push(b); } } else { this._gone(b); }
  }
  _gone(b) { if (this.g.shells.includes(b)) { this.g.trails.end(b); this.g.shells = this.g.shells.filter((q) => q !== b); } }

  /** Off its health, as the server has it. */
  _harm(tk, n, d, by, hp) { if (tk.dead) { return; } this._score(tk, n, by, hp); this.g._harm(tk, n, d, by); }
  /** You were told of your hit when you saw it; the server knows better what it took, and whether that was the end. */
  _put(w, tk, n, by, hp) {
    const { g } = this, row = w && w.row, dead = hp < 1; if (!row || by !== g.me || (row.damage === n && !!row.dead === dead)) { return; }
    row.damage = n; row.dead = dead; g._list('dealt'); if (n) { g._note('note', `${n}${row.blast ? ' · BLAST' : ''}`, dead ? 'dealt kill' : 'dealt'); }
  }
  _score(tk, n, by, hp) { if (by && this.hostile(by, tk)) { by.stat.damage += n; if (hp < 1) { by.stat.kills++; } } tk.hp = hp >= 1 ? hp + n : Math.max(n, 1); }

  _blast({ i, s, by, n, d, hp }) {
    const { g } = this, tk = this.tank(n), from = this.tank(by), b = this.ghosts.get(s); if (tk.dead) { return; }
    if (tk.remote) { const w = this.due.get(i); this.due.delete(i); g.cause = w ? w.cause : null; this._put(w, tk, d, from, hp); this._harm(tk, d, UP.clone(), from, hp); if (from !== g.me) { g.cause = null; } return; }
    if (tk === g.me) { g._log('taken', from, from.spec.name, { blast: true, damage: d, dead: hp < 1, thin: [], ...(b ? { gun: `${b.spec.gun} mm ${KINDS[b.ammo].name} ${b.round}`, far: Math.hypot(tk.x / M - b.from.x, tk.y / M - b.from.z) } : {}) }); g._note('ouch', `${d} · BLAST`, 'taken'); } else { tk.rouse(from); }
    this._harm(tk, d, UP.clone(), from, hp);
  }

  _crash({ a, n, d, e, v, w, j, hp, hpa }) {
    const { g } = this, { me } = g, A = this.tank(a), B = this.tank(n); if (A.dead || B.dead) { return; } const tons = [TONS[A.model] || 45, TONS[B.model] || 45], way = new Vector3(w[0], 0, w[1]), row = (damage, dead, t) => ({ ram: true, damage, dead, speed: v, tons: t, thin: [] });
    const it = A === me ? B : B === me ? A : null; if (it) { const [mine, its, m0, m1, dm, di] = A === me ? [e, d, tons[0], tons[1], hpa < 1, hp < 1] : [d, e, tons[1], tons[0], hp < 1, hpa < 1]; g._log('dealt', it, it.spec.name, row(its, di, [m0, m1])); g._log('taken', it, it.spec.name, row(mine, dm, [m1, m0])); g._note('note', `${its} · RAMMED`, di ? 'dealt kill' : 'dealt'); g._note('ouch', `${mine}`, 'taken'); }
    A.hitFlash3 = B.hitFlash3 = 1; if (!B.remote) { B.shoved(...j); if (B !== me) { B.rouse(A); } } else if (!A.remote) { A.rouse?.(B); }
    this._harm(B, d, way, A, hp); this._harm(A, e, way.clone().negate(), B, hpa);
  }

  _fire({ n, d, by, hp }) {
    const { g } = this, tk = this.tank(n), from = this.tank(by), x = tk.inside; if (tk.dead) { return; } this._score(tk, d, from, hp);
    if (from && x.shell && x.by === from) { g._burnt(tk, d); } else { g._harm(tk, d, UP.clone(), from); }
  }

  /** One is out. Theirs may still roll a step to where it came to a stop over there. */
  lost(tk) { if (tk.remote) { this.wrecks.push({ tk, t: 0.6 }); } else { this.ground.wreck(tk); } this._pips(); }

  /* ---------------------------------------------------------------- what is said */

  paint() { if (this.t === Infinity || this.phase === 'hold') { const el = $('clock'); if (el.textContent !== '…') { el.textContent = '…'; } return; } super.paint(); }

  end() { if (this.live.state === 'fight') { this.live.quit(); } this._own(); this.live._lend(); super.end(); this.live._paint(); }
}
