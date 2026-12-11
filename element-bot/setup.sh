#!/bin/bash
# One-time server setup for Claude in Element. Run as root on the web server:
#   bash /var/www/html/element-bot/setup.sh
# Safe to re-run; it keeps what's already set up.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
ETC=/etc/element-bot
DATA=/var/lib/element-bot
VENV=/opt/element-bot/venv
U=elementbot

ask() {  # ask VAR "prompt" [secret]
  local v
  if [ -n "$3" ]; then read -r -s -p "$2: " v; echo; else read -r -p "$2: " v; fi
  printf -v "$1" '%s' "$v"
}

echo "== 1. user + folders"
id $U >/dev/null 2>&1 || useradd --system --create-home --home-dir $DATA --shell /usr/sbin/nologin $U
mkdir -p $ETC $DATA
chown $U:$U $ETC $DATA && chmod 700 $ETC $DATA

echo "== 2. python venv"
if [ ! -x $VENV/bin/python3 ]; then
  mkdir -p "$(dirname $VENV)"
  python3 -m venv $VENV
fi

echo "== 3. config"
if [ ! -f $ETC/config.json ]; then
  echo "You need: the homeserver URL, a Matrix account for the bot on it, and your own Matrix ID."
  ask HS    "Homeserver URL (e.g. https://matrix.example.org)"
  ask BOTID "Bot's Matrix ID (e.g. @claude:example.org)"
  ask BOTPW "Bot account password (used once to log in, not stored)" secret
  ask OWNER "Your Matrix ID (e.g. @ben:example.org)"
  ask NAME  "Your first name (for Claude's system prompt)"
  echo "Backend: 1) claude-code = your Claude plan, no API bill (default)"
  echo "         2) api         = Claude API key, billed per token"
  ask B "Pick 1 or 2"
  [ "$B" = 2 ] && BACKEND=api || BACKEND=claude-code
  HS="$HS" BOTID="$BOTID" BOTPW="$BOTPW" OWNER="$OWNER" NAME="$NAME" BACKEND="$BACKEND" \
  sudo -u $U --preserve-env=HS,BOTID,BOTPW,OWNER,NAME,BACKEND python3 - "$HERE/config.example.json" "$ETC/config.json" <<'PY'
import json, os, secrets, sys, urllib.request, urllib.error
src, dst = sys.argv[1], sys.argv[2]
hs = os.environ['HS'].rstrip('/')
if not hs.startswith('http'):
    hs = 'https://' + hs
body = {'type': 'm.login.password',
        'identifier': {'type': 'm.id.user', 'user': os.environ['BOTID']},
        'password': os.environ['BOTPW'],
        'initial_device_display_name': 'element-bot on benpewitt.com'}
req = urllib.request.Request(hs + '/_matrix/client/v3/login', data=json.dumps(body).encode(),
                             headers={'Content-Type': 'application/json'}, method='POST')
try:
    res = json.load(urllib.request.urlopen(req, timeout=30))
except urllib.error.HTTPError as e:
    sys.exit('Login failed (%s): %s' % (e.code, e.read().decode()[:300]))
cfg = json.load(open(src))
cfg.update(homeserver=hs, user_id=res['user_id'], access_token=res['access_token'],
           owner=os.environ['OWNER'], owner_name=os.environ['NAME'] or 'the user',
           backend=os.environ['BACKEND'])
cfg['local_api']['token'] = secrets.token_hex(24)
fd = os.open(dst, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
os.write(fd, json.dumps(cfg, indent=2).encode())
print('Logged in as', res['user_id'])
PY
  unset BOTPW
fi
BACKEND=$(python3 -c "import json;print(json.load(open('$ETC/config.json')).get('backend','claude-code'))")
echo "   backend: $BACKEND"

echo "== 4. Claude"
touch $ETC/env && chown $U:$U $ETC/env && chmod 600 $ETC/env
if [ "$BACKEND" = api ]; then
  $VENV/bin/pip install -q --upgrade anthropic
  if ! grep -q '^ANTHROPIC_API_KEY=' $ETC/env; then
    ask KEY "Anthropic API key (from platform.claude.com)" secret
    echo "ANTHROPIC_API_KEY=$KEY" >> $ETC/env
    unset KEY
  fi
else
  CLAUDE=$DATA/.local/bin/claude
  if [ ! -x $CLAUDE ]; then
    echo "   installing Claude Code for $U (official installer)"
    sudo -u $U -H bash -c 'curl -fsSL https://claude.ai/install.sh | bash'
  fi
  sudo -u $U python3 - "$ETC/config.json" "$CLAUDE" <<'PY'
import json, sys
p, b = sys.argv[1], sys.argv[2]
c = json.load(open(p)); c.setdefault('claude_code', {})['bin'] = b
open(p, 'w').write(json.dumps(c, indent=2))
PY
  if ! grep -q '^CLAUDE_CODE_OAUTH_TOKEN=' $ETC/env; then
    echo "   On your own computer, run:  claude setup-token"
    echo "   It signs in through Anthropic and prints a long-lived token. Paste it here."
    ask TOK "Token" secret
    echo "CLAUDE_CODE_OAUTH_TOKEN=$TOK" >> $ETC/env
    unset TOK
  fi
fi

echo "== 5. check"
sudo -u $U -H bash -c "set -a; . $ETC/env; set +a; $VENV/bin/python3 $HERE/bot.py check"

echo "== 6. service"
cp $HERE/element-bot.service /etc/systemd/system/element-bot.service
systemctl daemon-reload
systemctl enable -q element-bot
systemctl restart element-bot
sleep 3
systemctl --no-pager --lines=8 status element-bot || true

echo "== 7. nginx"
mkdir -p /etc/nginx/snippets
cp $HERE/nginx.conf /etc/nginx/snippets/element-bot.conf
if grep -rqs "snippets/element-bot.conf" /etc/nginx/sites-enabled /etc/nginx/conf.d /etc/nginx/nginx.conf; then
  nginx -t && systemctl reload nginx
  echo "   nginx already includes it - reloaded."
else
  echo "   Add this line inside the benpewitt.com server { } block (the 443/ssl one),"
  echo "   then: nginx -t && systemctl reload nginx"
  echo "     include snippets/element-bot.conf;"
fi
echo "== done. Check Element for an invite to a room called Claude. Logs: journalctl -u element-bot -f"
