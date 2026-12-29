#!/usr/bin/env python3
"""
Visitors log for benpewitt.com.

Reads the nginx access logs, keeps one row per visit (an IP's page views
until it has been quiet for 30 minutes) with the time, IP and where the IP
is, and writes a private page for /visitors/ (nginx puts a password on it).

It also keeps an action log, on two more private pages:

    /visitors/requests.html   every request to the site: which IP asked for what
    /visitors/nursery.html    everything done in Name Nursery, in detail, from
                              the log its server writes (baby-names/server/app.py)

    visitors.py update     read new log lines, then rebuild the pages
    visitors.py rebuild    just rebuild the pages
    visitors.py geodb      refresh the IP-location database now

Locations come from the DB-IP "IP to City Lite" database, downloaded once a
month and read locally (visitor IPs are never sent anywhere). Standard
library only. Settings: /etc/visitors/config.json (all optional), e.g.
    {"logs": ["/var/log/nginx/access.log*"], "ignore_ips": ["1.2.3.4"],
     "keep_request_days": 90, "keep_nursery_days": 365}
ignore_ips leaves an IP out of the visits and requests, not out of Name Nursery's log.

Nicknames (by device) and mutes (by IP) are set on Name Nursery's Admin tab (/baby-names/#admin); this
job only reads them, and shows them beside the IP.
"""
import csv
import datetime as dt
import glob
import gzip
import html
import io
import ipaddress
import json
import mmap
import os
import re
import sqlite3
import struct
import sys
import tempfile
import urllib.request

DATA = os.environ.get('VISITORS_DATA', '/var/lib/visitors')
WWW = os.path.join(DATA, 'www')
DB = os.path.join(DATA, 'visitors.db')
GEODB = os.path.join(DATA, 'dbip-city-lite.mmdb')
CONFIG = os.environ.get('VISITORS_CONFIG', '/etc/visitors/config.json')

GAP = 30 * 60            # seconds of quiet that end a visit
SHOW = 1500              # rows on the page (the CSV has everything)
SHOW_ACTIONS = 2500      # rows on the requests and nursery pages (their CSVs have everything)
KEEP_REQUESTS, KEEP_NURSERY = 90, 365                 # days
MAX_REQUESTS, MAX_NURSERY = 300_000, 200_000          # rows, whatever their age
NURSERY_LOGS = ['/var/lib/baby-names/logs/actions.log*']
NURSERY_IPS = '/var/lib/baby-names/admin/ips.json'
PLACES = os.path.join(DATA, 'places.json')            # where Name Nursery's IPs are, for its Admin tab
BOOK = {}                                             # ip_key -> {"muted": .., "nick": .. (old)}
DEVICES = {}                                          # Name Nursery's device id -> {"nick": ..}
SEEN_ON = {}                                          # ip_key -> nicknames of the devices seen on it

LINE = re.compile(r'^(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) (\S+)[^"]*" (\d{3}) \S+ "([^"]*)" "([^"]*)"')
# ip, user, time, method, path, status, bytes, referrer, user agent
REQUEST = re.compile(r'^(\S+) \S+ (\S+) \[([^\]]+)\] "(\S+) (\S+)[^"]*" (\d{3}) (\S+) "([^"]*)" "([^"]*)"')
BOT = re.compile(r'bot|crawl|spider|slurp|curl|wget|python|httpx|http-client|httpclient|go-http|java/|okhttp|'
                 r'libwww|axios|node-fetch|headless|facebookexternalhit|preview|monitor|scan|zgrab|nmap|'
                 r'masscan|fetcher|feed|validator|lighthouse|checker|nuclei|semrush|ahrefs|bytespider|gptbot', re.I)


def config():
    try:
        with open(CONFIG) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def read_book(path):
    try:
        with open(path) as f:
            data = json.load(f)
        return [{k: v for k, v in (data.get(part) or {}).items() if isinstance(v, dict)} for part in ('ips', 'devices')]
    except (OSError, ValueError, TypeError, AttributeError):
        return {}, {}


def ip_key(ip):
    """Same as ip_key in baby-names/server/app.py: IPv6 goes by its /64."""
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return ''
    if a.version == 6 and a.ipv4_mapped:
        a = a.ipv4_mapped
    return str(a) if a.version == 4 else str(ipaddress.IPv6Network((int(a), 64), strict=False))


def nick_of(ip, dev=None):
    """The device's nickname, or an old one given to the IP. nginx's log knows no
    devices, so there (dev=None) it is everybody nicknamed who was seen on that IP."""
    old = str((BOOK.get(ip_key(ip)) or {}).get('nick') or '')
    if dev is None:
        return ', '.join(SEEN_ON.get(ip_key(ip)) or ([old] if old else []))
    return str((DEVICES.get(dev) or {}).get('nick') or '') or ('' if dev else old)


def nick_html(ip, dev=None):
    nick = nick_of(ip, dev)
    muted = (BOOK.get(ip_key(ip)) or {}).get('muted') or (DEVICES.get(dev) or {}).get('muted')
    return ((f'<b>{html.escape(nick)}</b> ' if nick else '')
            + ('<span class="tag">muted</span> ' if muted else ''))


def read_people(con, path):
    ips, devices = read_book(path)
    BOOK.update(ips)
    DEVICES.update(devices)
    for ip, dev in con.execute("SELECT DISTINCT ip, dev FROM nursery WHERE dev != ''"):
        nick = str((devices.get(dev) or {}).get('nick') or '')
        names = SEEN_ON.setdefault(ip_key(ip), [])
        if nick and nick not in names:
            names.append(nick)


def is_page(method, path, status):
    """A page view: a GET for a page (not an image, script, API call...)."""
    if method != 'GET' or status not in (200, 304):
        return False
    p = path.split('?', 1)[0].split('#', 1)[0]
    if p.startswith(('/visitors', '/baby-names/api', '/api/', '/.well-known')):
        return False
    last = p.rsplit('/', 1)[-1]
    return p.endswith('/') or last.endswith(('.html', '.htm')) or '.' not in last


# ------------------------------------------------------------ IP location

class MMDB:
    """Minimal reader for MaxMind-format (.mmdb) databases."""
    MARK = b'\xab\xcd\xefMaxMind.com'

    def __init__(self, path):
        self.f = open(path, 'rb')
        self.buf = mmap.mmap(self.f.fileno(), 0, access=mmap.ACCESS_READ)
        m = self.buf.rfind(self.MARK)
        if m < 0:
            raise ValueError('not an mmdb file')
        meta, _ = self._decode(m + len(self.MARK), m + len(self.MARK))
        self.nodes = meta['node_count']
        self.rsize = meta['record_size']
        self.ipv = meta['ip_version']
        self.nbytes = self.rsize * 2 // 8
        self.data = self.nodes * self.nbytes + 16
        self.v4start = 0
        if self.ipv == 6:
            n = 0
            for _ in range(96):
                if n >= self.nodes:
                    break
                n = self._rec(n, 0)
            self.v4start = n

    def _rec(self, node, bit):
        b = self.buf[node * self.nbytes:(node + 1) * self.nbytes]
        if self.rsize == 24:
            return int.from_bytes(b[3:6] if bit else b[0:3], 'big')
        if self.rsize == 28:
            if bit:
                return ((b[3] & 0x0F) << 24) | int.from_bytes(b[4:7], 'big')
            return ((b[3] & 0xF0) << 20) | int.from_bytes(b[0:3], 'big')
        return int.from_bytes(b[4:8] if bit else b[0:4], 'big')

    def _decode(self, off, base):
        buf = self.buf
        ctrl = buf[off]; off += 1
        typ = ctrl >> 5
        if typ == 1:                                   # pointer
            ss, v = (ctrl >> 3) & 3, ctrl & 7
            if ss == 0:
                p = (v << 8) | buf[off]; off += 1
            elif ss == 1:
                p = ((v << 16) | int.from_bytes(buf[off:off + 2], 'big')) + 2048; off += 2
            elif ss == 2:
                p = ((v << 24) | int.from_bytes(buf[off:off + 3], 'big')) + 526336; off += 3
            else:
                p = int.from_bytes(buf[off:off + 4], 'big'); off += 4
            val, _ = self._decode(base + p, base)
            return val, off
        if typ == 0:
            typ = 7 + buf[off]; off += 1
        size = ctrl & 0x1F
        if size >= 29:
            n = size - 28
            extra = int.from_bytes(buf[off:off + n], 'big'); off += n
            size = 29 + extra if n == 1 else 285 + extra if n == 2 else 65821 + extra
        if typ == 2:
            return buf[off:off + size].decode('utf-8', 'replace'), off + size
        if typ == 3:
            return struct.unpack('>d', buf[off:off + 8])[0], off + 8
        if typ == 4:
            return bytes(buf[off:off + size]), off + size
        if typ in (5, 6, 9, 10):
            return int.from_bytes(buf[off:off + size], 'big'), off + size
        if typ == 7:
            out = {}
            for _ in range(size):
                k, off = self._decode(off, base)
                out[k], off = self._decode(off, base)
            return out, off
        if typ == 8:
            return int.from_bytes(buf[off:off + size].rjust(4, b'\0'), 'big', signed=True), off + size
        if typ == 11:
            out = []
            for _ in range(size):
                v, off = self._decode(off, base)
                out.append(v)
            return out, off
        if typ == 14:
            return bool(size), off
        if typ == 15:
            return struct.unpack('>f', buf[off:off + 4])[0], off + 4
        return None, off + size

    def get(self, ip):
        a = ipaddress.ip_address(ip)
        if a.version == 6 and a.ipv4_mapped:
            a = a.ipv4_mapped
        if a.version == 6 and self.ipv == 4:
            return None
        bits = a.max_prefixlen
        n = self.v4start if a.version == 4 else 0
        num = int(a)
        for i in range(bits):
            if n >= self.nodes:
                break
            n = self._rec(n, (num >> (bits - 1 - i)) & 1)
        if n <= self.nodes:
            return None
        base = self.data
        val, _ = self._decode(base + (n - self.nodes - 16), base)
        return val


def refresh_geodb(force=False):
    """Fetch this month's DB-IP City Lite (falls back to last month's)."""
    if not force and os.path.exists(GEODB) and os.path.getmtime(GEODB) > dt.datetime.now().timestamp() - 32 * 86400:
        return False
    today = dt.date.today()
    prev = (today.replace(day=1) - dt.timedelta(days=1))
    for d in (today, prev):
        url = 'https://download.db-ip.com/free/dbip-city-lite-%04d-%02d.mmdb.gz' % (d.year, d.month)
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'visitors-log/1'})
            with urllib.request.urlopen(req, timeout=120) as r:
                raw = gzip.decompress(r.read())
            if MMDB.MARK not in raw[-200000:]:
                continue
            fd, tmp = tempfile.mkstemp(dir=DATA)
            with os.fdopen(fd, 'wb') as f:
                f.write(raw)
            os.chmod(tmp, 0o644)
            os.replace(tmp, GEODB)
            print('geo database:', url)
            return True
        except Exception as e:                      # keep the old one
            print('geo database download failed:', url, e, file=sys.stderr)
    return False


def locate(geo, ip):
    empty = {'city': '', 'region': '', 'country': '', 'cc': '', 'lat': None, 'lon': None}
    try:
        a = ipaddress.ip_address(ip)
        if a.is_private or a.is_loopback or a.is_link_local:
            return {**empty, 'country': 'local network'}
        r = geo.get(ip) if geo else None
    except Exception:
        return empty
    if not r:
        return empty
    en = lambda o: ((o or {}).get('names') or {}).get('en', '')
    subs = r.get('subdivisions') or [{}]
    loc = r.get('location') or {}
    return {'city': en(r.get('city')), 'region': en(subs[0]), 'country': en(r.get('country')),
            'cc': (r.get('country') or {}).get('iso_code', ''), 'lat': loc.get('latitude'), 'lon': loc.get('longitude')}


# ------------------------------------------------------------ storage

def db():
    con = sqlite3.connect(DB)
    con.executescript('''
      CREATE TABLE IF NOT EXISTS visits (
        id INTEGER PRIMARY KEY, ip TEXT, first INTEGER, last INTEGER, pages TEXT, hits INTEGER,
        ua TEXT, ref TEXT, bot INTEGER, city TEXT, region TEXT, country TEXT, cc TEXT, lat REAL, lon REAL);
      CREATE INDEX IF NOT EXISTS visits_ip ON visits(ip, last);
      CREATE INDEX IF NOT EXISTS visits_first ON visits(first);
      CREATE TABLE IF NOT EXISTS files (inode INTEGER PRIMARY KEY, offset INTEGER);
      CREATE TABLE IF NOT EXISTS nursery_files (inode INTEGER PRIMARY KEY, offset INTEGER);
      CREATE TABLE IF NOT EXISTS requests (
        id INTEGER PRIMARY KEY, t INTEGER, ip TEXT, method TEXT, path TEXT, status INTEGER, bytes INTEGER,
        user TEXT, ref TEXT, ua TEXT, kind TEXT, noise INTEGER, place TEXT, cc TEXT);
      CREATE INDEX IF NOT EXISTS requests_t ON requests(t);
      CREATE TABLE IF NOT EXISTS nursery (
        id INTEGER PRIMARY KEY, t REAL, ip TEXT, user TEXT, act TEXT, info TEXT, status INTEGER, error TEXT,
        ms REAL, method TEXT, path TEXT, ua TEXT, lang TEXT, forwarded TEXT, bot INTEGER, place TEXT, cc TEXT);
      CREATE INDEX IF NOT EXISTS nursery_t ON nursery(t);
    ''')
    if 'dev' not in [c[1] for c in con.execute('PRAGMA table_info(nursery)')]:
        con.execute("ALTER TABLE nursery ADD COLUMN dev TEXT DEFAULT ''")
    return con


def read_lines(con, patterns, table='files'):
    """New lines from every log file, resuming each by inode where we left off."""
    first_run = con.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0] == 0
    seen = {}
    out = []
    paths = sorted({p for pat in patterns for p in glob.glob(pat)}, reverse=True)   # oldest first
    for path in paths:
        try:
            st = os.stat(path)
        except OSError:
            continue
        if path.endswith('.gz'):
            # compressed old logs are only read once, to fill in history on the first run
            if first_run:
                try:
                    with gzip.open(path, 'rt', errors='replace') as f:
                        out.extend(f.read().splitlines())
                except OSError:
                    pass
            continue
        row = con.execute(f'SELECT offset FROM {table} WHERE inode = ?', (st.st_ino,)).fetchone()
        off = row[0] if row else 0
        if off > st.st_size:
            off = 0                                  # truncated in place
        with open(path, 'rb') as f:
            f.seek(off)
            chunk = f.read()
        end = chunk.rfind(b'\n') + 1                 # leave a half-written line for next time
        out.extend(chunk[:end].decode('utf-8', 'replace').splitlines())
        seen[st.st_ino] = off + end
    for ino, off in seen.items():
        con.execute(f'INSERT OR REPLACE INTO {table} (inode, offset) VALUES (?, ?)', (ino, off))
    if seen:
        con.execute(f'DELETE FROM {table} WHERE inode NOT IN (%s)' % ','.join('?' * len(seen)), list(seen))
    return out


def ingest(con, lines, geo, ignore):
    hits = []
    for line in lines:
        m = LINE.match(line)
        if not m:
            continue
        ip, when, method, path, status, ref, ua = m.groups()
        if ip in ignore or not is_page(method, path, int(status)):
            continue
        try:
            t = int(dt.datetime.strptime(when, '%d/%b/%Y:%H:%M:%S %z').timestamp())
        except ValueError:
            continue
        hits.append((t, ip, path.split('?', 1)[0][:200], ref[:300], ua[:300]))
    hits.sort()
    cache = {}
    for t, ip, path, ref, ua in hits:
        v = con.execute('SELECT id, last, pages, hits FROM visits WHERE ip = ? ORDER BY last DESC LIMIT 1', (ip,)).fetchone()
        if v and v[1] <= t + 5 and t - v[1] < GAP:
            pages = json.loads(v[2])
            if path not in pages and len(pages) < 40:
                pages.append(path)
            con.execute('UPDATE visits SET last = ?, pages = ?, hits = ? WHERE id = ?', (max(t, v[1]), json.dumps(pages), v[3] + 1, v[0]))
            continue
        if v and v[1] > t + 5:
            continue                                 # already counted (re-read of an old log)
        if ip not in cache:
            cache[ip] = locate(geo, ip)
        g = cache[ip]
        own = ref if ref not in ('-', '') and 'benpewitt.com' not in ref else ''
        con.execute('''INSERT INTO visits (ip, first, last, pages, hits, ua, ref, bot, city, region, country, cc, lat, lon)
                       VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)''',
                    (ip, t, t, json.dumps([path]), ua, own, is_bot(ua),
                     g['city'], g['region'], g['country'], g['cc'], g['lat'], g['lon']))
    return len(hits)


def all_lines(con, patterns):
    """Every line read_lines has already returned, from the logs still on disk."""
    for path in sorted({p for pat in patterns for p in glob.glob(pat)}, reverse=True):
        try:
            if path.endswith('.gz'):
                with gzip.open(path, 'rt', errors='replace') as f:
                    yield from (line.rstrip('\n') for line in f)
                continue
            row = con.execute('SELECT offset FROM files WHERE inode = ?', (os.stat(path).st_ino,)).fetchone()
            left = row[0] if row else 0
            with open(path, 'rb') as f:
                for raw in f:
                    left -= len(raw)
                    if left < 0:
                        break
                    yield raw.decode('utf-8', 'replace').rstrip('\n')
        except (OSError, EOFError):
            continue


def is_bot(ua):
    return 1 if not ua or ua == '-' or BOT.search(ua) else 0


def place_of(geo, ip, cache):
    if ip not in cache:
        g = locate(geo, ip)
        cache[ip] = (', '.join(x for x in (g['city'], g['region'], g['country']) if x), g['cc'])
    return cache[ip]


def request_kind(method, path, status):
    last = path.rsplit('/', 1)[-1]
    if status >= 400:
        return 'refused'
    if path.startswith(('/baby-names/api/', '/auth/', '/ski/api/', '/api/')):
        return 'action'
    if method == 'GET' and '.' in last and not last.endswith(('.html', '.htm')):
        return 'file'
    return 'page' if method == 'GET' else 'action'


def ingest_requests(con, lines, geo, ignore, since):
    """Every request in nginx's log. Query strings are dropped: they can hold sign-in codes."""
    cache, rows, days = {}, [], set()
    for line in lines:
        m = REQUEST.match(line)
        if not m or m[1] in ignore:
            continue
        ip, user, when, method, path, status, size, ref, ua = m.groups()
        try:
            t = int(dt.datetime.strptime(when, '%d/%b/%Y:%H:%M:%S %z').timestamp())
        except ValueError:
            continue
        if t < since:
            continue
        status = int(status)
        path = path.split('?', 1)[0].split('#', 1)[0][:300]
        kind = request_kind(method, path, status)
        # Scanners fishing for files that aren't here, whatever browser they claim to be.
        noise = 1 if is_bot(ua) or status in (400, 404, 405, 444) else 0
        # A name typed at a failed password prompt could be the password itself.
        user = '' if user == '-' or status == 401 else user[:60]
        ref = '' if ref in ('-', '') else re.sub(r'[?#].*$', '', ref)[:300]
        place, cc = place_of(geo, ip, cache)
        days.add(utc_day(t))
        rows.append((t, ip, method[:10], path, status, int(size) if size.isdigit() else None, user, ref,
                     ua[:300], kind, noise, place, cc))
    con.executemany('INSERT INTO requests (t, ip, method, path, status, bytes, user, ref, ua, kind, noise, place, cc) '
                    'VALUES (%s)' % ','.join('?' * 13), rows)
    return days


def ingest_nursery(con, lines, geo):
    """Name Nursery's own action log: one JSON object per line."""
    cache, n = {}, 0
    for line in lines:
        try:
            a = json.loads(line)
            ip, t = str(a['ip']), float(a['t'])
            info = a.get('info') if isinstance(a.get('info'), dict) else {}
        except (ValueError, KeyError, TypeError):
            continue
        place, cc = place_of(geo, ip, cache)
        s = lambda k: str(a.get(k) or '')
        con.execute('INSERT INTO nursery (t, ip, user, act, info, status, error, ms, method, path, ua, lang, forwarded, '
                    'bot, place, cc, dev) VALUES (%s)' % ','.join('?' * 17),
                    (t, ip, s('user'), s('act'), json.dumps(info, ensure_ascii=False), a.get('status'), s('error'),
                     a.get('ms'), s('method'), s('path'), s('ua'), s('lang'), s('forwarded'), is_bot(s('ua')), place, cc, s('dev')))
        n += 1
    return n


def prune(con, table, since, most):
    con.execute(f'DELETE FROM {table} WHERE t < ?', (since,))
    con.execute(f'DELETE FROM {table} WHERE id IN (SELECT id FROM {table} ORDER BY t DESC LIMIT -1 OFFSET ?)', (most,))


# ------------------------------------------------------------ the page

def device(ua):
    if not ua or ua == '-':
        return '?'
    os_ = next((n for k, n in [('iPhone', 'iPhone'), ('iPad', 'iPad'), ('Android', 'Android'), ('Windows', 'Windows'),
                               ('Mac OS X', 'Mac'), ('CrOS', 'ChromeOS'), ('Linux', 'Linux')] if k in ua), '')
    br = next((n for k, n in [('Edg/', 'Edge'), ('OPR/', 'Opera'), ('SamsungBrowser', 'Samsung'), ('Firefox/', 'Firefox'),
                              ('CriOS', 'Chrome'), ('Chrome/', 'Chrome'), ('Safari/', 'Safari')] if k in ua), '')
    if not (os_ or br):
        return ua[:40]
    return ' · '.join(x for x in (br, os_) if x)


def flag(cc):
    return ''.join(chr(0x1F1E6 + ord(c) - 65) for c in cc.upper()) if len(cc) == 2 and cc.isalpha() else ''


def write_atomic(path, text):
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path))
    with os.fdopen(fd, 'w', encoding='utf-8', newline='') as f:
        f.write(text)
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def utc_day(t):
    return dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime('%Y-%m-%d')


def write_csv(name, header, rows):
    """A CSV for a spreadsheet: text that would run as a formula there is quoted."""
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    for r in rows:
        w.writerow(["'" + v if isinstance(v, str) and v[:1] in ('=', '+', '-', '@', '\t', '\r') else v for v in r])
    write_atomic(os.path.join(WWW, name), buf.getvalue())


def iso(t):
    return dt.datetime.fromtimestamp(t, dt.timezone.utc).isoformat(' ', 'milliseconds' if isinstance(t, float) else 'seconds')[:23]


STYLE = """
:root{--bg:#ece7d7;--ink:#262a1d;--mute:#6d6f5c;--line:#d3ccb6;--card:#f6f2e6;--red:#c8532d}
@media (prefers-color-scheme:dark){:root{--bg:#1e2018;--ink:#e8e3d1;--mute:#9a9a86;--line:#3a3d30;--card:#272a20;--red:#e07a52}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:1280px;margin:0 auto;padding:24px 16px 48px}h1{margin:0 0 4px;font-size:22px}h2{font-size:15px;margin:18px 0 8px}
.sub,.more{color:var(--mute)}.sub{margin:0 0 14px}.more{font-size:12px}a{color:inherit}
nav{display:flex;gap:14px;margin:0 0 14px;flex-wrap:wrap}nav [aria-current]{font-weight:700;text-decoration:none}
.bar{display:flex;gap:16px;align-items:center;margin:0 0 8px;flex-wrap:wrap}
input[type=search]{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:6px;padding:6px 10px;width:min(340px,100%)}
.wrap{overflow-x:auto;border:1px solid var(--line);border-radius:8px;background:var(--card);margin-bottom:14px}
table{border-collapse:collapse;width:100%;min-width:760px}th,td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--mute)}td.t{white-space:nowrap}td.w{overflow-wrap:anywhere}
button.ip{font:13px ui-monospace,Menlo,Consolas,monospace;color:inherit;background:none;border:0;padding:0;text-decoration:underline;cursor:pointer;text-align:left}
.tag{background:var(--line);border-radius:4px;padding:0 5px;font-size:11px}.bad{color:var(--red)}.days{line-height:2}body:not(.noise) tr.n{display:none}tr.hide{display:none}
"""
SCRIPT = """
const f=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});
for(const c of document.querySelectorAll('[data-t]'))c.textContent=f.format(new Date(c.dataset.t*1000));
const q=document.getElementById('q'),rows=[...document.querySelectorAll('#log tbody tr')],n=document.getElementById('n'),b=document.getElementById('noise');
const go=()=>{const words=q.value.toLowerCase().split(/\\s+/).filter(Boolean);let k=0;document.body.classList.toggle('noise',b.checked);
for(const r of rows){r.s??=(r.textContent+' '+[...r.querySelectorAll('[title]')].map(x=>x.title).join(' ')).toLowerCase();
const ip=r.querySelector('.ip').textContent;const ok=words.every(w=>w===ip||(!/^[\\d.]+$|:.*:/.test(w)&&r.s.includes(w))||(/^[\\d.]+$|:.*:/.test(w)&&ip.startsWith(w)));
r.classList.toggle('hide',!ok);if(ok&&(b.checked||!r.classList.contains('n')))k++}n.textContent=k+' shown'};
q.oninput=go;b.onchange=go;
document.addEventListener('click',e=>{const i=e.target.closest('button.ip');if(i){q.value=q.value===i.textContent?'':i.textContent;go();document.getElementById('log').scrollIntoView()}});
if(location.hash.length>1)q.value=decodeURIComponent(location.hash.slice(1));go();
"""


def action_page(name, title, sub, people, header, trs, noise_label, downloads):
    now = int(dt.datetime.now().timestamp())
    tabs = [('index.html', './', 'Visits'), ('requests.html', 'requests.html', 'Requests'), ('nursery.html', 'nursery.html', 'Name Nursery'),
            ('', '/baby-names/#admin', 'Admin (nicknames, mutes)')]
    nav = ''.join(f'<a href="{href}"{" aria-current=page" if f == name else ""}>{t}</a>' for f, href, t in tabs)
    ths = lambda hs: ''.join(f'<th>{x}</th>' for x in hs)
    write_atomic(os.path.join(WWW, name), f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>{title}</title><style>{STYLE}</style></head><body><main>
<nav>{nav}</nav><h1>{title}</h1><p class="sub">{sub} Updated <span data-t="{now}"></span>.</p>
<h2>Busiest IPs, last 7 days</h2>
<div class="wrap"><table><thead><tr>{ths(people[0])}</tr></thead><tbody>{"".join(people[1]) or "<tr><td>nothing yet</td></tr>"}</tbody></table></div>
<h2>Every action, newest first</h2>
<div class="bar"><input type="search" id="q" placeholder="Filter: an IP, a name, a page…" aria-label="Filter">
<label><input type="checkbox" id="noise"> {noise_label}</label><span id="n" class="more"></span></div>
<div class="wrap"><table id="log"><thead><tr>{ths(header)}</tr></thead><tbody>{"".join(trs)}</tbody></table></div>
<p class="sub days">{downloads}</p>
<p class="more">Times in your time zone. Click an IP to see only that one. Locations are approximate, from <a href="https://db-ip.com">DB-IP</a>.</p>
</main><script>{SCRIPT}</script></body></html>
''')


def ip_cell(ip, place, cc, dev=None):
    e = html.escape
    if not ip:
        return '<td><button type="button" class="ip" hidden></button><span class="more">not recorded</span></td>'
    who = nick_html(ip, dev) + (f'<span class="more">device #{e(dev[:4])}</span>' if dev else '')
    return f'<td>{who}{"<br>" if who else ""}<button type="button" class="ip">{e(ip)}</button><br><span class="more">{flag(cc)} {e(place or "—")}</span></td>'


def render_requests(con, days):
    e = html.escape
    now = int(dt.datetime.now().timestamp())
    cols = 't, ip, method, path, status, bytes, user, ref, ua, kind, noise, place, cc'
    pick = f"SELECT {cols} FROM requests WHERE kind != 'file' AND noise = ? ORDER BY t DESC, id DESC LIMIT ?"
    rows = con.execute(pick, (0, SHOW_ACTIONS)).fetchall() + con.execute(pick, (1, 1000)).fetchall()
    rows.sort(key=lambda r: -r[0])
    trs = []
    for t, ip, method, path, status, size, user, ref, ua, kind, noise, place, cc in rows:
        what = {'page': 'opened', 'refused': 'refused', 'action': 'action'}[kind]
        trs.append(f'<tr class="{"n" if noise else ""}"><td class="t" data-t="{t}"></td>{ip_cell(ip, place, cc)}'
                   f'<td>{what}</td><td class="w">{e(method)} {e(path)}{f" <span class=more>as {e(user)}</span>" if user else ""}</td>'
                   f'<td class="{"bad" if status >= 400 else ""}">{status}</td>'
                   f'<td class="w more">{e(re.sub(r"^https?://", "", ref))}</td><td title="{e(ua)}">{e(device(ua))}</td></tr>')
    people = [f'<tr>{ip_cell(ip, place, cc)}<td>{pages}</td><td>{acts}</td><td>{files}</td><td>{bad}</td>'
              f'<td class="t" data-t="{first}"></td><td class="t" data-t="{last}"></td></tr>'
              for ip, place, cc, pages, acts, files, bad, first, last in con.execute("""
                SELECT ip, MAX(place), MAX(cc), SUM(kind = 'page'), SUM(kind = 'action'), SUM(kind = 'file'), SUM(kind = 'refused'),
                       MIN(t), MAX(t) FROM requests WHERE noise = 0 AND t >= ? GROUP BY ip ORDER BY COUNT(*) DESC LIMIT 25""", (now - 7 * 86400,))]
    # One CSV per UTC day, rewritten only while that day still gets new lines.
    for day in days:
        start = int(dt.datetime.strptime(day + ' +0000', '%Y-%m-%d %z').timestamp())
        write_csv(f'requests-{day}.csv',
                  ['time_utc', 'ip', 'place', 'country', 'kind', 'method', 'path', 'status', 'bytes', 'signed_in_as', 'referrer', 'user_agent', 'bot_or_scan'],
                  ((iso(t), ip, place, cc, kind, method, path, status, size, user, ref, ua, noise)
                   for t, ip, method, path, status, size, user, ref, ua, kind, noise, place, cc in con.execute(
                       f'SELECT {cols} FROM requests WHERE t >= ? AND t < ? ORDER BY t, id', (start, start + 86400))))
    oldest = con.execute('SELECT MIN(t) FROM requests').fetchone()[0]
    have = sorted(os.path.basename(p)[9:-4] for p in glob.glob(os.path.join(WWW, 'requests-*.csv')))
    for day in have:
        if oldest is None or day < utc_day(oldest):
            os.remove(os.path.join(WWW, f'requests-{day}.csv'))
    links = ' · '.join(f'<a href="requests-{d}.csv" download>{d}</a>' for d in reversed(have) if oldest is not None and d >= utc_day(oldest))
    action_page('requests.html', 'Requests', 'Which IP asked for what, across the whole site.',
                (['IP', 'Pages', 'Actions', 'Files', 'Refused', 'First', 'Last'], people),
                ['When', 'IP', 'What', 'Address', 'Result', 'Came from', 'Device'], trs, 'show bots and missing pages',
                f'Everything, images and scripts included, as one CSV per day (UTC): {links or "none yet"}')


LIST = {'girl': 'girls', 'boy': 'boys'}
PAGE = {'vote': 'Vote', 'top': 'Leaderboard', 'add': 'Add a name', 'login': 'Log in', 'rank': 'Rank', 'list': 'My list',
        'dash': 'Dashboard', 'names': 'Names', 'admin': 'Admin'}


def describe(act, i):
    """A nursery action in words. Everything in `i` came from a visitor or from the names list."""
    g = lambda k: str(i.get(k, '?'))
    lst = LIST.get(i.get('list') or i.get('gender'), '')
    on = f' ({lst})' if lst else ''
    if act == 'vote':
        pts = f", +{i['points']} points: {g('winner_score')} vs {g('loser_score')}" if 'points' in i else ', muted: not counted' if i.get('muted') else ''
        return f"voted {g('winner')} over {g('loser')}{on}{pts}"
    if act == 'rank_pick':
        return f"picked {g('winner')} over {g('loser')}{on}" + (f", placing {i['name']}" if 'name' in i else '')
    if act in ('vote_skip', 'rank_skip'):
        return f"skipped {g('name')} or {g('other')}{on}"
    if act == 'rank_undo':
        return f"undid a pick: {g('name')} or {g('other')}{on}"
    if act == 'rank_restart':
        return f"started {g('name')} over{on}"
    if act == 'open':
        return f"opened {PAGE.get(i.get('page'), 'a page')}{on}"
    if act == 'switch_list':
        return f"switched to {lst or '?'} on {PAGE.get(i.get('page'), 'a page')}"
    if act == 'place':
        b = i.get('between') or [None, None]
        near = ' and '.join(str(x) for x in b if x)
        return (f"ranked {g('name')}{on}" + (f" #{i['rank']} of {i['of']}" if 'rank' in i else '')
                + (f", next to {near}" if near else '') + (f", picks needed: {i['picks']}" if 'picks' in i else ''))
    if act == 'take_out':
        return f"took {g('name')} out of the ranking{on}" + (f", was #{i['was_rank']}" if 'was_rank' in i else '')
    if act in ('suggest_name', 'add_name'):
        return (f"{'suggested' if act == 'suggest_name' else 'added'} {g('name')} ({g('gender')})"
                + (', moved to the family list' if i.get('promoted') else ', already there' if i.get('already_there') else '')
                + (' (before this log started, so no IP; time within 5 minutes)' if i.get('from') == 'history' else ''))
    if act == 'edit_name':
        ch = i.get('changed') or {}
        return f"edited {g('name')}: " + ('; '.join(f"{k} {v[0] or 'empty'} → {v[1] or 'empty'}" for k, v in ch.items()) or 'no change')
    if act == 'delete_name':
        r = i.get('had_ranks') or {}
        return f"deleted {g('name')}" + (' (was ' + ', '.join(f'{k} #{v}' for k, v in r.items()) + ')' if r else '')
    if act == 'nickname':
        whose = g('target') if re.search('[.:]', g('target')) else 'device #' + g('target')[:4]
        return f"nicknamed {whose} {i['nick']}" if i.get('nick') else f"removed the nickname of {whose}"
    if act in ('mute', 'unmute'):
        return f"{act}d " + (g('target') if re.search('[.:]', g('target')) else 'device #' + g('target')[:4])
    if act in ('board', 'board_undo'):
        return ('undid: ' if act == 'board_undo' else 'leaderboard: ') + g('did')
    if act == 'login':
        return f"logged in as {g('username')}"
    return {'logout': 'logged out', 'load_app': 'loaded the app', 'load_names': 'loaded the names', 'load_pairs': 'got matchups to vote on',
            'load_private': 'loaded the private rankings', 'sync': 'pressed Save now', 'load_admin': 'loaded the admin page',
            'admin_change': 'tried to change something on the admin page', 'event': 'page report',
            'flood': 'sent too many requests, ' + str(i.get('note', ''))}.get(act, 'something else')


def in_words(act, i, status, method, path):
    refused = isinstance(status, int) and status >= 400
    if act == 'other':
        return f'{method} {path}'
    if refused and act == 'login':
        return f"failed to log in as {i.get('username', '?')}"
    return ('refused: ' if refused else '') + describe(act, i)


def render_nursery(con, fresh):
    e = html.escape
    now = int(dt.datetime.now().timestamp())
    cols = 't, ip, user, act, info, status, error, ms, method, path, ua, lang, forwarded, bot, place, cc, dev'
    quiet = "act IN ('load_app', 'load_names', 'load_pairs', 'load_private', 'load_admin')"
    pick = f'SELECT {cols}, {quiet} FROM nursery WHERE {{}} ORDER BY t DESC, id DESC LIMIT ?'
    rows = (con.execute(pick.format(f'NOT {quiet}'), (SHOW_ACTIONS,)).fetchall()
            + con.execute(pick.format(quiet), (1000,)).fetchall())
    rows.sort(key=lambda r: -r[0])
    trs = []
    for t, ip, user, act, info, status, error, ms, method, path, ua, lang, fwd, bot, place, cc, dev, dull in rows:
        i = json.loads(info)
        more = '\n'.join([f'{method} {path}', f'took {ms} ms', *(f'{k}: {json.dumps(v, ensure_ascii=False)}' for k, v in i.items()),
                          *([f'language: {lang}'] if lang else []), *([f'forwarded for (claimed): {fwd}'] if fwd else [])])
        bad = isinstance(status, int) and status >= 400
        words = in_words(act, i, status, method, path)
        trs.append(f'<tr class="{"n" if dull else ""}"><td class="t" data-t="{t}"></td>{ip_cell(ip, place, cc, dev)}<td>{e(user) or "—"}</td>'
                   f'<td class="w" title="{e(more)}">{e(words)}{f"<br><span class=bad>{e(error)}</span>" if error else ""}</td>'
                   f'<td class="{"bad" if bad else ""}">{e(str(status or ""))}</td>'
                   f'<td title="{e(ua)}">{e(device(ua))}</td></tr>')
    people = [f'<tr>{ip_cell(ip, place, cc)}<td>{e(users or "—")}</td><td>{votes}</td><td>{picks}</td><td>{names}</td><td>{bad}</td>'
              f'<td class="t" data-t="{first}"></td><td class="t" data-t="{last}"></td></tr>'
              for ip, place, cc, users, votes, picks, names, bad, first, last in con.execute("""
                SELECT ip, MAX(place), MAX(cc), GROUP_CONCAT(DISTINCT NULLIF(user, '')), SUM(act = 'vote' AND status = 200), SUM(act = 'rank_pick'),
                       SUM(act IN ('suggest_name', 'add_name', 'edit_name', 'delete_name', 'place', 'take_out')), SUM(COALESCE(status, 0) >= 400),
                       MIN(t), MAX(t) FROM nursery WHERE t >= ? AND ip != '' GROUP BY ip ORDER BY COUNT(*) DESC LIMIT 50""", (now - 7 * 86400,))]
    if fresh or not os.path.exists(os.path.join(WWW, 'nursery.csv')):
        write_csv('nursery.csv', ['time_utc', 'ip', 'place', 'country', 'signed_in_as', 'action', 'in_words', 'details', 'status', 'error', 'ms',
                                  'method', 'path', 'user_agent', 'language', 'forwarded_for_claimed', 'bot', 'device', 'nickname_now'],
                  ((iso(t), ip, place, cc, user, act, in_words(act, json.loads(info), status, method, path), info, status, error, ms, method, path, ua, lang, fwd, bot, dev, nick_of(ip, dev))
                   for t, ip, user, act, info, status, error, ms, method, path, ua, lang, fwd, bot, place, cc, dev in
                   con.execute(f'SELECT {cols} FROM nursery ORDER BY t DESC, id DESC')))
    action_page('nursery.html', 'Name Nursery', 'Which IP did what, and who was logged in. Hover an action for every detail.',
                (['IP', 'Logged in as', 'Votes', 'Ranker picks', 'Name and list changes', 'Refused', 'First', 'Last'], people),
                ['When', 'IP', 'User', 'Action', 'Result', 'Device'], trs, 'show page loads',
                '<a href="nursery.csv" download>Download everything (CSV)</a>')


def write_places(con):
    write_atomic(PLACES, json.dumps({ip: [place, cc] for ip, place, cc in con.execute(
        "SELECT ip, MAX(place), MAX(cc) FROM nursery WHERE ip != '' GROUP BY ip ORDER BY MAX(t) DESC LIMIT 10000")}))


def render(con):
    os.makedirs(WWW, exist_ok=True)
    os.chmod(WWW, 0o755)
    now = int(dt.datetime.now().timestamp())
    def uniq(since):
        return con.execute('SELECT COUNT(DISTINCT ip), COUNT(*) FROM visits WHERE bot = 0 AND first >= ?', (since,)).fetchone()
    midnight = int(dt.datetime.now().replace(hour=0, minute=0, second=0, microsecond=0).timestamp())
    stats = [('Today', uniq(midnight)), ('7 days', uniq(now - 7 * 86400)), ('30 days', uniq(now - 30 * 86400)), ('All time', uniq(0))]
    countries = con.execute('''SELECT country, cc, COUNT(DISTINCT ip) n FROM visits WHERE bot = 0 AND first >= ? AND country != ''
                               GROUP BY country ORDER BY n DESC LIMIT 12''', (now - 30 * 86400,)).fetchall()
    rows = con.execute('SELECT * FROM visits ORDER BY first DESC LIMIT ?', (SHOW,)).fetchall()
    bots = sum(1 for r in rows if r[8])
    e = html.escape

    trs = []
    for (_id, ip, first, last, pages, hits, ua, ref, bot, city, region, country, cc, lat, lon) in rows:
        pl = json.loads(pages)
        where = ', '.join(x for x in (city, region, country) if x) or '—'
        mapl = f' <a class="map" href="https://www.openstreetmap.org/?mlat={lat}&mlon={lon}#map=9/{lat}/{lon}" target="_blank" rel="noreferrer">map</a>' if lat is not None else ''
        refhost = re.sub(r'^https?://([^/]+).*$', r'\1', ref) if ref else ''
        dur = last - first
        stay = '' if dur < 60 else f'{dur // 60} min'
        trs.append(
            f'<tr class="{"bot" if bot else ""}"><td class="t" data-t="{first}"></td>'
            f'<td class="ip">{nick_html(ip)}<a href="https://ipinfo.io/{e(ip)}" target="_blank" rel="noreferrer">{e(ip)}</a>'
            f'<br><a class="map" href="requests.html#{e(ip)}">what it did</a></td>'
            f'<td>{flag(cc)} {e(where)}{mapl}</td>'
            f'<td title="{e(chr(10).join(pl))}">{e(pl[0])}{f" <span class=more>+{len(pl) - 1}</span>" if len(pl) > 1 else ""}'
            f'{f" <span class=more>{stay}</span>" if stay else ""}</td>'
            f'<td>{e(refhost)}</td><td title="{e(ua)}">{e(device(ua))}{" <span class=tag>bot</span>" if bot else ""}</td></tr>')

    cards = ''.join(f'<div class="card"><b>{n}</b><span>{e(k)}</span><em>{v} visits</em></div>' for k, (n, v) in stats)
    top = ''.join(f'<li>{flag(cc)} {e(c)} <b>{n}</b></li>' for c, cc, n in countries) or '<li>nothing yet</li>'
    page = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Visitors</title>
<style>
:root{{--bg:#ece7d7;--ink:#262a1d;--mute:#6d6f5c;--line:#d3ccb6;--card:#f6f2e6;--red:#c8532d}}
@media (prefers-color-scheme:dark){{:root{{--bg:#1e2018;--ink:#e8e3d1;--mute:#9a9a86;--line:#3a3d30;--card:#272a20;--red:#e07a52}}}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--ink);font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif}}
main{{max-width:1180px;margin:0 auto;padding:24px 16px 48px}}h1{{margin:0 0 4px;font-size:22px}}.sub{{color:var(--mute);margin:0 0 18px}}
.cards{{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:16px}}
.card{{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 12px}}.card b{{display:block;font-size:24px}}
.card span{{color:var(--mute)}}.card em{{display:block;font-style:normal;color:var(--mute);font-size:12px}}
.top{{list-style:none;padding:0;margin:0 0 18px;display:flex;flex-wrap:wrap;gap:6px}}.top li{{background:var(--card);border:1px solid var(--line);border-radius:99px;padding:3px 10px}}
.bar{{display:flex;gap:16px;align-items:center;margin:0 0 8px;color:var(--mute);flex-wrap:wrap}}
.wrap{{overflow-x:auto;border:1px solid var(--line);border-radius:8px;background:var(--card)}}
table{{border-collapse:collapse;width:100%;min-width:760px}}th,td{{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}}
th{{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--mute);position:sticky;top:0;background:var(--card)}}
td.t{{white-space:nowrap}}td.ip{{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px}}a{{color:inherit}}
.more,.map{{color:var(--mute);font-size:12px}}.tag{{background:var(--line);border-radius:4px;padding:0 5px;font-size:11px}}
body:not(.showbots) tr.bot{{display:none}}tr.day td{{background:var(--bg);font-weight:600;color:var(--mute);font-size:12px}}
footer{{margin-top:14px;color:var(--mute);font-size:12px}}
</style></head><body><main>
<h1>Visitors</h1>
<p class="sub">One row per visit (an IP's page views until it's been quiet 30 minutes). Updated <span data-t="{now}" class="t"></span>.</p>
<p><a href="requests.html">Every request, by IP</a> · <a href="nursery.html">Name Nursery actions, by IP</a> · <a href="/baby-names/#admin">Nicknames and mutes</a></p>
<div class="cards">{cards}</div>
<p class="sub" style="margin-bottom:6px">Top countries, last 30 days (people, not visits)</p><ul class="top">{top}</ul>
<div class="bar"><label><input type="checkbox" id="bots"> show bots and scripts ({bots})</label>
<a href="visits.csv" download>download everything (CSV)</a></div>
<div class="wrap"><table><thead><tr><th>When</th><th>IP</th><th>Where</th><th>Pages</th><th>From</th><th>Device</th></tr></thead>
<tbody>{"".join(trs)}</tbody></table></div>
<footer>Times in your time zone. Locations are approximate (city level, sometimes only the ISP's city).
IP geolocation by <a href="https://db-ip.com">DB-IP</a>.</footer>
</main><script>
const f=new Intl.DateTimeFormat(undefined,{{dateStyle:'medium',timeStyle:'short'}}),d=new Intl.DateTimeFormat(undefined,{{weekday:'long',month:'long',day:'numeric'}});
let last='';for(const c of document.querySelectorAll('[data-t]')){{const t=new Date(c.dataset.t*1000);c.textContent=f.format(t);
const tr=c.closest('tr');if(!tr)continue;const k=d.format(t);if(k!==last){{last=k;const r=document.createElement('tr');r.className='day';r.innerHTML='<td colspan="6"></td>';r.firstChild.textContent=k;tr.before(r);}}}}
const b=document.getElementById('bots');try{{b.checked=localStorage.getItem('bots')==='1'}}catch(e){{}}
const s=()=>{{document.body.classList.toggle('showbots',b.checked);try{{localStorage.setItem('bots',b.checked?'1':'0')}}catch(e){{}}}};b.onchange=s;s();
</script></body></html>
'''
    write_atomic(os.path.join(WWW, 'index.html'), page)

    iso = lambda t: dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime('%Y-%m-%d %H:%M:%S')
    write_csv('visits.csv',
              ['first_seen_utc', 'last_seen_utc', 'ip', 'city', 'region', 'country', 'lat', 'lon', 'pages', 'hits', 'referrer', 'user_agent', 'bot'],
              ([iso(first), iso(last), ip, city, region, country, lat, lon, ' '.join(json.loads(pages)), hits, ref, ua, bot]
               for (_id, ip, first, last, pages, hits, ua, ref, bot, city, region, country, cc, lat, lon) in con.execute('SELECT * FROM visits ORDER BY first DESC')))


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'update'
    os.makedirs(DATA, exist_ok=True)
    cfg = config()
    if cmd == 'geodb':
        refresh_geodb(force=True)
        return
    con = db()
    days, acts = set(), 1
    if cmd == 'update':
        refresh_geodb()
        geo = None
        try:
            geo = MMDB(GEODB) if os.path.exists(GEODB) else None
        except Exception as ex:
            print('geo database unreadable:', ex, file=sys.stderr)
        logs = cfg.get('logs') or ['/var/log/nginx/access.log*']
        ignore = set(cfg.get('ignore_ips') or [])
        lines = read_lines(con, logs)
        n = ingest(con, lines, geo, ignore)
        now = dt.datetime.now().timestamp()
        keep = now - 86400 * cfg.get('keep_request_days', KEEP_REQUESTS)
        # The first time, go back over the logs that were read before requests were kept.
        backfill = con.execute('PRAGMA user_version').fetchone()[0] < 1
        days = ingest_requests(con, all_lines(con, logs) if backfill else lines, geo, ignore, keep)
        prune(con, 'requests', keep, MAX_REQUESTS)
        con.execute('PRAGMA user_version = 1')
        con.commit()
        if n:
            print(f'{n} page views from {len(lines)} log lines')
        acts = ingest_nursery(con, read_lines(con, cfg.get('nursery_logs') or NURSERY_LOGS, 'nursery_files'), geo)
        prune(con, 'nursery', now - 86400 * cfg.get('keep_nursery_days', KEEP_NURSERY), MAX_NURSERY)
        con.commit()
    read_people(con, cfg.get('nursery_ips') or NURSERY_IPS)
    render(con)
    con.commit()
    render_requests(con, days)
    render_nursery(con, acts)
    write_places(con)
    os.chmod(DB, 0o600)


if __name__ == '__main__':
    main()
