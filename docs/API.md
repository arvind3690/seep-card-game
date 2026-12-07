# API

The backend listens on `http://localhost:4000` by default. Every REST body and socket payload is validated with the
Zod schemas in `shared/src/schemas` (`api.ts`, `socket.ts`, `engine.ts`). Response and event types live in
`shared/src/types`.

## Conventions

- **Auth:** `POST /auth/guest|register|login` set two httpOnly cookies: `seep_at` (access JWT, 15 min, path `/`) and
  `seep_rt` (opaque refresh token, 30 days, path `/auth`, rotated on every refresh; reusing a rotated token revokes
  the whole session family). A `Authorization: Bearer <access>` header is also accepted.
- **Errors:** `{ error: { code, message, details? } }` with an HTTP status. Codes: `INVALID_PAYLOAD` (400),
  `UNAUTHORIZED` (401), `INVALID_CREDENTIALS` (401), `BANNED` (403), `NOT_FOUND` / `ROOM_NOT_FOUND` (404),
  `EMAIL_TAKEN` / `ALREADY_CLAIMED` (409), `RATE_LIMITED` (429), `MAINTENANCE` (503), `INTERNAL` (500), plus engine
  codes such as `VARIANT_NOT_SUPPORTED`.
- **Rate limits (Redis):** 300 req/min per IP globally, 20 req/min on `/auth/*` (env `RATE_LIMIT_*`).

## REST

| Method | Path               | Auth   | Body / query                                                         | Response                                                                                                                        |
| ------ | ------------------ | ------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/health`          | —      | —                                                                    | `{ status, service, time }`                                                                                                     |
| POST   | `/auth/guest`      | —      | `{ nickname }`                                                       | 201 `AuthResponse` + cookies                                                                                                    |
| POST   | `/auth/register`   | opt.   | `{ username, email, password }` (upgrades a signed-in guest)         | 201 `AuthResponse` + cookies                                                                                                    |
| POST   | `/auth/login`      | —      | `{ email, password }`                                                | `AuthResponse` + cookies                                                                                                        |
| POST   | `/auth/refresh`    | cookie | — (uses `seep_rt`)                                                   | `AuthResponse` + rotated cookies                                                                                                |
| POST   | `/auth/logout`     | cookie | —                                                                    | 204, cookies cleared                                                                                                            |
| GET    | `/me`              | yes    | —                                                                    | `MeResponse`                                                                                                                    |
| PATCH  | `/me`              | yes    | `{ username?, avatar? }`                                             | `MeResponse`                                                                                                                    |
| POST   | `/me/daily-chips`  | yes    | — (once per UTC day; **virtual chips only**)                         | `DailyClaimResponse` / 409                                                                                                      |
| POST   | `/rooms`           | yes    | `{ mode: FOUR\|THREE\|TWO, rules?, visibility?, turnTimerSeconds? }` | 201 `CreateRoomResponse` (`room`, `shareUrl`)                                                                                   |
| GET    | `/rooms`           | —      | —                                                                    | `{ rooms: RoomListItem[] }` (public rooms with someone connected)                                                               |
| GET    | `/rooms/:code`     | —      | —                                                                    | `{ room: RoomView }`                                                                                                            |
| GET    | `/users/:id/stats` | —      | —                                                                    | `UserStatsResponse` (last 20 matches)                                                                                           |
| GET    | `/leaderboard`     | —      | `?limit=20&offset=0`                                                 | `{ entries: LeaderboardEntry[] }`                                                                                               |
| GET    | `/matches/:id`     | —      | —                                                                    | `MatchDetailResponse` — `seed` and `moves` only once the match is over, so `replay(config, playerIds, seed, moves)` rebuilds it |

### Public status and reports

| Method | Path       | Auth | Body                                                                                     | Response                                                   |
| ------ | ---------- | ---- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| GET    | `/status`  | —    | —                                                                                        | `PublicStatus` (`maintenanceMode`, active `announcements`) |
| POST   | `/reports` | yes  | `{ targetUserId, reason: CHAT_ABUSE \| CHEATING \| NAME \| OTHER, details?, roomCode? }` | 201 `{ id }` (10 per hour)                                 |

### Admin (role ADMIN only)

Every `/admin/*` route requires a signed-in user whose **database** role is `ADMIN` and who is not banned (401 when
signed out, 403 otherwise). Every mutation writes an `AdminAuditLog` row. Lists return `Paged<T> = { items, total }`
with `limit` (≤ 200) and `offset`.

| Method | Path                         | Body / query                                                                                                                | Notes                                                                                                                                          |
| ------ | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/dashboard`           | —                                                                                                                           | `AdminDashboard`: online users, active rooms, games today/7d/30d, per-day series, avg match length, seeps per deal, bot seat share, mode split |
| GET    | `/admin/rooms`               | —                                                                                                                           | live rooms from Redis (`AdminRoomRow[]`)                                                                                                       |
| POST   | `/admin/rooms/:code/close`   | —                                                                                                                           | force close; a running match becomes ABANDONED; clients get `room:closed { reason: 'ADMIN' }`                                                  |
| GET    | `/admin/users`               | `?q&role&banned&guest&limit&offset`                                                                                         | search by name, email or id                                                                                                                    |
| GET    | `/admin/users/:id`           | —                                                                                                                           | profile + chip ledger (50) + matches (30) + report count                                                                                       |
| POST   | `/admin/users/:id/chips`     | `{ amount (≠ 0), reason }`                                                                                                  | virtual chips; never below 0; ledger reason `ADMIN_ADJUST`                                                                                     |
| POST   | `/admin/users/:id/ban`       | `{ hours \| null (permanent), reason }`                                                                                     | revokes sessions and disconnects sockets; not yourself                                                                                         |
| POST   | `/admin/users/:id/unban`     | `{ reason? }`                                                                                                               |                                                                                                                                                |
| POST   | `/admin/users/:id/reset`     | `{ username?: true, avatar?: true }`                                                                                        | name → `Player-XXXX`, avatar → default                                                                                                         |
| POST   | `/admin/users/:id/role`      | `{ role: USER \| ADMIN, reason }`                                                                                           | no self-demotion; guests cannot be admins                                                                                                      |
| GET    | `/admin/matches`             | `?userId&roomCode&status&from&to&limit&offset`                                                                              | `AdminMatchRow`                                                                                                                                |
| GET    | `/admin/matches/:id`         | —                                                                                                                           | `MatchDetailResponse` incl. seed and moves even while running (replay, JSON export)                                                            |
| GET    | `/admin/reports`             | `?status=OPEN \| RESOLVED \| DISMISSED`                                                                                     |                                                                                                                                                |
| POST   | `/admin/reports/:id/resolve` | `{ status: RESOLVED \| DISMISSED, resolution? }`                                                                            |                                                                                                                                                |
| GET    | `/admin/settings`            | —                                                                                                                           | `AdminSettings`                                                                                                                                |
| PUT    | `/admin/settings`            | partial `{ turnTimerSeconds, reconnectGraceSeconds, dailyChipAmount, maintenanceMode, defaultRules: { FOUR, THREE, TWO } }` | default rules apply to new rooms; maintenance makes `POST /rooms` return 503                                                                   |
| GET    | `/admin/announcements`       | —                                                                                                                           |                                                                                                                                                |
| POST   | `/admin/announcements`       | `{ message ≤ 280, active?, endsAt? }`                                                                                       | 201                                                                                                                                            |
| PATCH  | `/admin/announcements/:id`   | `{ message?, active?, endsAt? }`                                                                                            |                                                                                                                                                |
| DELETE | `/admin/announcements/:id`   | —                                                                                                                           | 204                                                                                                                                            |
| GET    | `/admin/audit`               | `?action (prefix)&limit&offset`                                                                                             | `AuditEntry`                                                                                                                                   |

Admins may also `room:join` any room with `spectate: true` (including private rooms) for a read-only view.

## Socket.IO

Connect to the backend origin (path `/socket.io`). The handshake is authenticated with the `seep_at` cookie (or
`auth: { token }`); failures reject the connection with `UNAUTHORIZED` or `BANNED`. Servers share rooms through
the Redis adapter.

Every client → server event takes an optional ack callback that receives
`{ ok: true, data?, duplicate? } | { ok: false, code, message }`. Failures are also emitted as `game:error`.
Intents that carry an `actionId` are idempotent: a repeated `actionId` is acked with `{ ok: true, duplicate: true }`
and ignored. `game:bid` and `game:move` require one. Socket intents are rate limited per user (80 per 10 s; chat and
emotes 8 per 10 s).

### Client → server

| Event               | Payload                                      | Who / when                                                                                                                                                             |
| ------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client:ping`       | ack → `{ pong: true, at }`                   | anyone                                                                                                                                                                 |
| `room:join`         | `{ code, spectate? }` → ack `RoomView`       | Joins/rejoins. Seated players get their seat and view back; newcomers take the first free seat in the lobby, otherwise watch (public rooms only). One room per socket. |
| `room:leave`        | `{ actionId? }`                              | Lobby: frees the seat. Mid-match: a bot plays the seat until the player rejoins.                                                                                       |
| `seat:take`         | `{ seat }`                                   | lobby, any member, empty seat                                                                                                                                          |
| `seat:swap`         | `{ seat }` → ack `{ requestId? }`            | lobby. Empty seat: move. Bot seat: host only. Human seat: sends `seat:swapRequested` to them (expires after 60 s).                                                     |
| `seat:swapRespond`  | `{ requestId, accept }`                      | the asked player                                                                                                                                                       |
| `room:ready`        | `{ ready }`                                  | seated players (reset on any seat/config change)                                                                                                                       |
| `room:addBot`       | `{ seat, level: easy\|medium\|hard }`        | host, lobby                                                                                                                                                            |
| `room:removeBot`    | `{ seat }`                                   | host, lobby                                                                                                                                                            |
| `room:kick`         | `{ userId }`                                 | host, lobby; the user cannot rejoin                                                                                                                                    |
| `room:updateConfig` | `{ rules?, visibility?, turnTimerSeconds? }` | host, lobby                                                                                                                                                            |
| `game:start`        | `{}` → ack `{ matchId }`                     | host; every seat filled and every other human ready                                                                                                                    |
| `game:bid`          | `{ value: 9–13, actionId }`                  | the bidder                                                                                                                                                             |
| `game:move`         | `{ move: Move, actionId }`                   | the player to act                                                                                                                                                      |
| `game:resume`       | `{}`                                         | a seated player whose seat a bot is playing                                                                                                                            |
| `game:rematch`      | `{}`                                         | seated players after `match:ended`; when every seated human votes, a new match starts (or the lobby reopens if seats are empty)                                        |
| `chat:send`         | `{ text ≤ 200 }`                             | room members; control characters stripped                                                                                                                              |
| `emote:send`        | `{ emote }`                                  | room members                                                                                                                                                           |

### Server → client

| Event                | Payload                                                      | Sent to                                             |
| -------------------- | ------------------------------------------------------------ | --------------------------------------------------- |
| `server:hello`       | `{ message, userId }`                                        | the socket, on connect                              |
| `room:state`         | `RoomView` (no hidden game data)                             | everyone in the room                                |
| `room:closed`        | `{ code, reason: IDLE\|KICKED\|ADMIN }`                      | everyone in the room                                |
| `room:kicked`        | `{ code }`                                                   | the kicked user                                     |
| `seat:swapRequested` | `SwapRequestPayload`                                         | the asked player                                    |
| `game:view`          | `PublicMatchView & { matchId }` from `redactFor`             | each player (own view), spectators (spectator view) |
| `game:events`        | `{ matchId, dealIndex, seq, events }` from `redactEventsFor` | each player / spectators                            |
| `game:error`         | `{ code, message, actionId? }`                               | the socket that sent the intent                     |
| `turn:timer`         | `{ seat, endsAt \| null, durationMs }`                       | everyone (`endsAt: null` = bot to act)              |
| `chat:message`       | `ChatMessage`                                                | everyone in the room                                |
| `presence:update`    | `{ userId, seat, connected, botControlled }`                 | everyone in the room                                |
| `match:ended`        | `{ matchId, winnerSide, winners, result }`                   | everyone in the room                                |

`game:view.legalMoves` is only filled for the player whose turn it is. Other hands are counts only, face-down floor
and reserve cards are hidden, and the deck order and seed are never sent.

### Room lifecycle

`POST /rooms` (creator is host in seat 0) → `room:join` → lobby (seats, bots, ready, config) → `game:start` →
`PLAYING` (turn timer, auto-move on timeout, bot takeover after 2 timeouts in a row or when the reconnect grace
runs out) → `match:ended` (`FINISHED`) → `game:rematch` or leave. A room with no connected human is closed after
`ROOM_IDLE_MINUTES` (default 5).

## CSRF and origins

Every POST/PUT/PATCH/DELETE that authenticates with cookies must send the header `x-seep-csrf: 1`; Bearer-token
clients are exempt. A request whose `Origin` is not one of `CORS_ORIGIN` (comma-separated) is refused with 403, and
so is a Socket.IO handshake from a foreign origin. `POST /rooms` is limited per user (`RATE_LIMIT_ROOMS_PER_MIN`).
Admin settings also include `profanityFilter` (boolean).
