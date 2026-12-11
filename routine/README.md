# Routine

Daily routine tracker at `benpewitt.com/routine/`, with nudges and
check-offs through the Element bot.

- `/etc/routine/routine.json` (on the server, not in git) - the habits, their
  times and the words that check them off. `routine.example.json` shows the
  format; setup copies it there the first time. The service restarts itself
  when either file changes.
- `index.html`, `app.js`, `style.css` - the page (password login).
- `server/app.py` - stdlib Python API + nudge scheduler, SQLite at
  `/var/lib/routine/routine.db`. `python3 server/test_app.py` runs the tests.

## How habits work

- `daily`: once a day. An optional `deadline` marks later check-ins late.
- `weekly`: `target` times Mon-Sun. Its nudge only goes out when you have to
  go today to stay on pace (`slack` extra days allowed).
- `interval`: every `every_days` days since the last time.

Each nudge has a time (Central) and text; `{today}` lists what's left today.
A nudge is dropped if you check the habit off before it goes out, and none
are sent late after downtime (90 minute window).

## Chat check-offs

Short messages only, so normal chat still goes to Claude:
any habit's alias, a few at once (`up`, `gym`, `read and watered the plants`),
plus `skip <habit>`, `undo <habit>` and `today`.

## Element bot hook-up

`element-bot/` (same repo) does the Matrix side. `setup.sh` links the two
when the bot is already set up: the tracker POSTs nudges to the bot's local
API, and the bot sends each short message from you to
`127.0.0.1:8788/routine/api/bot/message` first. That answers
`{"handled": true, "reply": "..."}` or `{"handled": false}` (then Claude
answers). A bare `done`, `skip` or `undo` in reply to a nudge acts on that
nudge's habit. `/routine/api/bot/*` only answers on 127.0.0.1 with the
token, and nginx denies it.

## Server setup (one-time)

After a deploy puts `routine/` in place, as root:

```
bash /var/www/html/routine/server/setup.sh
```

It creates the `routine` user, config, habit list and page password, installs the
`routine` service and the nginx snippet, and links the Element bot. Logs: `journalctl -u routine`.
CLI on the server: `sudo -u routine python3 /var/www/html/routine/server/app.py status`
or `... say "gym"`.
