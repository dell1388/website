#!/usr/bin/env python3
"""
Baby names backend: public head-to-head voting + private Ben/Sarah rankers.

Standard library only. The data lives in a checkout of the private
dell1388/baby-names repo (names.json, rankings.json, public.json); every
change is written to disk at once and committed + pushed on a timer.

  app.py serve                 run the API (systemd does this)
  app.py set-password USER     create/replace a login (prompts)
  app.py sync                  commit + push now, then exit

Config: /etc/baby-names/config.json (override with BABY_NAMES_CONFIG).
"""

import base64
import getpass
import hashlib
import hmac
import json
import math
import os
import random
import re
import secrets
import subprocess
import sys
import threading
import time
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

CONFIG_PATH = os.environ.get('BABY_NAMES_CONFIG', '/etc/baby-names/config.json')
API = '/baby-names/api'
USERS = ('ben', 'sarah')
GENDERS = ('girl', 'boy')
ALL_GENDERS = ('girl', 'boy', 'unisex')
STATUSES = ('family', 'pending', 'public')
ELO_START = 1500.0
ELO_K = 32.0
SESSION_DAYS = 60
MAX_PENDING = 300      # public suggestions waiting for review
MAX_NAMES = 3000
NAME_RE = re.compile(r"^[^\W\d_]+(?:[ '\-][^\W\d_]+)*$", re.UNICODE)


def log(*a):
    print(time.strftime('%Y-%m-%d %H:%M:%S'), *a, flush=True)


# --------------------------------------------------------------------- config

def load_config():
    with open(CONFIG_PATH) as f:
        cfg = json.load(f)
    cfg.setdefault('repo', '/var/lib/baby-names/repo')
    cfg.setdefault('port', 8787)
    cfg.setdefault('sync_seconds', 300)
    cfg.setdefault('users', {})
    return cfg


def save_config(cfg):
    os.makedirs(os.path.dirname(CONFIG_PATH), exist_ok=True)
    tmp = CONFIG_PATH + '.tmp'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        json.dump(cfg, f, indent=2)
    os.replace(tmp, CONFIG_PATH)


def hash_password(pw, salt=None):
    salt = salt or secrets.token_hex(16)
    h = hashlib.pbkdf2_hmac('sha256', pw.encode(), bytes.fromhex(salt), 200_000).hex()
    return {'salt': salt, 'hash': h}


def check_password(cfg, user, pw):
    rec = cfg['users'].get(user)
    if not rec:
        hash_password(pw)  # same cost either way
        return False
    return hmac.compare_digest(hash_password(pw, rec['salt'])['hash'], rec['hash'])


# ---------------------------------------------------------------------- names

def tidy_name(raw):
    """'  mary-jane ' -> 'Mary-Jane'. Mixed case typed by a person is kept."""
    s = re.sub(r'\s+', ' ', str(raw or '')).strip()
    if s == s.lower() or s == s.upper():
        s = re.sub(r"[^\W\d_]+", lambda m: m.group(0)[:1].upper() + m.group(0)[1:].lower(), s)
    return s


def valid_name(s):
    return 1 <= len(s) <= 30 and bool(NAME_RE.match(s))


def covers(gender, list_gender):
    return gender == list_gender or gender == 'unisex'


def low_spot(n, block=1):
    """Where to insert `block` names into a list of `n` so that they sit in
    the middle of the bottom quartile (87.5% of the way down)."""
    return max(0, min(n, math.floor(0.875 * (n + block) - block / 2 + 0.5)))


def fold_bottom(lst):
    """Lists used to keep a separate, unsorted bottom bin. Move its names, in
    order, to the middle of the bottom quartile."""
    low = lst.pop('bottom', None) or []
    if low:
        at = low_spot(len(lst['sorted']), len(low))
        lst['sorted'][at:at] = low
    return len(low)


# ---------------------------------------------------------------------- store

class Store:
    """All state in memory, mirrored to the repo checkout on every change."""

    def __init__(self, cfg):
        self.cfg = cfg
        self.repo = cfg['repo']
        self.lock = threading.RLock()
        self.pending_msgs = []
        self.load()

    # -- files
    def path(self, name):
        return os.path.join(self.repo, name)

    def read_json(self, name, default):
        try:
            with open(self.path(name)) as f:
                return json.load(f)
        except FileNotFoundError:
            return default

    def load(self):
        with self.lock:
            self.names = self.read_json('names.json', [])
            self.rankings = self.read_json('rankings.json', {})
            self.public = self.read_json('public.json', {})
            old_ranks = self.migrate()
            split = self.split_ratings()
            folded = self.normalize()
            if old_ranks:
                self.save('migrate names.json ranks into rankings.json')
            if split:
                self.save('separate public scores for each list')
            if folded:
                self.save('moved %d bottom-bin names into the sorted lists' % folded)

    def migrate(self):
        """Old format kept ranks inline: {"ranks": {"benGirl": 3, ...}}."""
        if not any('ranks' in n for n in self.names):
            return False
        lists = {}
        for n in self.names:
            for key, rank in (n.pop('ranks', None) or {}).items():
                m = re.match(r'^(ben|sarah)(Girl|Boy)$', key)
                if m:
                    lists.setdefault((m.group(1), m.group(2).lower()), []).append((rank, n['name']))
        for (user, g), items in lists.items():
            items.sort()
            self.rankings.setdefault(user, {}).setdefault(g, {})['sorted'] = [nm for _, nm in items]
        for n in self.names:
            n.setdefault('status', 'family')
        log('migrated', len(self.names), 'names,', sum(len(v) for v in lists.values()), 'ranks')
        return True

    def split_ratings(self):
        """Public scores used to be one per name, {"Quinn": {"r": ..}}; now each
        list has its own, {"girl": {"Quinn": {"r": ..}}, "boy": {..}}. A unisex
        name starts both lists from the score it had."""
        old = self.public.get('ratings') or {}
        flat = {nm: r for nm, r in old.items() if isinstance(r, dict) and 'r' in r}
        if not flat:
            return False
        gender = {n['name']: n.get('gender') for n in self.names if n.get('name')}
        new = {g: dict(old.get(g) or {}) for g in GENDERS}
        for nm, r in flat.items():
            for g in GENDERS:
                if covers(gender.get(nm), g):
                    new[g].setdefault(nm, dict(r))
        self.public['ratings'] = new
        return True

    def normalize(self):
        """Repair anything a hand edit could break; idempotent. Returns how
        many names it moved out of old bottom bins."""
        folded = 0
        seen, clean = set(), []
        for n in self.names:
            if not isinstance(n, dict) or not n.get('name'):
                continue
            key = n['name'].lower()
            if key in seen:
                continue
            seen.add(key)
            if n.get('gender') not in ALL_GENDERS:
                n['gender'] = 'unisex'
            if n.get('status') not in STATUSES:
                n['status'] = 'family'
            clean.append(n)
        self.names = sorted(clean, key=lambda n: n['name'].lower())
        by = {n['name']: n for n in self.names}
        for u in USERS:
            ur = self.rankings.setdefault(u, {})
            ur.setdefault('stats', {}).setdefault('comparisons', 0)
            for g in GENDERS:
                lst = ur.setdefault(g, {})
                ok = lambda nm: nm in by and by[nm]['status'] == 'family' and covers(by[nm]['gender'], g)
                taken = set()
                for part in ('sorted', 'bottom'):
                    keep = []
                    for nm in lst.get(part, []):
                        if ok(nm) and nm not in taken:
                            keep.append(nm)
                            taken.add(nm)
                    lst[part] = keep
                folded += fold_bottom(lst)
        ratings = self.public.setdefault('ratings', {})
        for g in GENDERS:
            lst = ratings.setdefault(g, {})
            for nm in list(lst):
                if nm not in by:
                    del lst[nm]
        self.public.setdefault('votes', 0)
        return folded

    def save(self, msg=None):
        with self.lock:
            if msg:
                self.pending_msgs.append(msg)
            self.write('names.json', self.dump_names())
            self.write('rankings.json', json.dumps(self.rankings, indent=2, ensure_ascii=False) + '\n')
            self.write('public.json', self.dump_public())

    def write(self, name, text):
        p = self.path(name)
        tmp = p + '.tmp'
        with open(tmp, 'w') as f:
            f.write(text)
        os.replace(tmp, p)

    def dump_names(self):
        # One name per line, like the original file - readable git diffs.
        order = ('name', 'gender', 'status', 'origin', 'meaning', 'syllables', 'addedBy', 'added')
        rows = []
        for n in self.names:
            o = {k: n[k] for k in order if k in n}
            o.update({k: v for k, v in n.items() if k not in o})
            rows.append('  ' + json.dumps(o, ensure_ascii=False))
        return '[\n' + ',\n'.join(rows) + '\n]\n'

    def dump_public(self):
        lists = []
        for g in GENDERS:
            r = self.public['ratings'][g]
            rows = ['      %s: %s' % (json.dumps(k, ensure_ascii=False), json.dumps(r[k]))
                    for k in sorted(r, key=str.lower)]
            lists.append('    "%s": {\n%s\n    }' % (g, ',\n'.join(rows)))
        return ('{\n  "votes": %d,\n  "ratings": {\n%s\n  }\n}\n'
                % (self.public['votes'], ',\n'.join(lists)))

    # -- lookups
    def find(self, name):
        key = str(name or '').strip().lower()
        for n in self.names:
            if n['name'].lower() == key:
                return n
        return None

    def rating(self, name, g):
        """A name's public score in one list. When a name joins a second list
        (girl -> unisex), it starts there from the score it already has."""
        lists = self.public['ratings']
        if name not in lists[g]:
            other = lists[GENDERS[1 - GENDERS.index(g)]].get(name)
            return dict(other) if other else {'r': ELO_START, 'w': 0, 'l': 0}
        return lists[g][name]

    def list_view(self, lst):
        # `bottom` is always empty; pages loaded before the bin was removed read it.
        return {'sorted': lst['sorted'], 'bottom': []}

    # -- public actions
    def public_view(self):
        with self.lock:
            out = []
            for n in self.names:
                scores = {}
                for g in GENDERS:
                    if covers(n['gender'], g):
                        r = self.rating(n['name'], g)
                        scores[g] = {'r': round(r.get('r', ELO_START), 1), 'w': r.get('w', 0), 'l': r.get('l', 0)}
                out.append({
                    'name': n['name'], 'gender': n['gender'],
                    'origin': n.get('origin'), 'meaning': n.get('meaning'),
                    'new': n['status'] == 'pending',
                    'scores': scores,
                    # For pages loaded before each list had its own score.
                    **next(iter(scores.values())),
                })
            return {'names': out, 'votes': self.public['votes']}

    def vote(self, winner, loser, g=None):
        with self.lock:
            a, b = self.find(winner), self.find(loser)
            if not a or not b or a is b:
                raise ApiError(400, 'unknown names')
            shared = [x for x in GENDERS if covers(a['gender'], x) and covers(b['gender'], x)]
            if g is None and len(shared) == 1:   # an older page; only one list it can be
                g = shared[0]
            if g not in shared:
                raise ApiError(400, 'Please reload the page to keep voting.')
            ra, rb = self.rating(a['name'], g), self.rating(b['name'], g)
            self.public['ratings'][g].update({a['name']: ra, b['name']: rb})
            exp = 1.0 / (1.0 + 10 ** ((rb['r'] - ra['r']) / 400.0))
            delta = ELO_K * (1.0 - exp)
            ra['r'] = round(ra['r'] + delta, 2)
            rb['r'] = round(rb['r'] - delta, 2)
            ra['w'] += 1
            rb['l'] += 1
            self.public['votes'] += 1
            self.save()
            return {'delta': round(delta, 1)}

    def add_name(self, raw, gender, by, status, origin=None, meaning=None):
        name = tidy_name(raw)
        if not valid_name(name):
            raise ApiError(400, 'Names can only use letters, spaces, hyphens and apostrophes (max 30).')
        if gender not in ALL_GENDERS:
            raise ApiError(400, 'Pick girl, boy or unisex.')
        with self.lock:
            existing = self.find(name)
            if existing:
                if status == 'family' and existing['status'] != 'family':
                    existing['status'] = 'family'
                    self.save('%s promoted %s' % (by, existing['name']))
                    return {'name': existing['name'], 'existed': True, 'promoted': True}
                return {'name': existing['name'], 'existed': True}
            if status == 'pending' and (sum(1 for x in self.names if x['status'] == 'pending') >= MAX_PENDING
                                        or len(self.names) >= MAX_NAMES):
                raise ApiError(429, 'The suggestion box is full right now - try again later.')
            n = {'name': name, 'gender': gender, 'status': status,
                 'addedBy': by, 'added': date.today().isoformat()}
            if origin:
                n['origin'] = str(origin)[:40]
            if meaning:
                n['meaning'] = str(meaning)[:80]
            self.names.append(n)
            self.normalize()
            self.save('%s added %s' % (by, name))
            return {'name': name, 'existed': False}

    # -- private actions
    def private_view(self, user):
        with self.lock:
            return {
                'me': user,
                'names': self.names,
                'rankings': {u: dict(self.rankings[u], **{g: self.list_view(self.rankings[u][g]) for g in GENDERS})
                             for u in USERS},
                'public': self.public_view(),
            }

    def place(self, user, gender, name, position, after, comparisons):
        """Insert a name into one of the user's lists.

        `after` is the name it was judged to come right after (None = top),
        so the insert stays correct even if the list changed in another tab
        since the page loaded. Placing an already-placed name is a no-op.
        """
        if gender not in GENDERS:
            raise ApiError(400, 'bad list')
        with self.lock:
            lst = self.rankings[user][gender]
            n = self.find(name)
            if not n or n['status'] != 'family' or not covers(n['gender'], gender):
                raise ApiError(400, 'That name is not in this list.')
            if n['name'] in lst['sorted']:
                return {'ok': True, 'already': True, 'list': self.list_view(lst)}
            if position == 'bottom':   # an older page, from when there was a bin
                lst['sorted'].insert(low_spot(len(lst['sorted'])), n['name'])
            else:
                if after is not None and after in lst['sorted']:
                    pos = lst['sorted'].index(after) + 1
                elif after is None:
                    pos = 0
                else:
                    try:
                        pos = int(position)
                    except (TypeError, ValueError):
                        raise ApiError(400, 'bad position')
                    pos = max(0, min(pos, len(lst['sorted'])))
                lst['sorted'].insert(pos, n['name'])
            try:
                comparisons = max(0, min(int(comparisons or 0), 50))
            except (TypeError, ValueError):
                comparisons = 0
            self.rankings[user]['stats']['comparisons'] += comparisons
            self.save()
            return {'ok': True, 'list': self.list_view(lst)}

    def rerank(self, user, gender, name, comparisons=0):
        """Take a name out of a list. Undo also takes back its `comparisons`."""
        if gender not in GENDERS:
            raise ApiError(400, 'bad list')
        with self.lock:
            lst = self.rankings[user][gender]
            if name in lst['sorted']:
                lst['sorted'].remove(name)
                try:
                    back = max(0, min(int(comparisons or 0), 50))
                except (TypeError, ValueError):
                    back = 0
                stats = self.rankings[user]['stats']
                stats['comparisons'] = max(0, stats['comparisons'] - back)
                self.save()
            return {'ok': True}

    def update_name(self, user, name, fields):
        with self.lock:
            n = self.find(name)
            if not n:
                raise ApiError(404, 'unknown name')
            if 'gender' in fields:
                if fields['gender'] not in ALL_GENDERS:
                    raise ApiError(400, 'bad gender')
                n['gender'] = fields['gender']
            if 'status' in fields:
                if fields['status'] not in STATUSES:
                    raise ApiError(400, 'bad status')
                n['status'] = fields['status']
            for k, limit in (('origin', 40), ('meaning', 80)):
                if k in fields:
                    v = str(fields[k] or '').strip()[:limit]
                    if v:
                        n[k] = v
                    else:
                        n.pop(k, None)
            self.normalize()
            self.save('%s edited %s' % (user, n['name']))
            return {'ok': True}

    def delete_name(self, user, name):
        with self.lock:
            n = self.find(name)
            if not n:
                raise ApiError(404, 'unknown name')
            self.names.remove(n)
            self.normalize()
            self.save('%s deleted %s' % (user, n['name']))
            return {'ok': True}


# ------------------------------------------------------------------------ git

class Git:
    def __init__(self, store):
        self.store = store
        self.repo = store.repo
        self.last_error = None
        self.last_sync = None

    def run(self, *args, check=True):
        env = dict(os.environ)
        key = self.store.cfg.get('git_ssh_key')
        if key:
            env['GIT_SSH_COMMAND'] = 'ssh -i %s -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new' % key
        p = subprocess.run(['git', '-C', self.repo] + list(args), env=env,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=120)
        if check and p.returncode != 0:
            raise RuntimeError('git %s: %s' % (' '.join(args), p.stdout.strip()[-400:]))
        return p

    def sync(self):
        """Commit local changes, merge the remote (ours wins on a clash), push."""
        s = self.store
        with s.lock:
            try:
                s.save()
                self.run('add', 'names.json', 'rankings.json', 'public.json')
                if self.run('diff', '--cached', '--quiet', check=False).returncode != 0:
                    msgs = s.pending_msgs[-6:] or ['rankings and votes']
                    more = len(s.pending_msgs) - len(msgs)
                    msg = 'app: ' + '; '.join(msgs) + (' (+%d more)' % more if more > 0 else '')
                    self.run('commit', '-q', '-m', msg)
                s.pending_msgs = []
                head = self.run('rev-parse', 'HEAD').stdout.strip()
                self.run('fetch', '-q', 'origin')
                branch = self.run('rev-parse', '--abbrev-ref', 'HEAD').stdout.strip()
                remote = 'origin/' + branch
                if self.run('merge-base', '--is-ancestor', remote, 'HEAD', check=False).returncode != 0:
                    m = self.run('merge', '-q', '--no-edit', '-X', 'ours', remote, check=False)
                    if m.returncode != 0:
                        self.run('merge', '--abort', check=False)
                        raise RuntimeError('merge failed: ' + m.stdout.strip()[-300:])
                    try:
                        s.load()  # picks up hand edits made on GitHub
                    except ValueError as e:
                        self.run('reset', '-q', '--hard', head)
                        s.load()
                        raise RuntimeError('remote edit broke the JSON, kept local copy: %s' % e)
                    s.save()
                    self.run('add', 'names.json', 'rankings.json', 'public.json')
                    if self.run('diff', '--cached', '--quiet', check=False).returncode != 0:
                        self.run('commit', '-q', '-m', 'app: tidy after merge')
                if self.run('rev-list', '--count', remote + '..HEAD').stdout.strip() != '0':
                    self.run('push', '-q', 'origin', 'HEAD:' + branch)
                self.last_error = None
                self.last_sync = time.time()
            except Exception as e:  # keep serving; retry next round
                self.last_error = str(e)
                log('sync failed:', e)

    def loop(self, seconds):
        while True:
            time.sleep(seconds)
            self.sync()


# ------------------------------------------------------------------------ http

class ApiError(Exception):
    def __init__(self, status, msg):
        super().__init__(msg)
        self.status = status


class Limiter:
    """Per-IP sliding window: allow `n` hits per `window` seconds."""

    def __init__(self, n, window):
        self.n, self.window = n, window
        self.hits = {}
        self.lock = threading.Lock()

    def count(self, key):
        now = time.time()
        with self.lock:
            return sum(1 for t in self.hits.get(key, []) if now - t < self.window)

    def hit(self, ip):
        now = time.time()
        with self.lock:
            q = [t for t in self.hits.get(ip, []) if now - t < self.window]
            if len(q) >= self.n:
                self.hits[ip] = q
                return False
            q.append(now)
            self.hits[ip] = q
            if len(self.hits) > 5000:
                self.hits = {k: v for k, v in self.hits.items() if v and now - v[-1] < self.window}
            return True


class DailyCap:
    """Per-key counter that resets each UTC day; O(1) memory per key."""

    def __init__(self, n):
        self.n, self.day, self.counts = n, None, {}
        self.lock = threading.Lock()

    def hit(self, key):
        today = time.strftime('%Y-%m-%d', time.gmtime())
        with self.lock:
            if today != self.day:
                self.day, self.counts = today, {}
            c = self.counts.get(key, 0)
            if c >= self.n:
                return False
            self.counts[key] = c + 1
            return True


VOTES = Limiter(40, 60)
VOTES_DAY = DailyCap(1500)
ADDS = Limiter(15, 3600)
LOGINS = Limiter(10, 900)      # attempts per IP
FAILS = Limiter(30, 3600)      # failed attempts per username, from anywhere


def make_handler(store, git, cfg):
    secret = cfg['secret'].encode()
    users = {'mtime': None, 'map': cfg['users']}

    def current_users():
        # Pick up `app.py set-password` without a restart.
        try:
            m = os.stat(CONFIG_PATH).st_mtime
            if m != users['mtime']:
                users['map'] = load_config()['users']
                users['mtime'] = m
        except (OSError, ValueError) as e:
            log('config reload failed:', e)
        return users['map']

    def mac_for(user, exp):
        # The password's salt is part of the signature, so a new password
        # invalidates every existing session for that user.
        rec = current_users().get(user)
        if not rec:
            return None
        body = '%s|%s|%s' % (user, exp, rec['salt'])
        return hmac.new(secret, body.encode(), hashlib.sha256).hexdigest()

    def sign(user, exp):
        return base64.urlsafe_b64encode(('%s|%d|%s' % (user, exp, mac_for(user, exp))).encode()).decode()

    def verify(token):
        try:
            user, exp, mac = base64.urlsafe_b64decode(token.encode()).decode().split('|')
            good = mac_for(user, exp)
            if good and hmac.compare_digest(mac, good) and int(exp) > time.time():
                return user
        except Exception:
            pass
        return None

    class Handler(BaseHTTPRequestHandler):
        server_version = 'baby-names'
        protocol_version = 'HTTP/1.1'

        def log_message(self, fmt, *a):
            pass

        def ip(self):
            if self.client_address[0] in ('127.0.0.1', '::1'):
                return self.headers.get('X-Real-IP') or self.client_address[0]
            return self.client_address[0]

        def user(self):
            for part in (self.headers.get('Cookie') or '').split(';'):
                k, _, v = part.strip().partition('=')
                if k == 'bn_session':
                    return verify(v)
            return None

        def send(self, status, obj, cookie=None):
            body = json.dumps(obj, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            if status >= 400:
                self.send_header('Connection', 'close')
                self.close_connection = True
            if cookie is not None:
                self.send_header('Set-Cookie', cookie)
            self.end_headers()
            self.wfile.write(body)

        def body(self):
            try:
                n = int(self.headers.get('Content-Length') or 0)
            except ValueError:
                raise ApiError(400, 'bad length')
            if n < 0:
                raise ApiError(400, 'bad length')
            if n > 8192:
                raise ApiError(413, 'too big')
            if (self.headers.get('Content-Type') or '').split(';')[0].strip().lower() != 'application/json':
                raise ApiError(415, 'json only')
            try:
                b = json.loads(self.rfile.read(n) or b'{}')
            except ValueError:
                raise ApiError(400, 'bad json')
            if not isinstance(b, dict):
                raise ApiError(400, 'bad json')
            return b

        def route(self, method):
            path = urlparse(self.path).path
            if not path.startswith(API + '/'):
                raise ApiError(404, 'not found')
            path = path[len(API):]
            ip = self.ip()

            # ---- public
            if method == 'GET' and path == '/names':
                return self.send(200, store.public_view())
            if method == 'POST' and path == '/vote':
                if not VOTES.hit(ip) or not VOTES_DAY.hit(ip):
                    raise ApiError(429, 'Slow down a little!')
                b = self.body()
                return self.send(200, store.vote(b.get('winner'), b.get('loser'), b.get('list')))
            if method == 'POST' and path == '/add':
                if not ADDS.hit(ip):
                    raise ApiError(429, 'That is a lot of names - try again later.')
                b = self.body()
                return self.send(200, store.add_name(b.get('name'), b.get('gender'), 'public', 'pending'))
            if method == 'GET' and path == '/me':
                return self.send(200, {'user': self.user()})
            if method == 'POST' and path == '/login':
                b = self.body()
                if not LOGINS.hit(ip):
                    raise ApiError(429, 'Too many tries - wait 15 minutes.')
                u = str(b.get('user') or '').strip().lower()[:40]
                pw = str(b.get('password') or '')[:200]
                # Same message, same work and same limits whether or not the
                # username exists, so the form can't be used to find accounts.
                if FAILS.count(u) >= FAILS.n:
                    raise ApiError(429, 'Too many tries - try again in an hour.')
                if not check_password({'users': current_users()}, u, pw):
                    FAILS.hit(u)
                    log('failed login for %r from %s' % (u, ip))
                    raise ApiError(401, 'Wrong username or password.')
                exp = int(time.time()) + SESSION_DAYS * 86400
                cookie = ('bn_session=%s; Path=/baby-names/; Max-Age=%d; HttpOnly; Secure; SameSite=Strict'
                          % (sign(u, exp), SESSION_DAYS * 86400))
                return self.send(200, {'user': u}, cookie)
            if method == 'POST' and path == '/logout':
                return self.send(200, {'ok': True},
                                 'bn_session=; Path=/baby-names/; Max-Age=0; HttpOnly; Secure; SameSite=Strict')

            # ---- private
            if not path.startswith('/private/'):
                raise ApiError(404, 'not found')
            u = self.user()
            if not u:
                raise ApiError(401, 'Log in first.')
            if method == 'GET' and path == '/private/state':
                out = store.private_view(u)
                out['sync'] = {'error': git.last_error, 'at': git.last_sync}
                return self.send(200, out)
            if method != 'POST':
                raise ApiError(404, 'not found')
            b = self.body()
            if path == '/private/place':
                return self.send(200, store.place(u, b.get('gender'), b.get('name'), b.get('position'),
                                                  b.get('after'), b.get('comparisons')))
            if path == '/private/rerank':
                return self.send(200, store.rerank(u, b.get('gender'), b.get('name'), b.get('comparisons')))
            if path == '/private/add':
                return self.send(200, store.add_name(b.get('name'), b.get('gender'), u, 'family',
                                                     b.get('origin'), b.get('meaning')))
            if path == '/private/update':
                fields = {k: b[k] for k in ('gender', 'status', 'origin', 'meaning') if k in b}
                return self.send(200, store.update_name(u, b.get('name'), fields))
            if path == '/private/delete':
                return self.send(200, store.delete_name(u, b.get('name')))
            if path == '/private/sync':
                git.sync()
                return self.send(200, {'error': git.last_error, 'at': git.last_sync})
            raise ApiError(404, 'not found')

        def handle_method(self, method):
            try:
                self.route(method)
            except ApiError as e:
                self.send(e.status, {'error': str(e)})
            except Exception as e:
                log('error', method, self.path, repr(e))
                self.send(500, {'error': 'Server error.'})

        def do_GET(self):
            self.handle_method('GET')

        def do_POST(self):
            self.handle_method('POST')

    return Handler


def watch_self(git):
    """A deploy replaces this file; save, push, and let systemd restart us."""
    me = os.path.abspath(__file__)
    start = os.stat(me).st_mtime
    while True:
        time.sleep(10)
        try:
            if os.stat(me).st_mtime != start:
                log('code changed, restarting')
                git.sync()
                os._exit(0)
        except FileNotFoundError:
            pass


def serve():
    cfg = load_config()
    if not cfg.get('secret'):
        cfg['secret'] = secrets.token_hex(32)
        save_config(cfg)
    if not os.path.isdir(os.path.join(cfg['repo'], '.git')):
        sys.exit('No git checkout at %s - see baby-names/server/setup.sh' % cfg['repo'])
    store = Store(cfg)
    git = Git(store)
    git.sync()
    threading.Thread(target=git.loop, args=(cfg['sync_seconds'],), daemon=True).start()
    threading.Thread(target=watch_self, args=(git,), daemon=True).start()
    srv = ThreadingHTTPServer(('127.0.0.1', int(cfg['port'])), make_handler(store, git, cfg))
    log('listening on 127.0.0.1:%s, data in %s' % (cfg['port'], cfg['repo']))
    try:
        srv.serve_forever()
    finally:
        git.sync()


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'serve'
    if cmd == 'serve':
        serve()
    elif cmd == 'set-password':
        if len(sys.argv) < 3 or sys.argv[2].lower() not in USERS:
            sys.exit('usage: app.py set-password ben|sarah')
        user = sys.argv[2].lower()
        try:
            cfg = load_config()
        except FileNotFoundError:
            cfg = {'users': {}}
        pw = os.environ.get('BABY_NAMES_PASSWORD') or getpass.getpass('New password for %s: ' % user)
        if len(pw) < 10:
            sys.exit('Use at least 10 characters - this login is open to the internet.')
        cfg.setdefault('users', {})[user] = hash_password(pw)
        cfg.setdefault('secret', secrets.token_hex(32))
        save_config(cfg)
        print('Password set for', user)
    elif cmd == 'sync':
        cfg = load_config()
        store = Store(cfg)
        git = Git(store)
        git.sync()
        print('error: ' + git.last_error if git.last_error else 'synced')
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main()
