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

## PHASE 1 — Game engine

**Built**

- `shared/src/engine`: a pure, deterministic Seep engine (no I/O, no clock, no `Math.random`, lint-enforced).
  - Model: `Card`/`Suit`/`Rank`/`value()`, `House { id, cardIds, value, owners, cemented }`, `RuleConfig` with every
    RULES.md `[config]` item and its default (`defaultRuleConfig(mode)`), `MatchConfig`, `MatchState` with phases
    `NOT_STARTED | BIDDING | OPENING | PLAYING | HALF_BREAK | DEAL_SCORED | MATCH_OVER`.
  - Seeded RNG (xmur3 + mulberry32). The RNG state is stored in `MatchState`, so play is fully reproducible.
  - API (§12): `createMatch`, `startDeal`, `getLegalMoves`, `validateMove`, `applyMove`, `redactFor`, `scoreDeal`,
    `replay`, plus `startSecondHalf`, `advance`, `settleDeal`, `redactEventsFor`, `…WithEvents` variants.
  - FOUR, THREE and TWO modes (reserve hands, half break, optional second-half rebid). HUNDRED scoring with baazi lead,
    9-point rule, dealer rotation and THREE target score. THIRTY: config fields and card points only; `createMatch`
    rejects it with `VARIANT_NOT_SUPPORTED` until Phase 6.
  - `getLegalMoves` enumerates every maximal capture, build (with absorption choices), break, cement and throw, and
    confirms each through the same resolver `validateMove` uses.
  - Rich `GameEvent`s (DEALT, REDEAL, BID_MADE, FLOOR_REVEALED, CARD_THROWN, HOUSE_BUILT/BROKEN/CEMENTED,
    HOUSES_MERGED, CAPTURED, SEEP, HALF_ENDED, RESERVE_PICKED, LEFTOVER_COLLECTED, DEAL_ENDED, BAAZI_WON,
    MATCH_ENDED, TURN). `RuleErrorCode`s come with friendly default messages.
- `shared/src/schemas`: Zod `moveSchema`, `captureTargetSchema`, `cardIdSchema`, `ruleConfigSchema`,
  `ruleOverridesSchema`.
- CLI: `pnpm --filter @seep/shared play [--mode M] [--seed S] [--matches N] [--quiet]`.
- Rule interpretations R-001…R-016 and architecture notes A-008…A-010 are in `docs/DECISIONS.md`.

**Verified (2026-12-07)**

- `pnpm install`, `pnpm lint` (ESLint + Prettier), `pnpm typecheck`, `pnpm test` and `pnpm build` all pass.
- Shared: 105 tests. Scenarios cover every RULES.md §13 item (1–18) plus edge and error cases. fast-check
  properties: about 1,800 random deals across all 3 modes and both absorb settings, checking 52-card conservation, no
  duplicates, the ownership invariant, house rules after every move, card points = 100 per deal, no house at deal end,
  every listed move validating, and `replay(seed, moves)` reproducing identical state for full matches.
- Coverage of `shared/src/engine`: 99.56% lines, 98.9% statements, 93.5% branches (threshold 95% lines enforced in
  `vitest.config.ts`).
- The CLI played 60 full random matches (20 per mode) with no errors and card conservation checked after every move.

**Known gaps / notes**

- THIRTY variant scoring and its redeal rule were deferred to Phase 6 (done, see R-017).
- `getLegalMoves` omits BUILD-onto-an-existing-value moves (the equivalent CEMENT is listed instead). See R-003.
- Performance: about 13–48 ms per random deal including legal-move enumeration. Pathological floors with many small
  loose cards and PLAYER_CHOICE absorption can produce large build lists. Fine for now; revisit for the hard bot.
- `docs/API.md` (REST and socket contracts) is unchanged. Phase 1 adds no endpoints.

PHASE 1: DONE

## PHASE 2 — Backend

**Built**

- Prisma schema + migration `phase2_backend`: User, Session (refresh tokens with rotation families), Room, Match,
  MatchPlayer, Deal, MoveLog (move + events + source PLAYER/TIMEOUT/BOT), ChipTransaction, Report, AdminAuditLog,
  AppSetting, Announcement.
- REST (Fastify, Zod-validated): auth (guest, register/upgrade guest, login, refresh with rotation and reuse
  detection, logout), `/me`, daily virtual chips, rooms (create, public list, get), user stats, leaderboard,
  `/matches/:id` (replay data once the match is over), `/health`. Redis-backed rate limits.
- Realtime (`backend/src/realtime`): Socket.IO + Redis adapter, JWT cookie auth on the handshake, every intent
  Zod-validated, rate-limited and idempotent by `actionId`. `RoomManager` (Redis room store + per-room lock + outbox)
  covers join/rejoin, seats, swaps, ready, bots, kick, config, start, bid/move, resume, rematch, chat/emotes,
  spectators, reconnect grace, idle cleanup. `game-runner` drives the engine, persists every move, and emits
  per-viewer redacted views/events, turn timers and `match:ended`.
- Turn timer with `safeMove` auto-play, bot takeover after 2 timeouts, reconnect grace (90 s), idle room cleanup (5 min).
- Bots: a Phase 2 baseline policy for all levels (random legal move, prefers captures). Real easy/medium/hard come
  in Phase 4.
- Seed: settings, admin from `ADMIN_EMAIL`/`ADMIN_PASSWORD`, 4 demo users (password `demo-password`).
- Decisions A-011…A-016. `docs/API.md` documents every endpoint and event.

**Verified (2026-12-07)**

- `pnpm lint`, `pnpm typecheck`, `pnpm test` (shared 105, frontend 2, backend 29) and `pnpm build` pass.
- Backend integration tests against Postgres + Redis: full matches over sockets in FOUR (4 humans), THREE (1 human
  + 2 bots) and TWO (2 humans, with reserve hands). The persisted log replays to the same result. A leak checker
  inspects every emitted payload. Also covered: lobby rules, swaps, kick, spectators, idempotency, validation, chat,
  turn timeout → bot takeover → resume, refresh/reconnect within grace, takeover after grace, lobby seat release,
  idle cleanup. The backend suite was run 6+ times in a row without flakes.
- The built server (`node dist/server.js`) served `/health`, guest sign-in and room creation against the dev DB.

**Known gaps / notes**

- Reports and announcements tables exist; their endpoints come with the admin panel (Phase 5).
- An access token is checked only at the socket handshake. A long-lived socket keeps working after the 15-minute
  access token expires. Bans take effect on the next connection.
- Chat history is not stored; messages are broadcast live only.

PHASE 2: DONE

## PHASE 3 — Player web app

**Built**

- Foundations: API client with automatic session refresh, session/game/settings stores, move helpers (descriptions,
  targets, friendly errors), synthesized Web Audio sounds, haptics on your turn and on a seep.
- Original SVG cards: 52 faces (pips, framed face-card emblems), 3 backs, four-colour deck option.
- Pages: landing (card fan hero), auth (guest / sign in / register, guest upgrade), lobby (mode cards, rule options,
  private/public, join by code, live public rooms list, daily virtual chips), room lobby (code, copy link, share sheet,
  seat map with team colours, take/swap seats, host: bots/kick/rules/start, ready), game table, profile (stats, edit
  name/avatar, match history), replay viewer, leaderboard, how-to-play with a 5-lesson interactive tutorial.
- Game table: oval felt with rail and spotlight; seats with avatar, name, card counts (+ reserve), team ring, turn-timer
  ring, dealer button, bid marker, away/bot badges, emote bubbles; fanned and sortable hand; floor with house piles
  (value badge, PAKKA seal, owner avatars); action bar with every legal option and target glow; bid chips; score panel
  (lead bar or totals, captured counts, seeps); deal summary with scoring cards; match end with rematch; SEEP
  celebration; chat and emotes; settings; leave confirmation; reconnecting overlay; take-back-my-seat banner;
  keyboard play; reduced motion; landscape-first layout with a portrait hint.

**Verified (2026-12-07)**

- `pnpm lint`, `pnpm typecheck`, `pnpm test` (shared 105, frontend 17, backend 29) and `pnpm build` pass.
- Playwright (`pnpm test:e2e`, 8 tests):
  - 4 browsers create and join a FOUR room and play a deal to the end through the UI.
  - 2 humans play TWO with reserve hands.
  - 1 human + 2 bots play THREE.
  - The out-of-turn error shows its friendly message.
  - Plus landing, auth redirect, the tutorial, and the admin placeholder.
- Screenshots reviewed at 1366×860 and on a landscape phone (844×390); layout problems fixed.

**Known gaps / notes**

- Bots are still the Phase 2 baseline (Phase 4).
- Hand-built screenshots are not committed; README screenshots come in Phase 7.

PHASE 3: DONE

## PHASE 4 — Bots

**Built**

- `backend/src/bots`:
  - `types` (`BotInput` = redacted view + public memory)
  - `memory` (cards captured face up this deal, from public events)
  - `knowledge` (unseen cards, hypergeometric holding odds, seep-able values via equal-sum partition, floor after a
    move)
  - `medium` (one-ply heuristic + bidding)
  - `hard` (determinization + medium-policy rollouts, time or iteration budget, yields to the event loop)
  - `index` (`decideBotMove`, easy policy, `safeMove` for timeouts)
- Server: bot decisions run outside the room lock and are applied only if the position is unchanged (`botThinking`).
  Public bot memory is stored in the room record. Hard bots' thinking counts toward the 0.8–2.0 s human-like delay
  (`BOT_HARD_BUDGET_MS`, default 900). Takeover bots play at medium.
- `pnpm --filter @seep/backend bench:bots` benchmark on worker threads.

**Verified (2026-12-08)**

- Benchmarks (TWO, 500 matches each, sides alternating; hard at a fixed 12 iterations per decision):
  - medium vs easy: medium won **500/500 (100%)** — target > 70%.
  - hard vs medium: hard won **466/500 (93.2% ± 2.2%)** — target > 60%. Average hard decision 95 ms, max 595 ms.
  - Extra check in FOUR (teams), 80 matches: hard won 72/80 (90%).
- Bot tests (`tests/bots.test.ts`):
  - knowledge helpers
  - every level plays legal moves on random positions in all 3 modes, and memory stays consistent with the view
  - sampled worlds look identical to the real game from the bot's seat (and house owners hold the value)
  - reshuffling the opponents' hidden hands never changes any level's decision
  - medium tactics (take the seep, avoid leaving a sweepable floor, take the 10♦)
  - hard finds the seep and answers in under 1.5 s with the default budget
- Server tests: a human vs a hard bot and medium bots each play full matches over sockets; replay and leak checks pass.

**Known gaps / notes**

- Hard bot strength scales with the time budget; the benchmark uses a small fixed budget for speed, so in-game hard
  bots (≈900 ms) are at least as strong as measured.
- Easy is weak on purpose (random play); it loses almost every match to medium.

PHASE 4: DONE

## PHASE 5 — Admin panel

**Built**

- Backend `modules/admin`:
  - `requireAdmin` (role checked in the database on every request) and an audit helper
  - dashboard aggregates (SQL over the last 30 days, plus live sockets and rooms)
  - live rooms and force-close
  - users: search/filter, detail, chip adjustment with a reason, ban/unban with duration (revokes sessions and
    disconnects sockets), reset name/avatar, promote/demote
  - match search and full detail (seed and moves, also for running matches)
  - reports review, settings (per-mode default rules, turn timer, reconnect grace, daily chips, maintenance)
  - announcements CRUD, audit log
- Public `GET /status` (maintenance flag and announcements) and player `POST /reports`. Admins may spectate private
  rooms.
- `SettingsService` with a cache; settings applied to room creation, reconnect grace, daily chips and maintenance.
- Frontend `/admin` (TanStack Table v9, Recharts):
  - `src/proxy.ts` gate and `AdminShell` sidebar with a client role check
  - dashboard (stat cards, line/pie/bar charts), live rooms (read-only watch on the real table, force close)
  - users list and detail (all actions through reason dialogs), match search, match detail (replay viewer + JSON
    export)
  - reports workflow, game settings form, announcements, audit log
- Player side: lobby status banner (maintenance and announcements, dismissible), "Report a player" in the game table
  and room lobby, and the auth page bounces back when the session is still valid. The replay viewer is now a shared
  component.

**Verified (2026-12-08)**

- `pnpm lint`, `pnpm typecheck`, `pnpm test` (shared 105, frontend 17, backend 53) and `pnpm build` pass.
- Backend admin tests:
  - all 21 admin routes return 401 when signed out and 403 for regular users
  - dashboard
  - chips (with ledger and audit entries)
  - ban (socket disconnected, new handshake refused) and unban
  - reset, and the role guards
  - settings: default rules applied to new rooms, maintenance blocks rooms, the status endpoint
  - announcements, reports flow
  - live rooms, an admin watching a private room, force-close (match marked abandoned, audit entry)
  - running-match details revealed to admins only
  - CORS preflight
- Playwright (`pnpm test:e2e`, 11 tests), including:
  - a non-admin is redirected away from `/admin`
  - admin sign-in → dashboard → user → chip adjustment → audit log
  - maintenance mode and an announcement reach a player's lobby, and room creation is blocked
  - a player edits their profile
- Production build check: no admin code in the chunks loaded by player pages.

**Bugs found and fixed**

- CORS allowed only GET/HEAD/POST, which broke `PATCH /me` and the admin's PUT/PATCH/DELETE from the browser
  (A-032).

**Known gaps / notes**

- Access tokens issued before a ban keep working for REST reads for up to 15 minutes (A-031).
- Dashboard numbers come from the matches table (no separate analytics store).
- pnpm 12 lists `@tanstack/react-table` as "awaiting approval" for its optional `skills` content (`pnpm approve`).
  The library itself works without it.

PHASE 5: DONE

## PHASE 6 — Polish, variants, hardening

**Built**

- THIRTY (Punjab) variant in the engine:
  - points 10♦=12, 9♠=9, 2♠=1, aces 1, plus 4 for more cards (2/2 on a tie)
  - floor redeal on 10♦/9♠
  - a seep scores the sweeping card's value
  - no minimum rule; won at a 30 lead
  - satthi scores 60
  - interpretations in R-017; not offered for 3 players
- THIRTY across the stack: room creation, bots (medium seep values; hard rollouts use `scoreDeal`), UI (score
  target, deal summary "more cards" / satthi, redeal explanations in chat), how-to-play.
- Room-creation and host rules editor share `RuleOptions`: variant, baazi / target / lead target, seep value,
  minimum rule (also for 3 players), second-half rebid (2 players), THIRTY tie split.
- Sound and haptics: house "snap", bid chip, chat ping, win/lose stingers, capture vibration (plus the existing
  turn/seep ones).
- Performance: the countdown and emotes are isolated in small self-updating components; shallow store selector;
  memoized table parts (A-038).
- Security (A-033–A-035): helmet, web security headers, CSRF header + Origin checks, socket origin check,
  multi-origin CORS, per-user room-creation rate limit, chat sanitising fix, profanity filter (admin toggle).
- PWA (A-036): manifest, generated original icons, offline page, service worker.
- Accessibility (A-039): axe audit with fixes, skip link.
- Error tracking hooks (A-037), Sentry/GlitchTip-compatible, optional via env.

**Verified (2026-12-08)**

- `pnpm lint`, `pnpm typecheck`, `pnpm test` (shared 119, frontend 17, backend 63) and `pnpm build` pass.
- Engine coverage stays ≥ 95% lines. THIRTY tests:
  - every §9.3 rule
  - random-play properties in FOUR and TWO: 30 card points per deal or a 60 satthi, invariants, exact replay
  - a full THIRTY match over sockets (4 players)
- Bots in THIRTY (TWO): medium beat easy 198/200; hard beat medium 62/64 (12 iterations).
- Security tests: helmet headers; a write without the CSRF header gets 403; a foreign Origin gets 403 on REST and on
  the socket handshake; Bearer is exempt; room-creation limit (429); profanity masked and the toggle works; chat
  control characters are stripped.
- Playwright (`pnpm test:e2e`, 15 tests): adds a THIRTY room through the UI and axe audits of 7 screens with no
  violations.
- Production build: manifest, 512 px PNG icon and security headers served correctly.

**Bugs found and fixed**

- Chat trimmed before stripping control characters, so a trailing control character left trailing whitespace.

**Known gaps / notes**

- Lighthouse was not run: the `pnpm dlx lighthouse` download was blocked by this environment's permission policy.
  To run it yourself:

  ```
  pnpm --filter @seep/frontend build && pnpm --filter @seep/frontend exec next start --port 3200
  pnpm dlx lighthouse@12 http://localhost:3200/ --view
  ```

- The script CSP is not nonce-based yet (framing is blocked).

PHASE 6: DONE
