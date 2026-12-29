#!/usr/bin/env python3
"""End-to-end tests against a fake OpenID provider. Run: python3 test_accounts.py"""

import base64
import hashlib
import http.client
import json
import os
import secrets
import shutil
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlencode, urlparse

TMP = tempfile.mkdtemp()
os.environ['ACCOUNTS_CONFIG'] = os.path.join(TMP, 'config.json')
os.environ['ACCOUNTS_TESTING'] = '1'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import app  # noqa: E402


def b64(b):
    return base64.urlsafe_b64encode(b).rstrip(b'=').decode()


class FakeProvider:
    """Minimal OIDC provider: discovery, authorize (auto-approves), token, userinfo."""

    def __init__(self):
        self.codes = {}
        self.srv = ThreadingHTTPServer(('127.0.0.1', 0), self.handler())
        self.url = 'http://127.0.0.1:%d/o' % self.srv.server_port
        self.client_id, self.client_secret = 'cid-123', 'sec-456'
        self.sub = 'rhys-user-42'
        self.tamper = None
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def handler(self):
        fp = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def j(self, status, obj):
                b = json.dumps(obj).encode()
                self.send_response(status)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(b)))
                self.end_headers()
                self.wfile.write(b)

            def do_GET(self):
                u = urlparse(self.path)
                q = {k: v[0] for k, v in parse_qs(u.query).items()}
                if u.path == '/o/.well-known/openid-configuration':
                    return self.j(200, {
                        'issuer': fp.url, 'authorization_endpoint': fp.url + '/authorize/',
                        'token_endpoint': fp.url + '/token/', 'userinfo_endpoint': fp.url + '/userinfo/'})
                if u.path == '/o/authorize/':
                    assert q['client_id'] == fp.client_id and q['code_challenge_method'] == 'S256'
                    code = secrets.token_hex(8)
                    fp.codes[code] = q
                    self.send_response(302)
                    self.send_header('Location', q['redirect_uri'] + '?' + urlencode({'code': code, 'state': q['state']}))
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
                if u.path == '/o/userinfo/':
                    if self.headers.get('Authorization') != 'Bearer at-1':
                        return self.j(401, {})
                    return self.j(200, {'sub': fp.sub, 'preferred_username': 'ben', 'name': 'Ben P', 'email': 'b@example.com'})
                self.j(404, {})

            def do_POST(self):
                n = int(self.headers.get('Content-Length') or 0)
                f = {k: v[0] for k, v in parse_qs(self.rfile.read(n).decode()).items()}
                auth = base64.b64decode(self.headers['Authorization'][6:]).decode()
                if auth != '%s:%s' % (fp.client_id, fp.client_secret):
                    return self.j(401, {'error': 'invalid_client'})
                q = fp.codes.pop(f.get('code'), None)
                if not q:
                    return self.j(400, {'error': 'invalid_grant'})
                chal = b64(hashlib.sha256(f['code_verifier'].encode()).digest())
                if chal != q['code_challenge'] or f['redirect_uri'] != q['redirect_uri']:
                    return self.j(400, {'error': 'invalid_grant'})
                claims = {'iss': fp.url, 'aud': fp.client_id, 'sub': fp.sub, 'exp': time.time() + 300,
                          'nonce': q['nonce']}
                if fp.tamper:
                    claims.update(fp.tamper)
                idt = b64(b'{"alg":"RS256"}') + '.' + b64(json.dumps(claims).encode()) + '.sig'
                self.j(200, {'access_token': 'at-1', 'id_token': idt, 'token_type': 'Bearer'})
        return H


class AccountsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.idp = FakeProvider()
        cfg = {'port': 0, 'base_url': 'http://placeholder', 'issuer': cls.idp.url,
               'client_id': cls.idp.client_id, 'client_secret': cls.idp.client_secret,
               'secret': 'x' * 64, 'data': os.path.join(TMP, 'data'),
               'app_redirects': ['dev.skitracker://auth'], 'max_ski_file_mb': 1, 'max_ski_user_mb': 3}
        with open(os.environ['ACCOUNTS_CONFIG'], 'w') as f:
            json.dump(cfg, f)
        cfg = app.load_config()
        cls.srv = ThreadingHTTPServer(('127.0.0.1', 0), None)
        cfg['base_url'] = 'http://127.0.0.1:%d' % cls.srv.server_port
        cls.srv.RequestHandlerClass = app.make_handler(cfg, app.Provider(cfg), app.Store(cfg))
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.port = cls.srv.server_port

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(TMP, ignore_errors=True)

    def req(self, method, path, body=None, headers=None, port=None):
        c = http.client.HTTPConnection('127.0.0.1', port or self.port, timeout=10)
        c.request(method, path, body=body, headers=headers or {})
        r = c.getresponse()
        data = r.read()
        c.close()
        return r, data

    def follow_to_callback(self, start_path):
        r, _ = self.req('GET', start_path)
        self.assertEqual(r.status, 302, start_path)
        ck = r.getheader('Set-Cookie').split(';')[0]
        auth = urlparse(r.getheader('Location'))
        r2, _ = self.req('GET', auth.path + '?' + auth.query, port=auth.port)
        cb = urlparse(r2.getheader('Location'))
        return self.req('GET', cb.path + '?' + cb.query, headers={'Cookie': ck})

    def app_signin(self):
        verifier = secrets.token_urlsafe(48)
        chal = b64(hashlib.sha256(verifier.encode()).digest())
        r, _ = self.follow_to_callback('/auth/app/start?' + urlencode({
            'redirect_uri': 'dev.skitracker://auth', 'code_challenge': chal,
            'code_challenge_method': 'S256', 'state': 'appstate'}))
        self.assertEqual(r.status, 302)
        loc = urlparse(r.getheader('Location'))
        self.assertEqual(loc.scheme + '://' + loc.netloc, 'dev.skitracker://auth')
        q = {k: v[0] for k, v in parse_qs(loc.query).items()}
        self.assertEqual(q['state'], 'appstate')
        return q['code'], verifier

    def swap(self, code, verifier):
        return self.req('POST', '/auth/app/token', json.dumps({'code': code, 'code_verifier': verifier}),
                        {'Content-Type': 'application/json'})

    def test_web_signin_sets_cookie_and_me(self):
        r, _ = self.follow_to_callback('/auth/login?next=/account/')
        self.assertEqual(r.status, 302)
        self.assertEqual(r.getheader('Location'), '/account/')
        ck = r.getheader('Set-Cookie').split(';')[0]
        r, d = self.req('GET', '/auth/me', headers={'Cookie': ck})
        me = json.loads(d)
        self.assertTrue(me['signed_in'])
        self.assertEqual(me['user']['username'], 'ben')
        # Logout needs the custom header.
        r, _ = self.req('POST', '/auth/logout', headers={'Cookie': ck})
        self.assertEqual(r.status, 403)
        r, _ = self.req('POST', '/auth/logout', headers={'Cookie': ck, 'X-Requested-With': 'account'})
        self.assertIn('Max-Age=0', r.getheader('Set-Cookie'))

    def test_open_redirect_blocked(self):
        r, _ = self.follow_to_callback('/auth/login?next=//evil.example/')
        self.assertEqual(r.getheader('Location'), '/account/')
        r, _ = self.req('GET', '/auth/app/start?' + urlencode({
            'redirect_uri': 'https://evil.example/', 'code_challenge': 'a' * 43, 'code_challenge_method': 'S256'}))
        self.assertEqual(r.status, 400)

    def test_app_flow_and_ski_storage(self):
        code, verifier = self.app_signin()
        r, d = self.swap(code, 'wrong-verifier')
        self.assertEqual(r.status, 400)
        # A wrong verifier burns the code.
        r, d = self.swap(code, verifier)
        self.assertEqual(r.status, 400)

        code, verifier = self.app_signin()
        r, d = self.swap(code, verifier)
        self.assertEqual(r.status, 200, d)
        tok = json.loads(d)['token']
        H = {'Authorization': 'Bearer ' + tok}

        r, _ = self.req('GET', '/ski/api/days')
        self.assertEqual(r.status, 401)
        r, d = self.req('GET', '/ski/api/days', headers=H)
        self.assertEqual(json.loads(d)['days'], [])

        payload = b't_ms,lat,lon\n1,2,3\n' * 100
        r, d = self.req('PUT', '/ski/api/days/1766000000000/gps.csv', payload, {**H, 'Content-Length': str(len(payload))})
        self.assertEqual(r.status, 200, d)
        r, d = self.req('GET', '/ski/api/days', headers=H)
        days = json.loads(d)['days']
        self.assertEqual(days[0]['id'], '1766000000000')
        self.assertEqual(days[0]['files']['gps.csv'], len(payload))
        r, d = self.req('GET', '/ski/api/days/1766000000000/gps.csv', headers=H)
        self.assertEqual(d, payload)

        # Path tricks and unknown files are refused.
        for bad in ('/ski/api/days/..%2F..%2Fetc/gps.csv', '/ski/api/days/1766000000000/passwd',
                    '/ski/api/days/abc/gps.csv'):
            r, _ = self.req('PUT', bad, b'x', {**H, 'Content-Length': '1'})
            self.assertEqual(r.status, 404, bad)
        # Size limit (1 MB in this config).
        big = b'x' * (1024 * 1024 + 1)
        r, _ = self.req('PUT', '/ski/api/days/1766000000000/raw.bin.gz', big, {**H, 'Content-Length': str(len(big))})
        self.assertEqual(r.status, 413)

        # Writes need the app token, not the browser cookie.
        r, _ = self.follow_to_callback('/auth/login')
        ck = r.getheader('Set-Cookie').split(';')[0]
        r, _ = self.req('PUT', '/ski/api/days/1766000000001/gps.csv', b'x', {'Cookie': ck, 'Content-Length': '1'})
        self.assertEqual(r.status, 401)
        r, d = self.req('GET', '/ski/api/days', headers={'Cookie': ck})
        self.assertEqual(r.status, 200)

        # Downloads from the account page (cookie): one file, and everything as a zip.
        r, d = self.req('GET', '/ski/api/days/1766000000000/gps.csv', headers={'Cookie': ck})
        self.assertEqual(d, payload)
        self.assertIn('attachment', r.getheader('Content-Disposition'))
        r, d = self.req('GET', '/ski/api/export.zip', headers={'Cookie': ck})
        self.assertEqual(r.status, 200)
        import io, zipfile
        z = zipfile.ZipFile(io.BytesIO(d))
        self.assertEqual(z.namelist(), ['1766000000000/gps.csv'])
        self.assertEqual(z.read('1766000000000/gps.csv'), payload)
        r, _ = self.req('GET', '/ski/api/export.zip')
        self.assertEqual(r.status, 401)

        # Revoke.
        r, _ = self.req('POST', '/auth/logout', headers=H)
        self.assertEqual(r.status, 200)
        r, _ = self.req('GET', '/ski/api/days', headers=H)
        self.assertEqual(r.status, 401)

    def test_bad_id_token_rejected(self):
        for tamper in ({'aud': 'someone-else'}, {'iss': 'https://evil.example'}, {'nonce': 'nope'}, {'exp': 1}):
            self.idp.tamper = tamper
            try:
                r, d = self.follow_to_callback('/auth/login')
                self.assertEqual(r.status, 502, tamper)
                self.assertIsNone(r.getheader('Set-Cookie'))
            finally:
                self.idp.tamper = None

    def start(self):
        r, _ = self.req('GET', '/auth/login')
        auth = urlparse(r.getheader('Location'))
        r2, _ = self.req('GET', auth.path + '?' + auth.query, port=auth.port)
        cb = urlparse(r2.getheader('Location'))
        return cb.path + '?' + cb.query, {'Cookie': r.getheader('Set-Cookie').split(';')[0]}

    def test_state_is_single_use(self):
        cb, ck = self.start()
        r, _ = self.req('GET', cb, headers=ck)
        self.assertEqual(r.status, 302)
        r, _ = self.req('GET', cb, headers=ck)
        self.assertEqual(r.status, 400)

    def test_only_the_browser_that_started_can_finish(self):
        cb, ck = self.start()
        _, other = self.start()
        for h in ({}, other):
            r, _ = self.req('GET', cb, headers=h)
            self.assertEqual(r.status, 400)
            self.assertIsNone(r.getheader('Set-Cookie'))
        r, _ = self.req('GET', cb, headers=ck)      # a stranger's try doesn't use it up
        self.assertEqual(r.status, 302)

    def test_backup_space_is_limited(self):
        code, verifier = self.app_signin()
        H = {'Authorization': 'Bearer ' + json.loads(self.swap(code, verifier)[1])['token']}
        part = b'x' * (900 * 1024)
        got = [self.req('PUT', '/ski/api/days/17660000001%02d/gps.csv' % i, part, {**H, 'Content-Length': str(len(part))})[0].status for i in range(4)]
        self.assertEqual(got, [200, 200, 200, 413])


if __name__ == '__main__':
    unittest.main(verbosity=1)
