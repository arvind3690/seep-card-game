# Seep (seep-card-game) — Project Brief for Claude Code

You are building **Seep**, a real-time multiplayer web app for the North Indian card game **Seep** (also called Sweep / Sip / Shiv). Players create a room, share a code or link, friends join, and they play live in the browser. The app has three parts: a **player web app** and an **admin panel** (both in `frontend/`), and a **game backend** (`backend/`).

Read these files before writing any code, and re-read the relevant section whenever you touch game logic:

- `docs/RULES.md` — the authoritative game-rules spec. The engine must match it exactly.
- `docs/PHASES.md` — the build plan. Work one phase at a time and do not start the next phase until the current one meets its "Done when" checklist.

If anything in the rules is ambiguous, do NOT invent behaviour silently: pick the option named as the default in `docs/RULES.md`, make it a config flag if it's listed as configurable, and note it in `docs/DECISIONS.md`.

---

## Product summary

- Room-based multiplayer, like popular online card games: **Create Room** → get a 6-character code + share link → friends **Join** → seat selection → host starts.
- Supported table sizes: **4 players (2 fixed teams, partners sit opposite)**, **3 players (solo)**, **2 players (solo, reserve hands)**.
- Empty seats can be filled with **bots** (easy / medium / hard).
- **Virtual chips only.** No real money, no payments, no cash-out, no purchasable currency. The casino look is only an aesthetic. Show a small "For entertainment only — no real money" note in the footer.
- Look and feel: **premium modern casino** — dark green felt table, gold accents, smooth card animations, satisfying sounds, a big celebration on a Seep.
- Works on desktop and mobile browsers (landscape-first table on mobile, with a portrait fallback).

---

## Tech stack (use the latest stable versions)

**One git repo** (`seep-card-game`) with three **pnpm workspace** packages. **TypeScript strict everywhere.** Don't add Turborepo or any other monorepo tool beyond pnpm workspaces.

```
seep-card-game/
├─ frontend/          # Next.js (App Router), Tailwind CSS, shadcn/ui, Framer Motion, Zustand, socket.io-client
│  └─ src/
│     ├─ app/
│     │  ├─ (player)/ # landing, auth, lobby, room, game table, profile, leaderboard, how-to-play
│     │  └─ admin/    # ADMIN PANEL lives here — role-guarded routes, its own layout (TanStack Table, Recharts)
│     ├─ components/  (cards/, table/, ui/, admin/)
│     ├─ lib/         (api client, socket client)
│     └─ stores/
├─ backend/           # Node.js, Fastify (REST), Socket.IO (realtime), Prisma, PostgreSQL, Redis
│  ├─ src/
│  │  ├─ modules/     # auth, users, rooms, game, admin, chat, reports, settings
│  │  ├─ realtime/    # Socket.IO gateway, room manager, timers, presence
│  │  ├─ bots/        # bot players built on the shared engine (server-side only)
│  │  └─ server.ts
│  ├─ prisma/
│  └─ tests/
├─ shared/            # package "@seep/shared" — imported by frontend and backend via "workspace:*"
│  └─ src/
│     ├─ engine/      # PURE TypeScript Seep rules engine — no I/O, no framework, fully deterministic
│     ├─ schemas/     # Zod schemas for REST bodies and socket payloads (SOURCE OF TRUTH for contracts)
│     └─ types/       # socket event contracts, shared types, constants
├─ docs/              # RULES.md, PHASES.md, DECISIONS.md, API.md
├─ docker-compose.yml # postgres + redis for local dev (+ prod profile later)
├─ pnpm-workspace.yaml
├─ package.json       # root scripts: dev, build, test, lint, typecheck, db:migrate, db:seed
└─ CLAUDE.md
```

- **The admin panel is part of the frontend** under `/admin`. Next.js middleware blocks access unless the user's role is ADMIN, and the backend checks the role again on every admin API route and socket action. Admin code must not end up in the player bundles.
- **Legal-move hints:** the server includes `legalMoves` in the view of the player whose turn it is, and the UI uses them to highlight playable cards and targets. The frontend imports `@seep/shared` for types, schemas and pure helpers, but it never decides whether a move is legal.
- **Testing:** Vitest in shared (engine) and backend (bots, API, sockets), Playwright in the frontend (multi-browser multiplayer E2E against a locally running backend).
- **Validation:** every REST body and every socket payload is validated with the Zod schemas in `shared/src/schemas`.
- **Auth:** guest play (pick a nickname, get a guest account) + email/password sign-up. Server issues JWTs in httpOnly cookies, with access and refresh tokens. Admins are users with `role = ADMIN`.
- **Redis:** live room/game state, Socket.IO adapter (so the server can scale horizontally), rate limiting, presence.
- **PostgreSQL via Prisma:** users, rooms, matches, deals, full move logs (for replay), chip ledger, reports, bans, admin audit log, app settings.

---

## Non-negotiable engineering rules

1. **The server is authoritative.** Clients send *intents* (`bid`, `move`). The server validates them with the engine and broadcasts the result. The client never decides whether a move is legal.
2. **Never leak hidden information.** Each socket receives a *per-player redacted view*: own hand visible, other hands as card counts only, face-down floor/reserve cards hidden, deck order never sent. Write tests for this.
3. **The engine is pure and deterministic.** `applyMove(state, move) → { state, events }`. A seeded RNG is used for shuffling. A full match can be replayed from `seed + move list`.
4. **Engine first, heavily tested.** Every rule in `docs/RULES.md` gets at least one unit test (legal and illegal cases). Add property-based tests (fast-check): card conservation (always 52 cards), scoring totals always 100 per deal for the 100-point variant, no duplicate cards, and owners always hold a card matching each house they own.
5. The engine exposes `getLegalMoves(state, playerId)`. The server sends the result to the player whose turn it is so the UI can highlight playable cards and targets, and bots use it to choose moves.
6. **Turn timer** (configurable, default 30s). On timeout the server auto-plays a safe legal move. After 2 timeouts in a row, a bot takes over the seat until the player comes back.
7. **Reconnection:** a player who refreshes or drops gets their seat and full state back within a configurable grace period (default 90s).
8. Idempotent socket actions: every intent carries a client `actionId`, and duplicates are ignored.
9. No `any`. Use small modules and clear names. Keep game logic out of React components.
10. Use only original or CC0 assets. **Draw your own card faces as SVG components**, use free fonts (Google Fonts), and use CC0 or synthesized sounds. Do not copy any real casino's or app's branding.

---

## Visual design direction ("modern casino")

- **Palette:** deep felt green (`#0B3D2E` → `#0F5132` radial vignette), rich black (`#0A0A0A`), gold (`#D4AF37` / `#F5D67B` highlights), ivory card faces, card-suit red `#C1121F`.
- **Typography:** an elegant serif display font for headings and the logo (e.g. Cinzel or Playfair Display) plus a clean sans for UI (e.g. Inter).
- **Table:** oval felt table with a subtle noise texture, a padded leather/wood rail, and soft overhead spotlight lighting. Player seats sit around the rail with avatar, name, card count, team colour ring and turn-timer ring.
- **Floor area:** loose cards in the centre. **Houses** are shown as stacked piles with a gold badge for value (9–13), a "PAKKA" seal when cemented, and owner avatar chip(s).
- **Motion (Framer Motion):** cards dealt with arcs, a hover lift on playable cards, captured cards swept to the team's pile, a house build that snaps together. On a **SEEP**: gold particle burst, a "SEEP!" banner, a chip-stack sound and a brief screen glow.
- **Feedback:** legal targets glow gold when a card is selected. Illegal attempts get a gentle shake and a tooltip explaining the reason, using the engine's error code mapped to a friendly message.
- **Sound:** deal, place, capture, seep, your-turn chime, timer tick in the last 5s. Master volume and mute are remembered per user.
- **Accessibility:** keyboard play (arrow keys + enter), a colour-blind-safe suit option (four-colour deck toggle), and reduced-motion support.

---

## Working style

- Before each phase, write a short plan in your reply, then implement, then run tests/lint/typecheck and fix everything before saying the phase is done.
- Commit at the end of each phase with a clear message. There is one git repo at the root.
- Keep `docs/DECISIONS.md` updated with any rule interpretation or architecture choice.
- Keep `docs/API.md` updated with REST endpoints and socket events.
- `.env.example` files for every app. Never commit real secrets.
