#!/bin/bash
# Installs Vehicle Spotter's review pool on the NixOS server. Run as root; safe to
# re-run, the deploy workflow does so on every push:
#   bash /var/www/html/spotter-pool/setup.sh
# If the rebuild fails, or the site doesn't answer afterwards, everything goes back
# to how it was. This output is public: it says how many corrections there are, never
# what is in them or who sent them.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
CFG=/etc/nixos/configuration.nix
MOD=/etc/nixos/spotter-pool.nix
LOG=/root/spotter-pool-rebuild.log
CODE=/root/.spotter-pool-code       # which app.py is running
[ -e /etc/NIXOS ] || { echo "== spotter pool: not NixOS, nothing done"; exit 0; }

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
site() { printf '%s\n' '200 /' '200 /vehicle-spotter/' '200 /baby-names/api/names' '200 /wizardgame/' '401 /visitors/' | answers; }
pool() { printf '%s\n' '200 /vehicle-spotter/api/fixes' '401 /visitors/spotter/' '404 /spotter-pool/app.py' | answers; }
restart() {
  systemctl start spotter-pool-public.socket spotter-pool-review.socket &&
  systemctl restart spotter-pool.service && sha256sum "$HERE/app.py" > $CODE
}
report() {
  local db=/var/lib/private/spotter-pool/pool.db
  [ -e $db ] && "$(sed -n 's/^ExecStart=\([^ ]*\) .*/\1/p' /etc/systemd/system/spotter-pool.service)" -I "$HERE/app.py" counts $db
}

if cmp -s "$HERE/spotter-pool.nix" $MOD && grep -q '\./spotter-pool\.nix' $CFG; then
  echo "== spotter pool: already installed"
  sha256sum -c --status $CODE 2>/dev/null || { echo "   new code, restarting"; restart; }
  pool && echo "   it answers"; RC=$?
  report
  exit $RC
fi

echo "== spotter pool: installing"
site || { echo "   the site has a problem already; leaving the settings alone"; exit 1; }
KEEP=$(mktemp -d /root/before-spotter-pool.XXXXXX)
cp $CFG "$KEEP/configuration.nix"
[ -e $MOD ] && cp $MOD "$KEEP/spotter-pool.nix"
put_back() {
  cp "$KEEP/configuration.nix" $CFG
  if [ -e "$KEEP/spotter-pool.nix" ]; then cp "$KEEP/spotter-pool.nix" $MOD; else rm -f $MOD; fi
}

cp "$HERE/spotter-pool.nix" $MOD
if ! grep -q '\./spotter-pool\.nix' $CFG; then
  sed -i '0,/^\([[:space:]]*\)\.\/hardware-configuration\.nix/s||&\n\1./spotter-pool.nix|' $CFG
fi
grep -q '\./spotter-pool\.nix' $CFG || { echo "   could not add the import"; put_back; exit 1; }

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
  journalctl -u spotter-pool --no-pager -o cat -n 5 | cut -c1-200
  put_back
  nixos-rebuild switch >> $LOG 2>&1
  site && echo "   old settings are back, site answers"
  exit 1
fi
echo "   installed, it answers"
report
