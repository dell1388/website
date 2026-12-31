// node garrison-live/test_server.mjs : the queue and the referee, without a browser. Needs Node 22 (its own WebSocket).
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const here = import.meta.dirname, port = 20000 + Math.floor(Math.random() * 20000), O = 'http://localhost', V = +fs.readFileSync(path.join(here, '../garrison/index.html'), 'utf8').match(/main\.js\?v=(\d+)/)[1];
const srv = spawn(process.execPath, [path.join(here, 'server.mjs')], { env: { ...process.env, PORT: port, ORIGINS: O }, stdio: ['ignore', 'pipe', 'pipe'] }), log = []; srv.stderr.on('data', (d) => log.push(`${d}`)); process.on('exit', () => srv.kill());
await new Promise((r) => srv.stdout.once('data', r));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A player with no game: what it hears, and a way to wait for it. */
class P {
  constructor(from = '9.9.9.9', origin = O) { this.from = from; this.got = []; this.open = new Promise((ok) => { const w = this.w = new WebSocket(`ws://localhost:${port}/garrison-live/ws`, { headers: { origin, 'x-live-from': from } }); w.onopen = () => ok(true); w.onerror = () => ok(false); w.onclose = (e) => { this.closed = e.code; ok(false); }; w.onmessage = (e) => { const m = JSON.parse(e.data); this.got.push(m); }; }); }
  say(o) { this.w.send(typeof o === 'string' ? o : JSON.stringify(o)); return this; }
  async hear(t, ms = 8000) { for (let i = 0; i < ms / 10; i++) { const m = this.got.find((q) => q.t === t); if (m) { this.got.splice(this.got.indexOf(m), 1); return m; } await wait(10); } throw new Error(`no ${t}; heard ${this.got.map((m) => m.t)}; closed ${this.closed}`); }
  async gone(ms = 3000) { for (let i = 0; i < ms / 10 && !this.closed; i++) { await wait(10); } return this.closed; }
  async queue(tank = 't3457', v = V, same = 0) { await this.open; return this.say({ t: 'hello', v, tank, same }); }
  /** The last there was of it, after a moment. */
  async now(t, ms = 150) { await wait(ms); return this.got.filter((m) => m.t === t).pop(); }
  /** In the fight: say where the tanks are that are ours to work out, 20 times a second, and mind who works out what. */
  drive() {
    this.w.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.who) { this.who = m.who; this.host = m.host; } if (m.t === 'sync') { this.say({ t: 'here' }); } });
    this.c ||= 0; this.beat = setInterval(() => { if (this.w.readyState === 1 && this.host) { this.say({ t: 's', c: this.c += 50, k: this.host.flatMap((h, n) => (h === this.i ? [[n, ...(this.at?.[n] || AT[n]), 0, 0, 0, 0, 0, -1]] : [])) }); } }, 50); return this;
  }
  /** Back with a new line. */
  async back() { const p = new P(this.from); await p.open; Object.assign(p, { i: this.i, key: this.key, c: this.c }); p.drive(); p.say({ t: 'back', key: this.key }); return p; }
}
const AT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n < 5 ? 1000 : 1150, 1000 + (n % 5) * 60]);
/** So many in a fight, by the number of their tank. */
async function battle(tanks, time = 300) {
  const l = tanks.map(() => new P(`10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`)); for (let i = 0; i < l.length; i++) { await l[i].queue(tanks[i]); await l[i].hear('q'); } if (l.length < 10) { l.forEach((p) => p.say({ t: 'now' })); }
  for (const p of l) { const m = await p.hear('pair'); Object.assign(p, { i: m.you, key: m.key, deck: m.deck, who: m.who, host: m.host, no: m.who[m.you] }); p.drive(); p.say({ t: 'ready', time }); }
  assert.equal((await l[0].hear('go')).in, 5); for (const p of l.slice(1)) { await p.hear('go'); } l.sort((a, b) => a.no - b.no); return l;
}
/** Two: [west, east] */
const fight = (a = 't3457', b = 't3457', time) => battle([a, b], time);
/** What finished somebody. */
const q0 = (got) => got.filter((m) => m.t === 'x' && m.out);
const over = (...l) => l.forEach((p) => { clearInterval(p.beat); p.w.close(); });
const Q = { k: 'hull', p: [0, 1, 0], n: [1, 0, 0], d: [-1, 0, 0], a: 'through', m: 'Upper front', f: 'front', mm: 50, sl: 0.5, sp: 0, w: 60, ro: 150, th: [], g: 0, o: 0, br: [] };
const fired = (s, n = 0, r = 0, x = 125) => ({ t: 'f', c: 1, s, n, r, p: [x, 1.5, 125], v: [900, 0, 0] }), hit = (s, n, d, q = {}) => ({ t: 'h', c: 1, i: s, s, n, d, q: { ...Q, ...q } });
const run = async (name, f) => { try { await f(); console.log('ok  ', name); } catch (e) { console.log('FAIL', name, e.message); process.exitCode = 1; } };

await Promise.all([
  run('strangers are turned away', async () => {
    assert.equal(await new P('1.1.1.1', 'https://evil.example').open, false);
    const code = (path, h) => new Promise((r) => { const q = http.get({ port, path, headers: h }, (a) => { r(a.statusCode); a.resume(); }); q.on('error', () => r(0)); }); assert.equal(await code('/', {}), 426);
    assert.equal(await code('/', { origin: O, connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'short' }), 400);
  }),
  run('at most twelve from one address', async () => { const l = Array.from({ length: 13 }, () => new P('2.2.2.2')); await Promise.all(l.map((p) => p.open)); await wait(200); assert.equal(l.filter((p) => p.got.some((m) => m.t === 'full')).length, 1); l.forEach((p) => p.w.close()); }),
  run('an old page is told so', async () => { const p = await new P('3.3.3.3').queue('is7', V - 1); await p.hear('old'); assert.ok(await p.gone(20000)); }),
  run('junk ends the connection', async () => {
    for (const m of ['', 'x', '[]', 'null', '{"t":5}', '{"t":"hello"}', `{"t":"hello","v":${V},"tank":"__proto__"}`, `{"t":"hello","v":${V},"tank":"tiger1"}`, `{"t":"hello","v":${V},"tank":{"a":1}}`, 'a'.repeat(5000)]) { const p = new P('4.4.4.4'); await p.open; p.say(m); assert.ok(await p.gone(), m.slice(0, 40)); }
    // broken frames
    for (const raw of [[0x81, 0x05, 1, 2, 3, 4, 5], [0xf1, 0x80, 0, 0, 0, 0], [0x82, 0x81, 0, 0, 0, 0, 1], [0x81, 0xff, 0, 0, 0, 0, 1, 0, 0, 0], [0x80, 0x81, 0, 0, 0, 0, 1], [0x09, 0x80, 0, 0, 0, 0]]) {
      const end = await new Promise((r) => { const s = net.connect(port, '127.0.0.1', () => s.write(`GET / HTTP/1.1\r\nHost: x\r\nOrigin: ${O}\r\nX-Live-From: 5.5.5.5\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`)); let n = 0; s.on('data', () => { if (!n++) { s.write(Buffer.from(raw)); } }); s.on('close', () => r(true)); s.on('error', () => r(true)); setTimeout(() => { r(false); s.destroy(); }, 4000); }); assert.ok(end, `${raw}`);
    }
  }),
  run('a message in pieces, byte by byte, still arrives', async () => {
    const got = await new Promise((r) => { const s = net.connect(port, '127.0.0.1', () => s.write(`GET / HTTP/1.1\r\nHost: x\r\nOrigin: ${O}\r\nX-Live-From: 6.6.6.6\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`)); let all = '', sent = false;
      s.on('data', async (d) => { all += d.toString('latin1'); if (sent) { r(all); s.destroy(); return; } sent = true; const m = Buffer.from(JSON.stringify({ t: 'hello', v: V - 1, tank: 'is7' })), a = m.subarray(0, 10), b = m.subarray(10), f = (op, x) => Buffer.concat([Buffer.from([op, 0x80 | x.length, 1, 2, 3, 4]), Buffer.from(x.map((v, i) => v ^ [1, 2, 3, 4][i & 3]))]); s.setNoDelay(true); for (const v of Buffer.concat([f(0x01, a), f(0x89, Buffer.from('hi')), f(0x80, b)])) { s.write(Buffer.from([v])); await wait(2); } }); setTimeout(() => r(all), 3000); });
    assert.ok(got.includes('hi') || got.includes('old'), got);
  }),
]);

// one queue for all: these go one after another
const bye = async (...l) => { l.forEach((p) => { clearInterval(p.beat); p.w.close(); }); await wait(120); };
await run('two are enough for a countdown, a third gets in too, and it starts by itself', async () => {
  const [a, b, c] = [1, 2, 3].map((i) => new P(`7.7.7.${i}`)); await a.queue('is7'); assert.deepEqual([(await a.now('q')).n, (await a.now('q', 0)).left], [1, null]); await b.queue('is7'); const q = await a.now('q'); assert.equal(q.n, 2); assert.ok(q.left > 9 && q.left <= 10);
  await wait(3000); await c.queue('is7'); const r = await c.now('q'); assert.equal(r.n, 3); assert.ok(r.left < 7.2 && r.left > 6, `${r.left}`); const t = Date.now(); const l = [await a.hear('pair', 9000), await b.hear('pair'), await c.hear('pair')]; assert.ok(Date.now() - t > 5000);
  assert.equal(new Set(l.map((m) => m.you)).size, 3); assert.deepEqual(l[0].who, l[2].who); assert.equal(new Set(l.map((m) => m.map)).size, 1); assert.match(l[0].map, /^(steppe|valley|vineyard)$/); const west = l[0].who.filter((n) => n < 5).length; assert.ok(west === 1 || west === 2); assert.ok(!JSON.stringify(l).includes('7.7.7')); await bye(a, b, c);
});
await run('it starts at once when all have pressed, a late one too', async () => {
  const [a, b, c] = [1, 2, 3].map((i) => new P(`7.7.8.${i}`)); await a.queue(); await b.queue(); await a.hear('q'); a.say({ t: 'now' }); const q = await b.now('q'); assert.deepEqual([q.now, q.you, q.n], [1, 0, 2]); await c.queue(); await wait(100); b.say({ t: 'now' }); await wait(200); assert.ok(!a.got.some((m) => m.t === 'pair')); c.say({ t: 'now' }); await a.hear('pair', 500); await b.hear('pair', 500); await c.hear('pair', 500); await bye(a, b, c);
});
await run('alone again, the countdown stops, and "start now" is forgotten', async () => {
  const [a, b, c] = [1, 2, 3].map((i) => new P(`7.7.9.${i}`)); await a.queue(); await b.queue(); await wait(100); a.say({ t: 'now' }); await wait(100); await bye(b); const q = await a.now('q'); assert.deepEqual([q.n, q.left, q.you], [1, null, 0]); await c.queue(); const r = await a.now('q'); assert.ok(r.left > 9); assert.equal(r.now, 0); await bye(a, c);
});
await run('ten start at once, an eleventh waits', async () => { const l = Array.from({ length: 11 }, (_, i) => new P(`7.8.${i}.1`)); for (const p of l) { await p.queue('is3'); await wait(15); } const m = await l[0].hear('pair', 1000); assert.equal(m.who.length, 10); assert.equal(new Set(m.who).size, 10); assert.deepEqual([...new Set(m.host)].length, 10); assert.equal((await l[10].now('q')).n, 1); await bye(...l); });
await run('same tier only: he waits for his own, the others don\'t wait for him', async () => {
  const [a, b, c, d] = [1, 2, 3, 4].map((i) => new P(`7.9.7.${i}`)); await a.queue('is7', V, 1); await b.queue('is3'); await wait(100); assert.equal((await a.now('q')).left, null); assert.equal((await a.now('q', 0)).rest, 1); await c.queue('t3457'); const q = await b.now('q'); assert.deepEqual([q.n, q.only, q.left > 9], [2, 0, true]); assert.equal((await a.now('q', 0)).n, 1);
  await d.queue('maus'); const r = await d.now('q'); assert.deepEqual([r.n, r.only, r.rest], [2, 1, 2]); const e = new P('7.9.7.5'); await e.queue('is3'); assert.equal((await b.now('q')).n, 3);                                       // from then on that tier only
  a.say({ t: 'now' }); d.say({ t: 'now' }); const p = await a.hear('pair'), o = await d.hear('pair'), of = (m) => m.deck[m.who[m.you] < 5 ? 0 : 1][m.who[m.you] % 5]; assert.deepEqual([of(p), of(o), p.who.length], ['is7', 'maus', 2]);                    // nobody is lent one
  assert.equal((await b.now('q')).left > 8, true); for (const q of [b, c, e]) { q.say({ t: 'now' }); } assert.equal((await b.hear('pair')).who.length, 3); await bye(a, b, c, d, e);
});
await run('changing his mind keeps his place', async () => {
  const [a, b, c] = [1, 2, 3].map((i) => new P(`7.9.8.${i}`)); await a.queue('is7'); await b.queue('is3'); assert.equal((await a.now('q')).n, 2); a.say({ t: 'want', tank: 'is7', same: 1 }); assert.deepEqual([(await a.now('q')).n, (await b.now('q', 0)).n, (await b.now('q', 0)).left], [1, 1, null]);
  a.say({ t: 'want', tank: 'is7', same: 0 }); assert.equal((await b.now('q')).n, 2); a.say({ t: 'want', tank: 'tiger2', same: 1 }); assert.deepEqual([(await b.now('q')).n, (await b.now('q', 0)).only], [2, 1]);                               // another tank, and it fits after all
  await c.queue('is7'); assert.equal((await c.now('q')).n, 1); a.say({ t: 'want', tank: '__proto__', same: 1 }); assert.ok(await a.gone()); await bye(b, c);
});
await run('tanks of two tiers meet at the lower one, and no side has a tank twice while there are others', async () => { const a = await new P().queue('maus'), b = await new P().queue('char25'); await wait(100); a.say({ t: 'now' }); b.say({ t: 'now' }); const m = await a.hear('pair'), n = await b.hear('pair'), of = (q) => q.deck[q.who[q.you] < 5 ? 0 : 1][q.who[q.you] % 5]; assert.equal(of(m), 'tiger2'); assert.equal(of(n), 'char25'); assert.equal(new Set(m.deck[0]).size, 5); assert.equal(new Set(m.deck.flat()).size, 6); a.say({ t: 'leave' }); await b.hear('again'); await b.hear('q'); b.w.close(); await wait(100); });

const dead = (p, n, by = null) => p.say({ t: 'x', c: 1, n, d: 9000, by }), T = (n) => ({ t: 't', n });
const all = [
  async () => { const [w, e] = await fight(); await run('hits: health, kills and the end are told to both alike', async () => {
    await wait(5200); const d = 220; let left = 1050 + 0; w.say(fired(1)).say(hit(1, 5, d)); const [x, y] = [await w.hear('h'), await e.hear('h')]; assert.deepEqual(x, y); assert.equal(x.hp, left -= d); assert.equal(x.o, w.i); assert.equal((await e.hear('f')).s, 1);
    w.say(hit(1, 5, d)).say(hit(99, 5, d)).say(hit(1, 1, d)); w.say(fired(2, 1)).say(hit(2, 6, 0, { a: 'ricochet' })).say(hit(2, 7, 60)).say(hit(2, 8, 60)); await wait(300); assert.equal(e.got.filter((m) => m.t === 'h').length, 2);          // twice, unknown shell, own side: nothing; a ricochet once more
    w.say(fired(3, 7)).say(hit(3, 1, d)); await wait(100); assert.ok(!e.got.some((m) => m.t === 'f' && m.s === 3));                             // a tank that is not his to work out
    for (let n = 0; n < 5; n++) { for (let i = 0; i < 9; i++) { w.say({ t: 'x', c: 1, n: 0, d: 0, by: null }); } w.say({ t: 'x', c: 1, n: n + 5, d: 5000, by: null }); e.say({ t: 'x', c: 1, n: n + 5, d: 5000, by: n % 2 ? 2 : null }); } const [p, q] = [await w.hear('end'), await e.hear('end')]; assert.deepEqual(p, q); assert.equal(p.won, 0); assert.equal(p.why, 'out'); assert.equal(p.all.filter((t) => t[1]).length, 5); assert.equal(p.all[2][3], 2);
    assert.deepEqual(p.all.map((t) => t[4]), [0, 0, 0, 0, 0, [1, -1, 'drown'], [2, 2, 'fire'], [3, -1, 'drown'], [4, 2, 'fire'], [5, -1, 'drown']]);          // who fell, in order, by whom, how
    const last = q0(e.got); assert.equal(last.length, 5); assert.ok(last.every((m) => m.d > 0 && m.d < 5000)); assert.equal(p.all[2][2], last.filter((m) => m.by === 2).reduce((s, m) => s + m.d, 0));          // a blow counts for no more than what was left
  }); over(w, e); },
  async () => { const [w, e] = await fight(); await run('no gun fires quicker or hits harder than it can', async () => {
    await wait(5200); for (let s = 1; s < 20; s++) { w.say(fired(s)); } await wait(300); const n = e.got.filter((m) => m.t === 'f').length; assert.ok(n >= 1 && n <= 3, `${n} shells`); w.say(hit(1, 5, 5000)); assert.equal(await w.gone(), 1008); const d = await e.now('d'); assert.equal(d.who[w.i], -1); assert.ok(d.host.every((h) => h === e.i));
  }); over(w, e); },
  async () => { const [w, e] = await fight(); await run('nobody leaps across the map', async () => { await wait(500); w.at = { 0: [9000, 9000] }; assert.equal(await w.gone(), 1008); }); over(w, e); },
  async () => { const [w, e] = await fight(); await run('a crash counts once, whoever says so', async () => { await wait(5200); const r = { t: 'r', c: 1, n: 5, d: 100, e: 50, v: 40, w: [1, 0], j: [10, 0] }; w.say(r); e.say({ ...r, n: 0, d: 50, e: 100 }); await wait(400); assert.equal(w.got.filter((m) => m.t === 'r').length, 1); assert.equal(e.got.filter((m) => m.t === 'r').length, 1); }); over(w, e); },
  async () => { const l = await battle(['t3457', 't3457', 't3457']), [a, b, z] = l; await run('three: knocked out, two want the same tank, and the first has it', async () => {
    const two = a.no === 0 && b.no === 1, x = two ? a : b, y = two ? b : z, foe = two ? z : a, o = two ? 0 : 5; assert.equal(x.no, o); assert.equal(y.no, o + 1); assert.equal(x.host.filter((h) => h === foe.i).length, 5); assert.deepEqual([x, y].map((p) => x.host.filter((h) => h === p.i).length).sort(), [2, 3]);
    await wait(5200); x.say(T(o + 2)); assert.equal((await x.now('d'))?.who, undefined);                                                     // his own tank is still going
    dead(x, o); dead(y, o + 1); await wait(100); x.say(T(o + 1)); x.say(T(foe.no)); await wait(100); assert.ok(!x.got.some((m) => m.t === 'd')); y.say(T(o + 2)); await wait(30); x.say(T(o + 2)); const d = await foe.now('d'); assert.equal(d.who[y.i], o + 2); assert.equal(d.who[x.i], o); assert.equal(d.host[o + 2], y.i);
    y.say(T(o + 3)); await wait(100); assert.equal(y.who[y.i], o + 2); x.say(T(o + 3)); assert.equal((await foe.now('d')).who[x.i], o + 3);                                    // no hopping about; and the other takes the next
    foe.got = []; x.say({ t: 'r', c: 1, n: foe.no, d: 10, e: 10, v: 40, w: [1, 0], j: [10, 0] }); assert.equal((await foe.hear('r')).a, o + 3);
  }); over(...l); },
  async () => { const l = await battle(['is3', 'is3', 'is3', 'is3', 'is3']); await run('five: nothing stops when a line is lost; a bot drives on, and he gets his tank back', async () => {
    await wait(5600); const x = l[0], rest = l.slice(1), before = (await rest[0].now('p')).left; clearInterval(x.beat); x.w.close(); const d = await rest[0].now('d'); assert.equal(d.who[x.i], -1); assert.notEqual(d.host[x.no], x.i); const mate = rest.find((p) => p.i === d.host[x.no]); assert.equal(mate.no < 5, x.no < 5);
    const g = [3.5, -1 + 1, 0, 0, 0, 0, 0, 2, -1, 0]; await wait(1200); const mid = (await rest[0].now('p')).left; assert.ok(before - mid > 1, `${before} ${mid}`); mate.at = { [x.no]: [AT[x.no][0] + 40, AT[x.no][1]] }; await wait(150);
    const x2 = await x.back(), s = await x2.hear('sync'); assert.equal(s.host[x.no], x.i); assert.equal(s.at[x.no][1], AT[x.no][0] + 40); assert.equal(s.in, 0); assert.equal((await rest[0].now('d')).who[x.i], x.no); mate.say({ t: 'w', n: x.no, g }); assert.deepEqual((await x2.hear('w')).g, g); mate.say({ t: 'w', n: x.no, g }); rest.find((p) => p !== mate).say({ t: 'w', n: x.no, g }); await wait(100); assert.ok(!x2.got.some((m) => m.t === 'w'));
    x2.at = mate.at; await wait(300); assert.ok(!x2.closed); const bad = new P(); await bad.open; bad.say({ t: 'back', key: 'x' }); assert.equal((await bad.hear('end')).why, 'over'); bad.w.close(); over(x2);
  }); over(...l); },
  async () => { const l = await battle(['is3', 'is3', 'is3', 'is3']); await run('four: who leaves is gone for good; a side with nobody left has lost', async () => {
    await wait(5200); const west = l.filter((p) => p.no < 5), east = l.filter((p) => p.no > 4); assert.deepEqual([west.length, east.length], [2, 2]); west[0].say({ t: 'leave' }); const d = await east[0].now('d'); assert.equal(d.who[west[0].i], -1); assert.ok(!east[0].got.some((m) => m.t === 'end'));
    dead(west[1], 1); await wait(50); west[1].say(T(0)); assert.equal((await east[0].now('d')).who[west[1].i], 0);                                  // the tank he left is a bot's, so it can be had
    west[1].say({ t: 'leave' }); const end = await east[1].hear('end'); assert.equal(end.why, 'left'); assert.equal(end.won, 1);
  }); over(...l); },
  async () => { const [w, e] = await fight(); await run('silent for a while: a bot drives; one word and he is back', async () => {
    await wait(5200); clearInterval(e.beat); await wait(3600); const d = await w.now('d'); assert.equal(d.who[e.i], -1); assert.ok(d.host.every((h) => h === w.i)); e.say({ t: 's', c: e.c += 50, k: [] }); const s = await e.hear('sync'); assert.equal(s.who[e.i], 5); assert.ok(s.host.slice(5).every((h) => h === e.i)); assert.ok(s.host.slice(0, 5).every((h) => h === w.i));
    clearInterval(e.beat); const end = await w.hear('end', 50000); assert.equal(end.why, 'left'); assert.equal(end.won, 0);
  }); over(w, e); },
  async () => { const [w, e] = await fight('is7', 'is7', 30); await run('when the time is up the healthier side wins', async () => { await wait(5200); w.say({ t: 'x', c: 1, n: 1, d: 700, by: null }); const end = await w.hear('end', 34000); assert.equal(end.why, 'health'); assert.equal(end.won, 1); }); over(w, e); },
  async () => { const l = await battle(['is3', 'is3', 'is3', 'is3']); await run('spotting: a side shares what it sees, and the other hears nothing of it', async () => {
    const west = l.filter((p) => p.no < 5), east = l.filter((p) => p.no > 4), last = (p) => p.got.filter((m) => m.t === 'e').pop()?.v; await wait(5200); assert.deepEqual(last(east[0]), [0, 0, 0, 0, 0]);
    const see = setInterval(() => { west[0].say({ t: 'e', k: [[5, 0.2, 5], [6, 0.1, 5]] }); west[1].say({ t: 'e', k: [[6, 0.25, 5], [7, 0, 2]] }); }, 100); await wait(900); const [a, b] = west.map(last); assert.deepEqual(a, b); assert.ok(a[0] > 120 && a[0] < 420, `${a}`); assert.ok(a[1] > a[0]); assert.equal(a[2], 800); assert.deepEqual(a.slice(3), [0, 0]); assert.deepEqual(last(east[0]), [0, 0, 0, 0, 0]);
    clearInterval(see); await wait(4500); assert.deepEqual(last(west[1]), [0, 0, 0, 0, 0]);
    west[0].say(fired(1, west[0].no)); east[0].say({ t: 'e', k: [[west[0].no, 0, 4]] }); await wait(250); assert.equal(last(east[1])[west[0].no], 450); west[1].say({ t: 'e', k: [[2, 1, 7]] }); assert.ok(await west[1].gone());
  }); over(...l); },
  async () => { const [w, e] = await fight(); await run('ten thousand random messages do no harm to the other side', async () => {
    await wait(5200); const kinds = ['e', 's', 'f', 'h', 'b', 'r', 'x', 'ready', 'zz', 't', 'w', 'here', 'now', 'want'], any = () => [0, 1, -1, 1e9, 1e300, 0.5, null, 'x', [], {}, [1, 2, 3], NaN, true][Math.floor(Math.random() * 13)]; let sent = 0, key = w.key, p = w; clearInterval(w.beat);
    for (let round = 0; round < 60; round++) { for (let i = 0; i < 12; i++) { const m = { t: kinds[Math.floor(Math.random() * kinds.length)] }; for (const k of ['c', 'i', 's', 'n', 'd', 'e', 'v', 'w', 'j', 'k', 'p', 'r', 'by', 'q', 'g', 'tank', 'same']) { m[k] = any(); } if (p.w.readyState === 1) { p.say(m); sent++; } } await wait(15); if (p.closed || p.w.readyState !== 1) { p = new P(`8.8.${round}.1`); await p.open; p.say({ t: 'back', key }); await wait(20); p.say({ t: 'here' }); } }
    for (const m of e.got) { const s = JSON.stringify(m); assert.ok(!/null|1e\+300/.test(s) || m.t === 'x', s); } assert.ok(sent > 40); p.w.close();
  }); over(w, e); },
];
// pairs are made in the order they queue, so each has to be under way before the next
const running = []; for (const f of all) { running.push(f()); await wait(700); } await Promise.all(running);
await run('it is still up', async () => { const p = await new P('9.1.1.1').queue(); await p.hear('q'); p.w.close(); });
console.log(`${log.filter((l) => /uncaught|take:|step:|enter:/.test(l)).join('') || 'no errors in its log'}`); process.exit();
