#!/bin/bash
# One-time server setup for the Name Nursery backend. Run as root:
#   bash /var/www/html/baby-names/server/setup.sh
# Safe to re-run; it picks up where it stopped.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
DATA=/var/lib/baby-names
ETC=/etc/baby-names
KEY=$ETC/deploy_key
REPO_URL=git@github.com:dell1388/baby-names.git
U=babynames

echo "== 1. user + folders"
id $U >/dev/null 2>&1 || useradd --system --create-home --home-dir $DATA --shell /usr/sbin/nologin $U
mkdir -p $ETC
chown $U:$U $ETC && chmod 700 $ETC

echo "== 2. deploy key for the private baby-names repo"
if [ ! -f $KEY ]; then
  sudo -u $U ssh-keygen -q -t ed25519 -N "" -C "benpewitt.com name nursery" -f $KEY
fi

echo "== 3. clone dell1388/baby-names"
if [ ! -d $DATA/repo/.git ]; then
  if ! sudo -u $U env GIT_SSH_COMMAND="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new" \
       git clone -q $REPO_URL $DATA/repo; then
    echo
    echo "Clone failed. Add this deploy key to the repo WITH WRITE ACCESS:"
    echo "  https://github.com/dell1388/baby-names/settings/keys/new"
    echo "  (tick 'Allow write access')"
    echo
    cat $KEY.pub
    echo
    echo "Then run this script again."
    exit 2
  fi
fi
sudo -u $U git -C $DATA/repo config user.name "Name Nursery"
sudo -u $U git -C $DATA/repo config user.email "names@benpewitt.com"

echo "== 4. config"
if [ ! -f $ETC/config.json ]; then
  sudo -u $U python3 - <<PY
import json, os, secrets
cfg = {"repo": "$DATA/repo", "port": 8787, "sync_seconds": 300,
       "git_ssh_key": "$KEY", "secret": secrets.token_hex(32), "users": {}}
fd = os.open("$ETC/config.json", os.O_WRONLY | os.O_CREAT, 0o600)
os.write(fd, json.dumps(cfg, indent=2).encode())
PY
fi
for who in ben sarah; do
  if ! grep -q "\"$who\"" $ETC/config.json; then
    if [ -t 0 ]; then
      sudo -u $U BABY_NAMES_CONFIG=$ETC/config.json python3 $HERE/app.py set-password $who
    else
      echo "   No password for $who yet. Run:  sudo -u $U python3 $HERE/app.py set-password $who"
    fi
  fi
done

echo "== 5. service"
cp $HERE/baby-names.service /etc/systemd/system/baby-names.service
systemctl daemon-reload
systemctl enable -q baby-names
systemctl restart baby-names
sleep 2
systemctl --no-pager --lines=5 status baby-names || true
curl -s http://127.0.0.1:8787/baby-names/api/me && echo

echo "== 6. nginx"
mkdir -p /etc/nginx/snippets
cp $HERE/nginx.conf /etc/nginx/snippets/baby-names.conf
if grep -rqs "snippets/baby-names.conf" /etc/nginx/; then
  nginx -t && systemctl reload nginx
  echo "   nginx already includes it - reloaded."
else
  echo "   Add this line inside the benpewitt.com server { } block (the 443/ssl one),"
  echo "   then: nginx -t && systemctl reload nginx"
  echo "     include snippets/baby-names.conf;"
  echo "   (find the block with: nginx -T | grep -n 'server_name\\|configuration file')"
fi
echo "== done"
