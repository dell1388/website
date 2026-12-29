#!/bin/bash
# Read-only look at how the web server is set up and at Name Nursery's vote
# totals. Prints no addresses, passwords, keys or user names: this output is public.
echo "== nginx settings"
sed -n '/services\.nginx/,$p' /etc/nixos/configuration.nix \
  | grep -nE 'services\.nginx|virtualHosts|locations|"[^"]*" *= *\{|root *=|alias *=|proxyPass|proxyWebsockets|add_header|limit_|client_max|recommended|serverTokens|forceSSL|enableACME|serverAliases|try|index|expires|deny|return|autoindex|extraConfig|appendHttpConfig|gzip|'"'';"'' \
  | grep -viE 'passw|secret|token |auth_basic_user|htpasswd|@' \
  | sed -E 's/\b[0-9]{1,3}(\.[0-9]{1,3}){3}\b/ADDR/g' | cut -c1-170
echo "== headers"
for p in / /baby-names/ /baby-names/api/names /garrison/main.js /visitors/ /wizardgame/ /clockwords/ /account/ /auth/me /nope; do
  echo "-- $p"
  curl -s -o /dev/null -D - -m 15 "https://benpewitt.com$p" | tr -d '\r' \
    | grep -iE '^(HTTP|server|strict|x-|content-sec|referrer|permissions|cross|cache-control|expires|content-encoding)'
done
echo "== votes"
python3 - <<'PY'
import collections, glob, json
rows = []
for p in glob.glob('/var/lib/baby-names/logs/actions.log*'):
    for line in open(p, errors='replace'):
        try: rows.append(json.loads(line))
        except ValueError: pass
v = [r for r in rows if r.get('act') == 'vote']
ok = [r for r in v if r.get('status') == 200]
who = {ip: chr(65 + i) if i < 26 else '?' for i, (ip, _) in enumerate(collections.Counter(r.get('ip') for r in v).most_common())}
print('log lines', len(rows), '| vote requests', len(v), '| counted', len(ok), '| visitors', len(who))
print('by result', dict(collections.Counter(r.get('status') for r in v)))
for ip, n in collections.Counter(r.get('ip') for r in v).most_common(8):
    mine = [r for r in ok if r.get('ip') == ip]
    wins = collections.Counter((r.get('info') or {}).get('winner') for r in mine).most_common(3)
    t = sorted(r['t'] for r in mine)
    gaps = sorted(b - a for a, b in zip(t, t[1:]))
    # A page open reports itself; votes with no page open came from a script.
    opened = sum(1 for r in rows if r.get('ip') == ip and r.get('act') == 'open')
    pairs = collections.Counter(tuple((r.get('info') or {}).get(k) for k in ('winner', 'loser')) for r in mine).most_common(1)
    print(' visitor', who[ip], '| requests', n, '| counted', len(mine), '| most-picked', wins,
          '| same answer most often', pairs[0] if pairs else '-', '| median gap %.1fs' % (gaps[len(gaps) // 2] if gaps else 0), '| page opens', opened)
PY
echo "== done"
