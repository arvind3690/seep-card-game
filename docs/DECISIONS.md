# Decisions

Rule interpretations and architecture choices. Newest at the bottom of each section.
Format: **ID — title** · date · context → decision → consequences.

## Rule interpretations

**R-001 — Extra `NOT_STARTED` phase; deal start and half time are explicit calls** · 2026-12-07
RULES.md lists phases BIDDING…MATCH_OVER. `createMatch` returns `NOT_STARTED`; `startDeal` (from `NOT_STARTED` or
`DEAL_SCORED`) and `startSecondHalf` (from `HALF_BREAK`, TWO only) are separate engine calls so the server can pause
for animations. `…WithEvents` variants return events. `replay` and `advance` perform these transitions automatically,
so a match is still reproducible from `seed + [{playerId, move}]`.

**R-002 — Dealing order** · 2026-12-07
Each deal shuffles a fresh deck with the seeded RNG: cards 1–4 go to the bidder, 5–8 face down to the floor. The rest
is dealt after the opening move, in packets of up to 4 starting with the bidder and going counterclockwise, until
every hand is full (bidder one fewer, having played). In TWO the remaining 24 become reserve hands: the first 12 are
the bidder's, the next 12 the dealer's. A void deal reshuffles from the current RNG state.

**R-003 — BUILD onto an existing house value** · 2026-12-07
`validateMove` accepts a BUILD whose value matches an existing house (§5.1 merge): the result is one cemented house,
owners combined with the mover. `getLegalMoves` does not list these, because an equivalent CEMENT on that house is
always listed (same pile; CEMENT never carries more obligation). This keeps the UI's move list free of duplicates.

**R-004 — `looseCardIds` lists every loose card going into the house** · 2026-12-07
For BUILD/BREAK/CEMENT, `looseCardIds` is the full set of floor cards that join the pile, i.e. the cards that make
the value plus any absorbed V-sets. Single loose cards of value V are mandatory (`MUST_ABSORB_LOOSE` if missing);
with `absorbLooseSums: 'MAXIMAL'`, leaving any loose V-set is `ABSORB_NOT_MAXIMAL`. The engine checks that the pile
partitions into copies of V. A new house is cemented when it holds 2+ copies of V, or after a merge or CEMENT.

**R-005 — Breaking a partner's house (FOUR)** · 2026-12-07
§5.2 only forbids breaking a house the mover owns, so breaking a partner's ordinary house is allowed by default.
New config `allowBreakPartnerHouse` (default `true`) can forbid it (`CANNOT_BREAK_PARTNER_HOUSE`). Ignored outside FOUR.

**R-006 — CEMENT ownership** · 2026-12-07
Mover already an owner → owners unchanged. In FOUR, if the mover's partner is among the owners → owners unchanged
and no obligation (§5.3, also when the house is co-owned by an opponent). Otherwise the mover becomes a co-owner.
The ownership invariant is then checked for everyone.

**R-007 — `maxRedeals` exceeded** · 2026-12-07
Default unlimited. If set and the number of consecutive void deals exceeds it, the deal passes to `next(dealer)`
(REDEAL event has `dealerChanged: true`) and the count restarts.

**R-008 — Seep kinds** · 2026-12-07
FIRST (`seepFirstPlay`, 25) only for the bidder's opening move of the deal. LAST (`seepLastPlay`, 0) for the final
card play of the deal (TWO: of the second half). TWO first half's last play is NORMAL unless
`firstHalfLastSeepIsLastPlay` is set. A second-half rebid opening (`rebidSecondHalf`) scores a NORMAL seep.
Every seep produces a SEEP event and a `SeepRecord`, even when worth 0.

**R-009 — Dealer rotation details (§9.2)** · 2026-12-07
"Ahead" is judged by the running lead after adding the deal (before any baazi reset). If a baazi was won (target or
minimum rule), the winning side counts as ahead. FOUR: the next dealer is then the partner of whoever would have
dealt. TWO: `next(dealer)`. THREE: always `next(dealer)`.

**R-010 — Minimum rule edge cases** · 2026-12-07
Both FOUR/TWO sides below the minimum can't happen (card points total 100); if it did, nothing changes. THREE with
`minimumRule` turned on: a player under `minimumPoints` adds 0 for that deal.

**R-011 — THREE match end** · 2026-12-07
After a deal, if the highest cumulative total is ≥ `targetScore` and held by exactly one player, that player wins.
A tie for the highest total continues with another deal.

**R-012 — Second half in TWO** · 2026-12-07
Turn order just continues, so the bidder plays first in the second half. With `rebidSecondHalf`, that player bids
(same 9–13 rule against their new hand) and the opening restriction of §3.6 applies. If they hold no 9+, the rebid
is skipped.

**R-013 — Error precedence for THROW** · 2026-12-07
Throwing the last card matching an owned house reports `MUST_HOLD_HOUSE_CARD` (clearer message), even though that
card could also capture the house (`MUST_CAPTURE`).

**R-014 — Capture options are distinct card unions** · 2026-12-07
`getLegalMoves` lists one CAPTURE per distinct maximal set of captured cards (house target first, then loose sets).
Different groupings of the same cards are the same outcome and appear once. `validateMove` accepts any valid grouping.

**R-015 — THIRTY variant stub** · 2026-12-07
`variant: 'THIRTY'` is in `RuleConfig` with its config fields, and `cardPoints(id, 'THIRTY')` is implemented, but
`createMatch` throws `VARIANT_NOT_SUPPORTED` until Phase 6.

**R-016 — Event redaction** · 2026-12-07
Events carry full card ids. Before sending, `redactEventsFor(state, events, viewer)` empties `cardIds` of other
players' DEALT / RESERVE_PICKED events and of face-down FLOOR_DEALT events (counts stay). The REDEAL event's
`shownHand` is public, since the void hand is shown (§3.5).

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

**A-008 — Engine structure** · 2026-12-07
`shared/src/engine` is split into `cards`, `config`, `rng` (xmur3 hash + mulberry32; the uint32 state lives in
`MatchState.rng`), `combos` (subset sums over bigint masks, so any floor size works), `rules` (`resolvePlay`: one
card play → new floor or error), `legal` (enumerates candidates and confirms each through `resolvePlay`, so the list
and the validator can't disagree), `validate`, `match` (lifecycle, `applyMove`, `replay`), `scoring` and `redact`.
`applyMove` deep-clones the state and never mutates its input. Hidden fields (`stock`, `reserves`, `rng`, `seed`)
stay in `MatchState`; only `redactFor` views may leave the server.

**A-009 — Engine CLI** · 2026-12-07
`pnpm --filter @seep/shared play [--mode FOUR|THREE|TWO] [--seed s] [--matches n] [--quiet]` lives in
`shared/src/cli/play.ts`, outside `src/engine`, and runs through `tsx`. It plays random legal matches and checks card
conservation after every move.

**A-010 — Engine tests** · 2026-12-07
Engine tests live in `shared/tests/engine`. Coverage (`pnpm --filter @seep/shared test:coverage`) is measured on
`src/engine` with a 95% line threshold. The property suite runs about 1,800 random deals per run (300 per mode per
absorb setting). Set `SEEP_PROPERTY_RUNS` to change that.

**A-011 — Live room state in Redis, one lock per room** · 2026-12-07
Each room is one JSON record in Redis (`RoomRecord`, including the hidden `MatchState`). Every change runs through
`RoomManager.mutate`: in-process queue + Redis `SET NX` lock → load → change → save → flush an `Outbox` of emits.
Emits are flushed only after the save, so clients never see state that was rolled back. Socket.IO uses the Redis
adapter. Per-viewer data goes to per-user channels `ru:<code>:<userId>`, spectator data to `rs:<code>`, public data
to `r:<code>`.

**A-012 — Timers** · 2026-12-07
Turn deadlines, bot moves, deal pauses, reconnect grace, swap-request expiry and idle cleanup are stored as
timestamps in the room record. Each server arms one `setTimeout` per room for the earliest deadline, and a sweeper
(`SWEEP_INTERVAL_MS`) re-arms every room, so a replica can take over rooms after a restart. `TIMER_SCALE` scales
turn timer, grace and idle time (tests use 0.02).

**A-013 — Bot takeover and coming back** · 2026-12-07
A human seat is played by a bot (`botControlled`) after 2 turn timeouts in a row, when the reconnect grace (90 s)
runs out mid-match, or when the player leaves mid-match. The player takes the seat back by rejoining the room,
sending `game:resume` (new event, not in the original Phase 2 list), or playing a move. In the lobby, an expired
grace or a leave frees the seat. The timeout auto-move is `safeMove`: the highest legal bid, else the capture that
takes the most cards, else throwing the lowest-point card.

**A-014 — Join, start and rematch rules** · 2026-12-07
`room:join` seats a newcomer in the first free seat while in the lobby. Otherwise the newcomer watches if the room is
public, or is refused (`ROOM_FULL` / `GAME_IN_PROGRESS`) if it is private. `game:start` needs every seat filled
(humans or bots) and every human other than the host ready. Host leaves → host passes to a connected seated
player. Rematch starts when every seated human has voted. Seats of humans who left are freed first, and if any seat
is then empty the room goes back to the lobby.

**A-015 — Spectators** · 2026-12-07
Spectators get `redactFor(state, SPECTATOR)`: no hand, no legal moves, only public floor information.

**A-016 — Test database** · 2026-12-07
Backend tests need Postgres and Redis (`docker compose up -d`). They use the `seep_test` database (created and
migrated by `tests/support/global-setup.ts`, override with `TEST_DATABASE_URL`) and a random Redis key prefix per
test server. A server-side emit observer feeds the hidden-information leak checker (`tests/support/leaks.ts`).

**A-017 — Frontend state and server authority** · 2026-12-07
Three Zustand stores: `session-store` (signed-in user), `game-store` (one socket per room page: room, redacted view,
event batches, timer, chat, notices), and `settings-store` (persisted in localStorage: volume/mute, four-colour deck,
reduced motion, hand sort, card back). The UI only offers moves taken from the server's `legalMoves`. "Throw…" is
the one exception: it is always offered so the player can try it, and the server explains why it fails (e.g.
`MUST_CAPTURE`). Error codes map to friendly text in `lib/moves.ts`.

**A-018 — Move selection UX** · 2026-12-07
Select a hand card → its legal moves appear in an action bar, and every floor card or house they touch glows gold.
Hovering an option glows only that option's targets. Clicking a floor target narrows the options, and plays the move
directly when only one is left. Keyboard: ←/→ card, ↑/↓ option, Enter play, Esc clear. A new position (hand, turn or
deal) clears the selection.

**A-019 — Animation approach** · 2026-12-07
Cards use Framer Motion shared layout (`layoutId = card-<id>`), so a card moves from the hand to the floor or into a
house without per-event choreography. Opponents' cards fly in from their seat. Captured cards sweep towards the
capturer's seat, using the latest `CAPTURED` event. `SEEP` triggers the particle burst and banner, `DEAL_ENDED` the
summary modal. `MotionConfig` follows the reduced-motion setting. Sounds are synthesized with Web Audio
(`lib/sound.ts`), so there are no audio assets.

**A-020 — Card art** · 2026-12-07
All card art is original SVG in `components/cards/card-art.tsx`: hand-drawn suit paths, standard pip positions,
and face cards drawn as framed emblems (King = crown, Queen = lotus, Jack = plume) rather than portraits. There are
3 backs (royal, emerald, onyx) and a four-colour deck option (♦ blue, ♣ green).

**A-021 — Table layout** · 2026-12-07
The game table is a full-screen overlay (`fixed inset-0`) so phones in landscape get the whole viewport. Seats are
rotated so the viewer always sits at the bottom (counterclockwise play: next player on the right). Card sizes follow
the viewport and are height-bound on landscape phones. Portrait shows a dismissible rotate hint. Custom CSS classes
live in `@layer components`, so Tailwind utilities (e.g. `fixed`) override them.

**A-022 — Tutorial runs the engine locally** · 2026-12-07
`/how-to-play` builds 5 scripted 52-card positions (`lib/tutorial.ts`) and runs them on `@seep/shared` in the
browser. This is practice only; real games are always decided by the server. A unit test checks that each lesson's
goal is reachable with a legal move. The replay viewer likewise rebuilds positions locally from the revealed seed and
move log.

**A-023 — E2E isolation** · 2026-12-07
Playwright starts its own backend on :4100 (fast bots, short deal pause, Redis prefix `seep-e2e:`) and its own
Next dev server on :3100 with `NEXT_DIST_DIR=.next-e2e`, so it can run while `pnpm dev` is up.

**A-024 — What bots may see** · 2026-12-08
A bot receives `BotInput = { view: PublicMatchView, memory: BotMemory }`. The view is `redactFor(state, botId)`.
The memory is the cards captured face up this deal, folded from public events (`CAPTURED`, `LEFTOVER_COLLECTED`,
reset on `DEAL_STARTED`). A careful human at the table could track the same. Hidden state is not in the type, so a
bot cannot read other hands, the deck or reserves. A test reshuffles the opponents' hands, checks the view is
unchanged, and checks every level makes the same choice. The memory lives in the room record (`botMemory`) and is
never emitted.

**A-025 — Bot policies** · 2026-12-08

- easy: a random legal move, preferring captures 60% of the time.
- medium: one-ply scoring of every legal move: points taken + 0.3/card, seep bonus for this play (first/normal/last
  values), minus `seepValue × P(next opponent holds a sweeping value)`, minus exposure of loose point cards, plus the
  value of houses it can hold (weighted by the chance an opponent can take them). Odds come from the unseen cards
  (hypergeometric). Bid: the value held most often, ties → higher.
- hard: determinization. Sample hidden hands, reserves and stock consistent with hand counts, captured cards and
  house ownership (owners must hold the house value). Keep the medium policy's top 6 candidates. Play each out to
  the end of the deal (or half) with the medium policy, using full information inside the sampled world. Score =
  own side's gain minus the best other side's gain. Every candidate is tried in the same sampled world (common
  random numbers). Pick the best average.

**A-026 — Bot turns on the server** · 2026-12-08
When a bot's turn is due, the tick (under the room lock) records `botThinking` and takes a snapshot of the bot's
input. The decision runs outside the lock: hard bots yield to the event loop every ~10 ms and stop at
`BOT_HARD_BUDGET_MS` (default 900 ms, max 1.4 s). A second locked mutation plays the move only if the position is
unchanged (same deal, move count and seat). A takeover, a resume or a restart therefore can't apply a stale move.
Hard bots' thinking time is subtracted from the human-like delay (`BOT_DELAY_MIN/MAX_MS`, 0.8–2.0 s), so they don't
feel slower. A `botThinking` older than 10 s (e.g. after a crash) is decided again. A human seat played by a bot
uses the medium policy.

**A-027 — Bot benchmark** · 2026-12-08
`pnpm --filter @seep/backend bench:bots -- --a hard --b medium --matches 500 [--mode TWO] [--iterations N | --budget ms]`
plays full matches on the engine across worker threads (one per core). Sides alternate every match. Hard uses a
fixed iteration count in the benchmark so results are reproducible and 500 matches finish in minutes; the server
uses the time budget, which allows more iterations.

**A-028 — Admin authorization** · 2026-12-08
`/admin` is protected twice. (1) The frontend's `src/proxy.ts` (Next 16's renamed middleware) reads the `seep_at`
cookie and redirects anyone whose role claim is not ADMIN. It verifies the signature when `JWT_ACCESS_SECRET` is set
and tolerates expiry for a week. (2) Every `/admin/*` API route runs `requireAdmin`, which loads the user from the
database, so demotions and bans take effect at once. The proxy is only a UX gate; the API is the security
boundary. When the 15-minute access cookie has expired, `/auth?next=…` silently refreshes the session and bounces
straight back (not in register mode, which guests use on purpose to upgrade).

**A-029 — Admin code isolation** · 2026-12-08
Admin pages live under `src/app/admin` and only import `lib/admin-api.ts` and `components/admin/*`. Player code
never imports them. Checked on a production build: the chunks loaded by `/`, `/lobby`, `/auth`, `/how-to-play`,
`/leaderboard` and `/profile` contain no admin routes or strings, while the admin pages' chunks do. Admin pages may
reuse player components (game table, replay viewer); the reverse is not allowed.

**A-030 — Settings storage** · 2026-12-08
Admin-editable settings are `AppSetting` rows, read through `SettingsService` with a 5-second cache. `current()` is
synchronous for timers, and the room sweeper refreshes it. Per-mode `defaultRules` store only overrides of the
engine defaults and are merged before the room creator's choices. Reconnect grace is read live. The turn timer and
daily chips apply to rooms and claims made after a change.

**A-031 — Bans and reports** · 2026-12-08
A ban sets `bannedUntil` (permanent = year 9999), revokes all refresh sessions and disconnects every socket of the
user (sockets join `u:<userId>`). Login, refresh, socket handshakes and admin access refuse banned users. An access
token issued before the ban keeps working for ordinary REST reads until it expires (15 minutes at most); after that
the user is locked out. Players file reports from the table or room lobby (`POST /reports`, rate-limited); admins
resolve or dismiss them with a note.

**A-032 — CORS methods** · 2026-12-08
`@fastify/cors` allows only GET/HEAD/POST by default. That silently broke browser `PATCH /me` and every admin
`PUT/PATCH/DELETE`; a failed preflight shows up as "cannot reach the server". All methods the apps use are now
allowed. A backend test covers the preflight and an E2E test covers editing a profile.

**R-017 — THIRTY (Punjab) interpretations** · 2026-12-08
RULES.md §9.3 leaves some points open; these are the choices made:

- **Table sizes:** THIRTY is a two-sided lead game ("won at a 30-point lead"), and 4 bonus points can't split
  cleanly three ways, so it is available for **FOUR and TWO only**. THREE rejects it with `VARIANT_NOT_SUPPORTED`.
- **More cards:** 4 points to the side with the most captured cards. On a tie, split equally when
  `thirtySplitCardsOnTie` is set (default; 2/2), otherwise nobody gets them. The points are included in
  `cardPoints` and shown separately as `moreCards`.
- **Satthi:** a side whose card points (including the more-cards bonus) reach all 30 scores 60 card points; seeps
  are added on top. Reported as `satthi`.
- **Seeps:** every seep scores the capture value of the sweeping card, on the opening move and on the last play too.
  The HUNDRED seep values (`seepValue`, `seepFirstPlay`, `seepLastPlay`) do not apply.
- **Minimum rule:** off in THIRTY whatever the config says.
- **Winning:** the lead target is `thirtyLeadTarget` (default 30), with `baazisToWin` applied as in HUNDRED.
- **Floor redeal:** if 10♦ or 9♠ is among the 4 opening floor cards, the same dealer redeals at once. It is checked
  before the void-hand rule and does not count toward `maxRedeals`. The `REDEAL` event carries
  `reason: 'FLOOR_POINT_CARD'` and the `shownFloor` (the cards are reshuffled, so showing them reveals nothing).

**R-018 — At most 2 houses on the floor** · 2026-12-09
Owner's table rule: only 2 houses may be on the floor at once. → `maxHouses` (default 2). A BUILD that would create a
new house while 2 are down is rejected with `HOUSE_LIMIT`. Adding to, raising, cementing, merging into (same value)
and capturing the existing houses are still allowed, and other cards are played loose. Not a room or admin option:
`ruleOverridesSchema` omits it, so it always applies to new rooms. Configs stored before this rule (live rooms,
replays) have no `maxHouses`, which means unlimited, so old matches replay exactly as they were played.

**R-019 — House owners must take a seep** · 2026-12-09
Owner's table rule: if a player **owns** (built, broke into or co-owns by cementing) the only house on the floor and
holds its value, and a capture with that value would clear the whole floor (the house plus every loose card), they
must make that capture. Every other move is rejected with `MUST_SEEP`, and `getLegalMoves` offers only the seep
captures. Players who are not owners, including a partner who never contributed to the house, are free to sweep or
not. When co-owners both could sweep, whoever has the turn first is forced. Example: you own a 13 and a 5 is loose;
the player before you throws an 8 (5 + 8 = 13), so you must sweep with your King. This also forces a seep when the
owner's house is the only thing on the floor. A seep is impossible with 2 houses down (one card captures one house).
→ `ownerMustSeep` (default true), not overridable, and missing in older stored configs (= off), like R-018.
The existing §6 rule ("a card that could capture cannot be thrown", e.g. with 3 and 5 loose you cannot throw a 3,
5 or 8) already covered the owner's other request, so it is unchanged.

**R-020 — Draw pile for 2 and 3 players** · 2026-12-09
Owner's table rule for TWO and THREE: hands of 4 that refill from a face-down draw pile. → `dealStyle: 'DRAW'`
(RULES.md §3.8). The bid and opening move are unchanged. After the opening, the bidder refills and the others get 4
each. Every play (not only throws: the owner chose "after every play") is followed by one draw (a `DEALT` event with
`count: 1`, redacted for others). Hands therefore stay equal, everyone hits 4 when the pile empties, and the deal
ends when hands and pile are empty. TWO has no reserve hands or half break in this style. FOUR keeps `'PACKETS'`. Not
overridable; stored configs without the field are `'PACKETS'`, so old matches replay unchanged.

**R-021 — A seep takes the previous player's pile (2 and 3 players)** · 2026-12-09
Owner's rule: in TWO and THREE the sweeper takes every card the swept player has captured, and there are no seep
points. "The swept player" is the one who played **just before** the sweeper (owner's choice), so in THREE the
third player keeps their pile. → `seepTakesPile`: the SEEP event still fires (with `points: 0`) for the celebration,
followed by `PILE_TAKEN { seat, fromSide, toSide, cardIds }`. Captured cards were face up, so the event is not
redacted. Card points still total 100 per deal. The banner and chat name whose pile was taken. Bots value a seep
at the taken pile's points and weigh the risk of losing their own pile. FOUR is unchanged.

**R-022 — Minimum 20 and target 100 at every table size** · 2026-12-09
Owner's rule: "max 100 points, minimum 20" for 2, 3 and 4 players. → `minimumRule` is ON for every mode with
`minimumPoints: 20` (was 9, and off in THREE). `targetScore` (THREE) is 100 (was 200). FOUR/TWO keep the 100-point
baazi lead. THREE keeps its existing minimum semantics (a deal under the minimum adds nothing). These remain
admin/room-overridable defaults like before. Admin-saved defaults in `/admin/settings`, if any, still take
precedence.

**R-023 — A card that can join your own house can't be thrown loose** · 2026-12-09
Owner's rule: "I own a 12-house, J and 4 are loose: I can't throw an A or an 8 loose. It must go into my 12 house,
unless I use it to make another house." → `throwMustJoinOwnHouse` (default true, every table size, like R-018/R-019;
not overridable; missing in older configs = off). A THROW is illegal (`MUST_JOIN_HOUSE`) when the same card has a
legal CEMENT onto a house the mover **owns** (hand card + loose cards summing to the house value). BUILD of a
different house, CAPTURE and other cards stay legal. Only owned houses count (not a partner's or an opponent's). The
check reuses the legal-move enumerator, so `getLegalMoves` never offers such a throw.

**R-024 — Production uses its own Redis prefix** · 2026-12-09
A local `pnpm dev` backend and the Docker prod stack on the same machine shared Redis keys (`seep:`). The old prod
replicas' sweepers then played bot turns in dev rooms with an older engine, leaving a 2-player game with the bot out
of cards while the draw pile still had 32. The prod compose backends now default to `REDIS_PREFIX=seep-prod:`.

**A-033 — CSRF and origin checks** · 2026-12-08
On top of SameSite=Lax httpOnly cookies:

- REST requests whose `Origin` is present but not listed in `CORS_ORIGIN` (now a comma-separated list) are refused.
- Every POST/PUT/PATCH/DELETE that is not using a Bearer token must send `x-seep-csrf: 1`. A custom header forces a
  CORS preflight, which only allowed origins pass. The frontend client and the test harness always send it.
- The Socket.IO handshake rejects foreign `Origin`s (`allowRequest`), because WebSockets are not covered by CORS.

**A-034 — Security headers and rate limits** · 2026-12-08

- The API sends `@fastify/helmet` headers with a deny-all CSP (it only serves JSON).
- The web app sends `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, a referrer policy and a
  restrictive permissions policy, and hides `X-Powered-By`. A full nonce-based script CSP is left for later.
- Room creation is limited per user (`RATE_LIMIT_ROOMS_PER_MIN`, default 10). Chat was already limited (8 per 10 s).

**A-035 — Chat sanitising and profanity filter** · 2026-12-08
Chat text is cleaned in the shared schema: control characters become spaces, then whitespace is collapsed and
trimmed, and the 200-character limit applies after cleaning. The UI renders chat as plain text only. An admin
setting `profanityFilter` (default on) masks a short English/Hinglish word list server-side, matching whole words
with common endings so names like "Scunthorpe" pass.

**A-036 — PWA** · 2026-12-08

- `app/manifest.ts` defines the app (start URL `/lobby`, standalone).
- Original icons are rendered at build time with `next/og` from `lib/brand-icon.tsx`: favicon, Apple touch icon,
  192/512 and a maskable 512, so no binary icon files are committed.
- `public/sw.js` is an offline shell: Next static assets are cache-first; page navigations are network-first and
  fall back to the cached page or `/offline`. API and socket traffic (another origin) is never cached.
- It is registered only in production builds.

**A-037 — Error tracking** · 2026-12-08
`@seep/shared/telemetry` builds Sentry-format envelopes (pure). The backend `ErrorReporter` (`SENTRY_DSN`) and
browser reporter (`NEXT_PUBLIC_SENTRY_DSN`) POST them, fire-and-forget, to Sentry or a compatible service such as
GlitchTip. No SDK dependency; nothing is sent unless a DSN is set. They are hooked into:

- the backend: 500s, socket handler failures, room tick and bot failures, unhandled rejections
- the browser: window errors, unhandled rejections, and the route error boundary

**A-038 — Table rendering performance** · 2026-12-08
The turn countdown (10 Hz) and emote bubbles used to live in `GameTable`, so the whole table re-rendered about 12
times a second. Now `SeatTimerRing`, `TurnSeconds` (with the tick sound) and `EmoteBubble` subscribe to their own
store slices and tick on their own. `GameTable` reads the store through a shallow selector, so chat no longer
re-renders the table. `PlayerSeat`, `Floor`, `MyHand` and `ScorePanel` are memoized with stable callbacks and
memoized vectors.

**A-039 — Accessibility** · 2026-12-08

- An automated axe-core audit (WCAG 2.0/2.1 A and AA, colour contrast included) runs in Playwright on landing,
  sign-in, how-to-play, leaderboard, lobby, room lobby and the live game table.
- Interactive cards and house piles are named by visually hidden text, with their artwork `aria-hidden`; static
  cards are `role="img"` with a label.
- A "Skip to content" link, keyboard play, reduced motion and the four-colour deck are already in place.

**A-040 — Single-origin production deployment** · 2026-12-08
Production serves everything from one origin behind Caddy: `/api/*` → backend replicas (prefix stripped),
`/socket.io/*` → backend replicas, everything else → Next.js. This keeps auth cookies first-party, so the `/admin`
middleware can read them. The frontend is built with `NEXT_PUBLIC_API_URL=/api` and an empty
`NEXT_PUBLIC_SOCKET_URL` (same origin). The backend's `COOKIE_PATH_PREFIX=/api` keeps the refresh cookie scoped to
`/api/auth`, the path the browser actually sees.

**A-041 — Two replicas without required stickiness** · 2026-12-08
Rooms, locks, timers and broadcasts already live in Redis (Socket.IO Redis adapter), so any replica can serve any
player. The client connects WebSocket-first, so no stickiness is needed. Caddy still sets a `seep_lb` cookie so a
long-polling fallback stays on one replica. `backend/tests/multi-instance.test.ts` plays a full match with players
split across two instances.

**A-042 — Production secrets are enforced** · 2026-12-08
With `NODE_ENV=production`, the backend refuses to start if the JWT secrets are the dev defaults, shorter than 32
characters, or equal to each other (`backend/tests/env.test.ts`).

**A-043 — Migrations and backups** · 2026-12-08
A one-shot `migrate` service runs `prisma migrate deploy` on every `up`, and both backends depend on it completing
successfully. Backups are a nightly host `pg_dump` cron (see `docs/DEPLOY.md` §5), not part of the stack.

**A-044 — CI** · 2026-12-08
GitHub Actions runs install → lint (ESLint + Prettier) → typecheck → unit/integration tests (Postgres and Redis
service containers) → build, then a separate job runs the Playwright E2E suite. It also builds both Docker images.
A post-deploy smoke suite (`frontend/e2e-deployed`) plays a deal and checks `/admin` against a running stack.
