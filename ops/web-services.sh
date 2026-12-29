#!/bin/bash
# Read-only: which services make up the site. Names and restart lines only; this output is public.
C=/etc/nixos/configuration.nix
echo "== services"; grep -nE 'systemd\.services|Environment|environment|HOST|PORT' $C | grep -viE 'secret|token|passw|key' | cut -c1-120
echo "== proxies on this machine only: $(grep -c 'proxyPass = "http://127\.0\.0\.1' $C) of $(grep -c proxyPass $C)"
echo "== nginx options"; grep -nE 'commonHttpConfig|appendHttpConfig|appendConfig|timeout|serverName|listen|default' $C | cut -c1-120
echo "== update script"; grep -nE 'systemctl|restart|git ' /root/update-website.sh | cut -c1-140
echo "== node $(ls -d /nix/store/*nodejs-22*/bin/node 2>/dev/null | head -1 | xargs -r -I{} {} --version)"
echo "== done"
