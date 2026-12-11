# Deploying to benpewitt.com

## Automatic (GitHub Actions)

Every push to `main` runs `.github/workflows/deploy.yml`, which does the
same as updating by hand:

```
ssh -i KEY root@150.136.7.214 "sh /root/update-website.sh 2>&1"
```

then curls the live site to check it. It can also be run by hand: Actions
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
classic.html      plain card list
sitemap.xml       sitemap
logo.png, favicon.ico, favicon-32.png, apple-touch-icon.png   the L logo
friends/          friends page + their logos
baby-names/       Name Nursery (page + backend, see below)
routine/          routine tracker (page + backend, see routine/README.md)
garrison/         the whole directory, folders intact
bg.jpg            only used by classic.html; already there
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


## Claude in Element bot (one-time)

`/element-bot/` is a Matrix bot, not a web page; nginx should deny it. As
root on the server, after a deploy has put `element-bot/` in place:

```
bash /var/www/html/element-bot/setup.sh
```

It asks for the bot's Matrix login, your Matrix ID and a Claude token or API
key, installs the `element-bot` service and copies the nginx snippet. Add
`include snippets/element-bot.conf;` to the benpewitt.com `server { }` block
if it says so. Details in `element-bot/README.md`. Logs: `journalctl -u element-bot`.

## Routine tracker backend (one-time)

`/routine/` needs its API running. As root, after a deploy (and after the
Element bot setup, so the two get linked):

```
bash /var/www/html/routine/server/setup.sh
```

It asks for the page password, puts the habit list in
`/etc/routine/routine.json` (not in git), installs the `routine` service,
copies the nginx snippet (add `include snippets/routine.conf;` if it says
so) and links the Element bot. Details: `routine/README.md`.
