#!/usr/bin/env python3
"""
Claude as a contact in Element: a small Matrix bot that answers one person.

The Matrix side is the plain client-server API over urllib (standard library
only). The Claude side is one of two backends, picked in the config:

  claude-code  runs `claude -p` (Claude Code, signed in with your own Claude
               plan, e.g. a token from `claude setup-token`). No API bill;
               usage counts against your plan's limits.
  api          calls the Claude API with the `anthropic` package and an API
               key. Billed per token.

Only the configured owner gets answers. With the claude-code backend that is
required, not just tidy: a Claude plan is for its owner's own use, so the bot
must never relay other people's messages through it.

Rooms must be unencrypted (the bot has no E2EE). On first start it creates a
private, unencrypted room named "Claude" and invites the owner.

Other services on the same server (e.g. a routine tracker) can use the bot:
  - local API: POST http://127.0.0.1:<port>/send  {"text": "...", "notice": false}
    with "Authorization: Bearer <local_api.token>" sends a message to the owner
    and returns {"event_id": ...}.
  - hooks: owner messages matching a hook's regex (or replying to an event a
    service sent) are POSTed to that hook's URL instead of Claude. The hook
    answers {"reply": "..."} to send a message back, {} to stay quiet, or
    {"pass": true} / {"handled": false} to let Claude answer after all. If the
    hook can't be reached, Claude answers.

  bot.py run          run the bot (systemd does this)
  bot.py check        check the config and the Matrix login, then exit
  bot.py reset        forget all conversations (next message starts fresh)

Config:  /etc/element-bot/config.json   (override with ELEMENT_BOT_CONFIG)
State:   /var/lib/element-bot/          (override with ELEMENT_BOT_STATE)
"""

import html
import json
import os
import queue
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

CONFIG_PATH = os.environ.get('ELEMENT_BOT_CONFIG', '/etc/element-bot/config.json')
STATE_DIR = os.environ.get('ELEMENT_BOT_STATE', '/var/lib/element-bot')

DEFAULT_SYSTEM = (
    "You are Claude, chatting with {owner_name} through Element (a Matrix chat app) "
    "on their phone or desktop. Keep replies short and conversational unless they ask "
    "for detail. Element renders basic Markdown: **bold**, `code` and fenced code blocks. "
    "Today's date is {date}."
)

HELP = (
    "Commands:\n"
    "!new - start a fresh conversation\n"
    "!help - this message\n"
    "Anything else goes to Claude."
)


def log(*a):
    print(time.strftime('%Y-%m-%d %H:%M:%S'), *a, flush=True)


# --------------------------------------------------------------------- config

def load_config():
    with open(CONFIG_PATH) as f:
        cfg = json.load(f)
    missing = [k for k in ('homeserver', 'user_id', 'access_token', 'owner') if not cfg.get(k)]
    if missing:
        sys.exit('config %s is missing: %s' % (CONFIG_PATH, ', '.join(missing)))
    cfg['homeserver'] = cfg['homeserver'].rstrip('/')
    cfg.setdefault('backend', 'claude-code')
    cfg.setdefault('owner_name', 'the user')
    cfg.setdefault('system_prompt', '')
    cfg.setdefault('room_name', 'Claude')
    cc = cfg.setdefault('claude_code', {})
    cc.setdefault('bin', 'claude')
    cc.setdefault('model', '')               # '' = Claude Code's default
    cc.setdefault('tools', 'WebSearch,WebFetch')
    cc.setdefault('timeout', 300)
    api = cfg.setdefault('api', {})
    api.setdefault('model', 'claude-opus-5-5')
    api.setdefault('effort', 'low')
    api.setdefault('max_history', 40)
    api.setdefault('web_search', False)
    cfg.setdefault('local_api', {})          # {"port": 8790, "token": "..."}
    cfg.setdefault('hooks', [])              # [{"name", "match", "url", "token"}]
    for h in cfg['hooks']:
        h['_re'] = re.compile(h.get('match') or r'(?!)', re.I)
    if cfg['backend'] not in ('claude-code', 'api'):
        sys.exit('backend must be "claude-code" or "api"')
    return cfg


class State:
    """Small JSON file: sync token, the DM room, one conversation per room."""

    def __init__(self):
        os.makedirs(STATE_DIR, exist_ok=True)
        self.path = os.path.join(STATE_DIR, 'state.json')
        self.lock = threading.Lock()
        try:
            with open(self.path) as f:
                self.data = json.load(f)
        except (FileNotFoundError, json.JSONDecodeError):
            self.data = {}
        self.data.setdefault('next_batch', None)
        self.data.setdefault('dm_room', None)
        self.data.setdefault('sessions', {})   # room -> claude-code session id
        self.data.setdefault('history', {})    # room -> [{role, content}] for api
        self.data.setdefault('owned_events', {})  # event id -> hook name that sent it

    def save(self):
        with self.lock:
            tmp = self.path + '.tmp'
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, 'w') as f:
                json.dump(self.data, f, indent=1)
            os.replace(tmp, self.path)


# --------------------------------------------------------------------- matrix

class MatrixError(Exception):
    def __init__(self, status, body):
        super().__init__('%s %s' % (status, body[:300]))
        self.status = status
        self.body = body


class Matrix:
    def __init__(self, homeserver, token):
        self.base = homeserver + '/_matrix/client/v3'
        self.token = token

    def call(self, method, path, body=None, query=None, timeout=60):
        url = self.base + path
        if query:
            url += '?' + urllib.parse.urlencode(query)
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header('Authorization', 'Bearer ' + self.token)
        if data is not None:
            req.add_header('Content-Type', 'application/json')
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
        except urllib.error.HTTPError as e:
            raise MatrixError(e.code, e.read().decode('utf-8', 'replace')) from None
        return json.loads(raw or b'{}')

    @staticmethod
    def q(s):
        return urllib.parse.quote(s, safe='')

    def whoami(self):
        return self.call('GET', '/account/whoami')

    def sync(self, since, timeout_ms=30000):
        query = {'timeout': timeout_ms}
        if since:
            query['since'] = since
        else:
            # First run: don't replay old history, just learn where "now" is.
            query['filter'] = json.dumps({'room': {'timeline': {'limit': 1}}})
            query['timeout'] = 0
        return self.call('GET', '/sync', query=query, timeout=timeout_ms / 1000 + 30)

    def join(self, room):
        return self.call('POST', '/join/' + self.q(room), {})

    def leave(self, room):
        return self.call('POST', '/rooms/%s/leave' % self.q(room), {})

    def send(self, room, content, etype='m.room.message'):
        txn = uuid.uuid4().hex
        return self.call('PUT', '/rooms/%s/send/%s/%s' % (self.q(room), etype, txn), content)

    def typing(self, room, user, on):
        body = {'typing': on, 'timeout': 30000} if on else {'typing': False}
        try:
            self.call('PUT', '/rooms/%s/typing/%s' % (self.q(room), self.q(user)), body, timeout=10)
        except Exception:
            pass   # cosmetic

    def read_receipt(self, room, event_id):
        try:
            self.call('POST', '/rooms/%s/receipt/m.read/%s' % (self.q(room), self.q(event_id)), {}, timeout=10)
        except Exception:
            pass

    def is_encrypted(self, room):
        try:
            self.call('GET', '/rooms/%s/state/m.room.encryption' % self.q(room))
            return True
        except MatrixError as e:
            if e.status == 404:
                return False
            raise

    def joined_members(self, room):
        return self.call('GET', '/rooms/%s/joined_members' % self.q(room)).get('joined', {})

    def create_dm(self, invitee, name):
        return self.call('POST', '/createRoom', {
            'name': name,
            'is_direct': True,
            'invite': [invitee],
            # private_chat, not trusted_private_chat: servers that switch
            # encryption on by default usually do it for the "trusted" preset.
            'preset': 'private_chat',
            'visibility': 'private',
        })['room_id']


# --------------------------------------------------------------- formatting

_FENCE = re.compile(r'```[^\n]*\n(.*?)```', re.S)
_INLINE = re.compile(r'`([^`\n]+)`')
_BOLD = re.compile(r'\*\*([^*\n]+)\*\*')


def to_html(text):
    """Tiny Markdown subset -> HTML. Everything is escaped first."""
    out, last = [], 0
    for m in _FENCE.finditer(text):
        out.append(_inline_html(text[last:m.start()]))
        out.append('<pre><code>%s</code></pre>' % html.escape(m.group(1)))
        last = m.end()
    out.append(_inline_html(text[last:]))
    return ''.join(out)


def _inline_html(s):
    s = html.escape(s)
    s = _INLINE.sub(r'<code>\1</code>', s)
    s = _BOLD.sub(r'<strong>\1</strong>', s)
    return s.replace('\n', '<br>')


def strip_reply_fallback(body):
    """Drop the '> <@user> quoted text' lines clients put above a reply."""
    lines = body.split('\n')
    if lines and lines[0].startswith('> <'):
        while lines and lines[0].startswith('>'):
            lines.pop(0)
    return '\n'.join(lines).strip()


def message(text, notice=False):
    return {
        'msgtype': 'm.notice' if notice else 'm.text',
        'body': text,
        'format': 'org.matrix.custom.html',
        'formatted_body': to_html(text),
    }


# ----------------------------------------------------------------- backends

def system_prompt(cfg):
    base = DEFAULT_SYSTEM.format(owner_name=cfg['owner_name'], date=time.strftime('%A %d %B %Y'))
    extra = cfg.get('system_prompt', '').strip()
    return base + ('\n\n' + extra if extra else '')


class ClaudeCodeBackend:
    """Runs `claude -p` once per message and resumes the room's session."""

    def __init__(self, cfg, state):
        self.cfg, self.state = cfg, state
        self.workdir = os.path.join(STATE_DIR, 'work')
        os.makedirs(self.workdir, exist_ok=True)

    def ask(self, room, text):
        sid = self.state.data['sessions'].get(room)
        try:
            reply, new_sid = self._run(text, sid)
        except ResumeFailed:
            log('session %s could not be resumed; starting a new one' % sid)
            reply, new_sid = self._run(text, None)
        if new_sid:
            self.state.data['sessions'][room] = new_sid
            self.state.save()
        return reply

    def reset(self, room):
        self.state.data['sessions'].pop(room, None)
        self.state.save()

    def _run(self, text, sid):
        cc = self.cfg['claude_code']
        args = [cc['bin'], '-p', '--output-format', 'json',
                '--append-system-prompt', system_prompt(self.cfg),
                '--tools', cc['tools']]
        if cc['tools']:
            # Headless runs can't answer permission prompts; pre-approve the
            # (read-only) tools that are switched on.
            args += ['--allowedTools', cc['tools']]
        if cc['model']:
            args += ['--model', cc['model']]
        if sid:
            args += ['--resume', sid]
        p = subprocess.run(args, input=text, capture_output=True, text=True,
                           cwd=self.workdir, timeout=cc['timeout'])
        out = p.stdout.strip()
        try:
            res = json.loads(out.splitlines()[-1]) if out else {}
        except json.JSONDecodeError:
            res = {}
        if not res:
            err = (p.stderr or out or 'no output').strip()
            if sid and ('session' in err.lower() or 'resume' in err.lower()):
                raise ResumeFailed()
            raise BackendError('claude exited %s: %s' % (p.returncode, err[-500:]))
        if res.get('is_error'):
            msg = str(res.get('result') or res.get('subtype') or 'error')
            if sid and res.get('subtype') != 'success' and 'session' in msg.lower():
                raise ResumeFailed()
            raise BackendError(msg[-500:])
        return (res.get('result') or '').strip() or '(empty reply)', res.get('session_id')


class ApiBackend:
    """Claude API through the anthropic package; history kept per room."""

    def __init__(self, cfg, state):
        try:
            import anthropic
        except ImportError:
            sys.exit('backend "api" needs the anthropic package (setup.sh installs it)')
        self.anthropic = anthropic
        self.client = anthropic.Anthropic()   # reads ANTHROPIC_API_KEY
        self.cfg, self.state = cfg, state

    def reset(self, room):
        self.state.data['history'].pop(room, None)
        self.state.save()

    def ask(self, room, text):
        api = self.cfg['api']
        hist = self.state.data['history'].setdefault(room, [])
        hist.append({'role': 'user', 'content': text})
        # Keep the last N turns, starting on a user turn.
        del hist[:max(0, len(hist) - api['max_history'])]
        while hist and hist[0]['role'] != 'user':
            hist.pop(0)
        messages = list(hist)
        tools = [{'type': 'web_search_20260318', 'name': 'web_search', 'max_uses': 3}] if api['web_search'] else []

        parts = []
        for _ in range(4):   # pause_turn can happen with server tools
            kwargs = dict(
                model=api['model'],
                max_tokens=16000,
                system=system_prompt(self.cfg),
                messages=messages,
                thinking={'type': 'adaptive'},
                output_config={'effort': api['effort']},
                # If a safety classifier declines, retry on a fallback model.
                betas=['server-side-fallback-2026-07-01'],
                fallbacks='default',
            )
            if tools:
                kwargs['tools'] = tools
            try:
                resp = self.client.beta.messages.create(**kwargs)
            except self.anthropic.RateLimitError:
                hist.pop()
                raise BackendError('Claude API rate limit hit; try again in a minute.')
            except self.anthropic.APIStatusError as e:
                hist.pop()
                raise BackendError('Claude API error %s: %s' % (e.status_code, e.message))
            except self.anthropic.APIConnectionError:
                hist.pop()
                raise BackendError('Could not reach the Claude API.')
            if resp.stop_reason == 'refusal':
                hist.pop()
                return "Sorry, I can't help with that one."
            parts += [b.text for b in resp.content if b.type == 'text']
            if resp.stop_reason != 'pause_turn':
                break
            messages = messages + [{'role': 'assistant', 'content': resp.content}]
        reply = ''.join(parts).strip() or '(empty reply)'
        hist.append({'role': 'assistant', 'content': reply})
        self.state.save()
        return reply


class BackendError(Exception):
    pass


class ResumeFailed(Exception):
    pass


# ------------------------------------------------- local API and hooks


def post_json(url, body, token=None, timeout=20):
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method='POST')
    req.add_header('Content-Type', 'application/json')
    if token:
        req.add_header('Authorization', 'Bearer ' + token)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
    return json.loads(raw or b'{}')


def start_local_api(bot):
    conf = bot.cfg['local_api']
    if not conf.get('port') or not conf.get('token'):
        return
    token = conf['token']

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def reply(self, code, obj):
            data = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            if self.headers.get('Authorization', '') != 'Bearer ' + token:
                return self.reply(401, {'error': 'unauthorized'})
            if self.path != '/send':
                return self.reply(404, {'error': 'not found'})
            try:
                n = int(self.headers.get('Content-Length') or 0)
                body = json.loads(self.rfile.read(min(n, 65536)) or b'{}')
                text = str(body.get('text', '')).strip()
            except (ValueError, json.JSONDecodeError):
                return self.reply(400, {'error': 'bad json'})
            if not text:
                return self.reply(400, {'error': 'text is required'})
            try:
                ev = bot.send_to_owner(text, notice=bool(body.get('notice')), source=body.get('source'))
            except Exception as e:
                return self.reply(502, {'error': str(e)})
            return self.reply(200, {'event_id': ev})

    srv = ThreadingHTTPServer(('127.0.0.1', int(conf['port'])), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    log('local API on 127.0.0.1:%s' % conf['port'])


# ---------------------------------------------------------------------- bot

class Bot:
    def __init__(self, cfg):
        self.cfg = cfg
        self.mx = Matrix(cfg['homeserver'], cfg['access_token'])
        self.state = State()
        self.backend = (ClaudeCodeBackend if cfg['backend'] == 'claude-code' else ApiBackend)(cfg, self.state)
        self.me = cfg['user_id']
        self.owner = cfg['owner']
        self.jobs = queue.Queue()
        self.warned_encrypted = set()

    # -- setup

    def ensure_dm(self):
        room = self.state.data.get('dm_room')
        if room:
            return room
        room = self.mx.create_dm(self.owner, self.cfg['room_name'])
        if self.mx.is_encrypted(room):
            log('WARNING: the server turned encryption on for %s; this bot cannot read it' % room)
        self.state.data['dm_room'] = room
        self.state.save()
        log('created room %s and invited %s' % (room, self.owner))
        self.mx.send(room, message(
            "Hi, it's Claude. This room is unencrypted so I can read it; "
            "keep that in mind for anything private. Type !help for commands.", notice=True))
        return room

    # -- sync loop

    def run(self):
        who = self.mx.whoami().get('user_id')
        if who != self.me:
            sys.exit('access token belongs to %s, config says %s' % (who, self.me))
        log('logged in as %s, backend %s, owner %s' % (who, self.cfg['backend'], self.owner))
        self.ensure_dm()
        start_local_api(self)
        threading.Thread(target=self.worker, daemon=True).start()
        threading.Thread(target=watch_for_deploy, daemon=True).start()
        backoff = 2
        while True:
            try:
                first = not self.state.data['next_batch']
                res = self.mx.sync(self.state.data['next_batch'])
                self.handle_sync(res, skip_timeline=first)
                self.state.data['next_batch'] = res.get('next_batch')
                self.state.save()
                backoff = 2
            except MatrixError as e:
                if e.status in (401, 403):
                    sys.exit('Matrix rejected the access token: %s' % e)
                log('sync error:', e)
                time.sleep(backoff)
                backoff = min(backoff * 2, 120)
            except Exception as e:
                log('sync error:', repr(e))
                time.sleep(backoff)
                backoff = min(backoff * 2, 120)

    def handle_sync(self, res, skip_timeline=False):
        rooms = res.get('rooms', {})
        for room, info in rooms.get('invite', {}).items():
            self.handle_invite(room, info)
        if skip_timeline:
            return
        for room, info in rooms.get('join', {}).items():
            for ev in info.get('timeline', {}).get('events', []):
                self.handle_event(room, ev)

    def handle_invite(self, room, info):
        inviter = None
        for ev in info.get('invite_state', {}).get('events', []):
            if ev.get('type') == 'm.room.member' and ev.get('state_key') == self.me:
                inviter = ev.get('sender')
        if inviter == self.owner:
            log('joining %s (invited by owner)' % room)
            try:
                self.mx.join(room)
            except MatrixError as e:
                log('join failed:', e)
        else:
            log('declining invite to %s from %s' % (room, inviter))
            try:
                self.mx.leave(room)
            except MatrixError as e:
                log('decline failed:', e)

    def handle_event(self, room, ev):
        sender = ev.get('sender')
        if sender == self.me or sender != self.owner:
            return
        etype = ev.get('type')
        if etype == 'm.room.encrypted':
            if room not in self.warned_encrypted:
                self.warned_encrypted.add(room)
                dm = self.state.data.get('dm_room')
                hint = ' Use the "%s" room I made instead, or make a new room with encryption off.' % self.cfg['room_name'] if dm and dm != room else ' Make a new room with encryption off and invite me.'
                self.mx.send(room, message("I can't read encrypted messages." + hint, notice=True))
            return
        if etype != 'm.room.message':
            return
        content = ev.get('content', {})
        if content.get('msgtype') not in ('m.text', 'm.emote') or 'm.new_content' in content:
            return   # ignore edits, images, files for now
        text = strip_reply_fallback(content.get('body', ''))
        in_reply_to = content.get('m.relates_to', {}).get('m.in_reply_to', {}).get('event_id')
        if text:
            self.mx.read_receipt(room, ev.get('event_id', ''))
            self.jobs.put((room, text, ev.get('event_id'), in_reply_to))

    # -- replies (one at a time, so a conversation stays in order)

    def worker(self):
        while True:
            room, text, event_id, in_reply_to = self.jobs.get()
            try:
                if self.try_hooks(room, text, event_id, in_reply_to):
                    continue
                self.respond(room, text)
            except Exception as e:
                log('reply failed:', repr(e))

    def respond(self, room, text):
        cmd = text.lower()
        if cmd in ('!help', '!h'):
            self.mx.send(room, message(HELP, notice=True))
            return
        if cmd in ('!new', '!reset', '!clear'):
            self.backend.reset(room)
            self.mx.send(room, message('Fresh conversation started.', notice=True))
            return
        stop = threading.Event()
        threading.Thread(target=self.keep_typing, args=(room, stop), daemon=True).start()
        try:
            reply = self.backend.ask(room, text)
            notice = False
        except BackendError as e:
            log('backend error:', e)
            reply, notice = 'Something went wrong talking to Claude: %s' % e, True
        except subprocess.TimeoutExpired:
            reply, notice = 'Claude took too long to answer. Try again, or !new to start over.', True
        finally:
            stop.set()
            self.mx.typing(room, self.me, False)
        self.mx.send(room, message(reply, notice=notice))

    def send_to_owner(self, text, notice=False, source=None):
        room = self.ensure_dm()
        ev = self.mx.send(room, message(text, notice=notice)).get('event_id')
        if ev and source:
            owned = self.state.data['owned_events']
            owned[ev] = source
            for old in list(owned)[:-500]:   # keep the last 500
                owned.pop(old, None)
            self.state.save()
        return ev

    def try_hooks(self, room, text, event_id, in_reply_to):
        """Send the message to a matching hook. True if the hook handled it."""
        owner_of_parent = self.state.data['owned_events'].get(in_reply_to) if in_reply_to else None
        for h in self.cfg['hooks']:
            if not (h.get('name') == owner_of_parent or h['_re'].search(text)):
                continue
            try:
                res = post_json(h['url'], {'text': text, 'room': room, 'event_id': event_id,
                                           'in_reply_to': in_reply_to, 'sender': self.owner},
                                token=h.get('token'))
            except Exception as e:
                # A service being down shouldn't silence Claude.
                log('hook %s failed, passing to Claude: %r' % (h.get('name'), e))
                continue
            # {"pass": true} and {"handled": false} both mean "not mine".
            if res.get('pass') or res.get('handled') is False:
                continue
            if res.get('reply'):
                self.send_to_owner(str(res['reply']), notice=bool(res.get('notice')), source=h.get('name'))
            return True
        return False

    def keep_typing(self, room, stop):
        while not stop.is_set():
            self.mx.typing(room, self.me, True)
            stop.wait(20)


def watch_for_deploy():
    """Exit when this file changes on disk; systemd starts the new version."""
    me = os.path.abspath(__file__)
    start = os.stat(me).st_mtime
    while True:
        time.sleep(15)
        try:
            if os.stat(me).st_mtime != start:
                log('bot.py changed on disk; restarting')
                os._exit(0)
        except FileNotFoundError:
            pass


# --------------------------------------------------------------------- main

def check(cfg):
    mx = Matrix(cfg['homeserver'], cfg['access_token'])
    who = mx.whoami().get('user_id')
    print('Matrix login OK: %s' % who)
    if who != cfg['user_id']:
        sys.exit('...but config user_id says %s' % cfg['user_id'])
    print('Owner: %s' % cfg['owner'])
    print('Backend: %s' % cfg['backend'])
    if cfg['backend'] == 'claude-code':
        p = subprocess.run([cfg['claude_code']['bin'], '--version'], capture_output=True, text=True)
        print('Claude Code: %s' % (p.stdout.strip() or p.stderr.strip()))
        if not os.environ.get('CLAUDE_CODE_OAUTH_TOKEN'):
            print('note: CLAUDE_CODE_OAUTH_TOKEN is not set; claude must be logged in for this user')
    else:
        print('ANTHROPIC_API_KEY set: %s' % bool(os.environ.get('ANTHROPIC_API_KEY')))


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'run'
    if cmd == 'run':
        Bot(load_config()).run()
    elif cmd == 'check':
        check(load_config())
    elif cmd == 'reset':
        st = State()
        st.data['sessions'] = {}
        st.data['history'] = {}
        st.save()
        print('All conversations forgotten.')
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main()
