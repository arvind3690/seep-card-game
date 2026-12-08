# Deploying Seep

Seep runs as one Docker Compose stack:

| Service                  | What it is                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------- |
| `caddy`                  | Reverse proxy with automatic HTTPS (Let's Encrypt). The only service exposed publicly. |
| `frontend`               | Next.js web app (standalone server), player app + `/admin`.                            |
| `backend-1`, `backend-2` | Two Fastify + Socket.IO replicas sharing state through Redis.                          |
| `migrate`                | One-shot `prisma migrate deploy`; runs on every `up` before the backends start.        |
| `postgres`               | PostgreSQL 17 (users, matches, move logs, chip ledger, audit log, settings).           |
| `redis`                  | Redis 7 (live rooms, locks, Socket.IO adapter, rate limits, idempotency keys).         |

Everything is served from **one origin**, so cookies are first-party and the `/admin` gate can read them:

- `https://your-domain/` → web app
- `https://your-domain/api/*` → backend replicas (Caddy strips `/api`; refresh cookies use `COOKIE_PATH_PREFIX=/api`)
- `https://your-domain/socket.io/*` → backend replicas (WebSocket; a sticky `seep_lb` cookie keeps any long-polling
  fallback on one replica)

> Virtual chips only. There is no payment integration of any kind.

## 1. Server

A small VPS is enough to start: 2 vCPU, 4 GB RAM, 40 GB disk, Ubuntu 24.04 LTS.

```bash
# Docker Engine + Compose plugin
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # log out and back in

# Firewall: SSH + HTTP(S) only. Postgres/Redis are bound to 127.0.0.1 in docker-compose.yml.
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
```

Point a DNS `A` (and `AAAA`) record for your domain at the server **before** the first start, so Caddy can get a
certificate.

## 2. Configure

```bash
git clone <your-repo-url> seep && cd seep
git checkout v1.0.0
cp .env.prod.example .env
```

Edit `.env`:

| Variable                                  | Value                                                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `SITE_ADDRESS`                            | your domain, e.g. `seep.example.com`                                                                                     |
| `PUBLIC_URL`                              | `https://seep.example.com` (CORS origin, share links)                                                                    |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | two **different** random strings, 32+ characters (`openssl rand -base64 48`). The backend refuses to start without them. |
| `POSTGRES_PASSWORD`                       | a strong password                                                                                                        |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`           | the first admin account                                                                                                  |
| `SEEP_VERSION`                            | image tag / release name, e.g. `1.0.0`                                                                                   |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`    | optional error tracking (Sentry or GlitchTip)                                                                            |

`.env` is git-ignored. Keep a copy in your password manager.

## 3. Start

```bash
docker compose --profile prod up -d --build
docker compose --profile prod ps          # backend-1/2, frontend healthy; migrate "exited (0)"
docker compose --profile prod logs -f caddy backend-1
```

Create (or update) the admin account and default settings once:

```bash
docker compose --profile prod run --rm backend-1 node dist/seed.js
```

Open `https://your-domain`, sign in as the admin and visit `/admin`.

**Behind a TLS-inspecting proxy or antivirus** (builds fail with `UNABLE_TO_VERIFY_LEAF_SIGNATURE`): set
`EXTRA_CA_FILE=/path/to/root-ca.pem` when building. The CA is only used in the build stages and is not part of the
runtime images.

## 4. Updating

```bash
git fetch --tags && git checkout vX.Y.Z
# set SEEP_VERSION=X.Y.Z in .env
docker compose --profile prod up -d --build
```

`migrate` applies new migrations before the backends start (Prisma takes an advisory lock). Players in a running
game reconnect automatically: the room lives in Redis, and seats are kept for the reconnect grace (90 s by default).
To avoid any interruption, restart one replica at a time:

```bash
docker compose --profile prod up -d --no-deps --build backend-1
docker compose --profile prod up -d --no-deps --build backend-2
```

## 5. Backups

Postgres holds everything durable. Redis only holds live rooms, so losing it ends in-progress games but loses no
accounts or history.

Nightly logical backup with 14 days of retention (cron on the host):

```bash
# /etc/cron.d/seep-backup
15 3 * * * root cd /opt/seep && docker compose exec -T postgres \
  pg_dump -U seep -d seep --format=custom > /var/backups/seep-$(date +\%F).dump \
  && find /var/backups -name 'seep-*.dump' -mtime +14 -delete
```

Copy the dumps off the server (e.g. `rclone` to object storage). Restore into an empty database:

```bash
docker compose --profile prod stop backend-1 backend-2
docker compose exec -T postgres pg_restore -U seep -d seep --clean --if-exists < seep-2026-12-08.dump
docker compose --profile prod start backend-1 backend-2
```

Test a restore every so often. Back up the `caddy-data` volume too if you want to keep certificates (Caddy can
always get new ones).

## 6. Operations

- **Health:** `GET /api/health` (liveness), `GET /api/health/ready` (Postgres + Redis reachable). Containers have
  health checks, and Caddy stops routing to a replica whose readiness fails.
- **Logs:** structured JSON (pino) on stdout: `docker compose --profile prod logs -f backend-1`.
- **Maintenance:** `/admin/settings` → Maintenance mode blocks new rooms and shows a lobby banner; running games
  continue.
- **Errors:** set `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` (Sentry or a GlitchTip instance).
- **Rate limits:** see `RATE_LIMIT_*` in `backend/.env.example`. Defaults: 300 REST requests/min/IP, 20 auth/min,
  10 rooms/min per user, 8 chat messages per 10 s.

## 7. Scaling notes

- **More backend replicas:** add `backend-3` (same anchor) and list it in `deploy/Caddyfile`. Rooms, locks, timers
  and socket broadcasts are already shared through Redis, so any replica can serve any player. The integration test
  `backend/tests/multi-instance.test.ts` plays a full match with players on two different instances.
- **Timers:** every replica runs a sweeper that re-arms room deadlines from Redis, so a replica that dies mid-turn
  is covered by the others within `SWEEP_INTERVAL_MS`.
- **Hard bots** use up to `BOT_HARD_BUDGET_MS` (default 900 ms) of CPU per move, yielding every ~10 ms. With many
  concurrent hard-bot tables, add replicas or lower the budget.
- **Postgres:** the move log grows by about 1 row per card played; partition `MoveLog` by month or archive old
  matches when it gets large. Managed Postgres works as-is (set `DATABASE_URL`).
- **Redis:** a single instance is fine for thousands of rooms; managed Redis works as-is (set `REDIS_URL`). Use a
  dedicated instance or `REDIS_PREFIX` per environment.
- **Multiple hosts:** run the same images behind any load balancer that supports WebSockets. Keep sticky sessions
  on `/socket.io/*` (or rely on the client's WebSocket-first transport), and make sure every host can reach the same
  Postgres and Redis.
