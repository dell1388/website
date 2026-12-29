#!/bin/bash
# Visitors log: installs the job and the password-protected /visitors/ page.
# Run as root; safe to re-run (the deploy workflow runs it on every push):
#   bash /var/www/html/visitors/setup.sh                 asks for a password if there is none
#   printf '%s' PASS | bash setup.sh --password-stdin   sets the password (user "ben")
HERE=$(cd "$(dirname "$0")" && pwd)
DATA=/var/lib/visitors
PW=/var/lib/visitors/htpasswd
USER_NAME=ben

set -e
echo "== visitors: files"
mkdir -p $DATA/www /etc/visitors
chmod 755 $DATA $DATA/www
install -m 644 $HERE/visitors.py $DATA/visitors.py      # run from outside the web checkout

echo "== visitors: password"
setpw() {   # $1 = password
  local HASH GRP
  HASH=$(printf '%s' "$1" | python3 -W ignore -c '
import sys, os, hashlib, base64
p = sys.stdin.read()
try:
    import crypt; print(crypt.crypt(p, crypt.mksalt(crypt.METHOD_SHA512)))
except Exception:
    s = os.urandom(8); print("{SSHA}" + base64.b64encode(hashlib.sha1(p.encode() + s).digest() + s).decode())')
  GRP=$(ps -o group= -C nginx 2>/dev/null | tr -d ' ' | sort -u | grep -v '^root$' | head -1)
  printf '%s:%s\n' "$USER_NAME" "$HASH" > $PW.new
  chown "root:${GRP:-root}" $PW.new
  if [ -n "$GRP" ]; then chmod 640 $PW.new; else chmod 644 $PW.new; fi
  mv $PW.new $PW
}
NEWPW=""
if [ "$1" = "--password-stdin" ]; then
  NEWPW=$(cat)
elif [ ! -s $PW ] && [ -t 0 ]; then
  read -r -s -p "Password for $USER_NAME on /visitors/: " NEWPW; echo
fi
if [ -n "$NEWPW" ]; then
  setpw "$NEWPW"; echo "   password set for $USER_NAME"
elif [ ! -s $PW ]; then
  GEN=$(python3 -c 'import secrets;print(secrets.token_urlsafe(12))')
  setpw "$GEN"
  (umask 077; printf 'user: %s\npassword: %s\n' "$USER_NAME" "$GEN" > /root/visitors-password.txt)
  echo "   no password given: made one, see /root/visitors-password.txt"
else
  echo "   keeping the existing password"
fi

if [ -e /etc/NIXOS ]; then
  echo "== visitors: NixOS module"
  CFG=/etc/nixos/configuration.nix
  CHANGED=0
  if ! cmp -s $HERE/visitors.nix /etc/nixos/visitors.nix; then
    cp $HERE/visitors.nix /etc/nixos/visitors.nix; CHANGED=1
  fi
  if ! grep -q "./visitors.nix" $CFG; then
    cp $CFG $CFG.bak-$(date +%F)-pre-visitors
    sed -i '0,/^\([[:space:]]*\)\.\/hardware-configuration\.nix/s||&\n\1./visitors.nix|' $CFG
    grep -q "./visitors.nix" $CFG || { echo "   could not add ./visitors.nix to imports in $CFG"; exit 1; }
    CHANGED=1
  fi
  if [ $CHANGED = 1 ]; then
    echo "   nixos-rebuild switch..."
    set +e
    nixos-rebuild switch > /tmp/visitors-rebuild.log 2>&1; RC=$?
    set -e
    tail -15 /tmp/visitors-rebuild.log
    if [ $RC != 0 ] || ! systemctl cat visitors.timer >/dev/null 2>&1; then
      echo "   rebuild failed: putting configuration.nix back"
      B=$(ls -t $CFG.bak-*-pre-visitors 2>/dev/null | head -1)
      [ -n "$B" ] && cp $B $CFG
      rm -f /etc/nixos/visitors.nix
      exit 1
    fi
  fi
  systemctl start visitors.service || journalctl -u visitors --no-pager -n 20
  python3 -c "
import sqlite3, os, time
c = sqlite3.connect('$DATA/visitors.db')
n, b, l = c.execute('SELECT COUNT(*), SUM(bot), COUNT(DISTINCT ip) FROM visits').fetchone()
geo = c.execute(\"SELECT COUNT(*) FROM visits WHERE country != ''\").fetchone()[0]
age = int(time.time() - os.path.getmtime('$DATA/www/index.html'))
print(f'   {n} visits ({b or 0} bots) from {l} IPs, {geo} located; page rebuilt {age}s ago')
# Counts only: this output ends up in a public Actions log.
r = c.execute('SELECT COUNT(*), COUNT(DISTINCT ip) FROM requests').fetchone()
a = c.execute('SELECT COUNT(*), COUNT(DISTINCT ip), SUM(ip IN (\'127.0.0.1\', \'::1\')) FROM nursery').fetchone()
seen = c.execute('SELECT COUNT(DISTINCT ip) FROM nursery WHERE ip IN (SELECT ip FROM requests)').fetchone()[0]
print(f'   {r[0]} requests from {r[1]} IPs; {a[0]} Name Nursery actions from {a[1]} IPs ({seen} of them also in the nginx log, {a[2] or 0} actions with a local IP)')
" || true
  journalctl -u baby-names --no-pager -o cat 2>/dev/null | grep -E 'action log|admin:' | tail -3 || true
  # Counts only here too: nicknames and IPs must never reach the public deploy log.
  python3 -c "
import json
d = json.load(open('/var/lib/baby-names/admin/ips.json'))
n = lambda part, k: sum(1 for v in (d.get(part) or {}).values() if v.get(k))
print('   admin:', n('devices', 'nick'), 'device nicknames,', n('ips', 'nick'), 'old IP nicknames,', n('ips', 'muted'), 'mutes')
" 2>/dev/null || true
  echo "== visitors: done"
  exit 0
fi

echo "== visitors: timer"
cp $HERE/visitors.service $HERE/visitors.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q --now visitors.timer
systemctl start visitors.service || journalctl -u visitors --no-pager -n 20

echo "== visitors: nginx"
mkdir -p /etc/nginx/snippets
CHANGED=0
if ! cmp -s $HERE/nginx.conf /etc/nginx/snippets/visitors.conf; then
  cp $HERE/nginx.conf /etc/nginx/snippets/visitors.conf; CHANGED=1
fi
if ! grep -rqs "snippets/visitors.conf" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ /etc/nginx/nginx.conf; then
  # add it next to the Name Nursery include, in every server block that has that
  FILES=$(grep -rls "include snippets/baby-names.conf;" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null || true)
  if [ -n "$FILES" ]; then
    for f in $FILES; do
      f=$(readlink -f "$f")
      cp "$f" "$f.before-visitors"
      sed -i 's|^\([[:space:]]*\)include snippets/baby-names.conf;|&\n\1include snippets/visitors.conf;|' "$f"
    done
    if nginx -t 2>/dev/null; then
      CHANGED=1; echo "   added include snippets/visitors.conf next to baby-names"
    else
      for f in $FILES; do f=$(readlink -f "$f"); mv "$f.before-visitors" "$f"; done
      echo "   nginx rejected the change; put this in the benpewitt.com server { } block by hand:"
      echo "     include snippets/visitors.conf;"
    fi
  else
    echo "   Add this line inside the benpewitt.com server { } block (the 443/ssl one),"
    echo "   then: nginx -t && systemctl reload nginx"
    echo "     include snippets/visitors.conf;"
  fi
fi
if [ $CHANGED = 1 ]; then nginx -t && systemctl reload nginx && echo "   nginx reloaded"; fi
echo "== visitors: done"
