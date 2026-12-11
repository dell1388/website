#!/bin/bash
# Visitors log: installs the job and the password-protected /visitors/ page.
# Run as root; safe to re-run (the deploy workflow runs it on every push):
#   bash /var/www/html/visitors/setup.sh                 asks for a password if there is none
#   printf '%s' PASS | bash setup.sh --password-stdin   sets the password (user "ben")
HERE=$(cd "$(dirname "$0")" && pwd)
DATA=/var/lib/visitors
PW=/etc/nginx/visitors.htpasswd
USER_NAME=ben

if [ -e /etc/NIXOS ]; then
  echo "== visitors: NixOS host, probing"
  nixos-version 2>/dev/null
  for c in python3 python openssl sqlite3 systemd-run crontab; do printf '   %-12s %s\n' $c "$(command -v $c || echo -)"; done
  ls -la /etc/systemd/system 2>&1 | head -2
  ls /etc/nixos 2>&1
  grep -n "virtualHosts\|basicAuth\|locations\." /etc/nixos/configuration.nix | cut -c1-100
  sed -n 2,8p /etc/nixos/configuration.nix
  python3 -c "
import re,sys
sys.path.insert(0,'$HERE'); import visitors as v
L=open('/var/log/nginx/access.log',errors='replace').read().splitlines()[-500:]
m=[v.LINE.match(l) for l in L]; print('   log lines', len(L), 'parsed', sum(1 for x in m if x), 'pages', sum(1 for x in m if x and v.is_page(x[3],x[4],int(x[5]))))
bad=[l for l,x in zip(L,m) if not x][:1]; print('   unparsed shape:', re.sub(r'[0-9a-f.:]{7,}','IP',bad[0])[:60] if bad else '-')
" 2>&1 | head -5
  exit 0
fi
set -e
echo "== visitors: files"
mkdir -p $DATA/www /etc/visitors
chmod 755 $DATA $DATA/www
install -m 644 $HERE/visitors.py $DATA/visitors.py      # run from outside the web checkout

echo "== visitors: password"
setpw() {   # $1 = password
  local HASH GRP
  if ! HASH=$(printf '%s' "$1" | openssl passwd -6 -stdin 2>/dev/null); then
    HASH=$(printf '%s' "$1" | python3 -c 'import sys,os,hashlib,base64;p=sys.stdin.buffer.read();s=os.urandom(8);print("{SSHA}"+base64.b64encode(hashlib.sha1(p+s).digest()+s).decode())')
  fi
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
