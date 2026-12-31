#!/bin/bash
# Installs the queue of Garrison's 5v5 against a player on the NixOS server. Run as root; safe to
# re-run, the deploy workflow does so on every push:
#   bash /var/www/html/garrison-live/setup.sh
# If the rebuild fails, or the site doesn't answer afterwards, everything goes back
# to how it was. This output is public: nothing about players in it.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
CFG=/etc/nixos/configuration.nix
MOD=/etc/nixos/garrison-live.nix
LOG=/root/garrison-live-rebuild.log
CODE=/root/.garrison-live-code       # which server is running
[ -e /etc/NIXOS ] || { echo "== garrison live: not NixOS, nothing done"; exit 0; }

answers() {     # "code path" lines on stdin, asked through nginx
  local want path code try
  while read -r want path; do
    for try in 1 2 3 4 5 6 7 8; do
      code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' --resolve benpewitt.com:443:127.0.0.1 "https://benpewitt.com$path")
      [ "$code" = "$want" ] && continue 2
      sleep 2
    done
    echo "   $path answers $code, expected $want"
    return 1
  done
}
site() { printf '%s\n' '200 /' '200 /garrison/' '200 /baby-names/api/names' '200 /wizardgame/' '401 /visitors/' | answers; }
# The handshake through nginx, as a browser does it: 101 means that it connected.
line() {
  local try code
  for try in 1 2 3 4 5 6 7 8; do
    code=$(curl -s --http1.1 -m 2 -o /dev/null -w '%{http_code}' --resolve benpewitt.com:443:127.0.0.1 -H 'Origin: https://benpewitt.com' \
      -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' https://benpewitt.com/garrison-live/ws)
    [ "$code" = 101 ] && return 0
    sleep 2
  done
  echo "   the queue answers $code, expected 101"
  return 1
}
pool() { line && printf '%s\n' '404 /garrison-live/server.mjs' | answers; }
restart() {
  systemctl start garrison-live.socket && systemctl restart garrison-live.service && cat "$HERE/server.mjs" "$HERE/socket.mjs" | sha256sum > $CODE
}
same() { [ "$(cat "$HERE/server.mjs" "$HERE/socket.mjs" | sha256sum)" = "$(cat $CODE 2>/dev/null)" ]; }

if cmp -s "$HERE/garrison-live.nix" $MOD && grep -q '\./garrison-live\.nix' $CFG; then
  echo "== garrison live: already installed"
  same || { echo "   new code, restarting"; restart; }
  pool && echo "   it answers"; RC=$?
  exit $RC
fi

echo "== garrison live: installing"
site || { echo "   the site has a problem already; leaving the settings alone"; exit 1; }
KEEP=$(mktemp -d /root/before-garrison-live.XXXXXX)
cp $CFG "$KEEP/configuration.nix"
[ -e $MOD ] && cp $MOD "$KEEP/garrison-live.nix"
put_back() {
  cp "$KEEP/configuration.nix" $CFG
  if [ -e "$KEEP/garrison-live.nix" ]; then cp "$KEEP/garrison-live.nix" $MOD; else rm -f $MOD; fi
}

cp "$HERE/garrison-live.nix" $MOD
if ! grep -q '\./garrison-live\.nix' $CFG; then
  sed -i '0,/^\([[:space:]]*\)\.\/hardware-configuration\.nix/s||&\n\1./garrison-live.nix|' $CFG
fi
grep -q '\./garrison-live\.nix' $CFG || { echo "   could not add the import"; put_back; exit 1; }

# Build first: a mistake stops here, with the running site untouched.
if ! (cd /root && nixos-rebuild build > $LOG 2>&1); then
  echo "   does not build, nothing changed:"; grep -iE 'error|emerg|issue' $LOG | tail -4 | cut -c1-200
  put_back; exit 1
fi
rm -f /root/result
nixos-rebuild switch >> $LOG 2>&1; RC=$?
restart
if [ $RC != 0 ] || ! site || ! pool; then
  echo "   not healthy after the switch (code $RC): putting the old settings back"
  systemctl --failed --no-legend --plain 2>/dev/null | cut -d' ' -f1 | sed 's/^/   failed: /'
  journalctl -u garrison-live --no-pager -o cat -n 5 | cut -c1-200
  put_back
  nixos-rebuild switch >> $LOG 2>&1
  site && echo "   old settings are back, site answers"
  exit 1
fi
echo "   installed, it answers"
