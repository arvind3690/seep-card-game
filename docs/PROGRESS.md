# Build progress

## PHASE 0 — Scaffold the monorepo

**Built**

- pnpm workspace (`frontend`, `backend`, `shared`), no other monorepo tooling. Root `tsconfig.base.json` (strict,
  `noUncheckedIndexedAccess`), shared ESLint flat config (`eslint.config.base.mjs`, typescript-eslint strict, `no-explicit-any`),
  Prettier config, `.gitignore` (node_modules, .next, dist, coverage, .env*, keeps `.env.example`, generated Prisma client).
- `shared/` (`@seep/shared`): `src/engine` (card model placeholder; `Math.random`/`Date.now` lint-banned),
  `src/schemas` (Zod: table mode, room code, health), `src/types` (constants, placeholder socket event contracts). Ships TS source.
- `backend/` (`@seep/backend`): Fastify 5 + `@fastify/cors`, `/health`, Socket.IO gateway attached to the Fastify server
  (hello + ping/ack), Zod-validated env, Prisma 7 (`prisma.config.ts`, pg driver adapter, `AppSetting` model,
  `init` migration, seed script), `src/modules/*`, `src/realtime`, `src/bots` placeholders, tsup build bundling shared.
- `frontend/` (`@seep/frontend`): Next.js 16 App Router, Tailwind 4, shadcn/ui setup (`components.json`, `cn`, Button),
  Framer Motion, Zustand, socket.io-client; `src/app/(player)` landing page (felt/gold theme, Cinzel + Inter, footer
  "For entertainment only — no real money") and `src/app/admin` with its own layout; Vitest unit test + Playwright smoke E2E.
- `docker-compose.yml` (Postgres 17 + Redis 7 with healthchecks), `.env.example` for backend and frontend.
- Root scripts: `dev`, `build`, `test`, `test:e2e`, `lint`, `format`, `typecheck`, `db:up`, `db:down`, `db:migrate`, `db:seed`.
- `docs/DECISIONS.md` (A-001…A-007), `docs/API.md`, `README.md`.

**Verified (2026-12-07)**

- `pnpm install`: clean, no peer-dependency issues.
- `pnpm lint` (ESLint in all packages + Prettier check), `pnpm typecheck`, and `pnpm test` (shared 4, backend 2, frontend 2) all pass.
- `pnpm build`: backend tsup bundle and Next.js production build (`/`, `/admin`) succeed.
- `docker compose up -d`: Postgres and Redis become healthy. `pnpm db:migrate --name init` and `pnpm db:seed` work.
- `pnpm dev`: frontend on :3000 (`/` and `/admin` return 200), backend on :4000 (`/health` ok, Socket.IO handshake ok).
- `pnpm test:e2e` (Playwright, Chromium) passes 2/2 against the running dev servers.

**Known gaps / notes**

- Version pins below npm "latest" for compatibility: TypeScript 6.0, ESLint 9, Prisma 7.10 (see DECISIONS A-002).
- `/admin` is not role-guarded yet. That's intentional and comes in Phase 5 (DECISIONS A-007).
- E2E needs `playwright install chromium` once per machine. It isn't part of `pnpm test`.
- Redis isn't wired into the backend yet (Phase 2: adapter, rate limiting, presence).

PHASE 0: DONE
