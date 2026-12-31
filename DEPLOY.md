# Deploying to benpewitt.com

## Automatic (GitHub Actions)

Every push to `main` runs `.github/workflows/deploy.yml`, which does the
same as updating by hand:

```
ssh -i KEY root@150.136.7.214 "sh /root/update-website.sh 2>&1"
```

then curls the live site to check it. **The server's update script checks out
whichever branch has the newest commit, not always `main`**: seen on Dec 29 2026,
when a deploy of `main` put a newer side branch live. So keep side branches
rebased on `main`, and look for "Branch change" in the deploy log. It can also be run by hand: Actions
tab -> Deploy -> Run workflow.

One-time setup, in the repo's Settings -> Secrets and variables -> Actions:

| secret | value |
|---|---|
| `SSH_KEY` | the whole private key file, `-----BEGIN ...` to `-----END ...` |
| `SSH_KNOWN_HOSTS` | optional: output of `ssh-keyscan 150.136.7.214`, pins the server key |

Until `SSH_KEY` exists, the workflow skips with a warning instead of failing.

## Manual

Run the ssh command above, or upload, next to each other at the web root:

```
index.html        the tank page
classic.html      Field Notes, the plain list of pages
sitemap.xml       sitemap
robots.txt        what well-behaved crawlers may read
logo.png, favicon.ico, favicon-32.png, apple-touch-icon.png   the L logo
baby-names/       Name Nursery (page + backend, see below)
city-coverage/    City Coverage, the city population quiz (static, no backend)
spotter-pool/     Vehicle Spotter's review pool (backend, see below)
garrison-live/    the queue of Garrison's 5v5 against a player (backend, see below)
russian/          the Россия section: front page, stories, 83-subjects quiz
garrison/         the whole directory, folders intact (the main page's files, and Garrison at /garrison/)
bg.jpg            an old background, not used any more
```

## Do not put anything in /js/ or /style.css

The root `/js/` directory belongs to **Aetherfall**: `/wizardgame/` loads
`/js/main.js` by absolute path, which in turn imports `/js/render.js`,
`/js/net.js`, `/js/ui.js`, `/js/input.js` and `/shared/*.js`. Its page also
loads `/style.css` from the root.

Anything this project ships lives under `garrison/` so it can't collide with
it. An earlier layout used a top-level `js/` folder; uploading that would
have overwritten Aetherfall's client and broken the wizard game.

## Checking a deploy

```
curl -sI https://benpewitt.com/garrison/main.js             # 200
curl -sI https://benpewitt.com/garrison/render/renderer.js  # 200
curl -s  https://benpewitt.com/js/main.js | head -3         # still Aetherfall's client
```

In the browser console the page announces itself:

```
[garrison] <version> loaded from https://benpewitt.com/garrison/main.js?v=N
```

No banner means the wrong script answered, and the on-screen failsafe panel
will say which file is missing.

## Name Nursery backend (one-time)

`/baby-names/` needs its API running. As root on the server, after a deploy
has put `baby-names/` in place:

```
bash /var/www/html/baby-names/server/setup.sh
```

First run prints a deploy key: add it to
https://github.com/dell1388/baby-names/settings/keys/new with **Allow write
access**, then run the script again. It asks for Ben's and Sarah's passwords
(change one later with `sudo -u babynames python3
/var/www/html/baby-names/server/app.py set-password ben`), installs the
`baby-names` service and copies the nginx snippet. Add
`include snippets/baby-names.conf;` to the benpewitt.com `server { }` block
if it says so. Logs: `journalctl -u baby-names`.


## Visitors log

`visitors/` keeps a log of visits (time, IP, city/region/country) from the
nginx access logs and shows it at **https://benpewitt.com/visitors/**
(password protected, user `ben`). The deploy workflow runs
`visitors/setup.sh` on every push. The server is NixOS, so setup copies
`visitors/visitors.nix` to `/etc/nixos/`, adds it to `imports` in
`configuration.nix` (backup: `configuration.nix.bak-<date>-pre-visitors`) and
runs `nixos-rebuild switch` when it changed. That module adds a systemd timer
(`/var/lib/visitors/visitors.py update` every 2 minutes) and the `/visitors/`
location with basic auth.

Password: set the `VISITORS_PASSWORD` Actions secret and re-run the deploy
(Actions -> Deploy -> Run workflow). Without it, setup makes one and leaves it
in `/root/visitors-password.txt` on the server.

Two more pages, behind the same password, say which IP did what:

- **/visitors/requests.html** - every request to the site (time, IP, place,
  address, result, referrer, device), kept 90 days. Query strings are dropped,
  since they can hold sign-in codes. One CSV per day has images and scripts too.
- **/visitors/nursery.html** - everything done in Name Nursery: votes, skips,
  ranker picks, undos, placements, names added, edited or deleted, logins
  (failed ones too), pages opened, each with IP, user, time, result and device.
  Kept a year; CSV download. The app writes these to
  `/var/lib/baby-names/logs/actions.log` (JSON lines, readable by the service
  and root only, 10 files of 5 MB at most); the visitors job copies them into
  its database every 2 minutes. Passwords, cookies and unknown usernames are
  never written. Entries marked `"from": "page"` are reported by the browser
  and could be faked; the rest is what the server itself did.

**Nicknames and mutes** are set on Name Nursery's Admin tab,
**https://benpewitt.com/baby-names/#admin** (Ben's Name Nursery login, checked
by the server on every request; Sarah's doesn't open it). It shows the Name
Nursery log live, and works without the /visitors/ password. A muted IP's votes
are answered as usual and logged as muted, but change no score or count; votes
from before the mute stay, and unmuting only affects later votes. IPv6 addresses
go by their /64. Nicknames go by device: a random id the server gives each
browser in the `bn_device` cookie (signed, HttpOnly, 400 days, renewed on every
visit), so another browser, a private window or cleared cookies is a new device.
Nicknames set by IP before that stay on their IP until removed. The visits and
requests pages know no devices and show who was seen on an IP. All of it is in `/var/lib/baby-names/admin/ips.json` (service
and root only, in neither git repo); the /visitors/ pages show it within 2
minutes. The visitors job writes `/var/lib/visitors/places.json` so that the tab
can say where an IP is. Devices can be muted too. The tab's **leaderboard controls** (clear, reset a name
and share its points, set a score, hide a name, take back a visitor's logged
votes) change only `public.json` and the `hidden` mark in `names.json`; what each
change did is in `admin/board.json`, so the last 50 can be undone, newest first.
Names added before the log started were filled in once
from the data repo's history, marked `"from": "history"`, with no IP.

Change how long they are kept with `keep_request_days` and `keep_nursery_days`
in `/etc/visitors/config.json`.

Data lives in `/var/lib/visitors/` (SQLite + the generated page, outside the
web root). Locations come from DB-IP's free City Lite database, refreshed
monthly and looked up locally. To leave your own IP out, put
`{"ignore_ips": ["x.x.x.x"]}` in `/etc/visitors/config.json`.
Logs: `journalctl -u visitors`.


## Hardening

`security/` holds the web server's protections. The deploy workflow runs
`security/setup.sh` on every push; it installs `security/hardening.nix` as a
NixOS module when that changed: security headers, request limits per address (100
a second for pages, 10 for the Name Nursery API, 1 for the password-protected
pages, each with room for a burst), no downloads of server code and setup files,
and sandboxes for the `baby-names` and `aetherfall` services. It builds before it
switches and checks the pages after; if one stops answering it puts the old
settings back (copies in `/root/before-hardening.*`, log in
`/root/hardening-rebuild.log`).

- An `add_header` inside a location drops all of these headers there. Put new
  ones in `hardening.nix`.
- `Strict-Transport-Security` makes browsers refuse plain http for six months
  after a visit, so the certificate must keep renewing.
- No SSH, firewall or user settings belong in there.

**Public votes** (`class Booth` in `baby-names/server/app.py`): the server draws
every matchup and hands it out under a one-time id; a vote is that id plus `a` or
`b`. Each visitor (the `bn_device` cookie, or the IP without one) gets a matchup at
most once a day, skipped ones included. Per IP (per /64 for IPv6): the same
matchup at most 3 times a day, the same name at most 12 times a day in a list, 40
unanswered or skipped matchups an hour, 40 votes a minute and 1,500 a day. A day
ends at midnight Central time.


## Vehicle Spotter review pool

Corrections that players make in Vehicle Spotter wait here for review:
**https://benpewitt.com/visitors/spotter/** (the `/visitors/` password, user
`ben`). Approve one and every player gets it on their next visit; **Undo** on the
Live list takes it back. The game keeps working without the pool.

`spotter-pool/app.py` is the program, `spotter-pool.nix` its service, sockets and
nginx locations, `setup.sh` installs them on every deploy the way `security/`
does: builds first, checks the pages after, puts the old settings back if one
stops answering (copies in `/root/before-spotter-pool.*`, log in
`/root/spotter-pool-rebuild.log`). Its deploy output is counts only.

- **What gets in:** a new name (80 characters), a new spelling (60), a spelling to
  drop, a picture to remove, a spare picture from the game's own `js/candidates.js`,
  or a report to hide an entry with a note (200). Entries, spellings and pictures
  have to be the game's own; text is cleaned of invisible characters and refused
  with markup or web addresses. Notes go to the reviewer only.
- **Limits:** per address (IPv6: per /56) 2 requests a second, 120 corrections an
  hour, 300 a day, 200 waiting; 20 corrections or 16 KB a request; 1,000 waiting in
  all. A full pool turns new ones away and the game sends them later.
- **Who sent it:** a keyed hash of the address, so one sender's pile can be
  declined at once. No addresses are stored or logged.
- The program has no network and only nginx can reach its two sockets, one for
  players and one for the review page. Data: `/var/lib/spotter-pool/pool.db`.
  Logs: `journalctl -u spotter-pool`.
- Test: `python3 spotter-pool/test_app.py path/to/vehicle-spotter`.


## Garrison's 5v5 against players

The queue and the referee run on the server: `garrison-live/server.mjs`, Node without any package, as the service
`garrison-live`, reached by the game at `wss://benpewitt.com/garrison-live/ws`. `garrison-live.nix` and `setup.sh` install it on every
deploy the way `spotter-pool/` does: builds first, checks the pages and the socket after, puts the old settings back if
something stops answering (copies in `/root/before-garrison-live.*`, log in `/root/garrison-live-rebuild.log`). It restarts only when its own code
changed, which ends battles that are on.

- **No player learns anything about another:** both talk to the server only; no names, no chat, no addresses passed on or logged. Nothing is written to disk.
- **What it checks:** every number of every message; that a tank can fire that shell, that often, and do that much damage; how
  far a tank moves. Anything malformed ends the connection. The browsers do decide what they hit, so somebody who rewrites the game can cheat within those limits.
- **Limits:** 120 connections, 12 from one address, 24 battles at once (twelve full ones, of ten players, take a fifth of a processor), 90 messages a second, 4 KB each; 250 MB and half a processor for the whole program. A full or
  crashed queue touches nothing but the queue: the game and the bots' 5v5 do without it.
- It has no network and only nginx can reach its socket. It reads the tanks' numbers and the page's version from `garrison/` itself, and tells players with an
  older page to reload.
- Logs: `journalctl -u garrison-live`. Test: `node garrison-live/test_server.mjs`.


## Accounts (sign in with rhysfuller.com) + Ski Tracker backup

`accounts/server/` runs at `/auth/` and `/ski/api/`; the page is
**https://benpewitt.com/account/**. See `accounts/README.md`.

1. Have Rhys register a client on rhysfuller.com (confidential,
   authorization code, redirect URI `https://benpewitt.com/auth/callback`,
   scopes `openid profile email`).
2. On the server as root: `bash /var/www/html/accounts/server/setup.sh`.
   It prompts for the client ID and secret (stored in
   `/etc/accounts/config.json`, 0600). Later:
   `sudo -u accounts ACCOUNTS_CONFIG=/etc/accounts/config.json python3 /var/www/html/accounts/server/app.py set-client`.
3. Add `include snippets/accounts.conf;` to the benpewitt.com 443 `server { }`
   block if setup says so, then `nginx -t && systemctl reload nginx`.

Logs: `journalctl -u accounts`. List accounts: `sudo -u accounts ACCOUNTS_CONFIG=/etc/accounts/config.json python3 /var/www/html/accounts/server/app.py users`.
