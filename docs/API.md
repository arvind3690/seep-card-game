# API

The backend listens on `http://localhost:4000` by default. Every REST body and socket payload is validated with the
Zod schemas in `shared/src/schemas`. Socket event types live in `shared/src/types`.

## REST

| Method | Path      | Auth | Body | Response                                                  | Notes                                   |
| ------ | --------- | ---- | ---- | --------------------------------------------------------- | --------------------------------------- |
| GET    | `/health` | none | —    | `{ status: 'ok', service: 'seep-backend', time: string }` | Liveness check (`healthResponseSchema`) |

_Auth, rooms, profile and admin endpoints are added in Phase 2 and Phase 5._

## Socket.IO

Connect to the backend origin (default path `/socket.io`).

### Server → client

| Event          | Payload               | Notes                           |
| -------------- | --------------------- | ------------------------------- |
| `server:hello` | `{ message: string }` | Sent once on connect (scaffold) |

### Client → server

| Event         | Payload                                     | Notes                         |
| ------------- | ------------------------------------------- | ----------------------------- |
| `client:ping` | ack callback → `{ pong: true, at: string }` | Connectivity check (scaffold) |

_Room, game, chat and presence events are added in Phase 2._
