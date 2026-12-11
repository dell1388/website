#!/usr/bin/env python3
"""
End-to-end test with a fake Matrix homeserver and a fake `claude` binary.
Standard library only:  python3 element-bot/test_bot.py
"""

import json
import os
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote

HERE = os.path.dirname(os.path.abspath(__file__))
BOT = '@claude:test'
OWNER = '@ben:test'
STRANGER = '@eve:test'


class FakeHS:
    """Just enough of the client-server API for bot.py."""

    def __init__(self):
        self.sent = []          # (room, content)
        self.joined = []
        self.left = []
        self.pending = []       # sync payloads to hand out, one per /sync
        self.lock = threading.Lock()
        self.batch = 0
        self.rooms = {}
        hs = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def out(self, code, obj):
                data = json.dumps(obj).encode()
                self.send_response(code)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def body(self):
                n = int(self.headers.get('Content-Length') or 0)
                return json.loads(self.rfile.read(n) or b'{}')

            def do_GET(self):
                u = urlparse(self.path)
                p = unquote(u.path)
                if p.endswith('/account/whoami'):
                    return self.out(200, {'user_id': BOT})
                if p.endswith('/sync'):
                    q = parse_qs(u.query)
                    if 'since' in q:
                        deadline = time.time() + min(int(q.get('timeout', ['0'])[0]) / 1000, 1)
                        while time.time() < deadline and not hs.pending:
                            time.sleep(0.05)
                    with hs.lock:
                        hs.batch += 1
                        payload = hs.pending.pop(0) if hs.pending else {}
                    payload['next_batch'] = 's%d' % hs.batch
                    return self.out(200, payload)
                if p.endswith('/state/m.room.encryption'):
                    return self.out(404, {'errcode': 'M_NOT_FOUND'})
                return self.out(404, {'errcode': 'M_UNRECOGNIZED'})

            def do_POST(self):
                p = unquote(urlparse(self.path).path)
                b = self.body()
                if p.endswith('/createRoom'):
                    hs.rooms['!dm:test'] = b
                    return self.out(200, {'room_id': '!dm:test'})
                if '/join/' in p:
                    hs.joined.append(p.split('/join/')[1])
                    return self.out(200, {})
                if p.endswith('/leave'):
                    hs.left.append(p.split('/rooms/')[1].rsplit('/leave')[0])
                    return self.out(200, {})
                if '/receipt/' in p:
                    return self.out(200, {})
                return self.out(404, {})

            def do_PUT(self):
                p = unquote(urlparse(self.path).path)
                b = self.body()
                if '/send/m.room.message/' in p:
                    room = p.split('/rooms/')[1].split('/send/')[0]
                    with hs.lock:
                        hs.sent.append((room, b))
                        n = len(hs.sent)
                    return self.out(200, {'event_id': '$e%d' % n})
                if '/typing/' in p:
                    return self.out(200, {})
                return self.out(404, {})

        self.srv = ThreadingHTTPServer(('127.0.0.1', 0), H)
        self.url = 'http://127.0.0.1:%d' % self.srv.server_port
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def push_message(self, room, sender, text, etype='m.room.message', reply_to=None, eid=None):
        content = {'msgtype': 'm.text', 'body': text}
        if reply_to:
            content['m.relates_to'] = {'m.in_reply_to': {'event_id': reply_to}}
            content['body'] = '> <@claude:test> earlier\n\n' + text
        ev = {'type': etype, 'sender': sender, 'event_id': eid or '$in%d' % time.time_ns(),
              'content': content if etype == 'm.room.message' else {'algorithm': 'x'}}
        with self.lock:
            self.pending.append({'rooms': {'join': {room: {'timeline': {'events': [ev]}}}}})

    def push_invite(self, room, inviter):
        ev = {'type': 'm.room.member', 'state_key': BOT, 'sender': inviter, 'content': {'membership': 'invite'}}
        with self.lock:
            self.pending.append({'rooms': {'invite': {room: {'invite_state': {'events': [ev]}}}}})

    def wait_sent(self, n, timeout=10):
        end = time.time() + timeout
        while time.time() < end:
            if len(self.sent) >= n:
                return True
            time.sleep(0.05)
        return False


class FakeHook:
    def __init__(self):
        self.calls = []
        hook = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                n = int(self.headers.get('Content-Length') or 0)
                b = json.loads(self.rfile.read(n))
                hook.calls.append(b)
                ans = {'pass': True} if b['text'].startswith('done pass') else ({'handled': False} if b['text'].startswith('done nope') else {'handled': True, 'reply': 'Logged: ' + b['text']})
                data = json.dumps(ans).encode()
                self.send_response(200)
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        self.srv = ThreadingHTTPServer(('127.0.0.1', 0), H)
        self.url = 'http://127.0.0.1:%d/hook' % self.srv.server_port
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()


FAKE_CLAUDE = r'''#!/usr/bin/env python3
import json, sys, uuid
args = sys.argv[1:]
prompt = sys.stdin.read()
sid = args[args.index('--resume') + 1] if '--resume' in args else str(uuid.uuid4())
with open(__file__ + '.log', 'a') as f:
    f.write(json.dumps({'args': args, 'prompt': prompt}) + '\n')
print(json.dumps({'type': 'result', 'subtype': 'success', 'is_error': False,
                  'result': 'echo: ' + prompt, 'session_id': sid}))
'''


class BotTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.hs = FakeHS()
        self.hook = FakeHook()
        self.claude = os.path.join(self.tmp, 'claude')
        with open(self.claude, 'w') as f:
            f.write(FAKE_CLAUDE)
        os.chmod(self.claude, os.stat(self.claude).st_mode | stat.S_IEXEC)
        import socket
        s = socket.socket(); s.bind(('127.0.0.1', 0)); self.api_port = s.getsockname()[1]; s.close()
        cfg = {
            'homeserver': self.hs.url, 'user_id': BOT, 'access_token': 't', 'owner': OWNER,
            'owner_name': 'Ben', 'backend': 'claude-code',
            'claude_code': {'bin': self.claude, 'tools': 'WebSearch'},
            'local_api': {'port': self.api_port, 'token': 'sekrit'},
            'hooks': [{'name': 'routine', 'match': r'^done\b', 'url': self.hook.url}],
        }
        self.cfg_path = os.path.join(self.tmp, 'config.json')
        with open(self.cfg_path, 'w') as f:
            json.dump(cfg, f)
        env = dict(os.environ, ELEMENT_BOT_CONFIG=self.cfg_path, ELEMENT_BOT_STATE=os.path.join(self.tmp, 'state'))
        self.proc = subprocess.Popen([sys.executable, os.path.join(HERE, 'bot.py'), 'run'],
                                     env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

    def tearDown(self):
        self.proc.kill()
        out = self.proc.communicate()[0]
        if os.environ.get('VERBOSE'):
            print(out)

    def local_send(self, body, token='sekrit'):
        req = urllib.request.Request('http://127.0.0.1:%d/send' % self.api_port,
                                     data=json.dumps(body).encode(), method='POST',
                                     headers={'Authorization': 'Bearer ' + token})
        return json.load(urllib.request.urlopen(req, timeout=5))

    def test_flow(self):
        hs = self.hs
        # creates the DM, unencrypted preset, invites owner, says hello
        self.assertTrue(hs.wait_sent(1), 'no welcome message')
        self.assertEqual(hs.rooms['!dm:test']['invite'], [OWNER])
        self.assertEqual(hs.rooms['!dm:test']['preset'], 'private_chat')
        time.sleep(0.5)

        # owner message -> claude -> reply
        hs.push_message('!dm:test', OWNER, 'hello there')
        self.assertTrue(hs.wait_sent(2))
        self.assertEqual(hs.sent[1][1]['body'], 'echo: hello there')

        # second message resumes the same session
        hs.push_message('!dm:test', OWNER, 'again')
        self.assertTrue(hs.wait_sent(3))
        log = [json.loads(l) for l in open(self.claude + '.log').read().splitlines()]
        self.assertNotIn('--resume', log[0]['args'])
        self.assertIn('--resume', log[1]['args'])
        self.assertIn('--allowedTools', log[0]['args'])

        # stranger is ignored, stranger invite declined, owner invite accepted
        hs.push_message('!dm:test', STRANGER, 'let me in')
        hs.push_invite('!evil:test', STRANGER)
        hs.push_invite('!other:test', OWNER)
        time.sleep(1.5)
        self.assertEqual(len(hs.sent), 3)
        self.assertIn('!evil:test', hs.left)
        self.assertIn('!other:test', hs.joined)

        # encrypted message gets one notice
        hs.push_message('!enc:test', OWNER, '', etype='m.room.encrypted')
        hs.push_message('!enc:test', OWNER, '', etype='m.room.encrypted')
        self.assertTrue(hs.wait_sent(4))
        time.sleep(0.7)
        self.assertEqual(len(hs.sent), 4)
        self.assertIn("can't read encrypted", hs.sent[3][1]['body'])

        # !new resets the session
        hs.push_message('!dm:test', OWNER, '!new')
        self.assertTrue(hs.wait_sent(5))
        hs.push_message('!dm:test', OWNER, 'fresh')
        self.assertTrue(hs.wait_sent(6))
        log = [json.loads(l) for l in open(self.claude + '.log').read().splitlines()]
        self.assertNotIn('--resume', log[-1]['args'])

        # local API: bad token refused, good token sends to the DM
        with self.assertRaises(urllib.error.HTTPError):
            self.local_send({'text': 'x'}, token='wrong')
        res = self.local_send({'text': 'Time to clean the cat box', 'source': 'routine'})
        self.assertTrue(hs.wait_sent(7))
        self.assertEqual(hs.sent[6], ('!dm:test', hs.sent[6][1]))
        reminder_id = res['event_id']

        # hook by regex, hook by replying to the hook's own message, pass-through
        n = len(hs.sent)
        hs.push_message('!dm:test', OWNER, 'done shower')
        self.assertTrue(hs.wait_sent(n + 1))
        self.assertEqual(hs.sent[-1][1]['body'], 'Logged: done shower')
        hs.push_message('!dm:test', OWNER, 'yep', reply_to=reminder_id)
        self.assertTrue(hs.wait_sent(n + 2))
        self.assertEqual(self.hook.calls[-1]['in_reply_to'], reminder_id)
        self.assertEqual(self.hook.calls[-1]['text'], 'yep')
        hs.push_message('!dm:test', OWNER, 'done pass to claude')
        self.assertTrue(hs.wait_sent(n + 3))
        self.assertEqual(hs.sent[-1][1]['body'], 'echo: done pass to claude')
        hs.push_message('!dm:test', OWNER, 'done nope')
        self.assertTrue(hs.wait_sent(n + 4))
        self.assertEqual(hs.sent[-1][1]['body'], 'echo: done nope')
        # hook down -> Claude answers
        self.hook.srv.shutdown(); self.hook.srv.server_close()
        hs.push_message('!dm:test', OWNER, 'done while down')
        self.assertTrue(hs.wait_sent(n + 5))
        self.assertEqual(hs.sent[-1][1]['body'], 'echo: done while down')


class FormatTest(unittest.TestCase):
    def test_html_is_escaped(self):
        sys.path.insert(0, HERE)
        import bot
        h = bot.to_html('<b>x</b> **bold** `c`\n```py\nif a < b:\n```')
        self.assertIn('&lt;b&gt;', h)
        self.assertIn('<strong>bold</strong>', h)
        self.assertIn('<code>c</code>', h)
        self.assertIn('<pre><code>if a &lt; b:\n</code></pre>', h)
        self.assertEqual(bot.strip_reply_fallback('> <@a:b> hi\n> more\n\nreal'), 'real')


if __name__ == '__main__':
    unittest.main()
