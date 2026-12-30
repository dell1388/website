#!/usr/bin/env python3
"""
Vehicle Spotter's review pool: players' corrections wait here until Ben has
looked at them, and an approved one changes the game for everybody.

Standard library only. Two unix sockets, both handed over by systemd and open
to nginx alone (spotter-pool.nix):

  public   /vehicle-spotter/api/   what the game talks to
             GET  fixes            every approved fix, in the shape js/corrections.js uses
             POST corrections      {"items": [..]}   put corrections in the pool
             POST withdraw         {"tokens": [..]}  take back one's own, while it waits
  review   /visitors/spotter/      the review page; nginx asks for the /visitors/ password

Every submission is treated as hostile. A correction can only name an entry, an
accepted spelling or a picture that the game's own files have (class Game); the
only free text is a new name, a new spelling and a note, each short, cleaned and
from a small set of characters (tidy, valid). The note is shown to the reviewer
and never sent to players. Senders are kept as a keyed hash of their address,
for the limits below and so that one sender's pile can be declined at once.

Nothing here prints a submission or an address: deploy output is public.

  app.py serve            what systemd runs
  app.py counts FILE.db   how many wait and how many are live (setup.sh prints it)
"""

import hashlib
import hmac
import ipaddress
import json
import os
import re
import secrets
import socket
import sqlite3
import sys
import threading
import time
import unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

PUBLIC = '/vehicle-spotter/api/'
REVIEW = '/visitors/spotter/'
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get('SPOTTER_ORIGIN', 'https://benpewitt.com')
GAME_DIR = os.environ.get('SPOTTER_GAME', '/var/www/vehicle-spotter')
STATE_DIR = os.environ.get('STATE_DIRECTORY', '/var/lib/spotter-pool')

MAX_BODY = 16_384
MAX_ITEMS = 20              # corrections in one request
PER_HOUR = 120              # corrections from one address, good or bad
PER_DAY = 300
MAX_WAITING_EACH = 200      # one address's share of the pool
MAX_WAITING = 1000          # the whole pool
MAX_SENDERS = 25            # remembered per correction; it stops counting there
KEEP_DECLINED = 2000        # so that a declined one does not come back
PAGE = 50

MAX_NAME, MAX_ALIAS, MAX_NOTE = 80, 60, 200     # as in js/corrections.js
KINDS = ('name', 'alias', 'dropped', 'image', 'added', 'hidden')
REASONS = ('photo', 'name', 'duplicate', 'other')
STATES = ('waiting', 'approved', 'declined')


def log(*a):
    print(*a, flush=True)


class Refused(Exception):
    """Why a correction was not taken. `later`: worth sending again another time."""
    def __init__(self, why, later=False):
        super().__init__(why)
        self.why, self.later = why, later


class HttpError(Exception):
    def __init__(self, code, why):
        super().__init__(why)
        self.code, self.why = code, why


# ----------------------------------------------------------------------- text

def tidy(raw):
    """One line of ordinary text: no control, invisible, direction-changing,
    private or unassigned characters, single spaces, composed letters."""
    s = unicodedata.normalize('NFC', raw)
    s = ''.join(' ' if unicodedata.category(c)[0] == 'Z' or c in '\t\r\n' else c for c in s)
    s = ''.join(c for c in s if unicodedata.category(c)[0] != 'C')
    return re.sub(' +', ' ', s).strip()


# What the names in js/vehicles.js use, and a little more. No < > { } \ ` = ; @ or %.
NAME_MARKS = set(" -/().'&:,+\"‑×∙·’‘“”–°№#!*_")
NOTE_MARKS = NAME_MARKS | set('?;%=…—„«»')


def valid(s, marks):
    run = 0                     # a letter with a tower of accents on it is not a name
    for c in s:
        cat = unicodedata.category(c)
        run = run + 1 if cat == 'Mn' else 0
        if run > 2 or cat[0] not in 'LN' and cat not in ('Mn', 'Mc') and c not in marks:
            return False
    return True


def text(raw, limit, marks, what):
    if not isinstance(raw, str) or len(raw) > 4 * limit:
        raise Refused('That is not %s.' % what)
    s = tidy(raw)
    if len(s) > limit:
        raise Refused('That is too long to be %s.' % what)
    if not valid(s, marks):
        raise Refused('That has characters %s cannot have.' % what)
    return s


def name_text(raw, limit):
    s = text(raw, limit, NAME_MARKS, 'a name')
    if not any(unicodedata.category(c)[0] in 'LN' for c in s):
        raise Refused('That is not a name.')
    if re.search(r'www\.|https?:|\.(com|net|org|ru|io|xyz|info|biz)\b', s, re.I):
        raise Refused('A name cannot be a web address.')
    return s


def same(a, b):
    return a.strip().lower() == b.strip().lower()


def has(texts, s):
    return any(same(t, s) for t in texts)


# ------------------------------------------------------------- the game's data

STR = r'"(?:[^"\\\n]|\\.)*"'


class Game:
    """The entries and spare pictures in the game's own js/vehicles.js and
    js/candidates.js, read again when a deploy changes them. The files are
    regular (tools/scrape.py writes them): one `id: "..", name: ".."` per entry."""

    def __init__(self, folder):
        self.folder = folder
        self.lock = threading.Lock()
        self.stamp, self.checked = None, 0
        self.entries, self.spare = {}, {}

    def files(self):
        return [os.path.join(self.folder, 'js', f) for f in ('vehicles.js', 'candidates.js')]

    @staticmethod
    def read_vehicles(src):
        out = {}
        heads = list(re.finditer(r'\bid: (%s),\s*name: (%s)' % (STR, STR), src))
        for i, m in enumerate(heads):
            part = src[m.end():heads[i + 1].start() if i + 1 < len(heads) else len(src)]
            al = re.search(r'\baliases: \[((?:\s*%s\s*,?)*)\s*\]' % STR, part)
            pics = re.findall(r'\b(?:url|imageUrl): (%s)' % STR, part)
            out[json.loads(m[1])] = {
                'name': json.loads(m[2]),
                'aliases': [json.loads(s) for s in re.findall(STR, al[1])] if al else [],
                'images': [json.loads(s) for s in pics]}
        return out

    @staticmethod
    def read_candidates(src):
        out = {}
        for m in re.finditer(r'\bid: %s,\s*url: (%s),\s*credit: (%s),([^}]*)' % (STR, STR, STR), src):
            entry = re.search(r'\bentry: (%s)' % STR, m[3])
            if entry:
                out[(json.loads(entry[1]), json.loads(m[1]))] = json.loads(m[2])
        return out

    def fresh(self):
        with self.lock:
            now = time.monotonic()
            if self.stamp and now - self.checked < 5:
                return self
            self.checked = now
            try:
                stamp = [(os.stat(f).st_mtime_ns, os.stat(f).st_size) for f in self.files()]
                if stamp != self.stamp:
                    src = [open(f, encoding='utf-8').read() for f in self.files()]
                    entries, spare = self.read_vehicles(src[0]), self.read_candidates(src[1])
                    if not entries:
                        raise ValueError('no entries found')
                    self.entries, self.spare, self.stamp = entries, spare, stamp
                    log('game data: %d entries, %d spare pictures' % (len(entries), len(spare)))
            except (OSError, ValueError) as e:      # half-written during a deploy: keep the last good one
                log('game data: cannot read it (%s)' % type(e).__name__)
            if not self.entries:
                raise Refused('The pool is closed for a moment.', later=True)
            return self


# ------------------------------------------------------------------- the pool

SCHEMA = """
CREATE TABLE IF NOT EXISTS fixes (
  id INTEGER PRIMARY KEY, entry TEXT NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL,
  norm TEXT NOT NULL, keep_old INTEGER NOT NULL DEFAULT 0, credit TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'waiting', votes INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL, decided INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL DEFAULT 0,
  UNIQUE (entry, kind, norm, keep_old));
CREATE INDEX IF NOT EXISTS fixes_state ON fixes (state, seq);
CREATE TABLE IF NOT EXISTS senders (
  fix INTEGER NOT NULL REFERENCES fixes (id) ON DELETE CASCADE, who TEXT NOT NULL,
  token TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL,
  PRIMARY KEY (fix, who));
CREATE INDEX IF NOT EXISTS senders_who ON senders (who);
CREATE INDEX IF NOT EXISTS senders_token ON senders (token);
CREATE TABLE IF NOT EXISTS sent (who TEXT NOT NULL, at INTEGER NOT NULL, n INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sent_who ON sent (who, at);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


class Pool:
    def __init__(self, path, game):
        self.game = game
        self.lock = threading.RLock()
        self.db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.executescript('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;' + SCHEMA)
        self.db.execute('INSERT OR IGNORE INTO meta VALUES (?, ?)', ('salt', secrets.token_hex(32)))
        self.salt = bytes.fromhex(self.one("SELECT value FROM meta WHERE key = 'salt'"))
        self.publish()

    def one(self, sql, *a):
        row = self.db.execute(sql, a).fetchone()
        return row[0] if row else None

    def sender(self, ip):
        """A stand-in for an address; an IPv6 household is its /56."""
        try:
            a = ipaddress.ip_address(ip)
            if a.version == 6:
                a = a.ipv4_mapped or ipaddress.IPv6Network((int(a), 56), strict=False)
            ip = str(a)
        except ValueError:
            ip = '?'
        return hmac.new(self.salt, ip.encode(), 'sha256').hexdigest()[:12]

    # -- what players get

    def publish(self):
        """Lay the approved fixes over each other, oldest decision first, so that
        the newest wins and taking any one back gives what the others say."""
        out = {k: {} for k in ('names', 'aliases', 'dropped', 'images', 'added', 'hidden')}

        def put(field, entry, s, value=None):
            out[field].setdefault(entry, []).append(s if value is None else value)

        def take(field, entry, match):
            left = [x for x in out[field].get(entry, []) if not match(x)]
            if left:
                out[field][entry] = left
            else:
                out[field].pop(entry, None)

        for f in self.db.execute("SELECT * FROM fixes WHERE state = 'approved' ORDER BY seq"):
            e, s = f['entry'], f['value']
            if f['kind'] == 'name':
                out['names'][e] = {'to': s, 'keepOld': bool(f['keep_old'])}
            elif f['kind'] == 'alias':
                take('dropped', e, lambda x: same(x, s))
                put('aliases', e, s)
            elif f['kind'] == 'dropped':
                take('aliases', e, lambda x: same(x, s))
                put('dropped', e, s)
            elif f['kind'] == 'image':
                take('added', e, lambda x: x['url'] == s)
                put('images', e, s)
            elif f['kind'] == 'added':
                take('images', e, lambda x: x == s)
                put('added', e, s, {'url': s, 'credit': f['credit']})
            else:
                out['hidden'][e] = {'reason': s}
        self.fixes = out
        self.body = json.dumps({'fixes': out}, separators=(',', ':')).encode()
        self.etag = '"%s"' % hashlib.sha256(self.body).hexdigest()[:20]

    # -- putting corrections in

    def check(self, item):
        """-> (entry, kind, value, norm, keep_old, credit, note), or Refused."""
        if not isinstance(item, dict):
            raise Refused('That is not a correction.')
        kind, entry, value = item.get('kind'), item.get('id'), item.get('value')
        if kind not in KINDS or not isinstance(entry, str) or not isinstance(value, str):
            raise Refused('That is not a correction.')
        e = self.game.entries.get(entry)
        if not e:
            raise Refused('The game has no such entry.')
        keep_old, credit, note = 0, '', ''
        now = self.fixes['names'].get(entry)
        added = [i['url'] for i in self.fixes['added'].get(entry, [])]
        if kind == 'name':
            value = name_text(value, MAX_NAME)
            keep_old = int(item.get('keepOld') is True)
            norm = value                    # a change of capitals is a change
            if value == (now['to'] if now else e['name']):
                raise Refused('That is its name already.')
        elif kind == 'alias':
            value = name_text(value, MAX_ALIAS)
            norm = value.lower()
            gone = self.fixes['dropped'].get(entry, [])
            if has([a for a in e['aliases'] if not has(gone, a)] + self.fixes['aliases'].get(entry, [])
                   + [now['to'] if now else e['name']], value):
                raise Refused('That is accepted already.')
        elif kind == 'dropped':
            value = text(value, MAX_NAME, NAME_MARKS, 'a name')
            norm = value.lower()
            known = [e['name']] + e['aliases'] + self.fixes['aliases'].get(entry, []) + ([now['to']] if now else [])
            if not has(known, value):
                raise Refused('That was not accepted anyway.')
        elif kind == 'image':
            norm = value
            if value not in e['images'] and value not in added:
                raise Refused('That entry has no such picture.')
        elif kind == 'added':
            norm = value
            credit = self.game.spare.get((entry, value))
            if credit is None:
                raise Refused('That picture is not one of the spare ones.')
        else:
            norm = ''                       # one report per entry, whatever the reason
            if value not in REASONS:
                raise Refused('That is not a reason.')
            if item.get('note'):
                note = text(item['note'], MAX_NOTE, NOTE_MARKS, 'a note')
        return entry, kind, value, norm, keep_old, credit, note

    def submit(self, items, ip):
        """One answer per item, in order."""
        if not isinstance(items, list) or not 1 <= len(items) <= MAX_ITEMS:
            raise HttpError(400, 'Send 1 to %d corrections.' % MAX_ITEMS)
        who, now, out = self.sender(ip), int(time.time()), []
        with self.lock:
            self.db.execute('BEGIN IMMEDIATE')
            try:
                hour, day = (self.one('SELECT COALESCE(SUM(n), 0) FROM sent WHERE who = ? AND at > ?', who, now - s)
                             for s in (3600, 86400))
                room = max(0, min(PER_HOUR - hour, PER_DAY - day))
                if not room:
                    raise HttpError(429, 'That is a lot of corrections. Try again later.')
                self.game.fresh()
                for i, item in enumerate(items):
                    try:
                        if i >= room:
                            raise Refused('That is a lot of corrections. Try again later.', later=True)
                        out.append(self.add(self.check(item), who, now))
                    except Refused as r:
                        out.append({'state': 'later' if r.later else 'refused', 'why': r.why})
                self.db.execute('DELETE FROM sent WHERE at <= ?', (now - 86400,))
                self.db.execute('INSERT INTO sent VALUES (?, ?, ?)', (who, now, min(len(items), room)))
                self.db.execute('COMMIT')
            except BaseException:
                self.db.execute('ROLLBACK')
                raise
        return out

    def add(self, fix, who, now):
        entry, kind, value, norm, keep_old, credit, note = fix
        old = self.db.execute('SELECT * FROM fixes WHERE entry = ? AND kind = ? AND norm = ? AND keep_old = ?',
                              (entry, kind, norm, keep_old)).fetchone()
        if old and old['state'] != 'waiting':
            return {'state': 'live' if old['state'] == 'approved' else 'declined'}
        token = secrets.token_urlsafe(16)
        if old:
            mine = self.one('SELECT 1 FROM senders WHERE fix = ? AND who = ?', old['id'], who)
            if mine:                        # sent twice: the newest receipt and note count
                self.db.execute('UPDATE senders SET token = ?, note = ? WHERE fix = ? AND who = ?',
                                (digest(token), note, old['id'], who))
            else:
                if old['votes'] >= MAX_SENDERS:
                    return {'state': 'waiting'}
                self.db.execute('UPDATE fixes SET votes = votes + 1 WHERE id = ?', (old['id'],))
                self.db.execute('INSERT INTO senders VALUES (?, ?, ?, ?, ?)', (old['id'], who, digest(token), note, now))
            return {'state': 'waiting', 'token': token}
        if self.one("SELECT COUNT(*) FROM fixes WHERE state = 'waiting'") >= MAX_WAITING:
            raise Refused('The pool is full.', later=True)
        if self.one("SELECT COUNT(*) FROM senders s JOIN fixes f ON f.id = s.fix WHERE s.who = ? AND f.state = 'waiting'",
                    who) >= MAX_WAITING_EACH:
            raise Refused('Enough of yours are waiting.', later=True)
        fid = self.db.execute('INSERT INTO fixes (entry, kind, value, norm, keep_old, credit, votes, at) '
                              'VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
                              (entry, kind, value, norm, keep_old, credit, now)).lastrowid
        self.db.execute('INSERT INTO senders VALUES (?, ?, ?, ?, ?)', (fid, who, digest(token), note, now))
        return {'state': 'waiting', 'token': token}

    def withdraw(self, tokens):
        if not isinstance(tokens, list) or not 1 <= len(tokens) <= MAX_ITEMS or \
                not all(isinstance(t, str) and len(t) < 64 for t in tokens):
            raise HttpError(400, 'Send 1 to %d receipts.' % MAX_ITEMS)
        with self.lock:
            for t in tokens:
                fid = self.one("SELECT s.fix FROM senders s JOIN fixes f ON f.id = s.fix "
                               "WHERE s.token = ? AND f.state = 'waiting'", digest(t))
                if fid is None:
                    continue
                self.db.execute('BEGIN IMMEDIATE')
                self.db.execute('DELETE FROM senders WHERE token = ?', (digest(t),))
                self.db.execute('UPDATE fixes SET votes = votes - 1 WHERE id = ?', (fid,))
                self.db.execute('DELETE FROM fixes WHERE id = ? AND votes < 1', (fid,))
                self.db.execute('COMMIT')

    # -- reviewing

    def counts(self):
        n = dict(self.db.execute('SELECT state, COUNT(*) FROM fixes GROUP BY state').fetchall())
        return {s: n.get(s, 0) for s in STATES}

    def listing(self, state, who, page):
        """A page of the pool, and who has the most waiting."""
        if state not in STATES:
            raise HttpError(400, 'No such list.')
        where, args = 'state = ?', [state]
        if who:
            where += ' AND id IN (SELECT fix FROM senders WHERE who = ?)'
            args.append(who)
        order = 'at, id' if state == 'waiting' else 'seq DESC'
        with self.lock:
            entries = self.game.fresh().entries
            total = self.one('SELECT COUNT(*) FROM fixes WHERE ' + where, *args)
            rows = self.db.execute('SELECT * FROM fixes WHERE %s ORDER BY %s LIMIT ? OFFSET ?' % (where, order),
                                   args + [PAGE, PAGE * page]).fetchall()
            out = []
            for f in rows:
                e = entries.get(f['entry'])
                seen = self.db.execute('SELECT who, note FROM senders WHERE fix = ? ORDER BY at', (f['id'],)).fetchall()
                out.append({'id': f['id'], 'entry': f['entry'], 'kind': f['kind'], 'value': f['value'],
                            'keepOld': bool(f['keep_old']), 'at': f['at'], 'decided': f['decided'],
                            'votes': f['votes'], 'senders': [s['who'] for s in seen],
                            'notes': [s['note'] for s in seen if s['note']],
                            'known': bool(e), 'name': e['name'] if e else f['entry']})
            senders = self.db.execute("SELECT s.who, COUNT(*) FROM senders s JOIN fixes f ON f.id = s.fix "
                                      "WHERE f.state = 'waiting' GROUP BY s.who ORDER BY 2 DESC LIMIT 50").fetchall()
            return {'items': out, 'total': total, 'page': page, 'size': PAGE, 'counts': self.counts(),
                    'senders': [list(s) for s in senders], 'fixes': self.fixes}

    def decide(self, ids, state):
        """Approve, decline, or (waiting) put back. Every one can be changed again."""
        if state not in STATES or not isinstance(ids, list) or not 1 <= len(ids) <= PAGE or \
                not all(type(i) is int for i in ids):
            raise HttpError(400, 'Send up to %d ids and a state.' % PAGE)
        with self.lock:
            self.db.execute('BEGIN IMMEDIATE')
            try:
                seq, n = self.one('SELECT COALESCE(MAX(seq), 0) FROM fixes'), 0
                for i in ids:
                    seq += 1
                    n += self.db.execute('UPDATE fixes SET state = ?, decided = ?, seq = ? WHERE id = ? AND state != ?',
                                         (state, int(time.time()), seq, i, state)).rowcount
                self.db.execute("DELETE FROM fixes WHERE state = 'declined' AND id NOT IN "
                                "(SELECT id FROM fixes WHERE state = 'declined' ORDER BY seq DESC LIMIT ?)",
                                (KEEP_DECLINED,))
                self.db.execute('COMMIT')
            except BaseException:
                self.db.execute('ROLLBACK')
                raise
            self.publish()
            return n

    def decline_sender(self, who):
        with self.lock:
            ids = [r[0] for r in self.db.execute(
                "SELECT f.id FROM fixes f JOIN senders s ON s.fix = f.id WHERE s.who = ? AND f.state = 'waiting' "
                "AND f.votes = 1", (who,))]     # not what somebody else sent too
            return sum(self.decide(ids[i:i + PAGE], 'declined') for i in range(0, len(ids), PAGE))


# ----------------------------------------------------------------------- http

PAGE_HEADERS = {
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; connect-src 'self'; "
                               "style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; "
                               "img-src 'self' https://commons.wikimedia.org https://upload.wikimedia.org; "
                               "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'X-Robots-Tag': 'noindex, nofollow',
}
FILES = {'': ('review.html', 'text/html; charset=utf-8'),
         'review.js': ('review.js', 'text/javascript; charset=utf-8'),
         'review.css': ('review.css', 'text/css; charset=utf-8')}


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    server_version, sys_version = 'pool', ''
    timeout = 15
    pool = None

    def log_message(self, *a):
        pass

    def address_string(self):
        return ''

    def answer(self, code, body=b'', kind='application/json', **headers):
        if not isinstance(body, bytes):
            body = json.dumps(body, separators=(',', ':')).encode()
        self.send_response(code)
        self.send_header('Content-Type', kind)
        if code != 304:
            self.send_header('Content-Length', str(len(body)))
        for k, v in dict({'Cache-Control': 'no-store'}, **headers).items():
            self.send_header(k, v)
        if code >= 400:
            self.close_connection = True
            self.send_header('Connection', 'close')
        self.end_headers()
        if code != 304 and self.command != 'HEAD':
            self.wfile.write(body)

    def body(self):
        """A JSON object from this site's own pages, or HttpError. Asking for a JSON
        content type is what stops a form on another site from posting here."""
        origin, site = self.headers.get('Origin'), self.headers.get('Sec-Fetch-Site')
        if (origin and origin != SITE) or (site and site != 'same-origin'):
            raise HttpError(403, 'Only from the page itself.')
        if (self.headers.get('Content-Type') or '').split(';')[0].strip().lower() != 'application/json':
            raise HttpError(415, 'Send JSON.')
        try:
            size = int(self.headers.get('Content-Length', ''))
        except ValueError:
            raise HttpError(411, 'Say how long it is.')
        if not 0 < size <= MAX_BODY:
            raise HttpError(413, 'That is too much at once.')
        try:
            data = json.loads(self.rfile.read(size).decode('utf-8'))
        except (ValueError, RecursionError):
            raise HttpError(400, 'That is not JSON.')
        if not isinstance(data, dict):
            raise HttpError(400, 'That is not a JSON object.')
        return data

    def run(self, routes):
        try:
            url = urlsplit(self.path)
            fn = routes.get(url.path)
            if not fn:
                raise HttpError(404, 'Nothing here.')
            fn(url)
        except HttpError as e:
            self.answer(e.code, {'error': e.why})
        except Refused as r:
            self.answer(503, {'error': r.why})
        except (BrokenPipeError, ConnectionError, TimeoutError):
            self.close_connection = True
        except Exception as e:      # the kind of mistake, never what was sent
            log('error: %s at line %s' % (type(e).__name__, e.__traceback__ and self.deepest(e.__traceback__)))
            self.answer(500, {'error': 'Something broke.'})

    @staticmethod
    def deepest(tb):
        line = tb.tb_lineno
        while tb:
            if tb.tb_frame.f_code.co_filename == __file__:
                line = tb.tb_lineno
            tb = tb.tb_next
        return line


class PublicHandler(Handler):
    def do_GET(self):
        self.run({PUBLIC + 'fixes': self.fixes})

    do_HEAD = do_GET

    def do_POST(self):
        self.run({PUBLIC + 'corrections': self.corrections, PUBLIC + 'withdraw': self.withdraw})

    def fixes(self, url):
        body, etag = self.pool.body, self.pool.etag
        cache = {'ETag': etag, 'Cache-Control': 'no-cache'}
        # nginx may turn it into a weak one when it compresses
        if (self.headers.get('If-None-Match') or '').removeprefix('W/') == etag:
            return self.answer(304, **cache)
        self.answer(200, body, **cache)

    def corrections(self, url):
        data = self.body()
        self.answer(200, {'results': self.pool.submit(data.get('items'), self.headers.get('X-Pool-IP') or '')})

    def withdraw(self, url):
        self.pool.withdraw(self.body().get('tokens'))
        self.answer(200, {'ok': True})


class ReviewHandler(Handler):
    """Behind nginx's password. Only nginx can open this socket."""

    def do_GET(self):
        routes = {REVIEW + 'api/list': self.list}
        for path in FILES:
            routes[REVIEW + path] = self.file
        self.run(routes)

    do_HEAD = do_GET

    def do_POST(self):
        self.run({REVIEW + 'api/decide': self.decide, REVIEW + 'api/decline-sender': self.decline_sender})

    def file(self, url):
        name, kind = FILES[url.path[len(REVIEW):]]
        with open(os.path.join(HERE, name), 'rb') as f:
            self.answer(200, f.read(), kind, **dict(PAGE_HEADERS, **{'Cache-Control': 'no-cache'}))

    def list(self, url):
        q = {k: v[0] for k, v in parse_qs(url.query[:500]).items()}
        page = int(q['page']) if re.fullmatch(r'\d{1,4}', q.get('page', '')) else 0
        self.answer(200, self.pool.listing(q.get('state', 'waiting'), q.get('sender', '')[:12], page))

    def decide(self, url):
        data = self.body()
        self.answer(200, {'changed': self.pool.decide(data.get('ids'), data.get('state')), 'counts': self.pool.counts()})

    def decline_sender(self, url):
        who = self.body().get('sender')
        if not isinstance(who, str) or not re.fullmatch(r'[0-9a-f]{12}', who):
            raise HttpError(400, 'No such sender.')
        self.answer(200, {'changed': self.pool.decline_sender(who), 'counts': self.pool.counts()})


class Server(ThreadingHTTPServer):
    """On a socket that systemd opened."""
    address_family = socket.AF_UNIX
    daemon_threads = True

    def __init__(self, sock, handler):
        super().__init__('', handler, bind_and_activate=False)
        self.socket.close()
        self.socket = sock
        self.slots = threading.BoundedSemaphore(64)

    def get_request(self):
        conn, _ = self.socket.accept()
        return conn, ('', 0)

    def process_request(self, request, address):
        if not self.slots.acquire(timeout=10):
            return self.shutdown_request(request)
        super().process_request(request, address)

    def process_request_thread(self, request, address):
        try:
            super().process_request_thread(request, address)
        finally:
            self.slots.release()

    def handle_error(self, request, address):
        pass


def serve():
    names = os.environ.get('LISTEN_FDNAMES', '').split(':')
    if os.environ.get('LISTEN_PID') != str(os.getpid()) or sorted(names) != ['public', 'review']:
        sys.exit('needs its two sockets from systemd')
    os.umask(0o077)
    Handler.pool = Pool(os.path.join(STATE_DIR, 'pool.db'), Game(GAME_DIR))
    servers = {}
    for i, name in enumerate(names):
        sock = socket.socket(fileno=3 + i)
        servers[name] = Server(sock, PublicHandler if name == 'public' else ReviewHandler)
    log('pool: %(waiting)d waiting, %(approved)d approved, %(declined)d declined' % Handler.pool.counts())
    threading.Thread(target=servers['review'].serve_forever, daemon=True).start()
    servers['public'].serve_forever()


def counts(path):
    db = sqlite3.connect('file:%s?mode=ro' % path, uri=True)
    n = dict(db.execute('SELECT state, COUNT(*) FROM fixes GROUP BY state').fetchall())
    print('   %d waiting, %d approved, %d declined' % tuple(n.get(s, 0) for s in STATES))


if __name__ == '__main__':
    if sys.argv[1:] == ['serve']:
        serve()
    elif len(sys.argv) == 3 and sys.argv[1] == 'counts':
        counts(sys.argv[2])
    else:
        sys.exit(__doc__)
