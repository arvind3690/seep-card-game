/** Shared constants, REST response shapes and Socket.IO event contracts (docs/API.md). */
import type { TableMode, RuleConfig } from '../engine/config';
import type { GameEvent, Move, PlayerId, RuleErrorCode, Seat, Side } from '../engine/types';
import type { PublicMatchView } from '../engine/redact';

export type { TableMode } from '../engine/config';
export { PLAYERS_PER_MODE } from '../engine/config';

export const APP_NAME = 'Seep';
export const ROOM_CODE_LENGTH = 6;

/**
 * Header every state-changing REST request must carry when it authenticates with cookies (CSRF defence: a custom
 * header forces a CORS preflight, which only the web app's origin passes).
 */
export const CSRF_HEADER = 'x-seep-csrf';

export const DEFAULT_PORTS = {
  frontend: 3000,
  backend: 4000,
} as const;

// ---------------------------------------------------------------------------------------------------------------
// Users / REST
// ---------------------------------------------------------------------------------------------------------------

export type UserRole = 'USER' | 'ADMIN';

export interface UserStats {
  gamesPlayed: number;
  gamesWon: number;
  seeps: number;
  bestDeal: number;
}

/** The signed-in user (GET /me). */
export interface MeResponse {
  id: string;
  username: string;
  email: string | null;
  isGuest: boolean;
  role: UserRole;
  avatar: string;
  chips: number;
  stats: UserStats;
  /** True when the daily free virtual chips can be claimed now. */
  canClaimDaily: boolean;
  /** Next time (ISO) the daily chips can be claimed. */
  nextDailyClaimAt: string;
  createdAt: string;
}

export interface AuthResponse {
  user: MeResponse;
}

export interface PublicUser {
  id: string;
  username: string;
  avatar: string;
  isGuest: boolean;
}

export interface UserStatsResponse extends PublicUser {
  stats: UserStats;
  recentMatches: MatchSummary[];
}

export interface LeaderboardEntry extends PublicUser {
  rank: number;
  stats: UserStats;
  chips: number;
}

export interface MatchSummary {
  id: string;
  roomCode: string;
  mode: TableMode;
  status: MatchStatus;
  startedAt: string;
  endedAt: string | null;
  seat: Seat | null;
  won: boolean | null;
}

export type MatchStatus = 'IN_PROGRESS' | 'FINISHED' | 'ABANDONED';

export interface MatchPlayerInfo {
  seat: Seat;
  side: Side;
  playerId: PlayerId;
  userId: string | null;
  username: string;
  isBot: boolean;
  won: boolean | null;
}

export interface ReplayMove {
  dealIndex: number;
  seq: number;
  playerId: PlayerId;
  move: Move;
  source: MoveSource;
  at: string;
}

export type MoveSource = 'PLAYER' | 'TIMEOUT' | 'BOT';

/** GET /matches/:id — history plus everything needed for `replay(config, players, seed, moves)`. */
export interface MatchDetailResponse {
  id: string;
  roomCode: string;
  status: MatchStatus;
  config: { mode: TableMode; rules: RuleConfig };
  players: MatchPlayerInfo[];
  /** Engine player ids by seat. */
  playerIds: PlayerId[];
  /** Only revealed once the match is over (the seed determines every hidden card). */
  seed: string | null;
  result: MatchResult | null;
  deals: { index: number; scores: unknown }[];
  /** Only included once the match is over. */
  moves: ReplayMove[];
  startedAt: string;
  endedAt: string | null;
}

export interface MatchResult {
  winnerSide: Side;
  lead: number;
  totals: number[];
  baazisWon: number[];
  deals: number;
}

export interface DailyClaimResponse {
  amount: number;
  chips: number;
  nextDailyClaimAt: string;
}

export type RoomVisibility = 'PUBLIC' | 'PRIVATE';
export type RoomStatus = 'LOBBY' | 'PLAYING' | 'FINISHED' | 'CLOSED';
export type BotLevel = 'easy' | 'medium' | 'hard';

// ---------------------------------------------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------------------------------------------

export interface SeatView {
  seat: Seat;
  /** FOUR: team 0 = seats 0 & 2, team 1 = seats 1 & 3. Solo modes: side = seat. */
  side: Side;
  kind: 'EMPTY' | 'HUMAN' | 'BOT';
  userId: string | null;
  /** Engine player id for this seat (user id, or the bot id). */
  playerId: string | null;
  username: string | null;
  avatar: string | null;
  botLevel: BotLevel | null;
  ready: boolean;
  connected: boolean;
  /** A bot is playing this human's seat (timeouts or disconnect) until they come back. */
  botControlled: boolean;
}

export interface RoomView {
  code: string;
  hostId: string;
  mode: TableMode;
  rules: RuleConfig;
  visibility: RoomVisibility;
  status: RoomStatus;
  turnTimerSeconds: number;
  seats: SeatView[];
  /** FOUR only: [[0, 2], [1, 3]]. Empty in solo modes. */
  teams: Seat[][];
  spectatorCount: number;
  matchId: string | null;
  rematchVotes: string[];
  createdAt: string;
}

/** GET /rooms (public lobby list) entries. */
export interface RoomListItem {
  code: string;
  mode: TableMode;
  status: RoomStatus;
  hostName: string;
  seatsTaken: number;
  seatsTotal: number;
  humans: number;
  bots: number;
  spectatorCount: number;
  createdAt: string;
}

export interface CreateRoomResponse {
  room: RoomView;
  shareUrl: string;
}

// ---------------------------------------------------------------------------------------------------------------
// Socket.IO contracts
// ---------------------------------------------------------------------------------------------------------------

export type RoomErrorCode =
  | 'UNAUTHORIZED'
  | 'BANNED'
  | 'INVALID_PAYLOAD'
  | 'RATE_LIMITED'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_CLOSED'
  | 'ROOM_FULL'
  | 'ROOM_PRIVATE'
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'NOT_SEATED'
  | 'INVALID_SEAT'
  | 'SEAT_TAKEN'
  | 'ALREADY_SEATED'
  | 'KICKED'
  | 'GAME_IN_PROGRESS'
  | 'NO_GAME'
  | 'SEATS_NOT_FILLED'
  | 'PLAYERS_NOT_READY'
  | 'SWAP_NOT_FOUND'
  | 'MAINTENANCE'
  | 'INTERNAL';

export type ServerErrorCode = RoomErrorCode | RuleErrorCode;

export interface ErrorPayload {
  code: ServerErrorCode;
  message: string;
  actionId?: string;
}

export type AckResult<T = undefined> =
  | { ok: true; duplicate?: boolean; data?: T }
  | { ok: false; code: ServerErrorCode; message: string };
export type Ack<T = undefined> = (result: AckResult<T>) => void;

export interface GameEventsPayload {
  matchId: string;
  dealIndex: number;
  /** Per-match counter so clients can drop stale batches. */
  seq: number;
  events: GameEvent[];
}

export interface TurnTimerPayload {
  seat: Seat;
  /** Epoch ms when the server auto-plays, or null when no timer runs (bot turn). */
  endsAt: number | null;
  durationMs: number;
}

export interface ChatMessage {
  id: string;
  kind: 'text' | 'emote' | 'system';
  userId: string | null;
  username: string;
  seat: Seat | null;
  text: string;
  at: number;
}

export interface PresencePayload {
  userId: string;
  seat: Seat | null;
  connected: boolean;
  botControlled: boolean;
}

export interface MatchEndedPayload {
  matchId: string;
  winnerSide: Side;
  winners: PlayerId[];
  result: MatchResult;
}

export interface SwapRequestPayload {
  requestId: string;
  fromUserId: string;
  fromUsername: string;
  fromSeat: Seat;
  toSeat: Seat;
}

export interface RoomClosedPayload {
  code: string;
  reason: 'IDLE' | 'KICKED' | 'ADMIN';
}

/** The server always validates payloads; the types here describe the well-formed shape. */
export interface ClientToServerEvents {
  'client:ping': (ack: (payload: { pong: true; at: string }) => void) => void;
  'room:join': (payload: { code: string; spectate?: boolean }, ack?: Ack<RoomView>) => void;
  'room:leave': (payload: { actionId?: string }, ack?: Ack) => void;
  'seat:take': (payload: { seat: Seat; actionId?: string }, ack?: Ack) => void;
  'seat:swap': (
    payload: { seat: Seat; actionId?: string },
    ack?: Ack<{ requestId?: string }>,
  ) => void;
  'seat:swapRespond': (payload: { requestId: string; accept: boolean }, ack?: Ack) => void;
  'room:ready': (payload: { ready: boolean; actionId?: string }, ack?: Ack) => void;
  'room:addBot': (payload: { seat: Seat; level?: BotLevel; actionId?: string }, ack?: Ack) => void;
  'room:removeBot': (payload: { seat: Seat; actionId?: string }, ack?: Ack) => void;
  'room:kick': (payload: { userId: string; actionId?: string }, ack?: Ack) => void;
  'room:updateConfig': (
    payload: {
      rules?: Partial<RuleConfig>;
      visibility?: RoomVisibility;
      turnTimerSeconds?: number;
      actionId?: string;
    },
    ack?: Ack,
  ) => void;
  'game:start': (payload: { actionId?: string }, ack?: Ack<{ matchId: string }>) => void;
  'game:bid': (payload: { value: number; actionId: string }, ack?: Ack) => void;
  'game:move': (payload: { move: Move; actionId: string }, ack?: Ack) => void;
  'game:rematch': (payload: { actionId?: string }, ack?: Ack) => void;
  'game:resume': (payload: { actionId?: string }, ack?: Ack) => void;
  'chat:send': (payload: { text: string; actionId?: string }, ack?: Ack) => void;
  'emote:send': (payload: { emote: string; actionId?: string }, ack?: Ack) => void;
}

export interface ServerToClientEvents {
  'server:hello': (payload: { message: string; userId: string }) => void;
  'room:state': (room: RoomView) => void;
  'room:closed': (payload: RoomClosedPayload) => void;
  'room:kicked': (payload: { code: string }) => void;
  'seat:swapRequested': (payload: SwapRequestPayload) => void;
  'game:view': (view: PublicMatchView & { matchId: string }) => void;
  'game:events': (payload: GameEventsPayload) => void;
  'game:error': (payload: ErrorPayload) => void;
  'turn:timer': (payload: TurnTimerPayload) => void;
  'chat:message': (message: ChatMessage) => void;
  'presence:update': (payload: PresencePayload) => void;
  'match:ended': (payload: MatchEndedPayload) => void;
}

export * from './admin';
