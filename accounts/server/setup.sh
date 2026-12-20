#!/bin/bash
# One-time server setup for benpewitt.com accounts. Run as root:
#   bash /var/www/html/accounts/server/setup.sh
# Safe to re-run.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
DATA=/var/lib/accounts
ETC=/etc/accounts
U=accounts

echo "== 1. user + folders"
id $U >/dev/null 2>&1 || useradd --system --home-dir $DATA --shell /usr/sbin/nologin $U
mkdir -p $DATA $ETC
chown $U:$U $DATA $ETC && chmod 700 $DATA $ETC

echo "== 2. config"
if [ ! -f $ETC/config.json ]; then
  sudo -u $U python3 - <<PY
import json, os, secrets
cfg = {"port": 8790, "base_url": "https://benpewitt.com", "issuer": "https://rhysfuller.com/o",
       "scopes": "openid profile email", "data": "$DATA",
       "app_redirects": ["dev.skitracker://auth"], "max_ski_file_mb": 200,
       "client_id": "", "client_secret": "", "secret": secrets.token_hex(32)}
fd = os.open("$ETC/config.json", os.O_WRONLY | os.O_CREAT, 0o600)
os.write(fd, json.dumps(cfg, indent=2).encode())
PY
fi
if ! grep -q '"client_secret": "[^"]' $ETC/config.json; then
  if [ -t 0 ]; then
    sudo -u $U ACCOUNTS_CONFIG=$ETC/config.json python3 $HERE/app.py set-client
  else
    echo "   No rhysfuller.com client yet. Run:"
    echo "     sudo -u $U ACCOUNTS_CONFIG=$ETC/config.json python3 $HERE/app.py set-client"
  fi
fi

echo "== 3. service"
cp $HERE/accounts.service /etc/systemd/system/accounts.service
systemctl daemon-reload
systemctl enable -q accounts
systemctl restart accounts
sleep 2
systemctl --no-pager --lines=5 status accounts || true
curl -s http://127.0.0.1:8790/auth/me && echo

echo "== 4. nginx"
mkdir -p /etc/nginx/snippets
cp $HERE/nginx.conf /etc/nginx/snippets/accounts.conf
if grep -rqs "snippets/accounts.conf" /etc/nginx/; then
  nginx -t && systemctl reload nginx
  echo "   nginx already includes it - reloaded."
else
  echo "   Add this line inside the benpewitt.com server { } block (the 443/ssl one),"
  echo "   then: nginx -t && systemctl reload nginx"
  echo "     include snippets/accounts.conf;"
fi
echo "== done. Sign in at https://benpewitt.com/account/"
