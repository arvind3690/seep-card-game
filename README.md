# Seep

A real-time multiplayer web app for the North Indian card game **Seep** (Sweep / Sip / Shiv).
Create a room, share the code, and play live with friends or bots.

> For entertainment only — no real money. Chips are virtual and can't be bought or cashed out.

## Repository layout

| Package    | Name             | What it is                                                                          |
| ---------- | ---------------- | ----------------------------------------------------------------------------------- |
| `frontend` | `@seep/frontend` | Next.js App Router: player app (`src/app/(player)`) + admin panel (`src/app/admin`) |
| `backend`  | `@seep/backend`  | Fastify REST + Socket.IO realtime + Prisma (PostgreSQL) + Redis                     |
| `shared`   | `@seep/shared`   | Pure rules engine, Zod schemas, shared types                                        |

Docs: [`docs/RULES.md`](docs/RULES.md) (game rules spec), [`docs/PHASES.md`](docs/PHASES.md) (build plan),
[`docs/DECISIONS.md`](docs/DECISIONS.md), [`docs/API.md`](docs/API.md).

## Prerequisites

- Node.js 24+
- pnpm (version pinned in `package.json` → `packageManager`; `corepack enable` picks it up)
- Docker (for Postgres and Redis)

## Setup

```bash
pnpm install                         # also generates the Prisma client
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
docker compose up -d                 # Postgres :5432, Redis :6379
pnpm db:migrate                      # apply Prisma migrations
pnpm db:seed                         # default app settings
pnpm dev                             # frontend :3000, backend :4000
```

Open <http://localhost:3000> (player app) and <http://localhost:3000/admin> (admin panel).
The backend health check is at <http://localhost:4000/health>.

## Scripts (run from the repo root)

| Script                                                                        | What it does                                                                                                                                                                                    |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                                                                    | Runs frontend and backend in watch mode                                                                                                                                                         |
| `pnpm build`                                                                  | Builds every package                                                                                                                                                                            |
| `pnpm test`                                                                   | Vitest in every package                                                                                                                                                                         |
| `pnpm --filter @seep/shared play`                                             | Engine sanity CLI: plays random full matches in all modes and prints the move log (`--mode`, `--seed`, `--matches`, `--quiet`)                                                                  |
| `pnpm --filter @seep/shared test:coverage`                                    | Engine tests with coverage (≥ 95% lines on `shared/src/engine`)                                                                                                                                 |
| `pnpm test:e2e`                                                               | Playwright E2E: starts its own backend (:4100) and frontend (:3100) next to `pnpm dev`; needs `docker compose up -d` and, once, `pnpm --filter @seep/frontend exec playwright install chromium` |
| `pnpm --filter @seep/backend bench:bots -- --a hard --b medium --matches 500` | Bot strength benchmark (engine only, all CPU cores); also `--mode`, `--iterations`, `--budget`                                                                                                  |
| `pnpm lint`                                                                   | ESLint in every package + Prettier check                                                                                                                                                        |
| `pnpm format`                                                                 | Prettier write                                                                                                                                                                                  |
| `pnpm typecheck`                                                              | `tsc --noEmit` in every package                                                                                                                                                                 |
| `pnpm db:up` / `db:down`                                                      | Start/stop the Docker services                                                                                                                                                                  |
| `pnpm db:migrate`                                                             | `prisma migrate dev`                                                                                                                                                                            |
| `pnpm db:seed`                                                                | Seeds the database                                                                                                                                                                              |
