#!/usr/bin/env python3
"""
benpewitt.com accounts: sign in with rhysfuller.com (OpenID Connect), plus
per-user storage for the Ski Tracker app's recorded days.

Standard library only.

  app.py serve          run it (systemd does this)
  app.py set-client     store the OIDC client id + secret (prompts; never put
                        the secret on a command line or in git)
  app.py users          list accounts

Config: /etc/accounts/config.json (override with ACCOUNTS_CONFIG).

Sign-in flow (browser):
  /auth/login?next=/account/ -> rhysfuller.com/o/authorize (code + PKCE)
  -> /auth/callback -> session cookie -> next
App flow (Ski Tracker):
  app opens /auth/app/start?redirect_uri=dev.skitracker://auth&code_challenge=..
  -> same sign-in -> dev.skitracker://auth?code=..&state=..
  -> app POSTs /auth/app/token {code, code_verifier} -> long-lived API token
  The client secret stays on this server; the app never sees it.

The ID token comes straight from the provider's token endpoint over TLS, so
per OpenID Connect Core 3.1.3.7 its issuer is vouched for by TLS; we still
check iss, aud, exp and nonce.
"""

import base64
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
import tempfile
import time
import zipfile
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlencode, urlparse

CONFIG_PATH = os.environ.get('ACCOUNTS_CONFIG', '/etc/accounts/config.json')
TESTING = os.environ.get('ACCOUNTS_TESTING') == '1'
SESSION_DAYS = 60
STATE_TTL = 600          # seconds a sign-in may take
APP_CODE_TTL = 120       # seconds the app has to swap its one-time code
COOKIE = 'bp_session'
LOGIN_COOKIE = 'bp_login'  # ties a sign-in to the browser that started it
SKI_FILES = ('gps.csv', 'baro.csv', 'jumps.csv', 'pistes.json', 'raw.bin.gz')
DAY_RE = re.compile(r'^\d{10,16}$')
CHALLENGE_RE = re.compile(r'^[A-Za-z0-9_-]{43}$')
NEXT_RE = re.compile(r'^/[A-Za-z0-9/_\-.?=&%]*$')


def log(*a):
    print(time.strftime('%Y-%m-%d %H:%M:%S'), *a, flush=True)


# --------------------------------------------------------------------- config

def load_config():
    with open(CONFIG_PATH) as f:
        cfg = json.load(f)
    cfg.setdefault('port', 8790)
    cfg.setdefault('base_url', 'https://benpewitt.com')
    cfg.setdefault('issuer', 'https://rhysfuller.com/o')
    cfg.setdefault('scopes', 'openid profile email')
    cfg.setdefault('data', '/var/lib/accounts')
    cfg.setdefault('app_redirects', ['dev.skitracker://auth'])
    cfg.setdefault('max_ski_file_mb', 200)
    cfg.setdefault('max_ski_user_mb', 5000)
    cfg.setdefault('client_id', '')
    cfg.setdefault('client_secret', '')
    return cfg


def save_config(cfg):
    os.makedirs(os.path.dirname(CONFIG_PATH), exist_ok=True)
    tmp = CONFIG_PATH + '.tmp'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        json.dump(cfg, f, indent=2)
    os.replace(tmp, CONFIG_PATH)


def b64url(b):
    return base64.urlsafe_b64encode(b).rstrip(b'=').decode()


def b64url_decode(s):
    return base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))


def s256(verifier):
    return b64url(hashlib.sha256(verifier.encode()).digest())


def sha(s):
    return hashlib.sha256(s.encode()).hexdigest()


class ApiError(Exception):
    def __init__(self, status, msg):
        super().__init__(msg)
        self.status = status
        self.msg = msg


# ----------------------------------------------------------------------- OIDC

class Provider:
    """The OpenID provider, from its discovery document (fetched lazily, cached)."""

    def __init__(self, cfg):
        self.cfg = cfg
        self.meta = None
        self.lock = threading.Lock()

    def http(self, url, data=None, headers=None):
        if not TESTING and not url.startswith('https://'):
            raise ApiError(502, 'provider must use https')
        req = urllib.request.Request(url, data=data, headers=dict(headers or {}))
        req.add_header('User-Agent', 'benpewitt-accounts/1')
        req.add_header('Accept', 'application/json')
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return json.loads(r.read() or b'{}')
        except urllib.error.HTTPError as e:
            body = e.read()[:300].decode(errors='replace')
            log('provider %s -> %s %s' % (url, e.code, body))
            raise ApiError(502, 'sign-in provider error')
        except (urllib.error.URLError, OSError, ValueError) as e:
            log('provider %s failed: %s' % (url, e))
            raise ApiError(502, 'sign-in provider unreachable')

    def discovery(self):
        with self.lock:
            if self.meta is None:
                m = self.http(self.cfg['issuer'].rstrip('/') + '/.well-known/openid-configuration')
                if m.get('issuer') != self.cfg['issuer']:
                    raise ApiError(502, 'issuer mismatch in discovery')
                self.meta = m
            return self.meta

    def authorize_url(self, state, nonce, challenge):
        m = self.discovery()
        q = {
            'response_type': 'code',
            'client_id': self.cfg['client_id'],
            'redirect_uri': self.cfg['base_url'] + '/auth/callback',
            'scope': self.cfg['scopes'],
            'state': state,
            'nonce': nonce,
            'code_challenge': challenge,
            'code_challenge_method': 'S256',
        }
        return m['authorization_endpoint'] + '?' + urlencode(q)

    def exchange(self, code, verifier):
        m = self.discovery()
        basic = base64.b64encode(('%s:%s' % (
            urllib.parse.quote(self.cfg['client_id'], safe=''),
            urllib.parse.quote(self.cfg['client_secret'], safe=''),
        )).encode()).decode()
        data = urlencode({
            'grant_type': 'authorization_code',
            'code': code,
            'redirect_uri': self.cfg['base_url'] + '/auth/callback',
            'code_verifier': verifier,
        }).encode()
        return self.http(m['token_endpoint'], data, {
            'Authorization': 'Basic ' + basic,
            'Content-Type': 'application/x-www-form-urlencoded',
        })

    def userinfo(self, access_token):
        m = self.discovery()
        if not m.get('userinfo_endpoint') or not access_token:
            return {}
        try:
            return self.http(m['userinfo_endpoint'], headers={'Authorization': 'Bearer ' + access_token})
        except ApiError:
            return {}  # names are nice to have; the ID token already says who it is

    def check_id_token(self, id_token, nonce):
        try:
            payload = json.loads(b64url_decode(id_token.split('.')[1]))
        except Exception:
            raise ApiError(502, 'bad id token')
        aud = payload.get('aud')
        auds = aud if isinstance(aud, list) else [aud]
        if payload.get('iss') != self.cfg['issuer']:
            raise ApiError(502, 'id token issuer mismatch')
        if self.cfg['client_id'] not in auds:
            raise ApiError(502, 'id token audience mismatch')
        if int(payload.get('exp', 0)) < time.time() - 60:
            raise ApiError(502, 'id token expired')
        if not hmac.compare_digest(str(payload.get('nonce', '')), nonce):
            raise ApiError(502, 'id token nonce mismatch')
        if not payload.get('sub'):
            raise ApiError(502, 'id token has no subject')
        return payload


# ---------------------------------------------------------------------- store

class Store:
    def __init__(self, cfg):
        self.data = cfg['data']
        os.makedirs(self.data, exist_ok=True)
        self.db_path = os.path.join(self.data, 'accounts.db')
        self.lock = threading.Lock()
        self.db = sqlite3.connect(self.db_path, check_same_thread=False)
        self.db.executescript('''
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY,
                issuer TEXT NOT NULL, sub TEXT NOT NULL,
                username TEXT, name TEXT, email TEXT,
                created REAL NOT NULL, last_login REAL NOT NULL,
                UNIQUE (issuer, sub));
            CREATE TABLE IF NOT EXISTS tokens (
                hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL,
                label TEXT, created REAL NOT NULL, last_used REAL);
        ''')

    def upsert_user(self, issuer, sub, claims):
        now = time.time()
        username = claims.get('preferred_username') or claims.get('name') or ''
        with self.lock, self.db:
            self.db.execute('''
                INSERT INTO users (issuer, sub, username, name, email, created, last_login)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (issuer, sub) DO UPDATE SET
                  username = excluded.username, name = excluded.name,
                  email = excluded.email, last_login = excluded.last_login''',
                (issuer, sub, username, claims.get('name') or '', claims.get('email') or '', now, now))
            return self.db.execute('SELECT id FROM users WHERE issuer = ? AND sub = ?', (issuer, sub)).fetchone()[0]

    def user(self, uid):
        with self.lock:
            r = self.db.execute('SELECT id, username, name, email, created FROM users WHERE id = ?', (uid,)).fetchone()
        if not r:
            return None
        return {'id': r[0], 'username': r[1], 'name': r[2], 'email': r[3], 'created': int(r[4])}

    def users(self):
        with self.lock:
            return self.db.execute('SELECT id, username, name, email, created, last_login FROM users ORDER BY id').fetchall()

    def new_token(self, uid, label):
        tok = secrets.token_urlsafe(32)
        with self.lock, self.db:
            self.db.execute('INSERT INTO tokens (hash, user_id, label, created) VALUES (?, ?, ?, ?)',
                            (sha(tok), uid, label, time.time()))
        return tok

    def token_user(self, tok):
        with self.lock, self.db:
            r = self.db.execute('SELECT user_id FROM tokens WHERE hash = ?', (sha(tok),)).fetchone()
            if r:
                self.db.execute('UPDATE tokens SET last_used = ? WHERE hash = ?', (time.time(), sha(tok)))
        return r[0] if r else None

    def revoke(self, tok):
        with self.lock, self.db:
            self.db.execute('DELETE FROM tokens WHERE hash = ?', (sha(tok),))

    # ---- ski days: <data>/ski/<user id>/<day id>/<file>
    def ski_dir(self, uid, day=None):
        d = os.path.join(self.data, 'ski', str(int(uid)))
        return os.path.join(d, day) if day else d

    def ski_days(self, uid):
        root = self.ski_dir(uid)
        out = []
        if not os.path.isdir(root):
            return out
        for day in sorted(os.listdir(root), reverse=True):
            if not DAY_RE.match(day):
                continue
            files = {}
            updated = 0
            for f in SKI_FILES:
                p = os.path.join(root, day, f)
                if os.path.isfile(p):
                    st = os.stat(p)
                    files[f] = st.st_size
                    updated = max(updated, st.st_mtime)
            if files:
                out.append({'id': day, 'files': files, 'updated': int(updated)})
        return out


# -------------------------------------------------------------------- limiter

class Limiter:
    def __init__(self, n, window):
        self.n, self.window = n, window
        self.hits = {}
        self.lock = threading.Lock()

    def hit(self, key):
        now = time.time()
        with self.lock:
            q = [t for t in self.hits.get(key, []) if t > now - self.window]
            if len(q) >= self.n:
                self.hits[key] = q
                return False
            q.append(now)
            self.hits[key] = q
            if len(self.hits) > 10_000:
                self.hits.clear()
            return True


LOGINS = Limiter(30, 600)
SWAPS = Limiter(20, 600)


# -------------------------------------------------------------------- handler

def make_handler(cfg, provider, store):
    secret = cfg['secret'].encode()
    pending = {}      # state -> sign-in in progress
    app_codes = {}    # one-time code -> {uid, challenge, exp}
    lock = threading.Lock()
    max_file = int(cfg['max_ski_file_mb']) * 1024 * 1024
    max_user = int(cfg['max_ski_user_mb']) * 1024 * 1024

    def sign(uid, exp):
        mac = hmac.new(secret, ('%d|%d' % (uid, exp)).encode(), hashlib.sha256).hexdigest()
        return '%d.%d.%s' % (uid, exp, mac)

    def verify(tok):
        try:
            uid, exp, mac = tok.split('.')
            good = hmac.new(secret, ('%s|%s' % (uid, exp)).encode(), hashlib.sha256).hexdigest()
            if hmac.compare_digest(mac, good) and int(exp) > time.time():
                return int(uid)
        except Exception:
            pass
        return None

    def sweep():
        now = time.time()
        with lock:
            for d in (pending, app_codes):
                for k in [k for k, v in d.items() if v['exp'] < now]:
                    del d[k]

    def cookie(value, max_age):
        secure = '' if TESTING else '; Secure'
        return '%s=%s; Path=/; Max-Age=%d; HttpOnly; SameSite=Lax%s' % (COOKIE, value, max_age, secure)

    class Handler(BaseHTTPRequestHandler):
        server_version = 'accounts'
        sys_version = ''
        timeout = 60            # a connection that stalls doesn't hold a thread
        protocol_version = 'HTTP/1.1'

        def log_message(self, fmt, *a):
            pass

        def ip(self):
            if self.client_address[0] in ('127.0.0.1', '::1'):
                return self.headers.get('X-Real-IP') or self.client_address[0]
            return self.client_address[0]

        # ---- who is asking
        def bearer(self):
            h = self.headers.get('Authorization') or ''
            return h[7:].strip() if h.lower().startswith('bearer ') else None

        def uid(self, allow_cookie=True):
            tok = self.bearer()
            if tok:
                return store.token_user(tok)
            return verify(self.cookie(COOKIE)) if allow_cookie else None

        def cookie(self, name):
            for part in (self.headers.get('Cookie') or '').split(';'):
                k, _, v = part.strip().partition('=')
                if k == name:
                    return v
            return ''

        # ---- responses
        def send_json(self, status, obj, extra=None):
            body = json.dumps(obj, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def redirect(self, url, extra=None):
            self.send_response(302)
            self.send_header('Location', url)
            self.send_header('Content-Length', '0')
            self.send_header('Cache-Control', 'no-store')
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()

        def error_page(self, status, msg):
            body = ('<!doctype html><meta charset=utf-8><title>Sign-in problem</title>'
                    '<p>Sign-in didn\'t work: %s.</p><p><a href="/account/">Try again</a></p>'
                    % msg.replace('<', '&lt;')).encode()
            self.send_response(status)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def json_body(self, limit=8192):
            n = int(self.headers.get('Content-Length') or 0)
            if n < 0 or n > limit:
                raise ApiError(413, 'too big')
            try:
                b = json.loads(self.rfile.read(n) or b'{}')
            except ValueError:
                raise ApiError(400, 'bad json')
            if not isinstance(b, dict):
                raise ApiError(400, 'bad json')
            return b

        # ---- routes
        def handle_method(self, method):
            u = urlparse(self.path)
            path, q = u.path, {k: v[0] for k, v in parse_qs(u.query).items()}
            try:
                if path.startswith('/auth/'):
                    return self.auth(method, path[5:], q)
                if path.startswith('/ski/api/'):
                    return self.ski(method, path[8:])
                raise ApiError(404, 'not found')
            except ApiError as e:
                if path in ('/auth/login', '/auth/callback', '/auth/app/start'):
                    return self.error_page(e.status, e.msg)
                self.send_json(e.status, {'error': e.msg}, {'Connection': 'close'})
                self.close_connection = True
            except Exception as e:  # never leak a traceback
                log('error on %s %s: %r' % (method, path, e))
                self.send_json(500, {'error': 'server error'}, {'Connection': 'close'})
                self.close_connection = True

        def start_signin(self, app=None, nxt='/account/'):
            if not cfg['client_id'] or not cfg['client_secret']:
                raise ApiError(503, 'sign-in is not set up yet (app.py set-client)')
            if not LOGINS.hit(self.ip()):
                raise ApiError(429, 'too many sign-in attempts, wait a few minutes')
            sweep()
            state = secrets.token_urlsafe(24)
            nonce = secrets.token_urlsafe(24)
            verifier = secrets.token_urlsafe(48)
            with lock:
                pending[state] = {'nonce': nonce, 'verifier': verifier, 'next': nxt,
                                  'app': app, 'exp': time.time() + STATE_TTL}
            secure = '' if TESTING else '; Secure'
            self.redirect(provider.authorize_url(state, nonce, s256(verifier)), {
                'Set-Cookie': '%s=%s; Path=/auth/; Max-Age=%d; HttpOnly; SameSite=Lax%s' % (LOGIN_COOKIE, sha(state), STATE_TTL, secure)})

        def auth(self, method, path, q):
            if method == 'GET' and path == '/login':
                nxt = q.get('next', '/account/')
                if not NEXT_RE.match(nxt) or nxt.startswith('//'):
                    nxt = '/account/'
                return self.start_signin(nxt=nxt)

            if method == 'GET' and path == '/app/start':
                redirect = q.get('redirect_uri', '')
                if redirect not in cfg['app_redirects']:
                    raise ApiError(400, 'unknown app')
                if q.get('code_challenge_method') != 'S256' or not CHALLENGE_RE.match(q.get('code_challenge', '')):
                    raise ApiError(400, 'bad code challenge')
                return self.start_signin(app={'redirect': redirect, 'challenge': q['code_challenge'],
                                              'state': q.get('state', '')[:200]})

            if method == 'GET' and path == '/callback':
                # Only the browser that started this sign-in may finish it. Otherwise a link
                # could sign somebody in to an account that isn't theirs.
                if not hmac.compare_digest(self.cookie(LOGIN_COOKIE).encode(), sha(q.get('state', '')).encode()):
                    raise ApiError(400, 'that sign-in was started in another browser, start again')
                with lock:
                    p = pending.pop(q.get('state', ''), None)
                if not p or p['exp'] < time.time():
                    raise ApiError(400, 'that sign-in expired, start again')
                if 'error' in q:
                    raise ApiError(400, 'rhysfuller.com said ' + q['error'][:60])
                if not q.get('code'):
                    raise ApiError(400, 'no code')
                tok = provider.exchange(q['code'], p['verifier'])
                claims = provider.check_id_token(tok.get('id_token') or '', p['nonce'])
                info = provider.userinfo(tok.get('access_token'))
                if info.get('sub') and info['sub'] != claims['sub']:
                    info = {}
                uid = store.upsert_user(cfg['issuer'], claims['sub'], {**claims, **info})
                log('sign-in user %d (%s)' % (uid, 'app' if p['app'] else 'web'))
                if p['app']:
                    code = secrets.token_urlsafe(32)
                    with lock:
                        app_codes[code] = {'uid': uid, 'challenge': p['app']['challenge'],
                                           'exp': time.time() + APP_CODE_TTL}
                    return self.redirect(p['app']['redirect'] + '?' + urlencode(
                        {'code': code, 'state': p['app']['state']}))
                exp = int(time.time() + SESSION_DAYS * 86400)
                return self.redirect(p['next'], {'Set-Cookie': cookie(sign(uid, exp), SESSION_DAYS * 86400)})

            if method == 'POST' and path == '/app/token':
                if not SWAPS.hit(self.ip()):
                    raise ApiError(429, 'slow down')
                b = self.json_body()
                with lock:
                    c = app_codes.pop(str(b.get('code', '')), None)
                if not c or c['exp'] < time.time():
                    raise ApiError(400, 'code expired, sign in again')
                if not hmac.compare_digest(s256(str(b.get('code_verifier', ''))), c['challenge']):
                    raise ApiError(400, 'code verifier mismatch')
                label = str(b.get('device', 'Ski Tracker'))[:60]
                return self.send_json(200, {'token': store.new_token(c['uid'], label), 'user': store.user(c['uid'])})

            if method == 'GET' and path == '/me':
                uid = self.uid()
                user = store.user(uid) if uid else None
                return self.send_json(200, {'signed_in': bool(user), 'user': user})

            if method == 'POST' and path == '/logout':
                # Custom header: a cross-site form can't send it, so no CSRF.
                if self.bearer():
                    store.revoke(self.bearer())
                    return self.send_json(200, {'ok': True})
                if self.headers.get('X-Requested-With') != 'account':
                    raise ApiError(403, 'forbidden')
                return self.send_json(200, {'ok': True}, {'Set-Cookie': cookie('', 0)})

            raise ApiError(404, 'not found')

        def ski(self, method, path):
            parts = [p for p in path.split('/') if p]
            # Reads work with the site cookie (account page); writes need the app's token.
            uid = self.uid(allow_cookie=(method == 'GET'))
            if not uid or not store.user(uid):
                raise ApiError(401, 'sign in first')

            if method == 'GET' and parts == ['days']:
                return self.send_json(200, {'days': store.ski_days(uid)})

            if method == 'GET' and parts == ['export.zip']:
                return self.send_export(uid)

            if len(parts) == 3 and parts[0] == 'days' and DAY_RE.match(parts[1]) and parts[2] in SKI_FILES:
                p = os.path.join(store.ski_dir(uid, parts[1]), parts[2])
                if method == 'GET':
                    if not os.path.isfile(p):
                        raise ApiError(404, 'no such file')
                    with open(p, 'rb') as f:
                        return self.send_file(f, os.path.getsize(p), 'ski-%s-%s' % (parts[1], parts[2]))
                if method == 'PUT':
                    try:
                        n = int(self.headers.get('Content-Length') or -1)
                    except ValueError:
                        n = -1
                    if n < 0:
                        raise ApiError(411, 'length required')
                    if n > max_file:
                        raise ApiError(413, 'file too big')
                    used = sum(sum(d['files'].values()) for d in store.ski_days(uid))
                    if used + n > max_user:
                        raise ApiError(413, 'your backup space is full')
                    os.makedirs(os.path.dirname(p), exist_ok=True)
                    tmp = p + '.part'
                    left = n
                    with open(tmp, 'wb') as f:
                        while left > 0:
                            chunk = self.rfile.read(min(left, 1 << 16))
                            if not chunk:
                                break
                            f.write(chunk)
                            left -= len(chunk)
                    if left:
                        os.remove(tmp)
                        raise ApiError(400, 'upload cut short')
                    os.replace(tmp, p)
                    return self.send_json(200, {'ok': True, 'size': n})

            raise ApiError(404, 'not found')

        def send_file(self, f, size, name, ctype='application/octet-stream'):
            self.send_response(200)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(size))
            self.send_header('Content-Disposition', 'attachment; filename="%s"' % name)
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.end_headers()
            while True:
                chunk = f.read(1 << 16)
                if not chunk:
                    break
                self.wfile.write(chunk)

        def send_export(self, uid):
            """All of the user's ski days as one zip: <day>/<file>, built in a temp file."""
            root = store.ski_dir(uid)
            with tempfile.TemporaryFile() as tmp:
                with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as z:
                    for d in store.ski_days(uid):
                        for name in d['files']:
                            # raw.bin.gz is already compressed.
                            z.write(os.path.join(root, d['id'], name), '%s/%s' % (d['id'], name),
                                    zipfile.ZIP_STORED if name.endswith('.gz') else zipfile.ZIP_DEFLATED)
                size = tmp.tell()
                tmp.seek(0)
                self.send_file(tmp, size, 'ski-data-%s.zip' % time.strftime('%Y-%m-%d'), 'application/zip')

        def do_GET(self):
            self.handle_method('GET')

        def do_POST(self):
            self.handle_method('POST')

        def do_PUT(self):
            self.handle_method('PUT')

    return Handler


# ----------------------------------------------------------------------- main

def serve():
    cfg = load_config()
    if not cfg.get('secret'):
        cfg['secret'] = secrets.token_hex(32)
        save_config(cfg)
    store = Store(cfg)
    provider = Provider(cfg)
    srv = ThreadingHTTPServer(('127.0.0.1', int(cfg['port'])), make_handler(cfg, provider, store))
    srv.daemon_threads = True
    log('accounts listening on 127.0.0.1:%s, provider %s' % (cfg['port'], cfg['issuer']))
    # Exit when this file changes (a deploy); systemd restarts with the new code.
    me = os.path.abspath(__file__)
    mtime = os.stat(me).st_mtime

    def watch():
        while True:
            time.sleep(5)
            try:
                if os.stat(me).st_mtime != mtime:
                    log('code changed, restarting')
                    os._exit(0)
            except OSError:
                pass
    threading.Thread(target=watch, daemon=True).start()
    srv.serve_forever()


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'serve'
    if cmd == 'serve':
        serve()
    elif cmd == 'set-client':
        try:
            cfg = load_config()
        except FileNotFoundError:
            cfg = {}
        cid = input('Client ID from rhysfuller.com: ').strip()
        sec = getpass.getpass('Client secret (not shown): ').strip()
        if not cid or not sec:
            sys.exit('Both are needed.')
        cfg['client_id'], cfg['client_secret'] = cid, sec
        cfg.setdefault('secret', secrets.token_hex(32))
        save_config(cfg)
        print('Saved to %s. Restart: systemctl restart accounts' % CONFIG_PATH)
    elif cmd == 'users':
        for r in Store(load_config()).users():
            print('%4d  %-20s %-24s %s' % (r[0], r[1], r[2], r[3]))
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main()
