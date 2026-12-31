// The server's end of a WebSocket (RFC 6455), as little of it as the queue needs: short text messages, nothing else.
// Whatever a browser would not send ends the connection.
import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const MOST = 4096;                    // bytes in a message
const HEAP = 512 * 1024;                     // bytes waiting to go out before somebody who doesn't read is dropped

/** Answer the handshake. Null if it isn't one. */
export function accept(req, raw) {
  const key = req.headers['sec-websocket-key'];
  if (req.method !== 'GET' || !/^websocket$/i.test(req.headers.upgrade || '') || req.headers['sec-websocket-version'] !== '13' || !/^[A-Za-z0-9+/]{22}==$/.test(key || '')) { return null; }
  raw.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(key + GUID).digest('base64')}\r\n\r\n`);
  return new Socket(raw);
}

const frame = (op, body) => {
  const n = body.length, head = n < 126 ? Buffer.from([0x80 | op, n]) : Buffer.from([0x80 | op, 126, n >> 8, n & 255]);
  return Buffer.concat([head, body]);
};

/** A message as it goes over the line. */
export const pack = (o) => frame(1, Buffer.from(JSON.stringify(o)));

export class Socket {
  constructor(raw) {
    this.raw = raw; this.buf = Buffer.alloc(0); this.parts = null; this.size = 0; this.open = true; this.seen = Date.now();
    this.onmessage = this.onclose = () => {};
    raw.setNoDelay(true); raw.setTimeout(0);
    raw.on('data', (d) => { try { this._read(d); } catch (e) { this.drop(e.message); } });
    raw.on('error', () => this.drop('error')); raw.on('close', () => this.drop('closed')); raw.on('end', () => this.drop('end'));
  }

  /** `extra`: may be left out when the line is slow (the next one makes up for it). */
  send(o, extra = false) { this.put(pack(o), extra); }

  /** The same, made ready by pack() once for several. */
  put(f, extra = false) {
    if (!this.open) { return; }
    const wait = this.raw.writableLength; if (wait > HEAP) { this.drop(); return; } if (extra && wait > 32 * 1024) { return; }
    this.raw.write(f);
  }

  ping() { if (this.open) { this.raw.write(frame(9, Buffer.alloc(0))); } }

  /** Say goodbye: what was sent before still arrives. */
  close(code = 1000) { if (!this.open) { return; } if (process.env.LOUD) { console.error('close', code); } this.raw.end(frame(8, Buffer.from([code >> 8, code & 255]))); setTimeout(() => this.raw.destroy(), 2000).unref(); this._gone(); }
  drop(why) { if (process.env.LOUD && this.open) { console.error('drop', why); } this.raw.destroy(); this._gone(); }
  _gone() { if (this.open) { this.open = false; this.onclose(); } }

  _read(d) {
    if (!this.open) { return; }
    this.seen = Date.now(); this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      const b = this.buf; if (b.length < 2) { return; }
      const fin = b[0] & 0x80, op = b[0] & 15; let n = b[1] & 0x7f, at = 2;
      if ((b[0] & 0x70) || !(b[1] & 0x80) || n === 127) { return this.close(1002); }                      // reserved bits, no mask, or far too long
      if (n === 126) { if (b.length < 4) { return; } n = b.readUInt16BE(2); at = 4; }
      if (n > MOST) { return this.close(1009); }
      if (op >= 8 && (!fin || n > 125)) { return this.close(1002); }
      if (b.length < at + 4 + n) { return; }
      const body = Buffer.allocUnsafe(n); for (let i = 0; i < n; i++) { body[i] = b[at + 4 + i] ^ b[at + (i & 3)]; }
      this.buf = b.subarray(at + 4 + n);
      if (op === 8) { return this.close(1000); }
      if (op === 9) { this.raw.write(frame(10, body)); this.onmessage(null); } else if (op === 10) { /* still there */ } else if (op === 1 || op === 0) {
        if ((op === 1) === !!this.parts) { return this.close(1002); }
        (this.parts ||= []).push(body); this.size += n; if (this.size > MOST || this.parts.length > 64) { return this.close(1009); }
        if (fin) { const all = Buffer.concat(this.parts); this.parts = null; this.size = 0; this.onmessage(all.toString('utf8')); }
      } else { return this.close(1003); }
      if (!this.open) { return; }
    }
  }
}
