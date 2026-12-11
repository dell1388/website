# Claude in Element

A Matrix bot that runs on the benpewitt.com server and shows up in Element as
a contact called Claude. It answers one person (the owner) and nobody else.

```
bot.py               the bot (stdlib Matrix client + two Claude backends)
setup.sh             one-time server setup, run as root
element-bot.service  systemd unit
nginx.conf           keeps /element-bot/ out of the public site
config.example.json  what setup.sh writes to /etc/element-bot/config.json
test_bot.py          end-to-end test against a fake homeserver
```

## What you need first

1. **A Matrix account for the bot** on your friend's server, e.g.
   `@claude:theirserver`. Register it in Element if the server allows sign-ups,
   or ask your friend to create it. setup.sh logs in with its password once and
   keeps only the access token.
2. **Your own Matrix ID**, e.g. `@ben:theirserver`.
3. **One way to reach Claude:**
   - **claude-code** (default): your Claude plan, no API bill. On your own
     computer run `claude setup-token`; it signs in through Anthropic and prints
     a long-lived token for setup.sh. Messages count against your plan's limits.
     Anthropic's terms allow this for your own use; they don't allow putting
     other people's requests through your plan, which is why the bot answers only
     you. Don't add anyone else to it on this backend.
   - **api**: an API key from platform.claude.com, billed per token. Default
     model is `claude-opus-5-5` at low effort; put `claude-haiku-5-5` or
     `claude-sonnet-5-5` in `api.model` if you want it cheaper.

## Install (on the server, as root)

After a deploy has put `element-bot/` in `/var/www/html`:

```
bash /var/www/html/element-bot/setup.sh
```

It asks for the details above, installs the `element-bot` service and copies the
nginx snippet. Then add `include snippets/element-bot.conf;` to the
benpewitt.com `server { }` block if it says so. Logs: `journalctl -u element-bot -f`.

Within a few seconds you get an invite in Element to a room called **Claude**.
Accept it and talk.

## Using it

- Just type. Each room is one ongoing conversation.
- `!new` starts a fresh conversation, `!help` lists commands.
- The room is **unencrypted**: the bot has no end-to-end encryption, so it can't
  read encrypted rooms (it tells you if you try). That also means whoever runs
  the homeserver could read what's in this room.
- Invites from anyone but you are declined; messages from anyone else are ignored.

## For other services on the server (e.g. the routine tracker)

- **Send a message to you:** `POST http://127.0.0.1:8790/send` with header
  `Authorization: Bearer <local_api.token from config.json>` and body
  `{"text": "Time to clean the cat box", "source": "routine"}`. Returns
  `{"event_id": "..."}`. Only reachable from the server itself.
- **Get your replies:** add a hook to `config.json`:

  ```json
  "hooks": [{"name": "routine", "match": ".", "url": "http://127.0.0.1:8788/routine/api/bot/message", "token": "..."}]
  ```

  Your messages that match `match`, or that reply to a message the service sent
  with `"source": "routine"`, are POSTed to `url` as
  `{"text", "room", "event_id", "in_reply_to", "sender"}` instead of going to
  Claude, with `Authorization: Bearer <hook token>` if the hook has a `token`.
  Answer `{"reply": "..."}` to send something back, `{}` to stay quiet, or
  `{"pass": true}` / `{"handled": false}` to hand it to Claude after all. If the
  service is down, Claude answers. Use `"match": "."` to see every message.

## Config reference (`/etc/element-bot/config.json`)

| key | meaning |
|---|---|
| `homeserver`, `user_id`, `access_token` | the bot's Matrix login |
| `owner`, `owner_name` | who it answers, and the name Claude uses |
| `backend` | `claude-code` or `api` |
| `system_prompt` | extra instructions appended to the built-in one |
| `claude_code.model` | e.g. `sonnet`, `opus`; empty = Claude Code's default |
| `claude_code.tools` | built-in tools Claude may use; `""` for none |
| `api.model`, `api.effort`, `api.web_search` | API backend settings |
| `local_api.port`, `local_api.token` | the local send API |
| `hooks` | see above |

Secrets for Claude live in `/etc/element-bot/env` (`CLAUDE_CODE_OAUTH_TOKEN` or
`ANTHROPIC_API_KEY`). After editing either file: `systemctl restart element-bot`.

## Test

```
python3 element-bot/test_bot.py
```
