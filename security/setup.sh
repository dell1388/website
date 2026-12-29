#!/bin/bash
# Installs hardening.nix (web server headers and limits, service sandboxes) on the
# NixOS server. Run as root; safe to re-run, the deploy workflow does so on every push:
#   bash /var/www/html/security/setup.sh
# If the rebuild fails, or the site doesn't answer afterwards, everything goes back
# to how it was. Prints no settings: this output is public.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
CFG=/etc/nixos/configuration.nix
MOD=/etc/nixos/hardening.nix
LOG=/root/hardening-rebuild.log
[ -e /etc/NIXOS ] || { echo "== hardening: not NixOS, nothing done"; exit 0; }

healthy() {     # the pages and services this touches, through nginx
  local want path code try
  while read -r want path; do
    for try in 1 2 3 4 5 6 7 8 9 10; do
      code=$(curl -s -o /dev/null -m 5 -w '%{http_code}' --resolve benpewitt.com:443:127.0.0.1 "https://benpewitt.com$path")
      [ "$code" = "$want" ] && continue 2
      sleep 2
    done
    echo "   $path answers $code, expected $want"
    return 1
  done <<LIST
200 /
200 /garrison/main.js
200 /baby-names/api/names
200 /wizardgame/
200 /js/main.js
200 /clockwords/
200 /vehicle-spotter/
200 /russian-vocab/
401 /visitors/
LIST
}

if cmp -s "$HERE/hardening.nix" $MOD && grep -q '\./hardening\.nix' $CFG; then
  echo "== hardening: already installed"
  healthy && echo "   site answers"
  exit
fi

echo "== hardening: installing"
healthy || { echo "   the site has a problem already; leaving the settings alone"; exit 1; }
KEEP=$(mktemp -d /root/before-hardening.XXXXXX)
cp $CFG "$KEEP/configuration.nix"
[ -e $MOD ] && cp $MOD "$KEEP/hardening.nix"
put_back() {
  cp "$KEEP/configuration.nix" $CFG
  if [ -e "$KEEP/hardening.nix" ]; then cp "$KEEP/hardening.nix" $MOD; else rm -f $MOD; fi
}

cp "$HERE/hardening.nix" $MOD
if ! grep -q '\./hardening\.nix' $CFG; then
  sed -i '0,/^\([[:space:]]*\)\.\/hardware-configuration\.nix/s||&\n\1./hardening.nix|' $CFG
fi
grep -q '\./hardening\.nix' $CFG || { echo "   could not add the import"; put_back; exit 1; }

# Build first: a mistake stops here, with the running site untouched.
if ! (cd /root && nixos-rebuild build > $LOG 2>&1); then
  echo "   does not build, nothing changed:"; grep -iE 'error|emerg|issue' $LOG | tail -4 | cut -c1-200
  put_back; exit 1
fi
rm -f /root/result
nixos-rebuild switch >> $LOG 2>&1; RC=$?
if [ $RC != 0 ] || ! healthy; then
  echo "   not healthy after the switch (code $RC): putting the old settings back"
  systemctl --failed --no-legend --plain 2>/dev/null | cut -d' ' -f1 | sed 's/^/   failed: /'
  put_back
  nixos-rebuild switch >> $LOG 2>&1
  healthy && echo "   old settings are back, site answers"
  exit 1
fi
echo "   installed, site answers"
