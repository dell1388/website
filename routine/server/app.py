#!/usr/bin/env python3
"""
Routine tracker backend for benpewitt.com/routine/.

Standard library only. Tracks the habits in /etc/routine/routine.json
(../routine.example.json shows the format), queues nudges
at their times, and takes check-offs from the web page or, through the
Element bot, from chat.

  app.py serve                 run the API (systemd does this)
  app.py set-password          create/replace the page login (prompts)
  app.py say "gym"           run one chat message through the parser
  app.py status                print today's checklist

Config: /etc/routine/config.json (override with ROUTINE_CONFIG).
Data:   SQLite at config "db" (default /var/lib/routine/routine.db).

Element bot (element-bot/ in this repo):
  - nudges are POSTed to the bot's local API (config "bot_send_url",
    "bot_send_token" = the bot's local_api token).
  - the bot's hook POSTs your messages to /routine/api/bot/message
    ({"text", "in_reply_to"}, "Authorization: Bearer <bot_token>", 127.0.0.1
    only) and gets {"handled": true, "reply": ".."} or {"handled": false}.
    A bare "done" in reply to a nudge checks off that nudge's habit.
  - GET /routine/api/bot/nudges + POST /routine/api/bot/nudges/ack are a
    polling alternative for a bot without a local API.
"""

import getpass
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import urllib.request
from datetime import date, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.environ.get('ROUTINE_CONFIG', '/etc/routine/config.json')
# The real habit list lives on the server, outside the (public) repo.
HABITS_PATH = os.environ.get('ROUTINE_HABITS') or next(
    (p for p in ('/etc/routine/routine.json', os.path.join(HERE, '..', 'routine.example.json'))
     if os.path.exists(p)), '/etc/routine/routine.json')
API = '/routine/api'
SESSION_DAYS = 90
NUDGE_GRACE_MIN = 90      # a nudge whose time passed longer ago than this is not sent
NUDGE_STALE_MIN = 120     # an unsent nudge older than this is dropped
HISTORY_DAYS = 28
FILLER = {
    'done', 'did', 'and', 'the', 'i', 'im', 'just', 'finished', 'ok', 'okay',
    'it', 'my', 'got', 'went', 'x', 'yes', 'yep', 'today', 'now', 'all', 'also',
    'with', 'cleaned', 'clean', 'took', 'a', 'had', 'complete', 'completed',
    'check', 'checked', 'off', 'mark', 'log', 'logged', 'too', 'plus', 'then',
}


def log(*a):
    print(time.strftime('%Y-%m-%d %H:%M:%S'), *a, flush=True)


# --------------------------------------------------------------------- config

def load_config():
    try:
        with open(CONFIG_PATH) as f:
            cfg = json.load(f)
    except FileNotFoundError:
        cfg = {}
    cfg.setdefault('port', 8788)
    cfg.setdefault('db', '/var/lib/routine/routine.db')
    return cfg


def save_config(cfg):
    os.makedirs(os.path.dirname(CONFIG_PATH), exist_ok=True)
    tmp = CONFIG_PATH + '.tmp'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        json.dump(cfg, f, indent=2)
    os.replace(tmp, CONFIG_PATH)


def load_habits(path=None):
    with open(path or HABITS_PATH) as f:
        data = json.load(f)
    for h in data['habits']:
        h.setdefault('nudges', [])
        h.setdefault('aliases', [])
        h.setdefault('short', h['name'].lower())
    return data


def hash_password(pw, salt=None):
    salt = salt or secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac('sha256', pw.encode(), bytes.fromhex(salt), 200_000).hex()
    return {'salt': salt, 'hash': h}


def check_password(cfg, pw):
    rec = cfg.get('password')
    if not rec or not isinstance(pw, str):
        return False
    return hmac.compare_digest(hash_password(pw, rec['salt'])['hash'], rec['hash'])


def make_session(cfg):
    exp = int(time.time()) + SESSION_DAYS * 86400
    sig = hmac.new(cfg['secret'].encode(), str(exp).encode(), 'sha256').hexdigest()
    return f'{exp}.{sig}'


def check_session(cfg, token):
    try:
        exp, sig = token.split('.', 1)
        good = hmac.new(cfg['secret'].encode(), exp.encode(), 'sha256').hexdigest()
        return hmac.compare_digest(sig, good) and int(exp) > time.time()
    except (ValueError, AttributeError, KeyError):
        return False


# ------------------------------------------------------------------- tracker

def parse_hhmm(s):
    h, m = s.split(':')
    return int(h), int(m)


def fmt_time(dt):
    return dt.strftime('%I:%M %p').lstrip('0')


class Tracker:
    """All routine logic. `now` is injectable so tests can move the clock."""

    def __init__(self, db_path, habits, clock=None):
        self.habits_cfg = habits
        self.habits = {h['id']: h for h in habits['habits']}
        self.order = [h['id'] for h in habits['habits']]
        self.tz = ZoneInfo(habits.get('tz', 'America/Chicago'))
        self.clock = clock or (lambda: datetime.now(self.tz))
        self.lock = threading.Lock()
        if db_path != ':memory:':
            os.makedirs(os.path.dirname(db_path), exist_ok=True)
        self.db = sqlite3.connect(db_path, check_same_thread=False)
        self.db.executescript('''
            CREATE TABLE IF NOT EXISTS log (
                id INTEGER PRIMARY KEY, habit TEXT NOT NULL, day TEXT NOT NULL,
                at TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'done',
                late INTEGER NOT NULL DEFAULT 0, source TEXT);
            CREATE INDEX IF NOT EXISTS log_habit_day ON log(habit, day);
            CREATE TABLE IF NOT EXISTS nudges (
                id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, habit TEXT,
                day TEXT, text TEXT NOT NULL, created TEXT NOT NULL,
                sent INTEGER NOT NULL DEFAULT 0);
        ''')
        cols = [r[1] for r in self.db.execute('PRAGMA table_info(nudges)')]
        if 'event_id' not in cols:
            self.db.execute('ALTER TABLE nudges ADD COLUMN event_id TEXT')
        self.db.commit()

    def now(self):
        return self.clock().astimezone(self.tz)

    # -- reads
    def entries(self, habit, day):
        cur = self.db.execute(
            'SELECT kind, at, late FROM log WHERE habit=? AND day=? ORDER BY id', (habit, day.isoformat()))
        return cur.fetchall()

    def state_on(self, habit, day):
        """'done', 'late', 'skip' or None."""
        rows = self.entries(habit, day)
        if not rows:
            return None
        kind, _, late = rows[-1]
        if kind == 'skip':
            return 'skip'
        return 'late' if late else 'done'

    def done_on(self, habit, day):
        return self.state_on(habit, day) in ('done', 'late')

    def week_start(self, day):
        return day - timedelta(days=day.weekday())

    def week_count(self, habit, day):
        start = self.week_start(day)
        cur = self.db.execute(
            "SELECT COUNT(DISTINCT day) FROM log WHERE habit=? AND kind='done' AND day>=? AND day<=?",
            (habit, start.isoformat(), (start + timedelta(days=6)).isoformat()))
        return cur.fetchone()[0]

    def last_done(self, habit, before_or_on):
        cur = self.db.execute(
            "SELECT MAX(day) FROM log WHERE habit=? AND kind='done' AND day<=?",
            (habit, before_or_on.isoformat()))
        v = cur.fetchone()[0]
        return date.fromisoformat(v) if v else None

    def due_on(self, habit, day):
        """Is this habit asked of the user on `day`?"""
        h = self.habits[habit]
        if h['kind'] == 'daily':
            return True
        if h['kind'] == 'weekly':
            return self.week_count(habit, day) < h['target'] or self.done_on(habit, day)
        if h['kind'] == 'interval':
            if self.done_on(habit, day) or self.state_on(habit, day) == 'skip':
                return True
            last = self.last_done(habit, day - timedelta(days=1))
            return last is None or (day - last).days >= h['every_days']
        return False

    def days_left_in_week(self, day):
        return 7 - day.weekday()      # including today

    def streak(self, habit, today):
        h = self.habits[habit]
        if h['kind'] == 'daily':
            n, d = 0, today
            if not self.done_on(habit, d) and self.state_on(habit, d) != 'skip':
                d -= timedelta(days=1)          # today isn't over yet
            while True:
                st = self.state_on(habit, d)
                if st == 'done':
                    n += 1
                elif st == 'skip':
                    pass                        # excused days don't break it
                else:
                    break
                d -= timedelta(days=1)
                if n > 3650:
                    break
            return n
        if h['kind'] == 'weekly':
            n, start = 0, self.week_start(today)
            if self.week_count(habit, start) < h['target']:
                start -= timedelta(days=7)      # this week isn't over yet
            while self.week_count(habit, start) >= h['target'] and n < 520:
                n += 1
                start -= timedelta(days=7)
            return n
        if h['kind'] == 'interval':
            # consecutive on-time completions, counted back from the latest
            cur = self.db.execute(
                "SELECT DISTINCT day FROM log WHERE habit=? AND kind='done' AND day<=? ORDER BY day DESC",
                (habit, today.isoformat()))
            days = [date.fromisoformat(r[0]) for r in cur.fetchall()]
            if not days or (today - days[0]).days > h['every_days']:
                return 0
            n = 1
            for a, b in zip(days, days[1:]):
                if (a - b).days > h['every_days']:
                    break
                n += 1
            return n
        return 0

    def item(self, habit, day):
        h = self.habits[habit]
        st = self.state_on(habit, day)
        rows = self.entries(habit, day)
        out = {'id': habit, 'name': h['name'], 'short': h['short'], 'kind': h['kind'],
               'state': st, 'due': self.due_on(habit, day), 'streak': self.streak(habit, day)}
        if rows and rows[-1][0] != 'skip':
            out['at'] = rows[-1][1]
        if h['kind'] == 'weekly':
            out['count'] = self.week_count(habit, day)
            out['target'] = h['target']
        if h['kind'] == 'interval':
            last = self.last_done(habit, day)
            out['last'] = last.isoformat() if last else None
            out['every_days'] = h['every_days']
        if h.get('deadline'):
            out['deadline'] = h['deadline']
        return out

    def today_items(self, day=None):
        day = day or self.now().date()
        return [self.item(hid, day) for hid in self.order]

    def history(self, days=HISTORY_DAYS):
        today = self.now().date()
        out = {}
        for hid in self.order:
            out[hid] = []
            for i in range(days - 1, -1, -1):
                d = today - timedelta(days=i)
                out[hid].append({'day': d.isoformat(), 'state': self.state_on(hid, d),
                                 'due': self.due_on(hid, d)})
        return out

    # -- writes
    def mark(self, habit, kind='done', source='web', day=None):
        now = self.now()
        day = day or now.date()
        h = self.habits[habit]
        late = 0
        if kind == 'done' and h.get('deadline') and day == now.date():
            hh, mm = parse_hhmm(h['deadline'])
            late = int((now.hour, now.minute) > (hh, mm))
        with self.lock:
            self.db.execute('DELETE FROM log WHERE habit=? AND day=?', (habit, day.isoformat()))
            self.db.execute('INSERT INTO log(habit, day, at, kind, late, source) VALUES (?,?,?,?,?,?)',
                            (habit, day.isoformat(), now.isoformat(timespec='seconds'), kind, late, source))
            self.db.commit()
        return late

    def undo(self, habit, day=None):
        day = day or self.now().date()
        with self.lock:
            cur = self.db.execute('DELETE FROM log WHERE habit=? AND day=?', (habit, day.isoformat()))
            self.db.commit()
        return cur.rowcount > 0

    # -- nudges
    def nudge_condition(self, habit, day):
        h = self.habits[habit]
        if self.state_on(habit, day) is not None:
            return False
        if not self.due_on(habit, day):
            return False
        if h['kind'] == 'weekly':
            needed = h['target'] - self.week_count(habit, day)
            return needed > 0 and needed + h.get('slack', 0) >= self.days_left_in_week(day)
        return True

    def render(self, text, habit, day):
        h = self.habits[habit]
        fields = {'today': self.today_line(day, skip=habit)}
        if h['kind'] == 'weekly':
            fields.update(count=self.week_count(habit, day), target=h['target'],
                          days_left=self.days_left_in_week(day))
        return text.format(**fields)

    def check_nudges(self):
        """Queue every nudge whose time has come. Returns how many were added."""
        now = self.now()
        day = now.date()
        added = 0
        for hid in self.order:
            for n in self.habits[hid]['nudges']:
                hh, mm = parse_hhmm(n['at'])
                at = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
                if not (at <= now < at + timedelta(minutes=NUDGE_GRACE_MIN)):
                    continue
                key = f"{hid}:{day.isoformat()}:{n['at']}"
                if self.db.execute('SELECT 1 FROM nudges WHERE key=?', (key,)).fetchone():
                    continue
                if not self.nudge_condition(hid, day):
                    continue
                with self.lock:
                    self.db.execute(
                        'INSERT OR IGNORE INTO nudges(key, habit, day, text, created) VALUES (?,?,?,?,?)',
                        (key, hid, day.isoformat(), self.render(n['text'], hid, day),
                         now.isoformat(timespec='seconds')))
                    self.db.commit()
                added += 1
        return added

    def pending_nudges(self):
        """Unsent nudges that still apply. Ones made moot or stale are dropped."""
        now = self.now()
        out = []
        rows = self.db.execute('SELECT id, habit, day, text, created FROM nudges WHERE sent=0 ORDER BY id').fetchall()
        for nid, habit, day, text, created in rows:
            age = now - datetime.fromisoformat(created)
            moot = habit in self.habits and self.state_on(habit, date.fromisoformat(day)) is not None
            if moot or age > timedelta(minutes=NUDGE_STALE_MIN):
                with self.lock:
                    self.db.execute('UPDATE nudges SET sent=2 WHERE id=?', (nid,))
                    self.db.commit()
                continue
            out.append({'id': nid, 'text': text})
        return out

    def deliver(self, send):
        """Push pending nudges through `send(text) -> event_id`. Returns count sent."""
        n = 0
        for nudge in self.pending_nudges():
            try:
                ev = send(nudge['text'])
            except Exception as e:
                log('could not send nudge:', e)
                break               # bot down; retried next loop until stale
            with self.lock:
                self.db.execute('UPDATE nudges SET sent=1, event_id=? WHERE id=?', (ev, nudge['id']))
                self.db.commit()
            n += 1
        return n

    def habit_for_event(self, event_id):
        if not event_id:
            return None
        row = self.db.execute('SELECT habit FROM nudges WHERE event_id=?', (event_id,)).fetchone()
        return row[0] if row and row[0] in self.habits else None

    def ack(self, ids):
        with self.lock:
            for i in ids:
                self.db.execute('UPDATE nudges SET sent=1 WHERE id=? AND sent=0', (int(i),))
            self.db.commit()

    # -- chat
    def today_line(self, day=None, skip=None):
        day = day or self.now().date()
        parts = []
        for hid in self.order:
            if hid == skip or not self.due_on(hid, day) or self.state_on(hid, day):
                continue
            h = self.habits[hid]
            if h.get('deadline') and day == self.now().date():
                hh, mm = parse_hhmm(h['deadline'])
                now = self.now()
                if (now.hour, now.minute) > (hh, mm):
                    continue                    # too late to do it on time today
            if h['kind'] == 'weekly':
                parts.append(f"{h['short']} ({self.week_count(hid, day)}/{h['target']} this week)")
            else:
                parts.append(h['short'])
        return ('Today: ' + ', '.join(parts) + '.') if parts else ''

    def summary(self):
        now = self.now()
        day = now.date()
        lines = []
        for it in self.today_items(day):
            if not it['due'] and it['kind'] != 'weekly':
                last = it.get('last')
                lines.append(f"- {it['short']}: not due (last {last})")
                continue
            mark = {'done': '✓', 'late': '✓ late', 'skip': 'skipped', None: '○'}[it['state']]
            extra = ''
            if it['kind'] == 'weekly':
                extra = f" ({it['count']}/{it['target']} this week)"
            elif it['streak']:
                extra = f" (streak {it['streak']})"
            lines.append(f"- {it['short']}: {mark}{extra}")
        return '\n'.join(lines)

    def find_habits(self, text):
        """Return (habit ids, leftover words) for a short chat message."""
        t = text.lower().replace('’', "'")
        t = re.sub(r"[^\w' ]+", ' ', t)
        t = ' ' + re.sub(r'\s+', ' ', t).strip() + ' '
        aliases = []
        for hid in self.order:
            for a in self.habits[hid]['aliases']:
                aliases.append((a.lower(), hid))
        aliases.sort(key=lambda x: -len(x[0]))
        found = []
        for a, hid in aliases:
            needle = ' ' + a + ' '
            if needle in t:
                t = t.replace(needle, ' ')
                if hid not in found:
                    found.append(hid)
        leftover = [w for w in t.replace("'", '').split() if w]
        return found, leftover

    def handle_message(self, text, source='chat', in_reply_to=None):
        """Claim a short check-off message. Anything else is left for Claude."""
        if not isinstance(text, str) or len(text) > 80:
            return {'handled': False}
        words = re.sub(r"[^\w ]+", ' ', text.lower()).split()
        if not words:
            return {'handled': False}
        replied = self.habit_for_event(in_reply_to)
        if replied:     # "done" / "skip" / "undo" in reply to a nudge
            short = self.habits[replied]['short']
            if words[0] in ('skip', 'undo') and all(w in FILLER for w in words[1:]):
                text = f"{words[0]} {short}"
            elif all(w in FILLER for w in words):
                text = short
            words = re.sub(r"[^\w ]+", ' ', text.lower()).split()
        if words in (['today'], ['status'], ['routine'], ['checklist']) and not replied:
            return {'handled': True, 'reply': self.summary()}
        cmd = words[0] if words[0] in ('undo', 'skip') else None
        rest = text.split(None, 1)[1] if cmd and len(text.split(None, 1)) > 1 else text
        found, leftover = self.find_habits(rest)
        if not found or any(w not in FILLER for w in leftover):
            return {'handled': False}
        replies = []
        for hid in found:
            h = self.habits[hid]
            if cmd == 'undo':
                ok = self.undo(hid)
                replies.append(f"Took back {h['short']}." if ok else f"Nothing logged for {h['short']} today.")
            elif cmd == 'skip':
                self.mark(hid, 'skip', source)
                replies.append(f"Skipping {h['short']} today.")
            else:
                late = self.mark(hid, 'done', source)
                day = self.now().date()
                msg = f"✓ {h['short']}"
                if late:
                    msg += f" (late, after {fmt_time(datetime.strptime(h['deadline'], '%H:%M'))})"
                if h['kind'] == 'weekly':
                    msg += f", {self.week_count(hid, day)}/{h['target']} this week"
                else:
                    s = self.streak(hid, day)
                    if s > 1:
                        msg += f", streak {s}"
                replies.append(msg)
        left = self.today_line()
        reply = '. '.join(r.rstrip('.') for r in replies) + '.'
        if cmd is None:
            reply += ' ' + (left.replace('Today:', 'Left today:') if left else 'All done today.')
        return {'handled': True, 'reply': reply}


# ---------------------------------------------------------------------- http

def make_handler(cfg, tracker):
    class H(BaseHTTPRequestHandler):
        server_version = 'routine'

        def log_message(self, fmt, *args):
            pass

        def send_json(self, code, obj, headers=None):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(body)))
            for k, v in (headers or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def body(self):
            n = int(self.headers.get('Content-Length') or 0)
            if n > 16384:
                raise ValueError('too big')
            raw = self.rfile.read(n) if n else b'{}'
            data = json.loads(raw or b'{}')
            if not isinstance(data, dict):
                raise ValueError('bad body')
            return data

        def cookie(self, name):
            for part in (self.headers.get('Cookie') or '').split(';'):
                k, _, v = part.strip().partition('=')
                if k == name:
                    return v
            return None

        def web_ok(self):
            return check_session(cfg, self.cookie('routine_session') or '')

        def bot_ok(self):
            tok = cfg.get('bot_token')
            got = (self.headers.get('Authorization') or '').removeprefix('Bearer ').strip()
            local = self.client_address[0] in ('127.0.0.1', '::1')
            proxied = self.headers.get('X-Real-IP') is not None   # nginx sets this
            return bool(tok) and local and not proxied and hmac.compare_digest(got, tok)

        def route(self, method):
            path = urlparse(self.path).path
            if not path.startswith(API + '/'):
                return self.send_json(404, {'error': 'not found'})
            p = path[len(API):]
            try:
                if p.startswith('/bot/'):
                    if not self.bot_ok():
                        return self.send_json(403, {'error': 'forbidden'})
                    if method == 'GET' and p == '/bot/nudges':
                        tracker.check_nudges()
                        return self.send_json(200, {'nudges': tracker.pending_nudges()})
                    if method == 'POST' and p == '/bot/nudges/ack':
                        tracker.ack(self.body().get('ids') or [])
                        return self.send_json(200, {'ok': True})
                    if method == 'POST' and p == '/bot/message':
                        b = self.body()
                        return self.send_json(200, tracker.handle_message(b.get('text'), 'chat', b.get('in_reply_to')))
                    return self.send_json(404, {'error': 'not found'})

                if method == 'POST' and p == '/login':
                    if not check_password(cfg, self.body().get('password')):
                        time.sleep(1)
                        return self.send_json(403, {'error': 'wrong password'})
                    cookie = (f'routine_session={make_session(cfg)}; Path=/routine/; HttpOnly; Secure; '
                              f'SameSite=Strict; Max-Age={SESSION_DAYS * 86400}')
                    return self.send_json(200, {'ok': True}, {'Set-Cookie': cookie})
                if method == 'POST' and p == '/logout':
                    return self.send_json(200, {'ok': True},
                                          {'Set-Cookie': 'routine_session=; Path=/routine/; Max-Age=0'})
                if not self.web_ok():
                    return self.send_json(401, {'error': 'login'})
                if method == 'GET' and p == '/state':
                    now = tracker.now()
                    return self.send_json(200, {
                        'now': now.isoformat(timespec='seconds'), 'today': tracker.today_items(),
                        'history': tracker.history(), 'order': tracker.order})
                if method == 'POST' and p == '/check':
                    b = self.body()
                    hid = b.get('habit')
                    if hid not in tracker.habits:
                        return self.send_json(400, {'error': 'unknown habit'})
                    day = None
                    if b.get('day'):
                        day = date.fromisoformat(b['day'])
                        if not (0 <= (tracker.now().date() - day).days < HISTORY_DAYS):
                            return self.send_json(400, {'error': 'day out of range'})
                    action = b.get('action', 'done')
                    if action == 'undo':
                        tracker.undo(hid, day)
                    elif action in ('done', 'skip'):
                        tracker.mark(hid, action, 'web', day)
                    else:
                        return self.send_json(400, {'error': 'bad action'})
                    return self.send_json(200, {'item': tracker.item(hid, day or tracker.now().date())})
                return self.send_json(404, {'error': 'not found'})
            except (ValueError, json.JSONDecodeError):
                return self.send_json(400, {'error': 'bad request'})

        def do_GET(self):
            self.route('GET')

        def do_POST(self):
            self.route('POST')

    return H


def bot_sender(cfg):
    url, tok = cfg.get('bot_send_url'), cfg.get('bot_send_token')
    if not url or not tok:
        return None

    def send(text):
        req = urllib.request.Request(url, method='POST', data=json.dumps(
            {'text': text, 'source': 'routine'}).encode())
        req.add_header('Content-Type', 'application/json')
        req.add_header('Authorization', 'Bearer ' + tok)
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read() or b'{}').get('event_id')
    return send


def nudge_loop(tracker, send=None):
    while True:
        try:
            n = tracker.check_nudges()
            if n:
                log(f'queued {n} nudge(s)')
            if send:
                sent = tracker.deliver(send)
                if sent:
                    log(f'sent {sent} nudge(s) to the bot')
        except Exception as e:      # keep the loop alive
            log('nudge loop error:', e)
        time.sleep(30)


def serve():
    cfg = load_config()
    for k in ('secret', 'bot_token'):
        if not cfg.get(k):
            sys.exit(f'{k} missing from {CONFIG_PATH}; run setup.sh')
    tracker = Tracker(cfg['db'], load_habits())
    send = bot_sender(cfg)
    if not send:
        log('bot_send_url/bot_send_token not set: nudges wait for the bot to poll')
    threading.Thread(target=nudge_loop, args=(tracker, send), daemon=True).start()
    me = os.path.abspath(__file__)
    started = os.path.getmtime(me)

    def watch():            # restart (via systemd) when a deploy changes the code or habits
        habits_m = os.path.getmtime(HABITS_PATH)
        while True:
            time.sleep(10)
            try:
                if os.path.getmtime(me) != started or os.path.getmtime(HABITS_PATH) != habits_m:
                    log('code or routine.json changed, exiting for restart')
                    os._exit(0)
            except OSError:
                pass
    threading.Thread(target=watch, daemon=True).start()
    srv = ThreadingHTTPServer(('127.0.0.1', cfg['port']), make_handler(cfg, tracker))
    log(f"routine API on 127.0.0.1:{cfg['port']}")
    srv.serve_forever()


def main(argv):
    cmd = argv[1] if len(argv) > 1 else 'serve'
    if cmd == 'serve':
        serve()
    elif cmd == 'set-password':
        cfg = load_config()
        pw = getpass.getpass('New password for /routine/: ')
        if len(pw) < 8 or pw != getpass.getpass('Again: '):
            sys.exit('Passwords differ or shorter than 8 characters.')
        cfg['password'] = hash_password(pw)
        save_config(cfg)
        print('Saved.')
    elif cmd == 'say':
        t = Tracker(load_config()['db'], load_habits())
        print(json.dumps(t.handle_message(' '.join(argv[2:]), 'cli'), indent=2, ensure_ascii=False))
    elif cmd == 'status':
        print(Tracker(load_config()['db'], load_habits()).summary())
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main(sys.argv)
