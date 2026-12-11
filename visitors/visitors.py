#!/usr/bin/env python3
"""
Visitors log for benpewitt.com.

Reads the nginx access logs, keeps one row per visit (an IP's page views
until it has been quiet for 30 minutes) with the time, IP and where the IP
is, and writes a private page for /visitors/ (nginx puts a password on it).

    visitors.py update     read new log lines, then rebuild the page
    visitors.py rebuild    just rebuild the page
    visitors.py geodb      refresh the IP-location database now

Locations come from the DB-IP "IP to City Lite" database, downloaded once a
month and read locally (visitor IPs are never sent anywhere). Standard
library only. Settings: /etc/visitors/config.json (all optional), e.g.
    {"logs": ["/var/log/nginx/access.log*"], "ignore_ips": ["1.2.3.4"]}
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

LINE = re.compile(r'^(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) (\S+)[^"]*" (\d{3}) \S+ "([^"]*)" "([^"]*)"')
BOT = re.compile(r'bot|crawl|spider|slurp|curl|wget|python|httpx|http-client|httpclient|go-http|java/|okhttp|'
                 r'libwww|axios|node-fetch|headless|facebookexternalhit|preview|monitor|scan|zgrab|nmap|'
                 r'masscan|fetcher|feed|validator|lighthouse|checker|nuclei|semrush|ahrefs|bytespider|gptbot', re.I)


def config():
    try:
        with open(CONFIG) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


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
    ''')
    return con


def read_lines(con, patterns):
    """New lines from every log file, resuming each by inode where we left off."""
    first_run = con.execute('SELECT COUNT(*) FROM files').fetchone()[0] == 0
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
        row = con.execute('SELECT offset FROM files WHERE inode = ?', (st.st_ino,)).fetchone()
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
        con.execute('INSERT OR REPLACE INTO files (inode, offset) VALUES (?, ?)', (ino, off))
    if seen:
        con.execute('DELETE FROM files WHERE inode NOT IN (%s)' % ','.join('?' * len(seen)), list(seen))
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
                    (ip, t, t, json.dumps([path]), ua, own, 1 if (not ua or ua == '-' or BOT.search(ua)) else 0,
                     g['city'], g['region'], g['country'], g['cc'], g['lat'], g['lon']))
    return len(hits)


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
            f'<td class="ip"><a href="https://ipinfo.io/{e(ip)}" target="_blank" rel="noreferrer">{e(ip)}</a></td>'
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

    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(['first_seen_utc', 'last_seen_utc', 'ip', 'city', 'region', 'country', 'lat', 'lon', 'pages', 'hits', 'referrer', 'user_agent', 'bot'])
    iso = lambda t: dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime('%Y-%m-%d %H:%M:%S')
    for (_id, ip, first, last, pages, hits, ua, ref, bot, city, region, country, cc, lat, lon) in con.execute('SELECT * FROM visits ORDER BY first DESC'):
        w.writerow([iso(first), iso(last), ip, city, region, country, lat, lon, ' '.join(json.loads(pages)), hits, ref, ua, bot])
    write_atomic(os.path.join(WWW, 'visits.csv'), buf.getvalue())


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'update'
    os.makedirs(DATA, exist_ok=True)
    cfg = config()
    if cmd == 'geodb':
        refresh_geodb(force=True)
        return
    con = db()
    if cmd == 'update':
        refresh_geodb()
        geo = None
        try:
            geo = MMDB(GEODB) if os.path.exists(GEODB) else None
        except Exception as ex:
            print('geo database unreadable:', ex, file=sys.stderr)
        lines = read_lines(con, cfg.get('logs') or ['/var/log/nginx/access.log*'])
        n = ingest(con, lines, geo, set(cfg.get('ignore_ips') or []))
        con.commit()
        if n:
            print(f'{n} page views from {len(lines)} log lines')
    render(con)
    con.commit()
    os.chmod(DB, 0o600)


if __name__ == '__main__':
    main()
