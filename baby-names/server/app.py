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

Every action is logged with the IP it came from, one JSON object per line, to
/var/lib/baby-names/logs/actions.log (config: "log_dir"): never inside a git
checkout or the web root, never with a password or cookie in it. The visitors
job reads it and shows it on the private /visitors/ pages.

The Admin tab (ben's login only) shows the same log live, and keeps nicknames
for devices and mutes for IPs in /var/lib/baby-names/admin/ips.json (config: "admin_dir"),
readable by this service and root only and outside both git checkouts. Its
leaderboard controls (class Board) keep what they changed in board.json there,
so that every change can be undone.

Public voting: the server draws every matchup (class Booth) and hands it out
under a one-time id. A vote is that id plus "a" or "b", so a page, edited or not,
can only answer a question that it was asked, once.
"""

import base64
import collections
import getpass
import glob
import hashlib
import hmac
import ipaddress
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
from datetime import date, datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

CONFIG_PATH = os.environ.get('BABY_NAMES_CONFIG', '/etc/baby-names/config.json')
API = '/baby-names/api'
USERS = ('ben', 'sarah')
DEVICE_DAYS = 400       # the longest a browser keeps a cookie; renewed on every visit
ADMIN = 'ben'            # the only login that can open the Admin tab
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


try:
    ZONE = ZoneInfo('America/Chicago')      # a day of voting ends at the family's midnight
except Exception:                           # no time zone data on this machine
    ZONE = timezone.utc


def day_of(t):
    return datetime.fromtimestamp(t, ZONE).strftime('%Y-%m-%d')


# ------------------------------------------------------------- who is this IP

def ip_key(ip):
    """What a mute sticks to. An IPv4 address is itself; for IPv6
    it is the /64, since one phone keeps changing the rest of its address."""
    try:
        a = ipaddress.ip_address(str(ip or '').strip())
    except ValueError:
        return ''
    if a.version == 6 and a.ipv4_mapped:
        a = a.ipv4_mapped
    return str(a) if a.version == 4 else str(ipaddress.IPv6Network((int(a), 64), strict=False))


class IpBook:
    """Mutes by ip_key or device, nicknames by device: {"ips": {"1.2.3.4": {"muted": time}},
    "devices": {"0a1b2c3d4e5f": {"nick": .., "muted": time}}}. Nicknames went by IP at first; an
    old one stays on its IP until it is removed."""
    MAX = 5000

    def __init__(self, folder):
        self.lock = threading.Lock()
        self.path = os.path.join(folder, 'ips.json')
        self.data = {'ips': {}}
        try:
            os.makedirs(folder, mode=0o700, exist_ok=True)
            with open(self.path) as f:
                data = json.load(f)
            if not isinstance(data, dict) or not isinstance(data.get('ips'), dict):
                raise ValueError('not the expected shape')
            self.data = data
        except FileNotFoundError:
            pass
        except ValueError:      # never write over something a person may want back
            os.replace(self.path, '%s.broken-%d' % (self.path, time.time()))
            log('admin: ips.json was unreadable, set aside')
        except OSError as e:
            log('admin: cannot use the admin folder:', e)

    def save(self, data):
        """Written first, used after: what the page shows is what is on disk."""
        tmp = self.path + '.tmp'
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, 'w') as f:
            json.dump(data, f, indent=1)
        os.replace(tmp, self.path)
        self.data = data

    def part(self, name):
        return self.data.get(name) or {}

    def muted(self, ip, dev=None):
        return bool((self.part('ips').get(ip_key(ip)) or {}).get('muted')
                    or (self.part('devices').get(dev) or {}).get('muted'))

    def change(self, part, key, **fields):
        """Set (or, when empty, drop) fields of one record; returns it."""
        with self.lock:
            recs = dict(self.part(part))
            rec = {k: v for k, v in dict(recs.pop(key, None) or {}, **fields).items() if v}
            if rec:
                if len(recs) >= self.MAX:
                    raise ApiError(400, 'That is too many nicknames or mutes.')
                recs[key] = rec
            self.save(dict(self.data, **{part: recs}))
            return rec

    def flag(self, name):
        with self.lock:
            self.save(dict(self.data, **{name: True}))


# ----------------------------------------------------------------- action log

# The parts of the log the Admin tab can show on their own.
KINDS = {
    'votes': ('vote', 'vote_skip'),
    'names': ('suggest_name', 'add_name', 'edit_name', 'delete_name', 'remove_name', 'restore_name'),
    'ranker': ('place', 'take_out', 'rank_pick', 'rank_skip', 'rank_undo', 'rank_restart'),
    'logins': ('login', 'logout'),
    'admin': ('nickname', 'mute', 'unmute', 'admin_change', 'board', 'board_undo'),
    'pages': ('open', 'switch_list', 'flood'),
}
KIND_OF = {act: kind for kind, acts in KINDS.items() for act in acts}


class Recent:
    """The newest log lines of each kind, in memory, for the Admin tab. Kept per
    kind so that a run of votes can't push the added names out."""
    KEEP = {'votes': 20000, 'names': 5000}
    KEEP_OTHER = 5000
    MAX_PEOPLE = 5000
    MAX_IPS = 5             # remembered per device

    def __init__(self):
        self.lock = threading.Lock()
        self.kinds = {k: collections.deque(maxlen=self.KEEP.get(k, self.KEEP_OTHER)) for k in KINDS}
        self.people = {}

    def add(self, entry, line):
        kind = KIND_OF.get(entry.get('act'))
        if not kind:
            return
        try:
            t, key = float(entry.get('t')), ip_key(entry.get('ip'))
        except (TypeError, ValueError):
            return
        dev = entry.get('dev')
        with self.lock:
            self.kinds[kind].append((t, key, dev, line))
            who = dev or key        # a person is a device, or an IP where no device is known
            if not who:
                return
            p = self.people.get(who)
            if p is None:
                if len(self.people) >= self.MAX_PEOPLE:
                    del self.people[min(self.people, key=lambda k: self.people[k]['last'])]
                p = self.people[who] = {'device': bool(dev), 'first': t, 'last': t, 'votes': 0, 'muted_votes': 0,
                                        'names': 0, 'users': [], 'ips': []}
            p['first'], p['last'] = min(p['first'], t), max(p['last'], t)
            p['ip'], p['ua'] = entry.get('ip'), entry.get('ua') or p.get('ua')
            if key and p['ips'][:1] != [key]:
                p['ips'] = ([key] + [k for k in p['ips'] if k != key])[:self.MAX_IPS]
            if entry.get('user') and entry['user'] not in p['users']:
                p['users'].append(entry['user'])
            info = entry.get('info') or {}
            if entry.get('status') == 200:
                if entry['act'] == 'vote':
                    p['muted_votes' if info.get('muted') else 'votes'] += 1
                elif entry['act'] in ('suggest_name', 'add_name') and not info.get('already_there'):
                    p['names'] += 1

    def find(self, kind=None, who=None, before=None, limit=200):
        """Newest first; and whether there are more. `who` is a device or an ip_key."""
        with self.lock:
            rows = [r for k in ([kind] if kind in self.kinds else self.kinds) for r in self.kinds[k]
                    if (not who or who in (r[1], r[2])) and (before is None or r[0] < before)]
        rows.sort(key=lambda r: -r[0])
        return [dict(json.loads(r[3]), key=r[1]) for r in rows[:limit]], len(rows) > limit

    def lines(self, kind):
        with self.lock:
            return [json.loads(r[3]) for r in self.kinds[kind]]

    def logged_in(self, user, key):
        """Whether this IP has logged in as this user lately."""
        for e in self.lines('logins'):
            if e.get('act') == 'login' and e.get('status') == 200 and e.get('user') == user and ip_key(e.get('ip')) == key:
                return True
        return False

    def everyone(self):
        with self.lock:
            return {k: dict(p, users=list(p['users']), ips=list(p['ips'])) for k, p in self.people.items()}


class ActionLog:
    """One JSON line per action, readable only by this service and root.

    Rotated by size (KEEP old files of MAX_BYTES each), and one IP can only
    add PER_MINUTE lines a minute, so nobody can fill the disk or push
    everybody else's entries out. Logging never makes a request fail.
    """
    MAX_BYTES = 5_000_000
    KEEP = 9
    PER_MINUTE = 300

    def __init__(self, folder):
        self.lock = threading.Lock()
        self.path = os.path.join(folder, 'actions.log')
        self.minute, self.counts, self.failed = 0, {}, False
        self.recent = Recent()
        self.first = None           # when the log on disk starts
        try:
            os.makedirs(folder, mode=0o700, exist_ok=True)
            os.close(self.open())
            lines = self.read_back()
            log('action log: writing to %s, %d lines read back' % (self.path, lines))
        except OSError as e:
            self.failed = True
            log('action log: cannot write:', e)

    def open(self):
        return os.open(self.path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)

    def read_back(self):
        """Fill `recent` from what is on disk, oldest first."""
        rows = []
        for path in glob.glob(self.path + '*'):
            with open(path, encoding='utf-8', errors='replace') as f:
                for line in f:
                    try:
                        entry = json.loads(line)
                        t = float(entry['t'])
                    except (ValueError, KeyError, TypeError):
                        continue
                    if (entry.get('info') or {}).get('from') != 'history':
                        self.first = min(t, self.first or t)
                    if entry.get('act') in KIND_OF:
                        rows.append((t, line))
        rows.sort(key=lambda r: r[0])
        for _, line in rows:
            self.recent.add(json.loads(line), line)
        return len(rows)

    def rotate(self):
        for i in range(self.KEEP - 1, 0, -1):
            if os.path.exists('%s.%d' % (self.path, i)):
                os.replace('%s.%d' % (self.path, i), '%s.%d' % (self.path, i + 1))
        os.replace(self.path, self.path + '.1')

    def write(self, entry):
        with self.lock:
            ip, minute = entry.get('ip'), int(time.time() // 60)
            if minute != self.minute:
                self.minute, self.counts = minute, {}
            n = self.counts[ip] = self.counts.get(ip, 0) + 1
            if n > self.PER_MINUTE:
                return
            if n == self.PER_MINUTE:
                entry = {'t': entry.get('t'), 'ip': ip, 'act': 'flood', 'ua': entry.get('ua'),
                         'info': {'note': 'over %d a minute, the rest of this minute is not logged' % n}}
            # ASCII-only JSON: whatever a visitor sends stays on its one line.
            line = json.dumps(entry, separators=(',', ':'))
            self.recent.add(entry, line)
            if self.first is None:
                self.first = entry.get('t')
            try:
                data = (line + '\n').encode()
                fd = self.open()
                try:
                    os.write(fd, data)
                    size = os.fstat(fd).st_size
                finally:
                    os.close(fd)
                if size > self.MAX_BYTES:
                    self.rotate()
                self.failed = False
            except OSError as e:
                if not self.failed:
                    log('action log: cannot write:', e)
                self.failed = True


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


def votable(n, list_gender):
    """Whether the public can be asked about this name in this list."""
    return bool(n) and covers(n['gender'], list_gender) and not n.get('hidden')


def gone(n, g):
    """Whether Ben or Sarah took this name off one of their own lists. The mark is in names.json,
    {"removed": {"girl": {"by": .., "at": ..}}}. The name keeps its place in `sorted`
    in rankings.json, only out of sight, so putting it back needs no new picks."""
    return g in (n.get('removed') or {})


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
            if 'removed' in n:      # only means something while the name is one of theirs
                marks = n.pop('removed')
                marks = {g: m for g, m in marks.items() if g in GENDERS and isinstance(m, dict)} if isinstance(marks, dict) else {}
                if marks and n['status'] == 'family':
                    n['removed'] = marks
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

    def list_view(self, lst, g):
        # `bottom` is always empty; pages loaded before the bin was removed read it.
        out = {n['name'] for n in self.names if gone(n, g)}
        return {'sorted': [nm for nm in lst['sorted'] if nm not in out], 'bottom': []}

    def removed(self, g):
        """{name: who took it off this list, and when}"""
        return {n['name']: n['removed'][g] for n in self.names if gone(n, g)}

    def private_name(self, name, g):
        n = self.find(name)
        if g not in GENDERS or not n or n['status'] != 'family' or not covers(n['gender'], g):
            raise ApiError(400, 'That name is not in this list.')
        return n

    # -- public actions
    def public_view(self, hidden=False):
        """What everybody may see; the Admin tab also gets the hidden names."""
        with self.lock:
            out = []
            for n in self.names:
                if n.get('hidden') and not hidden:
                    continue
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

    def vote(self, winner, loser, g, count=True):
        """Score one answered question (see Booth: only the server decides which names
        meet). count=False (a muted visitor) answers the same and changes nothing."""
        with self.lock:
            a, b = self.find(winner), self.find(loser)
            if not a or not b or a is b or not covers(a['gender'], g) or not covers(b['gender'], g):
                raise ApiError(400, 'unknown names')
            ra, rb = self.rating(a['name'], g), self.rating(b['name'], g)
            exp = 1.0 / (1.0 + 10 ** ((rb['r'] - ra['r']) / 400.0))
            delta = ELO_K * (1.0 - exp)
            if not count:
                return {'delta': round(delta, 2)}
            self.public['ratings'][g].update({a['name']: ra, b['name']: rb})
            ra['r'] = round(ra['r'] + delta, 2)
            rb['r'] = round(rb['r'] - delta, 2)
            ra['w'] += 1
            rb['l'] += 1
            self.public['votes'] += 1
            self.save()
            return {'delta': round(delta, 2)}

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
                back = [g for g in GENDERS if status == 'family' and covers(gender, g) and gone(existing, g)]
                if back:
                    for g in back:
                        self.unmark(existing, g)
                    self.save('%s put back %s' % (by, existing['name']))
                    return {'name': existing['name'], 'existed': True, 'restored': True}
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
                'rankings': {u: dict(self.rankings[u], **{g: self.list_view(self.rankings[u][g], g) for g in GENDERS})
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
            n = self.private_name(name, gender)
            if gone(n, gender):
                raise ApiError(409, '%s was removed from this list. Reload the page.' % n['name'])
            view = lambda: {'list': self.list_view(lst, gender), 'removed': self.removed(gender)}
            if n['name'] in lst['sorted']:
                return dict(view(), ok=True, already=True)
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
                    seen = self.list_view(lst, gender)['sorted']    # the page counts without the removed names
                    pos = lst['sorted'].index(seen[max(0, pos)]) if pos < len(seen) else len(lst['sorted'])
                lst['sorted'].insert(pos, n['name'])
            try:
                comparisons = max(0, min(int(comparisons or 0), 50))
            except (TypeError, ValueError):
                comparisons = 0
            self.rankings[user]['stats']['comparisons'] += comparisons
            self.save()
            return dict(view(), ok=True)

    def rerank(self, user, gender, name, comparisons=0):
        """Take a name out of a list. Undo also takes back its `comparisons`."""
        if gender not in GENDERS:
            raise ApiError(400, 'bad list')
        with self.lock:
            lst = self.rankings[user][gender]
            n = self.find(name)
            if n and gone(n, gender):       # a page from before it was removed: keep its place
                raise ApiError(409, '%s was removed from this list. Reload the page.' % n['name'])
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

    def unmark(self, n, g):
        n['removed'] = {k: v for k, v in n['removed'].items() if k != g}
        if not n['removed']:
            del n['removed']

    def remove(self, user, gender, name):
        """Take a name off the girls' or boys' list for both of them: no more in the
        rankers, rankings or dashboard. Nothing is lost (see gone), and the public side stays."""
        with self.lock:
            n = self.private_name(name, gender)
            if not gone(n, gender):
                n['removed'] = dict(n.get('removed') or {}, **{gender: {'by': user, 'at': day_of(time.time())}})
                self.save('%s removed %s' % (user, n['name']))
            return self.after_change(user, gender)

    def restore(self, user, gender, name):
        with self.lock:
            n = self.private_name(name, gender)
            if gone(n, gender):
                self.unmark(n, gender)
                self.save('%s put back %s' % (user, n['name']))
            return self.after_change(user, gender)

    def after_change(self, user, gender):
        return {'ok': True, 'list': self.list_view(self.rankings[user][gender], gender), 'removed': self.removed(gender)}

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


# ------------------------------------------------------- leaderboard controls

LIST_WORD = {'girl': 'girls', 'boy': 'boys'}
FRESH = (ELO_START, 0, 0)


def counted(n, one):
    return '%s %s%s' % (format(n, ','), one, '' if n == 1 else 's')


class Board:
    """The Admin tab's changes to the public leaderboard. Ben's and Sarah's own
    rankings are never touched.

    board.json lists the changes, newest last. Each keeps what it added to or took
    from every score, so undoing it takes just that back: votes cast since then
    stay. Only the newest change can be undone, then the one before it, and so on
    for the last UNDO changes; that way no change is pulled out from under a later one.
    """
    UNDO = 50

    def __init__(self, folder, store, actions, book):
        self.store, self.actions, self.book = store, actions, book
        self.path = os.path.join(folder, 'board.json')
        self.ops = []
        try:
            with open(self.path) as f:
                ops = json.load(f)['ops']
            if not isinstance(ops, list) or not all(isinstance(o, dict) for o in ops):
                raise ValueError('not the expected shape')
            self.ops = ops
        except FileNotFoundError:
            pass
        except (ValueError, KeyError, TypeError):
            os.replace(self.path, '%s.broken-%d' % (self.path, time.time()))
            log('admin: board.json was unreadable, set aside')
        except OSError as e:
            log('admin: cannot use the admin folder:', e)

    def save(self, ops):
        for o in ops[:-self.UNDO]:
            o.pop('delta', None)
        tmp = self.path + '.tmp'
        with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f:
            json.dump({'ops': ops}, f)
        os.replace(tmp, self.path)
        self.ops = ops

    def active(self):
        return [o for o in self.ops if not o.get('undone')]

    def history(self):
        """Newest first. Only the newest change that still stands can be undone."""
        live = self.active()
        last = live[-1]['id'] if live and 'delta' in live[-1] else None
        return [{'id': o['id'], 't': o['t'], 'did': o['did'], 'undone': o.get('undone'), 'can_undo': o['id'] == last}
                for o in reversed(self.ops[-self.UNDO:])]

    # -- scores as plain tuples, {list: {name: (score, won, lost)}}
    def scores(self):
        out = {}
        for g in GENDERS:
            names = [n['name'] for n in self.store.names if covers(n['gender'], g)]
            got = [self.store.rating(nm, g) for nm in names]
            out[g] = {nm: (x['r'], x['w'], x['l']) for nm, x in zip(names, got)}
        return out

    def put(self, scores, votes):
        """Every name gets its own entry: one left out would, for a unisex name,
        be read from the other list (see Store.rating)."""
        for g in GENDERS:
            self.store.public['ratings'][g].update(
                {nm: {'r': round(r, 2), 'w': w, 'l': l} for nm, (r, w, l) in scores[g].items()})
        self.store.public['votes'] = max(0, votes)

    # -- the changes. Each fills in `new` and returns (question, what it did, extra fields, votes left)
    def clear(self, b, lists, new, votes):
        where = ' and '.join(LIST_WORD[g] for g in lists)
        for g in lists:
            new[g] = {nm: FRESH for nm in new[g]}
        # A list's votes are its wins; a unisex name's older ones are in both lists.
        left = sum(w for g in GENDERS for _, w, _ in new[g].values())
        return ('Clear the %s leaderboard%s? Every name goes back to %d with no wins or losses.' % (where, 's' if len(lists) > 1 else '', ELO_START),
                'cleared the %s leaderboard%s' % (where, 's' if len(lists) > 1 else ''), {}, min(votes, left))

    def name_in(self, b, lists):
        n = self.store.find(b.get('name')) if isinstance(b.get('name'), str) else None
        lists = [g for g in lists if n and covers(n['gender'], g)]
        if not lists:
            raise ApiError(400, 'Pick a name in that list.')
        return n['name'], lists

    def reset(self, b, lists, new, votes):
        name, lists[:] = self.name_in(b, lists)
        share, bits, asks = b.get('share') is not False, [], []
        for g in lists:
            was = new[g][name][0]
            new[g][name] = FRESH
            others = sorted(nm for nm in new[g] if nm != name)
            cents = round((was - ELO_START) * 100)
            bit = '%s %d' % (LIST_WORD[g], round(was))
            ask = ' %s: %d now' % (LIST_WORD[g].capitalize(), round(was))
            if share and others and cents:
                each, extra = divmod(cents, len(others))    # to the cent, so the total stays the same
                for i, nm in enumerate(others):
                    r, w, l = new[g][nm]
                    new[g][nm] = (r + (each + (i < extra)) / 100, w, l)
                bit += ', %s points %s %s others' % (format(round(abs(cents) / 100), ','),
                                                     'shared among the' if cents > 0 else 'taken evenly from the', len(others))
                ask += ', and %s points %s evenly.' % (format(round(abs(cents) / 100), ','), (
                    'go to the %s others' if cents > 0 else 'come from the %s others') % len(others))
            bits.append(bit)
            asks.append(ask.rstrip('.') + '.')
        did = 'reset %s to %d (was: %s)' % (name, ELO_START, '; '.join(bits))
        return 'Reset %s to %d, with no wins or losses?%s' % (name, ELO_START, ''.join(asks)), did, {'name': name}, votes

    def set_score(self, b, lists, new, votes):
        name, lists[:] = self.name_in(b, lists)
        score = b.get('score')
        if isinstance(score, bool) or not isinstance(score, (int, float)) or not 0 <= score <= 5000:
            raise ApiError(400, 'A score is a number from 0 to 5000.')
        bits = []
        for g in lists:
            r, w, l = new[g][name]
            bits.append('%s %d' % (LIST_WORD[g], round(r)))
            new[g][name] = (round(float(score), 2), w, l)
        what = '%s\'s score to %g (was: %s)' % (name, score, ', '.join(bits))
        return 'Set %s? No other name changes.' % what, 'set ' + what, {'name': name}, votes

    def hide(self, b, lists, new, votes):
        name, lists[:] = self.name_in(b, list(GENDERS))
        on = b['do'] == 'hide'
        if bool(self.store.find(name).get('hidden')) == on:
            raise ApiError(400, '%s is already %s.' % (name, 'hidden' if on else 'showing'))
        if on:
            return ('Hide %s from public voting and the leaderboard? It keeps its score.' % name,
                    'hid %s from the public' % name, {'name': name, 'hidden': True}, votes)
        return 'Show %s to the public again?' % name, 'showed %s to the public again' % name, {'name': name, 'hidden': False}, votes

    def since(self, g, name):
        """Votes from before this moment are no longer in this name's score."""
        return max([o['t'] for o in self.active() if g in o['lists'] and (
            o['do'] == 'clear' or o['do'] in ('reset', 'set') and o.get('name') == name)], default=0)

    def remove_votes(self, b, lists, new, votes):
        """Take back what one visitor's logged votes did, by the points the log says each one moved."""
        who = b.get('who')
        if not isinstance(who, str) or not who:
            raise ApiError(400, 'Pick a visitor.')
        gone = [(o['who'], o['t'], o['lists']) for o in self.active() if o['do'] == 'remove_votes']
        since, found, wins = {}, 0, collections.Counter()
        for v in self.actions.recent.lines('votes'):
            i, ids = v.get('info') or {}, (ip_key(v.get('ip')), v.get('dev'))
            g, t, pts = i.get('list'), v.get('t'), i.get('points')
            if (who not in ids or v.get('act') != 'vote' or v.get('status') != 200 or i.get('muted') or g not in lists
                    or not isinstance(pts, (int, float))
                    or any(w in ids and t <= until and g in ls for w, until, ls in gone)):
                continue
            hit = False
            for nm, sign, won in ((i.get('winner'), -1, 1), (i.get('loser'), 1, 0)):
                if nm not in new[g]:
                    continue
                if (g, nm) not in since:
                    since[g, nm] = self.since(g, nm)
                if t <= since[g, nm]:       # cleared or set by hand after this vote
                    continue
                r, w, l = new[g][nm]
                new[g][nm] = (r + sign * pts, max(0, w - won), max(0, l - (1 - won)))
                hit = True
            if hit:
                found += 1
                wins[i.get('winner')] += 1
        if not found:
            raise ApiError(400, 'No votes by them are counted in that leaderboard, as far as the log goes.')
        rec = self.book.part('devices').get(who) or {}
        label = rec.get('nick') or (who if ip_key(who.split('/')[0]) == who else 'device #' + who[:4])
        top = ', '.join('%s %d' % x for x in wins.most_common(3))
        what = '%s by %s (most for: %s)' % (counted(found, 'vote'), label, top)
        return ('Take %s out of the %s standings?' % (what, ' and '.join(LIST_WORD[g] for g in lists)),
                'took back ' + what, {'who': who}, votes - found)

    DO = {'clear': clear, 'reset': reset, 'set': set_score, 'hide': hide, 'show': hide, 'remove_votes': remove_votes}

    def change(self, b):
        """Work out one change; make it unless b["dry"]. Returns (question, what it did)."""
        do = self.DO.get(b.get('do')) if isinstance(b.get('do'), str) else None
        if not do:
            raise ApiError(400, 'Unknown change.')
        if b.get('list') not in GENDERS + ('both',):
            raise ApiError(400, 'Pick girls, boys or both.')
        lists = list(GENDERS) if b['list'] == 'both' else [b['list']]
        store = self.store
        with store.lock:
            old, votes = self.scores(), store.public['votes']
            new = {g: dict(old[g]) for g in GENDERS}
            ask, did, extra, left = do(self, b, lists, new, votes)
            if b.get('dry'):
                return ask, did
            delta = {g: {nm: [round(x - y, 2) for x, y in zip(new[g][nm], old[g][nm])]
                         for nm in new[g] if new[g][nm] != old[g][nm]} for g in GENDERS}
            op = dict(extra, id=(self.ops[-1]['id'] if self.ops else 0) + 1, t=round(time.time(), 3), do=b['do'],
                      lists=lists, did=did, delta=delta, votes=max(0, left) - votes)
            self.save(self.ops + [op])      # first: a change that can't be undone is not made
            self.put(new, left)
            self.flag(op, op.get('hidden'))
            # No visitor in the message: it goes to the data repo.
            store.save('ben took back %d votes' % -op['votes'] if op['do'] == 'remove_votes' else 'ben ' + did)
            return ask, did

    def flag(self, op, on):
        n = self.store.find(op.get('name')) if 'hidden' in op else None
        if n:
            n.pop('hidden', None)
            if on:
                n['hidden'] = True

    def undo(self, op_id):
        store = self.store
        with store.lock:
            live = self.active()
            if not live or live[-1]['id'] != op_id or 'delta' not in live[-1]:
                raise ApiError(409, 'Only the newest change can be undone. Refresh to see it.')
            op, scores = live[-1], self.scores()
            for g in GENDERS:
                for nm, (r, w, l) in op['delta'][g].items():
                    if nm in scores[g]:
                        now = scores[g][nm]
                        scores[g][nm] = (now[0] - r, max(0, now[1] - w), max(0, now[2] - l))
            ops = [{k: v for k, v in dict(o, undone=int(time.time())).items() if k != 'delta'} if o is op else o for o in self.ops]
            self.save(ops)
            self.put(scores, store.public['votes'] - op['votes'])
            self.flag(op, not op.get('hidden'))
            store.save('ben undid a leaderboard change')
            return op['did']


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

    def added_names(self):
        """[(commit time, who, name)] for every name this app says it added in its
        commit messages. A commit covers the 5 minutes before it."""
        out = []
        for row in self.run('log', '--no-merges', '--format=%at%x09%s').stdout.splitlines():
            t, _, msg = row.partition('\t')
            if not msg.startswith('app: '):
                continue
            for part in re.sub(r' \(\+\d+ more\)$', '', msg[5:]).split('; '):
                m = re.match(r'(public|ben|sarah) added (.+)$', part)
                if m and valid_name(m.group(2)):
                    out.append((int(t), m.group(1), m.group(2)))
        return out

    def loop(self, seconds):
        while True:
            time.sleep(seconds)
            self.sync()


# ------------------------------------------------------------------------ http

class ApiError(Exception):
    def __init__(self, status, msg, **extra):
        super().__init__(msg)
        self.status = status
        self.extra = extra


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
    """Per-key counter that resets each day (day_of); O(1) memory per key."""

    def __init__(self, n):
        self.n, self.day, self.counts = n, None, {}
        self.lock = threading.Lock()

    def hit(self, key):
        today = day_of(time.time())
        with self.lock:
            if today != self.day:
                self.day, self.counts = today, {}
            c = self.counts.get(key, 0)
            if c >= self.n:
                return False
            self.counts[key] = c + 1
            return True


def wide_key(ip):
    """The /48 an IPv6 address is in: one customer can hold thousands of /64s.
    IPv4 has no such thing, so None there."""
    key = ip_key(ip)
    return str(ipaddress.ip_network(key).supernet(new_prefix=48)) if ':' in key else None


DAY_DONE = 'Those were all your matchups for today. Thank you! New ones start at midnight, Central time.'


class Booth:
    """Hands out matchups and takes back the answers.

    What makes this hard to rig is that a visitor can't choose what they are
    asked. So everything that would let them wait for one name costs something:
    - a question stays open until it is answered, so reloading gives the same one;
    - questions left unanswered (skipped, or from a thrown-away cookie) are
      counted per IP, and past UNANSWERED an hour there are no new ones;
    - one IP is asked about the same name at most PER_NAME times a day in a list.
    A visitor (a device, or an IP without a cookie) gets each matchup once a day,
    skipped ones included. A new cookie makes a new visitor, so an IP gets the same
    matchup at most PER_PAIR times a day, whoever asks.
    In memory only; after a restart the page just gets new questions, and what was
    answered or skipped today is read back from the action log.
    """
    OPEN = 3                # questions a visitor holds at once, so the next one shows without waiting
    TTL = 2 * 3600
    UNANSWERED = 40
    PER_NAME = 12
    PER_PAIR = 3
    REST = 12               # matchups a name sits out after being shown, where possible
    MAX_TICKETS = 20000
    MAX_SEEN = 200000

    def __init__(self, store):
        self.store = store
        self.lock = threading.RLock()
        self.random = random.SystemRandom()
        self.tickets = collections.OrderedDict()    # id -> {who, ip, list, a, b, t}
        self.unanswered = {}                        # ip key -> {id: time handed out}
        self.shown = {}                             # (who, list) -> names of the last matchups
        self.day, self.asked = None, {}             # (ip key, list, name) -> times today
        self.seen = collections.OrderedDict()       # pair_key by visitor and by IP -> times today

    @staticmethod
    def pair_key(kind, key, g, a, b):
        return (kind, key, g) + tuple(sorted((a, b)))

    def spent(self, who, ip, g, a, b):
        return (self.pair_key('who', who, g, a, b) in self.seen
                or self.seen.get(self.pair_key('ip', ip, g, a, b), 0) >= self.PER_PAIR)

    def remember(self, who, ip, g, a, b):
        """This matchup was put to this visitor today."""
        for key in (self.pair_key('who', who, g, a, b), self.pair_key('ip', ip, g, a, b)):
            self.seen[key] = self.seen.get(key, 0) + 1
            self.seen.move_to_end(key)
        while len(self.seen) > self.MAX_SEEN:
            self.seen.popitem(last=False)
        for nm in (a, b):
            self.asked[ip, g, nm] = self.asked.get((ip, g, nm), 0) + 1

    def new_day(self, now):
        day = day_of(now)
        if day != self.day:
            self.day, self.asked, self.shown = day, {}, {}
            self.seen.clear()
            for k in self.tickets.values():     # still on somebody's screen, so part of today
                self.remember(k['who'], k['ip'], k['list'], k['a'], k['b'])

    def read_back(self, votes):
        """Fill today's counts from logged votes and skips, oldest first."""
        with self.lock:
            self.new_day(time.time())
            for v in votes:
                info, ip = v.get('info') or {}, ip_key(v.get('ip'))
                a, b = info.get('winner') or info.get('name'), info.get('loser') or info.get('other')
                g = info.get('list')
                if v.get('status', 200) == 200 and ip and g in GENDERS and a and b and day_of(v.get('t') or 0) == self.day:
                    self.remember(v.get('dev') or ip, ip, g, a, b)

    def sweep(self, now):
        for tid in [i for i, k in self.tickets.items() if k['t'] < now - self.TTL]:
            del self.tickets[tid]
        while len(self.tickets) > self.MAX_TICKETS:
            self.tickets.popitem(last=False)
        for ip in list(self.unanswered):
            left = {i: t for i, t in self.unanswered[ip].items() if t > now - 3600}
            if left:
                self.unanswered[ip] = left
            else:
                del self.unanswered[ip]

    def draw(self, who, ip, g):
        """Two names for this visitor, or None when there is nothing left to ask today.
        Favours names with few votes, and two names with similar scores."""
        pool = [n for n in self.store.names if votable(n, g)
                and self.asked.get((ip, g, n['name']), 0) < self.PER_NAME]
        if len(pool) < 2:
            return None
        rate = {n['name']: self.store.rating(n['name'], g) for n in pool}
        weight = lambda n: 1 / math.sqrt(1 + rate[n['name']].get('w', 0) + rate[n['name']].get('l', 0))
        rest = max(0, min(self.REST * 2, (len(pool) - 2) // 2))
        resting = set((self.shown.get((who, g)) or [])[-rest:]) if rest else set()
        ready = [n for n in pool if n['name'] not in resting]
        for _ in range(12):     # a name can have met everyone already today
            a = self.random.choices(ready, [weight(n) for n in ready])[0]
            rivals = [n for n in ready if n is not a and not self.spent(who, ip, g, a['name'], n['name'])]
            if rivals:
                gap = lambda n: abs(rate[n['name']]['r'] - rate[a['name']]['r'])
                # The tiny floor keeps a name that is far from all others from having no rival at all.
                b = self.random.choices(rivals, [weight(n) * math.exp(-gap(n) / 250) + 1e-9 for n in rivals])[0]
                return (a, b) if self.random.random() < 0.5 else (b, a)
        # Nearly through: whatever is left, resting names too.
        left = [(a, b) for i, a in enumerate(pool) for b in pool[i + 1:] if not self.spent(who, ip, g, a['name'], b['name'])]
        return tuple(self.random.sample(self.random.choice(left), 2)) if left else None

    def open_for(self, who, g):
        return [i for i, k in self.tickets.items() if k['who'] == who and k['list'] == g]

    def questions(self, who, ip, g):
        """The visitor's open questions in one list, topped up to OPEN."""
        now = time.time()
        with self.store.lock, self.lock:
            self.new_day(now)
            self.sweep(now)
            for tid in self.open_for(who, g):       # a name deleted or moved to another list meanwhile
                k = self.tickets[tid]
                if not all(votable(n, g) for n in map(self.store.find, (k['a'], k['b']))):
                    del self.tickets[tid]
            mine, why = self.open_for(who, g), None
            while len(mine) < self.OPEN:
                waiting = self.unanswered.setdefault(ip, {})
                if len(waiting) >= self.UNANSWERED:
                    why = 'That is a lot of skipped pairs. Take a break and come back in an hour.'
                    break
                wide = wide_key(ip)
                if wide and not DRAWS_WIDE.hit(wide):
                    why = 'Slow down a little!'
                    break
                pair = self.draw(who, ip, g)
                if not pair:
                    why = DAY_DONE
                    break
                a, b = pair[0]['name'], pair[1]['name']
                tid = secrets.token_urlsafe(18)
                self.tickets[tid] = {'who': who, 'ip': ip, 'list': g, 'a': a, 'b': b, 't': now}
                waiting[tid] = now
                self.remember(who, ip, g, a, b)
                self.shown[who, g] = ((self.shown.get((who, g)) or []) + [a, b])[-2 * self.REST:]
                mine.append(tid)
            face = lambda nm: {k: v for k, v in (
                (k, self.store.find(nm).get(k)) for k in ('name', 'gender', 'origin', 'meaning', 'status'))}
            out = []
            for tid in mine:
                k = self.tickets[tid]
                a, b = face(k['a']), face(k['b'])
                for n in (a, b):
                    n['new'] = n.pop('status') == 'pending'
                out.append({'id': tid, 'a': a, 'b': b})
            return {'list': g, 'pairs': out, 'why': None if out else why}

    def take(self, who, tid):
        """The question behind an id, which is used up by this. None if it isn't
        this visitor's, was answered already, or ran out."""
        with self.lock:
            k = self.tickets.get(tid)
            if not k or k['who'] != who or k['t'] < time.time() - self.TTL:
                return None
            return self.tickets.pop(tid)

    def answered(self, tid, k):
        with self.lock:
            (self.unanswered.get(k['ip']) or {}).pop(tid, None)


VOTES = Limiter(40, 60)
DRAWS_WIDE = Limiter(600, 3600)     # matchups per IPv6 /48
VOTES_DAY = DailyCap(1500)
PAIRS = Limiter(60, 60)
ADDS = Limiter(15, 3600)
LOGINS = Limiter(10, 900)      # attempts per IP
FAILS = Limiter(30, 3600)      # failed attempts per username, from anywhere
EVENTS = Limiter(240, 60)      # reports from the page, see EVENT_KINDS

# Things that happen in the page and never reach the server otherwise. The page
# reports them for the action log; they change nothing. Anyone could send a made-up
# one, so the log marks them "from": "page".
EVENT_KINDS = ('open', 'switch_list', 'rank_pick', 'rank_skip', 'rank_undo', 'rank_restart')
PAGES = ('vote', 'top', 'add', 'login', 'rank', 'list', 'dash', 'names', 'admin')

ACTIONS = {
    ('GET', '/names'): 'load_names', ('GET', '/me'): 'load_app',
    ('POST', '/vote'): 'vote', ('POST', '/skip'): 'vote_skip', ('POST', '/pairs'): 'load_pairs',
    ('POST', '/add'): 'suggest_name',
    ('POST', '/login'): 'login', ('POST', '/logout'): 'logout', ('POST', '/event'): 'event',
    ('GET', '/private/state'): 'load_private',
    ('POST', '/private/place'): 'place', ('POST', '/private/rerank'): 'take_out',
    ('POST', '/private/add'): 'add_name', ('POST', '/private/update'): 'edit_name',
    ('POST', '/private/remove'): 'remove_name', ('POST', '/private/restore'): 'restore_name',
    ('POST', '/private/delete'): 'delete_name', ('POST', '/private/sync'): 'sync',
    ('GET', '/admin/state'): 'load_admin', ('GET', '/admin/log'): 'load_admin',
    ('POST', '/admin/ip'): 'admin_change', ('POST', '/admin/device'): 'admin_change',
    ('POST', '/admin/board'): 'admin_change', ('POST', '/admin/undo'): 'admin_change',
}


PLACES = '/var/lib/visitors/places.json'


def short(v, n=60):
    """Something a visitor sent, cut to a loggable size."""
    return v if v is None or isinstance(v, (bool, int, float)) else str(v)[:n]


def places():
    """{ip: [place, country code]}, written by the visitors job, which has the location database."""
    try:
        with open(PLACES) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


TICKET_RE = re.compile(r'[A-Za-z0-9_-]{24}')


def exactly(b, **checks):
    """A public request must hold these fields and nothing else, each one valid."""
    if set(b) != set(checks) or not all(isinstance(b[k], str) and ok(b[k]) for k, ok in checks.items()):
        raise ApiError(400, 'Please reload the page to keep voting.')
    return [b[k] for k in checks]


def make_handler(store, git, cfg, actions, book, board):
    booth = Booth(store)
    booth.read_back(actions.recent.lines('votes'))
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

    def device_mac(dev):
        return hmac.new(secret, ('device|' + dev).encode(), hashlib.sha256).hexdigest()[:32]

    class Handler(BaseHTTPRequestHandler):
        server_version = 'baby-names'
        sys_version = ''
        timeout = 30            # a connection that stalls doesn't hold a thread
        protocol_version = 'HTTP/1.1'

        def log_message(self, fmt, *a):
            pass

        def ip(self):
            if self.client_address[0] in ('127.0.0.1', '::1'):
                return self.headers.get('X-Real-IP') or self.client_address[0]
            return self.client_address[0]

        def cookie(self, name):
            for part in (self.headers.get('Cookie') or '').split(';'):
                k, _, v = part.strip().partition('=')
                if k == name:
                    return v
            return ''

        def user(self):
            return verify(self.cookie('bn_session'))

        def known_device(self):
            """The browser this is: a random id we gave it in a cookie, signed so
            that nobody can pose as another device. Only the id is ever logged."""
            dev, _, mac = self.cookie('bn_device').partition('.')
            if re.fullmatch(r'[0-9a-f]{12}', dev) and hmac.compare_digest(mac.encode(), device_mac(dev).encode()):
                return dev
            return None

        def note(self, **kv):
            """Details for this request's line in the action log."""
            self.info.update({k: v for k, v in kv.items() if v is not None})

        def write_action(self, method, started):
            path = self.path.split('?', 1)[0]
            path = path[len(API):] if path.startswith(API + '/') else path
            entry = {
                't': round(started, 3), 'ip': str(self.ip())[:45],
                'dev': self.device, 'user': self.who, 'act': self.act or ACTIONS.get((method, path), 'other'),
                'info': self.info, 'method': method, 'path': path[:120],
                'status': self.status, 'error': self.error,
                'ms': round((time.time() - started) * 1000, 1),
                'ua': short(self.headers.get('User-Agent'), 300),
                'lang': short(self.headers.get('Accept-Language'), 60),
                # What the visitor's side claims; `ip` is the one nginx saw.
                'forwarded': short(self.headers.get('X-Forwarded-For'), 200),
            }
            actions.write({k: v for k, v in entry.items() if v not in (None, {}, '')})

        def question(self, tid, ipk):
            """The open question this visitor is answering or skipping; it can't be used again."""
            k = booth.take(self.device or ipk, tid)
            names = [store.find(nm) for nm in (k['a'], k['b'])] if k else []
            if not k or not all(votable(n, k['list']) for n in names):
                raise ApiError(409, 'That pair was already answered or ran out. Here is another.')
            return k

        def event(self, b):
            """A report from the page, kept only if it makes sense."""
            kind = b.get('what')
            if kind not in EVENT_KINDS:
                raise ApiError(400, 'unknown event')
            self.act = kind
            self.note(**{'from': 'page'})
            if b.get('page') in PAGES:
                self.note(page=b['page'])
            if b.get('list') in GENDERS:
                self.note(list=b['list'])
            with store.lock:
                for k in ('winner', 'loser', 'name', 'other'):
                    n = store.find(b[k]) if isinstance(b.get(k), str) else None
                    if n:
                        self.note(**{k: n['name']})
            return {'ok': True}

        def send(self, status, obj, cookie=None):
            self.status = status
            if status >= 400:
                self.error = obj.get('error')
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
            ipk = ip_key(ip) or str(ip)     # what every limit goes by: an IPv6 visitor has a whole /64
            # Browsers say where a request came from; no other site has business here.
            if method == 'POST' and (self.headers.get('Sec-Fetch-Site') or 'same-origin') not in ('same-origin', 'none'):
                raise ApiError(403, 'That came from another site.')

            # ---- public
            if method == 'GET' and path == '/names':
                return self.send(200, store.public_view())
            if method == 'POST' and path == '/event':
                if not EVENTS.hit(ipk):
                    raise ApiError(429, 'slow down')
                return self.send(200, self.event(self.body()))
            if method == 'POST' and path == '/pairs':
                if not PAIRS.hit(ipk):
                    raise ApiError(429, 'Slow down a little!')
                g, = exactly(self.body(), list=GENDERS.__contains__)
                self.note(list=g)
                return self.send(200, booth.questions(self.device or ipk, ipk, g))
            if method == 'POST' and path == '/skip':
                if not VOTES.hit(ipk):
                    raise ApiError(429, 'Slow down a little!')
                tid, = exactly(self.body(), id=TICKET_RE.fullmatch)
                k = self.question(tid, ipk)
                self.note(name=k['a'], other=k['b'], list=k['list'])
                return self.send(200, booth.questions(self.device or ipk, ipk, k['list']))
            if method == 'POST' and path == '/vote':
                if not VOTES.hit(ipk):
                    raise ApiError(429, 'Slow down a little!')
                if not VOTES_DAY.hit(ipk):
                    raise ApiError(429, DAY_DONE)
                tid, pick = exactly(self.body(), id=TICKET_RE.fullmatch, pick=('a', 'b').__contains__)
                k = self.question(tid, ipk)
                g = k['list']
                win, lose = (k['a'], k['b']) if pick == 'a' else (k['b'], k['a'])
                muted = book.muted(ip, self.device)
                self.note(winner=win, loser=lose, list=g, muted=muted or None)
                with store.lock:
                    out = store.vote(win, lose, g, count=not muted)
                    if not muted:
                        self.note(points=out['delta'], winner_score=round(store.rating(win, g)['r']),
                                  loser_score=round(store.rating(lose, g)['r']))
                booth.answered(tid, k)
                return self.send(200, dict(out, **booth.questions(self.device or ipk, ipk, g)))
            if method == 'POST' and path == '/add':
                if not ADDS.hit(ipk):
                    raise ApiError(429, 'That is a lot of names - try again later.')
                b = self.body()
                self.note(name=short(b.get('name')), gender=short(b.get('gender')))
                out = store.add_name(b.get('name'), b.get('gender'), 'public', 'pending')
                self.note(name=out['name'], already_there=out['existed'] or None)
                return self.send(200, out)
            if method == 'GET' and path == '/me':
                # The page's first call, so it is where a new browser gets its id.
                self.device = self.device or secrets.token_hex(6)
                return self.send(200, {'user': self.who},
                                 'bn_device=%s.%s; Path=/baby-names/; Max-Age=%d; HttpOnly; Secure; SameSite=Strict'
                                 % (self.device, device_mac(self.device), DEVICE_DAYS * 86400))
            if method == 'POST' and path == '/login':
                b = self.body()
                if not LOGINS.hit(ipk):
                    raise ApiError(429, 'Too many tries - wait 15 minutes.')
                u = str(b.get('user') or '').strip().lower()[:40]
                # People type passwords into the wrong box: only log names we know.
                known = u if u in USERS else '(not a known username)'
                self.note(username=known)
                pw = str(b.get('password') or '')[:200]
                # Same message, same work and same limits whether or not the
                # username exists, so the form can't be used to find accounts.
                # An IP that has logged in as them before is spared, or anybody could lock them out.
                if FAILS.count(u) >= FAILS.n and not actions.recent.logged_in(u, ipk):
                    raise ApiError(429, 'Too many tries - try again in an hour.')
                if not check_password({'users': current_users()}, u, pw):
                    FAILS.hit(u)
                    log('failed login for %s from %s' % (known, ip))
                    raise ApiError(401, 'Wrong username or password.')
                self.who = u
                exp = int(time.time()) + SESSION_DAYS * 86400
                cookie = ('bn_session=%s; Path=/baby-names/; Max-Age=%d; HttpOnly; Secure; SameSite=Strict'
                          % (sign(u, exp), SESSION_DAYS * 86400))
                return self.send(200, {'user': u}, cookie)
            if method == 'POST' and path == '/logout':
                return self.send(200, {'ok': True},
                                 'bn_session=; Path=/baby-names/; Max-Age=0; HttpOnly; Secure; SameSite=Strict')

            # ---- admin
            if path.startswith('/admin/'):
                return self.admin(method, path)

            # ---- private
            if not path.startswith('/private/'):
                raise ApiError(404, 'not found')
            u = self.who
            if not u:
                raise ApiError(401, 'Log in first.')
            if method == 'GET' and path == '/private/state':
                out = store.private_view(u)
                out['sync'] = {'error': git.last_error, 'at': git.last_sync}
                return self.send(200, out)
            if method != 'POST':
                raise ApiError(404, 'not found')
            b = self.body()
            g, name = b.get('gender'), b.get('name')
            self.note(name=short(name), gender=short(g))
            if path == '/private/place':
                self.note(picks=short(b.get('comparisons')))
                out = store.place(u, g, name, b.get('position'), b.get('after'), b.get('comparisons'))
                lst = out['list']['sorted']
                at = next((i for i, nm in enumerate(lst) if nm.lower() == str(name).strip().lower()), None)
                if at is not None:
                    self.note(rank=at + 1, of=len(lst), already_there=out.get('already'),
                              between=[lst[at - 1] if at else None, lst[at + 1] if at + 1 < len(lst) else None])
                return self.send(200, out)
            if path == '/private/rerank':
                with store.lock:
                    lst = store.list_view(store.rankings[u][g], g)['sorted'] if g in GENDERS else []
                    self.note(was_rank=lst.index(name) + 1 if name in lst else None, of=len(lst),
                              picks_undone=short(b.get('comparisons')))
                    out = store.rerank(u, g, name, b.get('comparisons'))
                return self.send(200, out)
            if path in ('/private/remove', '/private/restore'):
                with store.lock:
                    seen = lambda: store.list_view(store.rankings[u][g], g)['sorted'] if g in GENDERS else []
                    lst = seen()
                    out = (store.remove if path == '/private/remove' else store.restore)(u, g, name)
                    nm = store.find(name)['name']
                    if path == '/private/restore':
                        lst = seen()
                    self.note(name=nm, rank=lst.index(nm) + 1 if nm in lst else None, of=len(lst))
                return self.send(200, out)
            if path == '/private/add':
                self.note(origin=short(b.get('origin') or None), meaning=short(b.get('meaning') or None, 80))
                out = store.add_name(name, g, u, 'family', b.get('origin'), b.get('meaning'))
                self.note(name=out['name'], already_there=out['existed'] or None, promoted=out.get('promoted'),
                          restored=out.get('restored'))
                return self.send(200, out)
            if path == '/private/update':
                fields = {k: b[k] for k in ('gender', 'status', 'origin', 'meaning') if k in b}
                with store.lock:
                    old = dict(store.find(name) or {})
                    out = store.update_name(u, name, fields)
                    new = store.find(name)
                    self.info.pop('gender', None)
                    self.note(changed={k: [old.get(k), new.get(k)] for k in fields if old.get(k) != new.get(k)})
                return self.send(200, out)
            if path == '/private/delete':
                with store.lock:
                    old = store.find(name)
                    if old:
                        nm = old['name']
                        ranks = {'%s %s' % (who, x): store.rankings[who][x]['sorted'].index(nm) + 1
                                 for who in USERS for x in GENDERS if nm in store.rankings[who][x]['sorted']}
                        self.note(gender=old['gender'], status=old['status'], had_ranks=ranks or None)
                    out = store.delete_name(u, name)
                return self.send(200, out)
            if path == '/private/sync':
                git.sync()
                return self.send(200, {'error': git.last_error, 'at': git.last_sync})
            raise ApiError(404, 'not found')

        def admin(self, method, path):
            """Ben's login only. Another site can't press these buttons for him: the
            cookie is SameSite=Strict, a POST must be JSON (which a form can't send,
            and no other origin is allowed to), and the browser's own word on where
            the request came from is checked too."""
            if not self.who:
                raise ApiError(401, 'Log in first.')
            if self.who != ADMIN:
                raise ApiError(403, 'Only Ben can open this.')
            if (self.headers.get('Sec-Fetch-Site') or 'same-origin') not in ('same-origin', 'none'):
                raise ApiError(403, 'That came from another site.')
            if method == 'GET' and path == '/admin/state':
                where = places()
                devices, ips = book.part('devices'), book.part('ips')
                people = actions.recent.everyone()
                blank = lambda dev: {'device': dev, 'users': [], 'ips': []}
                for dev in devices:
                    people.setdefault(dev, blank(True))
                seen = {k for p in people.values() for k in p['ips']}
                for key in ips:             # a mute must stay on the page to be undone
                    if key not in seen:
                        people.setdefault(key, dict(blank(False), ips=[key]))
                out = [dict(p, key=key, nick=(devices.get(key) or {}).get('nick', ''),
                            muted=(devices.get(key) or {}).get('muted'),
                            place=(where.get(p.get('ip')) or ['', ''])[0]) for key, p in people.items()]
                out.sort(key=lambda p: -(p.get('last') or 0))
                return self.send(200, {'people': out, 'ips': ips, 'since': actions.first,
                                       'you': ip_key(self.ip()), 'your_device': self.device,
                                       'names': store.public_view(hidden=True)['names'],
                                       'hidden': [n['name'] for n in store.names if n.get('hidden')],
                                       'changes': board.history()})
            if method == 'GET' and path == '/admin/log':
                q = {k: v[0] for k, v in parse_qs(urlparse(self.path).query).items()}
                try:
                    before = float(q['before']) if 'before' in q else None
                except ValueError:
                    raise ApiError(400, 'bad time')
                rows, more = actions.recent.find(q.get('kind'), q.get('who'), before)
                return self.send(200, {'rows': rows, 'more': more})
            if method == 'POST' and path == '/admin/device':
                b = self.body()
                dev, nick, muted = b.get('device'), b.get('nick'), b.get('muted')
                if not isinstance(dev, str) or not re.fullmatch(r'[0-9a-f]{12}', dev):
                    raise ApiError(400, 'That is not a device.')
                self.note(target=dev)
                if isinstance(nick, str) and muted is None:
                    nick = re.sub(r'\s+', ' ', ''.join(c if c.isprintable() else ' ' for c in nick)).strip()[:40]
                    self.act = 'nickname'
                    self.note(nick=nick)
                    rec = book.change('devices', dev, nick=nick)
                elif isinstance(muted, bool) and nick is None:
                    self.act = 'mute' if muted else 'unmute'
                    rec = book.change('devices', dev, muted=int(time.time()) if muted else None)
                else:
                    raise ApiError(400, 'Send a nickname or a mute.')
                return self.send(200, {'nick': rec.get('nick', ''), 'muted': rec.get('muted')})
            if method == 'POST' and path == '/admin/board':
                b = self.body()
                ask, did = board.change(b)
                self.act = 'load_admin' if b.get('dry') else 'board'
                self.note(did=None if b.get('dry') else did)
                return self.send(200, {'ask': ask} if b.get('dry') else {'did': did})
            if method == 'POST' and path == '/admin/undo':
                b = self.body()
                did = board.undo(b.get('id'))
                self.act = 'board_undo'
                self.note(did=did)
                return self.send(200, {'did': did})
            if method == 'POST' and path == '/admin/ip':
                b = self.body()
                key = b.get('ip') if isinstance(b.get('ip'), str) else ''
                if not key or ip_key(key.split('/')[0]) != key:
                    raise ApiError(400, 'That is not an IP address.')
                nick, muted = b.get('nick'), b.get('muted')
                if nick == '' and muted is None:        # drop an old nickname, from when they went by IP
                    self.act = 'nickname'
                    self.note(target=key, nick='')
                    rec = book.change('ips', key, nick='')
                elif isinstance(muted, bool) and nick is None:
                    self.act = 'mute' if muted else 'unmute'
                    self.note(target=key)
                    rec = book.change('ips', key, muted=int(time.time()) if muted else None)
                else:
                    raise ApiError(400, 'Nicknames go by device now. Please reload the page.')
                return self.send(200, rec)
            raise ApiError(404, 'not found')

        def handle_method(self, method):
            started = time.time()
            self.act = self.status = self.error = None
            self.info = {}
            self.who = self.user()
            self.device = self.known_device()
            try:
                self.route(method)
            except ApiError as e:
                self.send(e.status, dict(e.extra, error=str(e)))
            except Exception as e:
                log('error', method, self.path, repr(e))
                self.send(500, {'error': 'Server error.'})
            finally:
                try:
                    self.write_action(method, started)
                except Exception as e:   # a log line is never worth a failed request
                    log('action log:', repr(e))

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


def backfill_names(git, book, actions):
    """Once: put the names added before this log existed into it. They come from
    the data repo's history, so they carry no IP and a time that is up to 5
    minutes late, and they are marked "from": "history"."""
    if book.data.get('backfilled'):
        return
    try:
        start = actions.first or time.time()
        old = [x for x in git.added_names() if x[0] < start][:200]
        book.flag('backfilled')     # first, so that a failure here can never repeat them
        for t, who, name in reversed(old):
            n = git.store.find(name) or {}
            info = {'name': name, 'gender': n.get('gender'), 'from': 'history'}
            entry = {'t': t, 'ip': '', 'user': None if who == 'public' else who,
                     'act': 'suggest_name' if who == 'public' else 'add_name',
                     'info': {k: v for k, v in info.items() if v}}
            actions.write({k: v for k, v in entry.items() if v is not None})
        log('action log: %d earlier added names filled in' % len(old))
    except Exception as e:      # next start tries again
        log('action log: could not fill in earlier names:', repr(e))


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
    beside = os.path.dirname(os.path.abspath(cfg['repo']))
    actions = ActionLog(cfg.get('log_dir') or os.path.join(beside, 'logs'))
    book = IpBook(cfg.get('admin_dir') or os.path.join(beside, 'admin'))
    board = Board(cfg.get('admin_dir') or os.path.join(beside, 'admin'), store, actions, book)
    backfill_names(git, book, actions)
    srv = ThreadingHTTPServer(('127.0.0.1', int(cfg['port'])), make_handler(store, git, cfg, actions, book, board))
    log('listening on 127.0.0.1:%s, data in %s' % (cfg['port'], cfg['repo']))
    log('action log: a day of voting ends at midnight, %s' % ZONE)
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
