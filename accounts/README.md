# Accounts

Sign in to benpewitt.com with a **rhysfuller.com** account (OpenID Connect),
and per-user backup storage for the **Ski Tracker** Android app.

- `server/app.py` - the service (stdlib Python, SQLite), on 127.0.0.1:8790.
- `/account/` (repo root `account/index.html`) - the account page.
- `server/setup.sh`, `accounts.service`, `nginx.conf` - server install.
- `server/test_accounts.py` - end-to-end tests with a fake provider.

## Endpoints

| | |
|---|---|
| `GET /auth/login?next=/path` | start browser sign-in |
| `GET /auth/callback` | provider redirects here |
| `GET /auth/me` | `{signed_in, user}` (cookie or bearer) |
| `POST /auth/logout` | cookie: needs `X-Requested-With: account`; bearer: revokes that token |
| `GET /auth/app/start?redirect_uri=dev.skitracker://auth&code_challenge=…&code_challenge_method=S256&state=…` | app sign-in |
| `POST /auth/app/token {code, code_verifier}` | app swaps its one-time code for an API token |
| `GET /ski/api/days` | list backed-up days (cookie or bearer) |
| `GET/PUT /ski/api/days/<startMs>/<file>` | one file of a day (download); PUT needs the app token |
| `GET /ski/api/export.zip` | all of the user's ski days as one zip |

Files allowed per day: `gps.csv baro.csv jumps.csv pistes.json raw.bin.gz`,
up to `max_ski_file_mb` (200) each. Stored in
`/var/lib/accounts/ski/<user id>/<day>/`.

## Security notes

- Code flow with PKCE (S256) + state + nonce. The client secret lives only in
  `/etc/accounts/config.json` (0600); the app never sees it.
- The ID token comes back over TLS straight from the token endpoint, so its
  signature isn't checked (OIDC Core 3.1.3.7); iss, aud, exp and nonce are.
- The app gets its own token through a second PKCE hop (app ↔ this server),
  stored hashed, revoked on sign-out.
- Browser sessions: HMAC-signed cookie, HttpOnly, Secure, SameSite=Lax, 60 days.
- Ski uploads need the app token (not the cookie), so no CSRF on writes.
