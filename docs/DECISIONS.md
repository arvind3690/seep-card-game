# Decisions

Rule interpretations and architecture choices. Newest at the bottom of each section.
Format: **ID — title** · date · context → decision → consequences.

## Rule interpretations

_None yet (engine work starts in Phase 1)._

## Architecture

**A-001 — `@seep/shared` ships TypeScript source** · 2026-12-07
Context: frontend (Next.js) and backend (Node) both import the shared engine/schemas.
Decision: `shared/package.json` `exports` point at `src/*.ts` (no separate build step). Next.js compiles it via
`transpilePackages`, the backend dev server runs it through `tsx`, the backend production build bundles it with
`tsup` (`noExternal: ['@seep/shared']`), and Vitest consumes it directly. All packages use
`moduleResolution: "Bundler"`.
Consequences: no stale `dist/` for shared, no watch process; `shared`'s `build` script is a typecheck only.

**A-002 — Tooling versions pinned below "latest" for compatibility** · 2026-12-07

- TypeScript `~6.0.3` (not 7.x): `typescript-eslint` and `eslint-config-next` support `typescript <6.1`.
- ESLint `^9.39` (not 10.x): `eslint-config-next`'s plugins (react, import, jsx-a11y) don't support ESLint 10 yet.
- Prisma `7.10.1` (not 8.0): npm's `latest` tag points at an 8.0 release candidate. We use the stable 7.x line with
  the `prisma-client` generator (output `backend/src/generated/prisma`, git-ignored, generated on `postinstall`)
  and the `@prisma/adapter-pg` driver adapter. Configuration lives in `backend/prisma.config.ts`.
  Revisit these pins when the ecosystem catches up.

**A-003 — ESLint config layout** · 2026-12-07
A shared flat config (`eslint.config.base.mjs`, typescript-eslint `strict` + prettier) at the root, extended by an
`eslint.config.mjs` in each package. The frontend adds `eslint-config-next/core-web-vitals`. The shared package
forbids `Math.random` and `Date.now` inside `src/engine` to keep the engine deterministic. Prettier runs once from
the root (`pnpm lint` = per-package ESLint + `prettier --check .`).

**A-004 — docker-compose services** · 2026-12-07
Postgres 17 and Redis 7 are default (unprofiled) services so a plain `docker compose up -d` starts them for
development. Production-only services (reverse proxy, app images) will go behind `profiles: [prod]` in Phase 7.

**A-005 — Framer Motion package** · 2026-12-07
The frontend uses the `framer-motion` package name, as named in CLAUDE.md. It's the same library as `motion`.

**A-006 — Tests per package** · 2026-12-07
Vitest unit tests in all three packages (`pnpm test`). The frontend also has Playwright E2E in `frontend/e2e`
(`pnpm test:e2e`). Playwright reuses a running `pnpm dev`, or starts one itself. E2E isn't part of `pnpm test`
because it needs browsers installed (`pnpm --filter @seep/frontend exec playwright install chromium`).

**A-007 — Admin route guard deferred** · 2026-12-07
`/admin` exists in Phase 0 as an unguarded placeholder with its own layout. The role-checking Next.js
middleware/proxy and backend ADMIN checks come in Phase 5, together with the first real admin data. Phase 0 has no
admin data or actions to protect.
