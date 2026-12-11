#!/usr/bin/env python3
"""Run: python3 routine/server/test_app.py"""
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.request
from datetime import datetime, timedelta
from http.server import ThreadingHTTPServer
from zoneinfo import ZoneInfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import app  # noqa: E402

TZ = ZoneInfo('America/Chicago')
HABITS = app.load_habits(os.environ.get('ROUTINE_TEST_HABITS') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'test_habits.json'))


class Clock:
    def __init__(self, dt):
        self.dt = dt

    def __call__(self):
        return self.dt

    def set(self, y, mo, d, h, mi):
        self.dt = datetime(y, mo, d, h, mi, tzinfo=TZ)


def tracker(start=(2026, 12, 14, 5, 0)):     # Monday
    c = Clock(datetime(*start, tzinfo=TZ))
    return app.Tracker(':memory:', HABITS, c), c


class Parse(unittest.TestCase):
    def test_claims_checkoffs(self):
        t, _ = tracker()
        for msg, hid in [('up', 'wake'), ("I'm up", 'wake'), ('dishes', 'dishes'),
                         ('trash done', 'trash'), ('Lifted!', 'gym'), ('read', 'reading'),
                         ('did my reading', 'reading')]:
            r = t.handle_message(msg)
            self.assertTrue(r['handled'], msg)
            self.assertTrue(t.done_on(hid, t.now().date()), msg)

    def test_multiple(self):
        t, _ = tracker()
        r = t.handle_message('did the dishes and took out the trash')
        self.assertTrue(r['handled'])
        self.assertTrue(t.done_on('dishes', t.now().date()))
        self.assertTrue(t.done_on('trash', t.now().date()))

    def test_leaves_conversation_alone(self):
        t, _ = tracker()
        for msg in ['what should I lift next?', 'I lifted 200 today, how do I get to 250',
                    'remind me to buy trash bags', 'hello', 'up for a game later?', '']:
            self.assertFalse(t.handle_message(msg)['handled'], msg)

    def test_undo_skip_today(self):
        t, _ = tracker()
        t.handle_message('dishes')
        self.assertIn('Took back', t.handle_message('undo dishes')['reply'])
        self.assertIsNone(t.state_on('dishes', t.now().date()))
        t.handle_message('skip dishes')
        self.assertEqual(t.state_on('dishes', t.now().date()), 'skip')
        r = t.handle_message('today')
        self.assertTrue(r['handled'])
        self.assertIn('dishes: skipped', r['reply'])


class Wake(unittest.TestCase):
    def test_late(self):
        t, c = tracker()
        c.set(2026, 12, 14, 6, 28)
        self.assertNotIn('late', t.handle_message('up')['reply'])
        c.set(2026, 12, 15, 6, 52)
        r = t.handle_message('up')
        self.assertIn('late', r['reply'])
        self.assertEqual(t.state_on('wake', c.dt.date()), 'late')
        self.assertEqual(t.streak('wake', c.dt.date()), 0)


class Nudges(unittest.TestCase):
    def test_wake_nudge_and_followup(self):
        t, c = tracker()
        c.set(2026, 12, 14, 6, 29)
        self.assertEqual(t.check_nudges(), 0)
        c.set(2026, 12, 14, 6, 30)
        self.assertEqual(t.check_nudges(), 1)
        self.assertEqual(t.check_nudges(), 0)             # once only
        n = t.pending_nudges()
        self.assertEqual(len(n), 1)
        self.assertIn('Today:', n[0]['text'])
        self.assertIn('trash', n[0]['text'])
        t.ack([n[0]['id']])
        self.assertEqual(t.pending_nudges(), [])
        t.handle_message('up')
        c.set(2026, 12, 14, 6, 45)
        t.check_nudges()
        self.assertEqual(t.pending_nudges(), [])           # follow-up not needed

    def test_moot_nudge_dropped(self):
        t, c = tracker()
        c.set(2026, 12, 14, 20, 30)
        t.check_nudges()
        t.handle_message('dishes')
        self.assertFalse(any('Dishes' in n['text'] for n in t.pending_nudges()))

    def test_no_backfill_after_downtime(self):
        t, c = tracker()
        c.set(2026, 12, 14, 12, 0)
        t.check_nudges()
        self.assertFalse(any('6:30' in n['text'] for n in t.pending_nudges()))

    def test_trash_every_other_day(self):
        t, c = tracker()
        c.set(2026, 12, 14, 9, 0)
        t.handle_message('trash')
        c.set(2026, 12, 15, 18, 0)
        self.assertFalse(t.due_on('trash', c.dt.date()))
        t.check_nudges()
        self.assertFalse(any('Trash' in n['text'] for n in t.pending_nudges()))
        c.set(2026, 12, 16, 18, 0)
        self.assertTrue(t.due_on('trash', c.dt.date()))
        t.check_nudges()
        self.assertTrue(any('Trash' in n['text'] for n in t.pending_nudges()))

    def test_gym_pace(self):
        t, c = tracker()
        c.set(2026, 12, 14, 16, 45)                  # Monday, 0/3, 7 days left
        t.check_nudges()
        self.assertFalse(any('Gym' in n['text'] for n in t.pending_nudges()))
        c.set(2026, 12, 18, 16, 45)                  # Friday, 0/3, 3 days left
        t.check_nudges()
        texts = [n['text'] for n in t.pending_nudges()]
        self.assertTrue(any('Gym: 0/3' in x for x in texts), texts)

    def test_gym_week_streak(self):
        t, c = tracker()
        for d in (8, 10, 12):                         # the week before: 3 sessions
            c.set(2026, 12, d, 18, 0)
            t.handle_message('lifted')
        c.set(2026, 12, 14, 18, 0)
        self.assertEqual(t.streak('gym', c.dt.date()), 1)
        self.assertEqual(t.week_count('gym', c.dt.date()), 0)


class BotPush(unittest.TestCase):
    def test_deliver_and_reply_done(self):
        t, c = tracker()
        c.set(2026, 12, 14, 20, 30)
        t.check_nudges()
        sent = []
        self.assertEqual(t.deliver(lambda text: sent.append(text) or '$ev1'), 1)
        self.assertIn('Dishes', sent[0])
        self.assertEqual(t.pending_nudges(), [])
        self.assertFalse(t.handle_message('done')['handled'])          # no context
        r = t.handle_message('done', in_reply_to='$ev1')
        self.assertTrue(r['handled'], r)
        self.assertTrue(t.done_on('dishes', c.dt.date()))
        t.handle_message('undo', in_reply_to='$ev1')
        self.assertIsNone(t.state_on('dishes', c.dt.date()))
        self.assertFalse(t.handle_message('how long do dishes take?', in_reply_to='$ev1')['handled'])

    def test_bot_down_keeps_nudge(self):
        t, c = tracker()
        c.set(2026, 12, 14, 20, 30)
        t.check_nudges()

        def boom(text):
            raise OSError('down')
        self.assertEqual(t.deliver(boom), 0)
        self.assertEqual(len(t.pending_nudges()), 1)


class Streaks(unittest.TestCase):
    def test_daily(self):
        t, c = tracker()
        for d in (10, 11, 12, 13):
            c.set(2026, 12, d, 21, 0)
            t.handle_message('read')
        c.set(2026, 12, 14, 8, 0)
        self.assertEqual(t.streak('reading', c.dt.date()), 4)   # today still open
        t.handle_message('read')
        self.assertEqual(t.streak('reading', c.dt.date()), 5)
        c.set(2026, 12, 16, 8, 0)
        self.assertEqual(t.streak('reading', c.dt.date()), 0)   # missed the 15th


class Http(unittest.TestCase):
    def setUp(self):
        self.t, self.c = tracker((2026, 12, 14, 20, 31))
        self.cfg = {'secret': 'x' * 64, 'bot_token': 'tok', 'password': app.hash_password('hunter22')}
        self.srv = ThreadingHTTPServer(('127.0.0.1', 0), app.make_handler(self.cfg, self.t))
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.base = f'http://127.0.0.1:{self.srv.server_address[1]}/routine/api'

    def tearDown(self):
        self.srv.shutdown()

    def call(self, method, path, body=None, headers=None):
        req = urllib.request.Request(self.base + path, method=method, headers=headers or {},
                                     data=json.dumps(body).encode() if body is not None else None)
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read()), r.headers
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read()), e.headers

    def test_bot_flow(self):
        auth = {'Authorization': 'Bearer tok'}
        self.assertEqual(self.call('GET', '/bot/nudges')[0], 403)
        self.assertEqual(self.call('GET', '/bot/nudges', headers={**auth, 'X-Real-IP': '1.2.3.4'})[0], 403)
        code, data, _ = self.call('GET', '/bot/nudges', headers=auth)
        self.assertEqual(code, 200)
        self.assertTrue(any('Dishes' in n['text'] for n in data['nudges']))
        self.call('POST', '/bot/nudges/ack', {'ids': [n['id'] for n in data['nudges']]}, auth)
        self.assertEqual(self.call('GET', '/bot/nudges', headers=auth)[1]['nudges'], [])
        code, data, _ = self.call('POST', '/bot/message', {'text': 'dishes'}, auth)
        self.assertTrue(data['handled'])
        code, data, _ = self.call('POST', '/bot/message', {'text': 'how are you?'}, auth)
        self.assertFalse(data['handled'])

    def test_web_flow(self):
        self.assertEqual(self.call('GET', '/state')[0], 401)
        self.assertEqual(self.call('POST', '/login', {'password': 'nope'})[0], 403)
        code, _, h = self.call('POST', '/login', {'password': 'hunter22'})
        self.assertEqual(code, 200)
        cookie = {'Cookie': h['Set-Cookie'].split(';')[0]}
        code, data, _ = self.call('GET', '/state', headers=cookie)
        self.assertEqual(code, 200)
        self.assertEqual([i['id'] for i in data['today']], self.t.order)
        code, data, _ = self.call('POST', '/check', {'habit': 'dishes'}, cookie)
        self.assertEqual(data['item']['state'], 'done')
        code, data, _ = self.call('POST', '/check', {'habit': 'reading', 'day': '2026-12-13'}, cookie)
        self.assertEqual(code, 200)
        self.assertEqual(self.call('POST', '/check', {'habit': 'dishes', 'day': '2025-01-01'}, cookie)[0], 400)


if __name__ == '__main__':
    unittest.main()
