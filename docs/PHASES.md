# Seep — Phase Prompts for Claude Code

Paste **one phase at a time** into Claude Code. Wait for it to finish, check the "Done when" list yourself, then paste the next phase.
Every prompt assumes Claude Code has read `CLAUDE.md` and `docs/RULES.md`.

---

## PHASE 0 — Scaffold the monorepo

```
Read CLAUDE.md, docs/RULES.md and docs/PHASES.md fully before doing anything.

Phase 0: scaffold the monorepo exactly as described in CLAUDE.md.
- pnpm workspaces only (frontend, backend, shared); TypeScript strict; a base tsconfig + eslint + prettier config at the root.
- Create frontend/ (Next.js App Router + Tailwind + shadcn/ui + Framer Motion, with src/app/(player) and src/app/admin route groups),
  backend/ (Fastify + Socket.IO + Prisma, with src/modules, src/realtime, src/bots), shared/ (package "@seep/shared" with src/engine, src/schemas, src/types)
  — each with a placeholder and a passing test. Both frontend and backend import @seep/shared via "workspace:*".
- A .gitignore covering node_modules, .next, dist, coverage, .env files (keep .env.example).
- docker-compose.yml with postgres and redis (dev profile). .env.example for every app.
- Root scripts: dev (runs everything), build, test, lint, typecheck, db:migrate, db:seed.
- Create docs/DECISIONS.md and docs/API.md (empty templates).
- README.md with setup steps.
Then run install, lint, typecheck, test and fix until all green. Commit "chore: scaffold monorepo".
```

**Done when:** `pnpm dev` starts frontend (3000, with /admin) and backend (4000); `docker compose up -d` gives Postgres + Redis; all checks pass.

---

## PHASE 1 — Game engine (the most important phase)

```
Phase 1: implement shared/src/engine — a pure, deterministic TypeScript Seep engine that matches docs/RULES.md exactly.
- Model: Card, Suit, Rank, value(); House { id, cardIds, value, owners, cemented }; MatchConfig/RuleConfig with every [config] field and its default;
  MatchState with phase (BIDDING | OPENING | PLAYING | HALF_BREAK | DEAL_SCORED | MATCH_OVER).
- Seeded RNG (e.g. mulberry32 / xoshiro from a string seed) for shuffle; no Math.random anywhere in the engine.
- Implement the full API in RULES.md §12: createMatch, startDeal, getLegalMoves, validateMove, applyMove, redactFor, scoreDeal, replay.
- Support table modes FOUR, THREE and TWO, and the HUNDRED variant (THIRTY can be stubbed behind a flag for Phase 6).
- getLegalMoves must enumerate every legal capture combination (non-overlapping, maximal), every legal build/break/cement, and throws — efficient enough for a 13+ card floor.
- applyMove returns rich GameEvents for animation.
- Write Vitest tests for EVERY scenario in RULES.md §13 plus more edge cases, and fast-check property tests:
  random legal play-outs of thousands of deals in all 3 modes → no crashes, 52 cards conserved, card points = 100, ownership invariant holds after every move,
  no house left at deal end, replay(seed, moves) reproduces identical state.
- Add a tiny CLI (pnpm --filter @seep/shared play) that plays a full random match in the terminal and prints the move log and scores, for sanity checking.
Record every rule interpretation in docs/DECISIONS.md. Do not move on until coverage of shared/src/engine is ≥ 95% lines. Commit.
```

**Done when:** all tests pass, coverage ≥ 95%, the CLI plays full matches in all three modes without errors.

---

## PHASE 2 — Backend (auth, rooms, realtime game server)

```
Phase 2: build backend/.
Database (Prisma/Postgres): User (id, username, email?, passwordHash?, isGuest, role USER|ADMIN, avatar, chips, stats, bannedUntil, createdAt),
Session/RefreshToken, Room (code, hostId, mode, config JSON, visibility PUBLIC|PRIVATE, status, createdAt), Match (roomId, seed, config, result),
Deal (matchId, index, scores), MoveLog (dealId, seq, playerId, move JSON, events JSON, at), ChipTransaction, Report, AdminAuditLog, AppSetting, Announcement.

REST (Fastify, Zod-validated, documented in docs/API.md):
- Auth: POST /auth/guest, /auth/register, /auth/login, /auth/refresh, /auth/logout, GET /me, PATCH /me (name, avatar).
- Rooms: POST /rooms (create with mode FOUR|THREE|TWO + rule config + public/private), GET /rooms (public lobby list), GET /rooms/:code.
- Profile: GET /users/:id/stats, GET /leaderboard, GET /matches/:id (history + replay data).
- Daily free virtual chips claim (virtual only, no purchasing).

Realtime (Socket.IO with Redis adapter, JWT auth on handshake), contracts typed in shared/src/types:
- client→server: room:join {code}, room:leave, seat:take {seat}, seat:swap request, room:ready, room:addBot {seat, level}, room:kick {userId} (host),
  room:updateConfig (host, before start), game:start (host), game:bid {value, actionId}, game:move {move, actionId}, chat:send, emote:send, game:rematch.
- server→client: room:state, game:view (per-player redacted via engine.redactFor), game:events (for animations), game:error {code, message},
  turn:timer {seat, endsAt}, chat:message, presence:update, match:ended.
- Room lifecycle: create → lobby (seat selection, teams for FOUR shown as seat pairs 0&2 vs 1&3) → host starts when all seats filled (humans or bots)
  → playing → match end → rematch or back to lobby. Rooms with no humans are cleaned up after 5 minutes.
- Server-authoritative: validate every intent with the engine, persist each move to MoveLog, broadcast redacted views.
- Turn timer (config, default 30s) with auto-move on timeout; 2 consecutive timeouts → bot takeover until return.
- Reconnect within 90s restores seat and view. Spectator mode (sees only public info) for public rooms.
- Rate limiting (Redis), idempotent actionIds, structured logging (pino), health check /health.
- Seed script: an admin user from env (ADMIN_EMAIL/ADMIN_PASSWORD) and a few demo users.

Tests: Vitest integration tests spinning up the server with test DB + Redis; simulate 4 socket clients playing a full deal; assert no hidden info leaks in any emitted payload.
Commit.
```

**Done when:** integration test plays a full match over sockets in all 3 modes; reconnection and timer tests pass.

---

## PHASE 3 — Player web app (casino UI)

```
Phase 3: build the player side of frontend/ (src/app/(player)) — premium "modern casino" look per CLAUDE.md's visual design section.
Pages:
- Landing: hero with animated cards fanning over green felt, "Play as Guest", "Sign in", "How to play".
- Auth: guest nickname, register, login.
- Lobby: Create Room (mode cards for 2/3/4 players with icons, rule options: variant, timer, baazi target, minimum rule, private/public),
  Join by code input, public rooms list with live seat counts, daily chips button, profile chip balance.
- Room lobby: share code + copy-link button + share sheet on mobile, seats around a table preview, team colours for 4p, take/swap seat,
  host controls (add bot, kick, edit rules, start), ready states, chat.
- Game table (the core screen):
  * Oval felt table, players around the rail with avatar, name, card count, timer ring, team ring, dealer button, bidder marker.
  * My hand fanned at the bottom, sorted by suit/value (toggle). Selecting a card highlights all legal targets from engine.getLegalMoves
    (use the legalMoves the server sends in your view; the server stays authoritative).
  * Clear action flow: select card → choose action (Capture / Build / Break / Cement / Throw) via glowing targets and a compact action bar;
    if several maximal capture options exist, show them as selectable glowing groups.
  * Houses rendered as stacked piles with a gold value badge, PAKKA seal when cemented, owner avatars.
  * Bid phase: elegant 9–13 chip selector showing only valid values.
  * Animations from server GameEvents (deal arcs, capture sweep to team pile, house snap, SEEP celebration with particles + banner + sound).
  * Score panel: per-deal card points, seeps, running lead/baazi progress bar; end-of-deal summary modal showing captured scoring cards.
  * In-game chat + quick emotes, sound/mute, settings (four-colour deck, reduced motion, card back style), leave/forfeit confirmation.
  * Reconnecting overlay, opponent-disconnected indicator, bot-took-over badge.
- Profile: stats (games, wins, seeps, best deal), match history with replay viewer (step through moves).
- Leaderboard. How-to-play page with an interactive mini tutorial that teaches capture, build, break, cement and seep with scripted hands.
Design all 52 card faces + 3 card backs as your own SVG components. Fully responsive; landscape table on mobile with a rotate hint in portrait.
Playwright E2E: 4 browser contexts create/join a room and play until one deal ends; 2-player and 3-player flows with bots.
Commit.
```

**Done when:** you can open 4 browser windows, create and join a room, and play a full match with smooth animations; E2E passes.

---

## PHASE 4 — Bots

```
Phase 4: build backend/src/bots and wire them into the game server.
- Easy: random legal move, with a slight preference for captures.
- Medium: greedy heuristic — score each legal move by immediate points captured, seep chance, risk of leaving a seep for the next opponent,
  protecting high-value cards (spades, 10♦, aces), building houses it can safely hold.
- Hard: Monte-Carlo determinization — sample hidden hands consistent with known information (cards seen, bids, houses owned imply held cards),
  simulate rollouts with the medium policy, choose best expected value. Must respond < 1.5s.
- Bots act with a human-like delay (0.8–2.0s). Bots must only use the redacted view (no cheating) — enforce by type signature.
- Benchmark script: hard beats medium > 60%, medium beats easy > 70% over 500 simulated matches. Commit.
```

---

## PHASE 5 — Admin panel

```
Phase 5: build the admin panel inside frontend/ at /admin (NOT a separate app). Next.js middleware redirects non-admins away from /admin,
and every admin API route in backend/src/modules/admin checks role = ADMIN on the server. Admin code must stay out of the player bundles (route-level splitting).
- Dashboard: live online users, active rooms, games today/7d/30d (Recharts), avg match length, seep frequency, bot usage.
- Live rooms: table of active rooms (code, mode, players, status, started), open a room in read-only spectator view, force-close room.
- Users: search/filter, view profile + match history, adjust virtual chips (with reason, logged), ban/unban with duration, reset name/avatar, promote to admin.
- Matches: search by user/room/date, full replay viewer (step through MoveLog with the table UI), export match JSON.
- Reports: player reports from in-game "report" button (chat abuse etc.) with resolve workflow.
- Game settings: default rule config per mode, turn timer, reconnect grace, daily chip amount, maintenance mode toggle (blocks new rooms, shows banner).
- Announcements: create banner messages shown in the web lobby.
- Audit log of every admin action.
Same dark/gold theme but denser, dashboard-style. Commit.
```

---

## PHASE 6 — Polish, variants, hardening

```
Phase 6:
- Implement the THIRTY (Punjab) variant fully per RULES.md §9.3 with tests, selectable at room creation.
- House-rule toggles exposed in room creation for 2p/3p (rebidSecondHalf, minimumRule, targetScore).
- Sound design pass (CC0 or synthesized via Web Audio), haptics on mobile (navigator.vibrate) for your turn and seep.
- Performance: memoize table rendering, avoid layout thrash during animations, Lighthouse ≥ 90 on landing/lobby.
- Security: helmet/CORS config, CSRF for cookie auth, input sanitising in chat, profanity filter toggle, rate limits on chat and room creation.
- PWA: installable, offline shell, app icons (original design).
- Accessibility pass (keyboard play, ARIA labels on cards and actions, contrast).
- Error tracking hooks (Sentry-compatible, optional via env).
Commit.
```

---

## PHASE 7 — Production & deployment

```
Phase 7:
- Production Dockerfiles for frontend and backend (multi-stage, small images); docker-compose prod profile with nginx/Caddy reverse proxy and HTTPS,
  sticky sessions or Redis adapter verified for websockets with 2 server replicas.
- Prisma migrate deploy on start, backups note for Postgres.
- GitHub Actions CI: install, lint, typecheck, unit tests, build, Playwright E2E against docker compose.
- docs/DEPLOY.md with step-by-step for a single VPS and notes for scaling.
- Final README with screenshots (take them with Playwright), feature list and how to run locally.
Commit and tag v1.0.0.
```

---

## Useful follow-up prompts (any time)

- `Run the full test suite and fix every failure. Don't change docs/RULES.md to make tests pass.`
- `Play 200 bot-vs-bot matches in all three modes via the engine CLI and report any invariant violations.`
- `Review the game table on a 390x844 mobile viewport with Playwright screenshots and fix layout problems.`
- `Audit every socket emit for hidden-information leaks and add tests for any gaps.`
