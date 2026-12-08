# Seep

A real-time multiplayer web app for the North Indian card game **Seep** (Sweep / Sip / Shiv).
Create a room, share the code, and play live with friends or bots, in the browser, on desktop or phone.

> For entertainment only — no real money. Chips are virtual and can't be bought or cashed out.

![Game table](docs/screenshots/game-table.png)

| Lobby                                    | Room lobby                                     | Deal summary                                       |
| ---------------------------------------- | ---------------------------------------------- | -------------------------------------------------- |
| ![Lobby](docs/screenshots/lobby.png)     | ![Room lobby](docs/screenshots/room-lobby.png) | ![Deal summary](docs/screenshots/deal-summary.png) |
| **Landing**                              | **Interactive tutorial**                       | **Admin dashboard**                                |
| ![Landing](docs/screenshots/landing.png) | ![Tutorial](docs/screenshots/tutorial.png)     | ![Admin](docs/screenshots/admin-dashboard.png)     |

![Phone in landscape](docs/screenshots/mobile-landscape.png)

## Features

**Play**

- Rooms with a 6-character code and a share link, public lobby list, private rooms, spectators.
- **4 players** (two fixed teams, partners opposite), **3 players** (solo) and **2 players** (solo with reserve
  hands for a second half).
- **100-point** classic scoring (baazi lead, 9-point minimum rule) and the **30-point Punjab** variant (2 or 4
  players), plus house rules: targets, seep value, minimum rule, second-half rebid.
- Bots at **easy / medium / hard** fill empty seats. Hard uses Monte-Carlo determinization and beat medium in 93% of
  500 benchmark matches. Bots only ever see what a human in that seat could see.
- Turn timer with a safe auto-move, bot takeover after two timeouts, reconnection within 90 s, rematches.

**Table**

- A premium casino look: felt table, original SVG cards (52 faces, 3 backs, four-colour option) and gold accents.
- Legal targets glow when you pick a card. Illegal tries get a shake and a plain-language reason.
- Animated deals, captures sweeping to the capturer, house piles with PAKKA seals, a SEEP celebration.
- Synthesized sounds (no audio files) and haptics; keyboard play, reduced motion, WCAG A/AA audited screens.
- Installable PWA with an offline screen; landscape-first on phones.

**Around the game**

- Guest play or email accounts (a guest can upgrade and keep their progress), profiles, match history with a
  step-through replay viewer, a leaderboard, daily virtual chips, chat and emotes with a profanity filter, player
  reports.
- **Admin panel** (`/admin`): live dashboard, rooms (watch / force-close), users (chips, bans, roles), matches
  (replay, JSON export), reports, game settings, maintenance mode, lobby announcements and a full audit log.

## How it's built

| Package    | Name             | What it is                                                                                          |
| ---------- | ---------------- | --------------------------------------------------------------------------------------------------- |
| `shared`   | `@seep/shared`   | Pure, deterministic rules engine (seeded RNG, replayable), Zod schemas, socket contracts, types     |
| `backend`  | `@seep/backend`  | Fastify REST + Socket.IO (Redis adapter), Prisma/PostgreSQL, Redis room store, bots                 |
| `frontend` | `@seep/frontend` | Next.js App Router, Tailwind, Framer Motion, Zustand: player app + admin panel (TanStack, Recharts) |

The server is authoritative: clients send intents, the engine validates them, and every socket gets its own redacted
view (tests check every emitted payload for hidden-card leaks). Matches replay exactly from `seed + moves`.

Docs:

- [`docs/RULES.md`](docs/RULES.md): the rules spec
- [`docs/API.md`](docs/API.md): REST and socket contracts
- [`docs/DECISIONS.md`](docs/DECISIONS.md): rule interpretations and architecture choices
- [`docs/DEPLOY.md`](docs/DEPLOY.md): production
- [`docs/PROGRESS.md`](docs/PROGRESS.md): what was built and verified in each phase

## Run it locally

Prerequisites: Node.js 24+, pnpm (pinned in `package.json`; `corepack enable` picks it up), Docker.

```bash
pnpm install                         # also generates the Prisma client
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
docker compose up -d                 # Postgres :5432 and Redis :6379 (localhost only)
pnpm db:migrate                      # apply Prisma migrations
pnpm db:seed                         # settings, admin (ADMIN_EMAIL / ADMIN_PASSWORD) and demo users
pnpm dev                             # web app :3000, API :4000
```

Open <http://localhost:3000>. Sign in as the seeded admin (`admin@example.com` / `change-me-please` from
`backend/.env.example`) and visit <http://localhost:3000/admin>.

## Tests and checks

| Script                                                                                    | What it does                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint` / `pnpm typecheck`                                                            | ESLint + Prettier / `tsc --noEmit` in every package                                                                                                                                         |
| `pnpm test`                                                                               | Vitest: engine (incl. property tests), bots, API, sockets, multi-replica, frontend units (needs Docker services)                                                                            |
| `pnpm --filter @seep/shared test:coverage`                                                | Engine coverage (≥ 95% lines enforced)                                                                                                                                                      |
| `pnpm test:e2e`                                                                           | Playwright: multi-browser games, admin, a11y (axe), tutorial. Starts its own servers on :4100/:3100. Install Chromium once: `pnpm --filter @seep/frontend exec playwright install chromium` |
| `pnpm --filter @seep/backend bench:bots -- --a hard --b medium --matches 500`             | Bot strength benchmark on all CPU cores (`--mode`, `--variant THIRTY`, `--iterations`, `--budget`)                                                                                          |
| `pnpm --filter @seep/shared play`                                                         | Engine sanity CLI: random full matches with the move log                                                                                                                                    |
| `SCREENSHOTS=1 pnpm --filter @seep/frontend exec playwright test e2e/screenshots.spec.ts` | Regenerates the README screenshots                                                                                                                                                          |
| `pnpm build`                                                                              | Production builds (backend bundle, Next.js)                                                                                                                                                 |

CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests, coverage, build, the E2E suite and the Docker image
builds on every push and pull request.

## Deploy

```bash
cp .env.prod.example .env                     # domain, secrets, admin account
docker compose --profile prod up -d --build   # Caddy (HTTPS) + web app + 2 API replicas + migrate
docker compose --profile prod run --rm backend-1 node dist/seed.js
```

See [`docs/DEPLOY.md`](docs/DEPLOY.md) for the full guide: VPS setup, updates, backups and scaling.

## Assets and licence notes

All card art, icons and sounds are original (SVG drawn in code, icons rendered at build time, sounds synthesized
with Web Audio). Fonts are Cinzel and Inter from Google Fonts. No casino or app branding is used.
