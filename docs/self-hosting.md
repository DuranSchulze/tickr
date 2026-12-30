# Self-hosting Trackly with Docker

This runs Trackly on any Linux server with Docker. `docker compose` starts four services:

| Service   | What it does                                                                            |
| --------- | --------------------------------------------------------------------------------------- |
| `db`      | Postgres 17 with its data in the `pgdata` volume. Optional (profile `localdb`).         |
| `migrate` | Runs `drizzle-kit migrate` (the SQL files in `drizzle/`) and exits.                     |
| `app`     | The Node server (`node .output/server/index.mjs`) on port 3000, health-checked.         |
| `cron`    | Calls `/api/cron/*` on the `vercel.json` schedule, so reminders and reports keep going. |

`app` starts only after `migrate` succeeds, and `cron` starts only once `app` is healthy.

## 1. Prepare the server

Any Linux server with 2 GB+ RAM works. The image build needs about 4 GB, so on a smaller server add swap, or build the image elsewhere and push it to a registry.

```sh
# Docker Engine + Compose plugin (Ubuntu/Debian)
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # log out and back in

git clone <your repo url> trackly && cd trackly
```

Point a DNS record (e.g. `app.example.com`) at the server and open ports 80 and 443. Keep 3000 closed: the app only listens on `127.0.0.1`.

## 2. Configure

```sh
cp .env.example .env
chmod 600 .env
```

At minimum, set these in `.env`:

| Variable                                      | Value                                                               |
| --------------------------------------------- | ------------------------------------------------------------------- |
| `POSTGRES_PASSWORD`                           | a long random password (`openssl rand -hex 24`)                     |
| `DATABASE_URL`, `DIRECT_URL`                  | `postgres://trackly:<POSTGRES_PASSWORD>@db:5432/trackly` (both)     |
| `BETTER_AUTH_SECRET`                          | `openssl rand -hex 32`                                              |
| `BETTER_AUTH_URL`, `APP_URL`                  | your public URL, e.g. `https://app.example.com` (no trailing slash) |
| `CRON_SECRET`                                 | `openssl rand -hex 32`                                              |
| `AUTH_ABUSE_HMAC_SECRET`                      | `openssl rand -hex 32`                                              |
| `EXTERNAL_API_JWT_SECRET`                     | `openssl rand -hex 32` (needed for `/api/v1` tokens)                |
| `AUTH_TRUSTED_IP_HEADER`                      | `X-Forwarded-For` (with the proxy configs below)                    |
| `RESEND_API_KEY` + `RESEND_FROM`, or `SMTP_*` | email delivery; without one, no email is sent                       |

Everything else is optional and documented inline in `.env.example`, including the `DAILY_REPORT_*` / `WEEKLY_REPORT_*` flags, ImageKit, Xendit, Sentry and MCP.

**External database instead of the bundled one** (Neon, RDS, …): put its URLs in `DATABASE_URL` and `DIRECT_URL`, and clear the profile with `COMPOSE_PROFILES=`. The app picks its driver from the URL: Neon's HTTP driver for `*.neon.tech` hosts and a `pg` pool for everything else. To force one, set `DATABASE_DRIVER=neon|pg`.

## 3. Start

```sh
docker compose up -d --build
docker compose ps                 # app should become "healthy"
docker compose logs -f app cron
curl -fsS http://127.0.0.1:3000/api/health
```

Migrations run automatically on every `up` (the `migrate` service; already-applied files are skipped). To run them on their own:

```sh
docker compose run --rm migrate
```

Check that cron is wired up. Expect 401 without the secret and 200 with it:

```sh
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/api/cron/daily-reports
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $(grep ^CRON_SECRET= .env | cut -d= -f2-)" \
  http://127.0.0.1:3000/api/cron/daily-reports
```

`docker compose logs cron` prints one line per call (`... /api/cron/daily-reports ok {...}`). Schedules run in UTC, like Vercel: timer reminders hourly, weekly and daily reports every 5 minutes. If you change `vercel.json` crons, update `docker/cron/entrypoint.sh` to match.

## 4. HTTPS in front (required)

In production, session cookies are `Secure; SameSite=None`, so **logins only work over HTTPS**. The app also takes the client IP from `X-Forwarded-For` (sessions, new-device alerts, brute-force limits), so the proxy must **overwrite** that header and never pass a value from the client through.

Vercel applied the `headers` in `vercel.json`. Self-hosted, the proxy has to send them, so they are included below.

### Caddy (simplest: automatic certificates)

`/etc/caddy/Caddyfile`:

```caddy
app.example.com {
	encode zstd gzip

	header {
		Strict-Transport-Security "max-age=31536000"
		Content-Security-Policy "frame-ancestors 'self' chrome-extension://*"
		X-Content-Type-Options nosniff
		Referrer-Policy strict-origin-when-cross-origin
	}
	header /api/auth/* Cache-Control "no-store, max-age=0"
	header /sw.js Cache-Control "no-cache"

	# Caddy replaces X-Forwarded-For with the real client IP by default.
	reverse_proxy 127.0.0.1:3000
}
```

### Nginx (with certbot)

```nginx
server {
    listen 443 ssl http2;
    server_name app.example.com;
    # ssl_certificate / ssl_certificate_key: managed by certbot

    client_max_body_size 20m;

    add_header Strict-Transport-Security "max-age=31536000" always;
    add_header Content-Security-Policy "frame-ancestors 'self' chrome-extension://*" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        # Overwrite, don't append: a client-supplied value must never reach the app.
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 120s;
    }
}
```

Running the proxy in Docker too? Put it on the compose network and use `app:3000` as the upstream.

## 5. Update

```sh
git pull
docker compose up -d --build      # rebuilds, migrates, then restarts app and cron
docker image prune -f
```

Before running a migration on a database that holds real data, take a backup.

## Backups (bundled Postgres)

```sh
docker compose exec -T db pg_dump -U trackly -Fc trackly > trackly-$(date +%F).dump
# restore into an empty database:
docker compose exec -T db pg_restore -U trackly -d trackly --clean --if-exists < trackly-YYYY-MM-DD.dump
```

## Notes and differences from Vercel

- **Build-time values.** `VITE_SENTRY_DSN` is baked into the browser bundle, so change it in `.env` and rebuild. To upload Sentry source maps, pass the token as a build secret, never a build arg: `SENTRY_AUTH_TOKEN=… docker build --secret id=sentry_auth_token,env=SENTRY_AUTH_TOKEN .`
- **No function timeouts.** Vercel capped functions at 30 s (60 s for weekly reports). The Node server has no cap; the cron caller gives up after 120 s.
- **`VERCEL_*` variables** are only fallbacks for trusted origins and the password-reset link. `BETTER_AUTH_URL` replaces both, so set it. Add any other domain to `ADDITIONAL_TRUSTED_ORIGINS`.
- **Brute-force limits by IP** need `AUTH_TRUSTED_IP_HEADER` off Vercel. Without it, only the per-email limits apply.
- **Building the image by hand:** `docker build -t trackly .` builds the app (target `runtime`), and `docker build -t trackly-migrate --target migrate .` builds the migration runner. Both read env at runtime (`docker run --env-file .env -p 127.0.0.1:3000:3000 trackly`).
