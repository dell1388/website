#!/usr/bin/env python3
"""python3 test_app.py [folder of the vehicle-spotter repo]

Runs the pool on two throwaway sockets with a throwaway database and sends it good,
malicious and flooded submissions. With node there, also checks that the game's files
are read as the game reads them."""

import http.client
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '../../vehicle-spotter'))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import app      # noqa: E402

TMP = tempfile.mkdtemp()
P, R = app.PUBLIC, app.REVIEW
fails = []


def ok(what, cond, got=None):
    if not cond:
        fails.append(what)
        print('FAIL', what, '' if got is None else repr(got)[:300])


def start():
    socks = []
    for name in ('public', 'review'):
        path = os.path.join(TMP, name)
        if os.path.exists(path):
            os.unlink(path)
        s = socket.socket(socket.AF_UNIX)
        s.bind(path)
        s.listen(64)
        socks.append(s)
    pid = os.fork()
    if pid == 0:
        fds = [os.dup(s.fileno()) for s in socks]
        fds = [os.dup2(fd, 50 + i) for i, fd in enumerate(fds)]
        for i, fd in enumerate(fds):
            os.dup2(fd, 3 + i, inheritable=True)
        out = os.open(os.path.join(TMP, 'log'), os.O_WRONLY | os.O_CREAT | os.O_APPEND)
        os.dup2(out, 1), os.dup2(out, 2)
        os.execve(sys.executable, [sys.executable, '-I', os.path.join(HERE, 'app.py'), 'serve'],
                  dict(os.environ, LISTEN_PID=str(os.getpid()), LISTEN_FDS='2', LISTEN_FDNAMES='public:review',
                       SPOTTER_GAME=GAME, STATE_DIRECTORY=TMP))
    for s in socks:
        s.close()
    return pid


class Conn(http.client.HTTPConnection):
    def __init__(self, which):
        super().__init__('x', timeout=10)
        self.which = which

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.settimeout(10)
        self.sock.connect(os.path.join(TMP, self.which))


def ask(which, method, path, body=None, ip='198.51.100.1', **headers):
    c = Conn(which)
    h = {'X-Pool-IP': ip}
    if body is not None:
        h['Content-Type'] = 'application/json'
        body = body if isinstance(body, bytes) else json.dumps(body).encode()
    h.update({k.replace('_', '-'): v for k, v in headers.items()})
    c.request(method, path, body, h)
    r = c.getresponse()
    data = r.read()
    try:
        data = json.loads(data)
    except ValueError:
        pass
    return r.status, data, r


def send(*items, ip='198.51.100.1'):
    code, data, _ = ask('public', 'POST', P + 'corrections', {'items': list(items)}, ip)
    return data['results'] if code == 200 else code


def one(kind, value, id='m4_sherman', ip='198.51.100.1', **more):
    r = send(dict(more, kind=kind, id=id, value=value), ip=ip)
    return r[0]['state'] if isinstance(r, list) else r


def listing(state='waiting', **q):
    return ask('review', 'GET', R + 'api/list?state=%s&page=%s&sender=%s' % (state, q.get('page', 0), q.get('sender', '')))[1]


def decide(state, *ids):
    return ask('review', 'POST', R + 'api/decide', {'ids': list(ids), 'state': state})


def fixes():
    return ask('public', 'GET', P + 'fixes')[1]['fixes']


def main():
    game = app.Game(GAME).fresh()
    if shutil.which('node'):
        want = json.loads(subprocess.check_output(['node', '-e', '''
          const {VEHICLES}=require(process.argv[1]+"/js/vehicles.js");
          const c=new Function(require("fs").readFileSync(process.argv[1]+"/js/candidates.js","utf8")+";return CANDIDATES")();
          console.log(JSON.stringify([VEHICLES.map(v=>[v.id,v.name,v.aliases||[],(v.images||[]).map(i=>i.url)]),
            c.filter(x=>x.entry).map(x=>[x.entry,x.url,x.credit])]))''', GAME]))
        ok('entries read as the game does', [[k, e['name'], e['aliases'], e['images']] for k, e in game.entries.items()] == want[0])
        ok('spare pictures too', [[k[0], k[1], v] for k, v in game.spare.items()] == want[1])
    for e in game.entries.values():
        for s in [e['name']] + e['aliases']:
            try:
                ok('own names pass', app.name_text(s, 80) == s, s)
            except app.Refused as r:
                ok('own names pass', False, (s, r.why))

    pic = game.entries['m4_sherman']['images'][0]
    alias = game.entries['m4_sherman']['aliases'][0]
    (host, spare), credit = next(iter(game.spare.items()))

    # -- the ordinary way round
    ok('nothing live at first', not any(fixes().values()))
    r = send({'kind': 'name', 'id': 'm4_sherman', 'value': '  M4A1   Sherman ', 'keepOld': True},
             {'kind': 'alias', 'id': 'm4_sherman', 'value': 'Ronson'},
             {'kind': 'dropped', 'id': 'm4_sherman', 'value': alias},
             {'kind': 'image', 'id': 'm4_sherman', 'value': pic},
             {'kind': 'added', 'id': host, 'value': spare, 'credit': '<b>mine</b>'},
             {'kind': 'hidden', 'id': 'titanic', 'value': 'photo', 'note': 'Not her; that is the Olympic?'})
    ok('all six wait', [x['state'] for x in r] == ['waiting'] * 6 and all(x['token'] for x in r), r)
    ok('waiting ones are not live', not any(fixes().values()))
    items = listing()['items']
    ok('all six listed', len(items) == 6 and items[0]['value'] == 'M4A1 Sherman', items)
    ok('note reaches the reviewer', items[5]['notes'] == ['Not her; that is the Olympic?'])
    code, out, _ = decide('approved', *[i['id'] for i in items])
    ok('approved', code == 200 and out['changed'] == 6, out)
    f = fixes()
    ok('live', f == {'names': {'m4_sherman': {'to': 'M4A1 Sherman', 'keepOld': True}}, 'aliases': {'m4_sherman': ['Ronson']},
                     'dropped': {'m4_sherman': [alias]}, 'images': {'m4_sherman': [pic]},
                     'added': {host: [{'url': spare, 'credit': credit}]}, 'hidden': {'titanic': {'reason': 'photo'}}}, f)
    ok('sent again, already live', one('alias', 'ronson') == 'refused' and one('image', pic) == 'live')
    ok('a player can say a live spelling is wrong', one('dropped', 'Ronson') == 'waiting')

    # -- undo, order, decline
    by = {i['kind']: i['id'] for i in items}
    decide('waiting', by['name'])
    ok('undone', fixes()['names'] == {})
    ok('the rest stands', fixes()['aliases'] != {})
    decide('approved', by['name'])
    ok('second name', one('name', 'Sherman M4') == 'waiting')
    second = [i['id'] for i in listing()['items'] if i['value'] == 'Sherman M4'][0]
    decide('approved', second)
    ok('newest name wins', fixes()['names']['m4_sherman']['to'] == 'Sherman M4')
    decide('waiting', second)
    ok('undo gives the one before', fixes()['names']['m4_sherman']['to'] == 'M4A1 Sherman')
    decide('declined', second)
    ok('declined does not come back', one('name', 'Sherman M4') == 'declined')

    # -- withdrawing
    t = send({'kind': 'alias', 'id': 't34', 'value': 'Rodina'})[0]['token']
    ok('same from another player', one('alias', 'RODINA', 't34', ip='198.51.100.2') == 'waiting')
    row = [i for i in listing()['items'] if i['value'] == 'Rodina'][0]
    ok('counted once each', row['votes'] == 2 and len(set(row['senders'])) == 2, row)
    ok('sending twice is one', one('alias', 'Rodina', 't34', ip='198.51.100.2') == 'waiting' and
       [i for i in listing()['items'] if i['value'] == 'Rodina'][0]['votes'] == 2)
    ok('withdraw', ask('public', 'POST', P + 'withdraw', {'tokens': [t, 'nonsense']})[0] == 200)
    ok('the other still waits', [i for i in listing()['items'] if i['value'] == 'Rodina'][0]['votes'] == 1)
    ok('no addresses anywhere', b'198.51.100' not in open(os.path.join(TMP, 'pool.db'), 'rb').read()
       and '198.51' not in json.dumps(listing()))

    # -- hostile
    bad = [('name', '<script>alert(1)</script>'), ('name', '<img src=x onerror=alert(1)>'), ('alias', '"><svg/onload=1>'),
           ('name', 'x' * 81), ('alias', 'x' * 61), ('name', 'x' * 9000), ('name', ''), ('name', '   '),
           ('name', '...'), ('alias', '\u202e\u200b'), ('name', 'visit evil.com'), ('name', 'https://evil'), ('name', '{{7*7}}'),
           ('name', '${x}'), ('name', "a'; DROP TABLE fixes;--"), ('name', 'Z\u0351\u0352\u0353\u0354algo'), ('name', '\U0001f4a9 tank'),
           ('dropped', 'never a name'), ('image', 'https://evil.example/x.png'), ('image', 'javascript:alert(1)'),
           ('added', 'https://commons.wikimedia.org/wiki/Special:FilePath/Rude.jpg?width=1000'), ('added', spare),
           ('hidden', 'because'), ('fact', 'x'), ('__proto__', 'x')]
    for kind, value in bad:
        ok('refused: %s %r' % (kind, value[:30]), one(kind, value) == 'refused', one(kind, value))
    ok('invisible characters go', one('alias', 'Em\u200bcha\u202e \x07Four') == 'waiting' and
       listing()['items'][-1]['value'] == 'Emcha Four')
    for junk in ({'kind': 'name'}, 'x', None, 5, [], {'kind': 'name', 'id': 5, 'value': 'x'}, {'kind': [], 'id': {}, 'value': 1},
                 {'kind': 'name', 'id': '__proto__', 'value': 'x'}, {'kind': 'name', 'id': 'nope', 'value': 'x'},
                 {'kind': 'hidden', 'id': 't34', 'value': 'other', 'note': {'a': 1}},
                 {'kind': 'hidden', 'id': 't34', 'value': 'other', 'note': '<b>'}):
        r = send(junk, ip='198.51.100.3')
        ok('refused junk %r' % (junk,), r[0]['state'] == 'refused', r)
    ok('extra fields dropped', one('alias', 'Tridtsatchetverka', 't34', state='approved', votes=99, seq=5, ip='198.51.100.3') == 'waiting')

    # -- the envelope
    for want, body, head in ((400, b'{', {}), (400, b'[]', {}), (400, b'\xff\xfe', {}), (400, b'[' * 9000, {}), (400, {'items': []}, {}),
                             (400, {'items': [{}] * 21}, {}), (400, {'items': 'x'}, {}), (413, b' ' * 20000, {}),
                             (415, {'items': []}, {'Content_Type': 'text/plain'}),
                             (415, {'items': []}, {'Content_Type': 'application/x-www-form-urlencoded'}),
                             (403, {'items': []}, {'Origin': 'https://evil.example'}), (403, {'items': []}, {'Origin': 'null'}),
                             (403, {'items': []}, {'Sec_Fetch_Site': 'cross-site'})):
        got = ask('public', 'POST', P + 'corrections', body, '198.51.100.4', **head)[0]
        ok('envelope %s %r %r' % (want, str(body)[:20], head), got == want, got)
    ok('decide needs the page', ask('review', 'POST', R + 'api/decide', {'ids': [1], 'state': 'approved'}, Origin='https://evil.example')[0] == 403)
    for b in ({'ids': ['1'], 'state': 'approved'}, {'ids': [True], 'state': 'approved'}, {'ids': [1], 'state': 'gone'}, {'ids': [], 'state': 'approved'}):
        ok('bad decision %r' % b, ask('review', 'POST', R + 'api/decide', b)[0] == 400)
    for path in (R, R + 'api/list', R + 'api/decide', P + '../../visitors/spotter/api/list', '/', P):
        ok('review is not on the public socket: ' + path, ask('public', 'GET', path)[0] == 404)
        ok('nor by POST: ' + path, ask('public', 'POST', path, {'ids': [1], 'state': 'approved'})[0] == 404)
    for path in (R + 'app.py', R + '../app.py', R + 'pool.db'):
        ok('no other files: ' + path, ask('review', 'GET', path)[0] == 404)
    code, page, r = ask('review', 'GET', R)
    ok('page and its rules', code == 200 and "default-src 'none'" in r.getheader('Content-Security-Policy') and 'unsafe' not in r.getheader('Content-Security-Policy'))
    code, _, r = ask('public', 'GET', P + 'fixes')
    ok('unchanged answers 304', ask('public', 'GET', P + 'fixes', If_None_Match='W/' + r.getheader('ETag'))[0] == 304)

    # -- floods
    codes = []
    for n in range(12):
        r = send(*[{'kind': 'alias', 'id': 'spitfire', 'value': 'Flood %d %d' % (n, i)} for i in range(20)], ip='203.0.113.9')
        codes += [r] if isinstance(r, int) else [x['state'] for x in r]
    ok('one address: %d an hour' % app.PER_HOUR, codes.count('waiting') == app.PER_HOUR and 429 in codes, codes.count('waiting'))
    who = [w for w, n in listing()['senders'] if n == app.PER_HOUR][0]
    ok('list by sender', listing(sender=who)['total'] == app.PER_HOUR and len(listing(sender=who)['items']) == app.PAGE)
    r = ask('review', 'POST', R + 'api/decline-sender', {'sender': who})[1]
    ok('one press declines a flood', r['changed'] == app.PER_HOUR and listing()['total'] < 20, r)
    ok('IPv6 neighbours are one sender', one('alias', 'Six', ip='2001:db8:1:200::1') == 'waiting' and
       one('alias', 'Six', ip='2001:db8:1:2ff:9::9') == 'waiting' and listing()['items'][-1]['votes'] == 1)
    full = 0
    for n in range(12):
        for k in range(5):
            r = send(*[{'kind': 'alias', 'id': 'apache', 'value': 'Many %d %d %d' % (n, k, i)} for i in range(20)], ip='203.0.113.%d' % (20 + n))
            full += [x['state'] for x in r].count('later')
    ok('the pool stops at %d' % app.MAX_WAITING, listing()['total'] == app.MAX_WAITING and full > 0, listing()['total'])
    ok('fixes still served', ask('public', 'GET', P + 'fixes')[0] == 200)
    ok('what already waits can still be seconded', one('alias', 'Many 0 0 0', 'apache', ip='198.51.100.77') == 'waiting')

    # -- a restart keeps it
    before = fixes()
    os.kill(PID, 15)
    os.waitpid(PID, 0)
    again = start()
    time.sleep(1)
    ok('kept over a restart', fixes() == before and listing()['total'] == app.MAX_WAITING)
    text = open(os.path.join(TMP, 'log')).read()
    ok('log holds no submissions or addresses', not any(s in text for s in ('Flood', '203.0', 'Ronson', 'script')) and 'error' not in text, text)
    print(text)
    os.kill(again, 15)


PID = start()
time.sleep(0.7)
try:
    main()
finally:
    try:
        os.kill(PID, 15)
    except OSError:
        pass
    shutil.rmtree(TMP)
print('FAILED: %d' % len(fails) if fails else 'all good')
sys.exit(bool(fails))
