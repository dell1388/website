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
  constructor(from = '9.9.9.9', origin = O) { this.got = []; this.open = new Promise((ok) => { const w = this.w = new WebSocket(`ws://localhost:${port}/garrison-live/ws`, { headers: { origin, 'x-live-from': from } }); w.onopen = () => ok(true); w.onerror = () => ok(false); w.onclose = (e) => { this.closed = e.code; ok(false); }; w.onmessage = (e) => { const m = JSON.parse(e.data); this.got.push(m); }; }); }
  say(o) { this.w.send(typeof o === 'string' ? o : JSON.stringify(o)); return this; }
  async hear(t, ms = 8000) { for (let i = 0; i < ms / 10; i++) { const m = this.got.find((q) => q.t === t); if (m) { this.got.splice(this.got.indexOf(m), 1); return m; } await wait(10); } throw new Error(`no ${t}; heard ${this.got.map((m) => m.t)}; closed ${this.closed}`); }
  async gone(ms = 3000) { for (let i = 0; i < ms / 10 && !this.closed; i++) { await wait(10); } return this.closed; }
  async queue(tank = 't3457', v = V) { await this.open; return this.say({ t: 'hello', v, tank }); }
}
const five = (x, y, f = 0) => [0, 1, 2, 3, 4].map((i) => [x + i * 50, y, 0, 0, 0, 0, f]);
/** Two in a fight, both telling where they are: [west, east, key] */
async function fight(ta = 't3457', tb = 't3457', time = 300) {
  const from = () => `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, a = new P(from()), b = new P(from()); await a.queue(ta); await a.hear('q'); await b.queue(tb); const [pa, pb] = [await a.hear('pair'), await b.hear('pair')]; assert.equal(pa.side + pb.side, 1); assert.deepEqual(pa.deck, pb.deck); assert.equal(pa.map, pb.map); assert.match(pa.map, /^(steppe|valley)$/);
  const [w, e] = pa.side ? [b, a] : [a, b]; w.key = (pa.side ? pb : pa).key; e.key = (pa.side ? pa : pb).key; w.deck = pa.deck; assert.notEqual(w.key, e.key);
  w.at = [1000, 1000]; e.at = [1200, 1000]; for (const p of [w, e]) { p.c = 0; p.beat = setInterval(() => { if (p.w.readyState === 1) { p.say({ t: 's', c: p.c += 50, d: p.d || 0, k: five(...p.at) }); } }, 50); p.say({ t: 'ready', time }); }
  assert.equal((await w.hear('go')).in, 5); await e.hear('go'); return [w, e];
}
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
  run('at most eight from one address', async () => { const l = Array.from({ length: 9 }, () => new P('2.2.2.2')); await Promise.all(l.map((p) => p.open)); await wait(200); assert.equal(l.filter((p) => p.got.some((m) => m.t === 'full')).length, 1); l.forEach((p) => p.w.close()); }),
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
await run('three queue: two fight, the third waits and gets the fourth', async () => {
  const l = []; for (let i = 0; i < 3; i++) { const p = new P(`7.7.7.${i}`); await p.queue('is7'); l.push(p); await wait(30); } const a = await l[0].hear('pair'); await l[1].hear('pair'); assert.equal((await l[2].hear('q')).t, 'q'); assert.ok(!l[2].got.some((m) => m.t === 'pair')); assert.ok(!JSON.stringify(a).includes('7.7.7'));
  const d = await new P('7.7.7.9').queue('maus'); await d.hear('pair'); await l[2].hear('pair'); [...l, d].forEach((p) => p.say({ t: 'leave' })); await wait(100);
  for (const p of [...l, d]) { p.w.close(); } await wait(100);
});
await run('leaving the queue leaves nobody behind', async () => { const a = await new P().queue(); await a.hear('q'); a.w.close(); await wait(100); const b = await new P().queue(); await b.hear('q'); await wait(200); assert.ok(!b.got.some((m) => m.t === 'pair')); b.w.close(); await wait(100); });
await run('tanks of two tiers meet at the lower one, the bots are the same', async () => { const a = await new P().queue('maus'), b = await new P().queue('char25'); const m = await a.hear('pair'), n = await b.hear('pair'); assert.equal(m.deck[m.side][0], 'tiger2'); assert.equal(n.deck[n.side][0], 'char25'); assert.deepEqual(m.deck[0].slice(1), m.deck[1].slice(1)); assert.equal(new Set(m.deck[0]).size, 5); assert.equal(new Set(m.deck.flat()).size, 6); a.say({ t: 'leave' }); await b.hear('again'); await b.hear('q'); b.w.close(); await wait(100); });

const all = [
  async () => { const [w, e] = await fight(); await run('hits: health, kills and the end are told to both alike', async () => {
    await wait(5200); const d = 220; let left = 1050 + 0; w.say(fired(1)).say(hit(1, 5, d)); const [x, y] = [await w.hear('h'), await e.hear('h')]; assert.deepEqual(x, y); assert.equal(x.hp, left -= d); assert.equal((await e.hear('f')).s, 1);
    w.say(hit(1, 5, d)).say(hit(99, 5, d)).say(hit(1, 1, d)); w.say(fired(2, 1)).say(hit(2, 6, 0, { a: 'ricochet' })).say(hit(2, 7, 60)).say(hit(2, 8, 60)); await wait(300); assert.equal(e.got.filter((m) => m.t === 'h').length, 2);          // twice, unknown shell, own side: nothing; a ricochet once more
    for (let n = 0; n < 5; n++) { for (let i = 0; i < 9; i++) { w.say({ t: 'x', c: 1, n: 0, d: 0, by: null }); } e.say({ t: 'x', c: 1, n, d: 5000, by: n % 2 ? 2 : null }); } const [p, q] = [await w.hear('end'), await e.hear('end')]; assert.deepEqual(p, q); assert.equal(p.won, 0); assert.equal(p.why, 'out'); assert.equal(p.all.filter((t) => t[1]).length, 5); assert.equal(p.all[2][3], 2);
    const last = q0(e.got); assert.equal(last.length, 5); assert.ok(last.every((m) => m.d > 0 && m.d < 5000)); assert.equal(p.all[2][2], last.filter((m) => m.by === 2).reduce((s, m) => s + m.d, 0));          // a blow counts for no more than what was left
  }); over(w, e); },
  async () => { const [w, e] = await fight(); await run('no gun fires quicker or hits harder than it can', async () => {
    await wait(5200); for (let s = 1; s < 20; s++) { w.say(fired(s)); } await wait(300); const n = e.got.filter((m) => m.t === 'f').length; assert.ok(n >= 1 && n <= 3, `${n} shells`); w.say(hit(1, 5, 5000)); assert.equal(await w.gone(), 1008); await e.hear('hold');
  }); over(w, e); },
  async () => { const [w, e] = await fight(); await run('nobody leaps across the map', async () => { await wait(500); w.at = [9000, 9000]; assert.equal(await w.gone(), 1008); }); over(w, e); },
  async () => { const [w, e] = await fight(); await run('a crash counts once, whoever says so', async () => { await wait(5200); const r = { t: 'r', c: 1, n: 5, d: 100, e: 50, v: 40, w: [1, 0], j: [10, 0] }; w.say(r); e.say({ ...r, n: 0, d: 50, e: 100 }); await wait(400); assert.equal(w.got.filter((m) => m.t === 'r').length, 1); assert.equal(e.got.filter((m) => m.t === 'r').length, 1); }); over(w, e); },
  async () => { const [w, e] = await fight(); await run('knocked out, a player goes on in a teammate, and both hear of it', async () => {
    const at = async (p, seats) => { await wait(200); const l = p.got.filter((m) => m.t === 'd'); assert.deepEqual(l.length ? l.pop().driven : [0, 5], seats); }, out = (p, n) => p.say({ t: 'x', c: 1, n, d: 9000, by: null });
    await wait(5200); w.d = 2; await at(e, [0, 5]);                                                                             // its own tank is still going
    out(w, 0); await at(e, [2, 5]); await at(w, [2, 5]); w.d = 3; await at(e, [2, 5]);                                         // one, and no hopping about
    w.d = 2; const r = { t: 'r', c: 1, n: 5, d: 100, e: 50, v: 40, w: [1, 0], j: [10, 0] }; w.say(r); assert.equal((await e.hear('r')).a, 2);
    out(w, 2); out(w, 3); w.d = 3; await at(e, [2, 5]); w.d = 4; await at(e, [4, 5]);                                           // 3 was knocked out in that moment
    out(e, 0); e.d = 1; out(w, 4); w.d = 1; await at(e, [1, 6]); await at(w, [1, 6]);                                          // both at once
    clearInterval(w.beat); w.w.close(); assert.deepEqual((await e.hear('hold')).driven, [1, 6]);
  }); over(w, e); },
  async () => { const [w, e] = await fight(); await run('a lost line stops the clock, and back it goes on', async () => {
    await wait(5600); clearInterval(w.beat); w.w.close(); const h = await e.hear('hold'); assert.ok(h.left > 20); const p = e.got.filter((m) => m.t === 'p').pop().left; await wait(1200); const w2 = new P(); await w2.open; w2.say({ t: 'back', key: w.key }); await w2.hear('hold'); w2.beat = setInterval(() => w2.w.readyState === 1 && w2.say({ t: 's', c: w.c += 50, d: 0, k: five(1000, 1000) }), 50);
    const g = await w2.hear('go'); assert.equal(g.in, 3); assert.ok(p - g.left < 0.5, `${p} ${g.left}`); await e.hear('go'); const bad = new P(); await bad.open; bad.say({ t: 'back', key: 'x' }); assert.equal((await bad.hear('end')).why, 'over'); w2.say({ t: 'leave' }); const end = await e.hear('end'); assert.equal(end.why, 'left'); assert.equal(end.won, 1); over(w2);
  }); over(w, e); },
  async () => { const [w, e] = await fight(); await run('silence is a lost line too; gone for good, the other wins', async () => { await wait(5200); clearInterval(e.beat); await w.hear('hold', 5000); const end = await w.hear('end', 30000); assert.equal(end.why, 'lost'); assert.equal(end.won, 0); }); over(w, e); },
  async () => { const [w, e] = await fight('is7', 'is7', 30); await run('when the time is up the healthier side wins', async () => { await wait(5200); w.say({ t: 'x', c: 1, n: 1, d: 700, by: null }); const end = await w.hear('end', 34000); assert.equal(end.why, 'health'); assert.equal(end.won, 1); }); over(w, e); },
  async () => { const [w, e] = await fight(); await run('ten thousand random messages do no harm to the other side', async () => {
    await wait(5200); const kinds = ['s', 'f', 'h', 'b', 'r', 'x', 'ready', 'zz'], any = () => [0, 1, -1, 1e9, 1e300, 0.5, null, 'x', [], {}, [1, 2, 3], NaN, true][Math.floor(Math.random() * 13)]; let sent = 0, key = w.key, p = w; clearInterval(w.beat);
    for (let round = 0; round < 40; round++) { for (let i = 0; i < 12; i++) { const m = { t: kinds[Math.floor(Math.random() * 8)] }; for (const k of ['c', 'i', 's', 'n', 'd', 'e', 'v', 'w', 'j', 'k', 'p', 'r', 'by', 'q']) { m[k] = any(); } if (p.w.readyState === 1) { p.say(m); sent++; } } await wait(15); if (p.closed || p.w.readyState !== 1) { p = new P(`8.8.${round}.1`); await p.open; p.say({ t: 'back', key }); await wait(20); } }
    for (const m of e.got) { const s = JSON.stringify(m); assert.ok(!/null|1e\+300/.test(s) || m.t === 'x', s); } assert.ok(sent > 40); p.w.close();
  }); over(w, e); },
];
// pairs are made in the order they queue, so each has to be under way before the next
const running = []; for (const f of all) { running.push(f()); await wait(700); } await Promise.all(running);
await run('it is still up', async () => { const p = await new P('9.1.1.1').queue(); await p.hear('q'); p.w.close(); });
console.log(`${log.filter((l) => /uncaught|take:|step:|enter:/.test(l)).join('') || 'no errors in its log'}`); process.exit();
