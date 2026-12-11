#!/bin/bash
# One-time server setup for the routine tracker. Run as root:
#   bash /var/www/html/routine/server/setup.sh
# Safe to re-run.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
DATA=/var/lib/routine
ETC=/etc/routine
U=routine

echo "== 1. user + folders"
id $U >/dev/null 2>&1 || useradd --system --create-home --home-dir $DATA --shell /usr/sbin/nologin $U
mkdir -p $ETC
chown $U:$U $ETC && chmod 750 $ETC

echo "== 2. config"
if [ ! -f $ETC/config.json ]; then
  sudo -u $U python3 - <<PY
import json, os, secrets
cfg = {"port": 8788, "db": "$DATA/routine.db",
       "secret": secrets.token_hex(32), "bot_token": secrets.token_hex(24)}
fd = os.open("$ETC/config.json", os.O_WRONLY | os.O_CREAT, 0o640)
os.write(fd, json.dumps(cfg, indent=2).encode())
PY
fi
if ! grep -q '"password"' $ETC/config.json; then
  if [ -t 0 ]; then
    sudo -u $U ROUTINE_CONFIG=$ETC/config.json python3 $HERE/app.py set-password
  else
    echo "   No page password yet. Run:  sudo -u $U python3 $HERE/app.py set-password"
  fi
fi

if [ ! -f $ETC/routine.json ]; then
  install -o $U -g $U -m 640 $HERE/../routine.example.json $ETC/routine.json
  echo "   Copied the example habit list to $ETC/routine.json - put your own routine in it."
fi

echo "== 3. service"
cp $HERE/routine.service /etc/systemd/system/routine.service
systemctl daemon-reload
systemctl enable -q routine
systemctl restart routine
sleep 2
systemctl --no-pager --lines=5 status routine || true
curl -s -o /dev/null -w "   /state without login -> %{http_code} (401 is right)\n" http://127.0.0.1:8788/routine/api/state

echo "== 4. nginx"
mkdir -p /etc/nginx/snippets
cp $HERE/nginx.conf /etc/nginx/snippets/routine.conf
if grep -rqs "snippets/routine.conf" /etc/nginx/; then
  nginx -t && systemctl reload nginx
  echo "   nginx already includes it - reloaded."
else
  echo "   Add this line inside the benpewitt.com server { } block (the 443/ssl one),"
  echo "   then: nginx -t && systemctl reload nginx"
  echo "     include snippets/routine.conf;"
fi

echo "== 5. Element bot"
BOTCFG=/etc/element-bot/config.json
if [ -f $BOTCFG ]; then
  python3 - $ETC/config.json $BOTCFG <<'PY'
import json, os, sys
rpath, bpath = sys.argv[1], sys.argv[2]
r, b = json.load(open(rpath)), json.load(open(bpath))
api = b.get('local_api') or {}
if api.get('port') and api.get('token'):
    r['bot_send_url'] = 'http://127.0.0.1:%s/send' % api['port']
    r['bot_send_token'] = api['token']
hook = {'name': 'routine', 'match': '^.{1,80}$',
        'url': 'http://127.0.0.1:%s/routine/api/bot/message' % r.get('port', 8788),
        'token': r['bot_token']}
b['hooks'] = [h for h in b.get('hooks', []) if h.get('name') != 'routine'] + [hook]
for path, data in ((rpath, r), (bpath, b)):
    st = os.stat(path)
    tmp = path + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(data, f, indent=2)
    os.chown(tmp, st.st_uid, st.st_gid)
    os.chmod(tmp, st.st_mode & 0o777)
    os.replace(tmp, path)
print('   Linked: nudges go to the bot, short messages to you go to the tracker first.')
PY
  systemctl restart routine
  systemctl is-enabled -q element-bot 2>/dev/null && systemctl restart element-bot
else
  echo "   No $BOTCFG yet. Set up element-bot first, then run this script again."
fi
echo "== done"
