import type { BotMemory } from '../bots/types';
import {
  seatCount,
  sideOf,
  type BotLevel,
  type MatchState,
  type RoomStatus,
  type RoomView,
  type RoomVisibility,
  type RuleConfig,
  type Seat,
  type SeatView,
  type TableMode,
} from '@seep/shared';

/** Live room state stored in Redis (JSON). Contains hidden game state — never send it to clients. */
export interface SeatState {
  kind: 'EMPTY' | 'HUMAN' | 'BOT';
  userId: string | null;
  /** Engine player id: the user id for humans, a generated id for bots. */
  playerId: string | null;
  username: string | null;
  avatar: string | null;
  botLevel: BotLevel | null;
  ready: boolean;
  /** Human seat currently played by a bot (2 timeouts in a row, left mid-match, or grace expired). */
  botControlled: boolean;
  /** Consecutive turn timeouts. */
  timeouts: number;
}

export interface MemberState {
  userId: string;
  username: string;
  avatar: string;
  connected: boolean;
  /** Set when the last socket dropped; cleared when the reconnect grace has been handled. */
  disconnectedAt: number | null;
}

export interface SwapRequest {
  id: string;
  fromUserId: string;
  fromSeat: Seat;
  toSeat: Seat;
  at: number;
}

export interface GameRecord {
  matchId: string;
  state: MatchState;
  /** Database id of the current Deal row. */
  dealDbId: string | null;
  /** MoveLog sequence within the current deal. */
  moveSeq: number;
  /** game:events batch counter. */
  eventSeq: number;
  turnDeadline: { seat: Seat; endsAt: number } | null;
  botAt: number | null;
  /** A bot decision is being computed outside the room lock; the result only applies if this still matches. */
  botThinking: { seat: Seat; dealIndex: number; moveSeq: number; since: number } | null;
  /** Public memory for bots (cards captured face up this deal). Never sent to clients. */
  botMemory: BotMemory;
  /** When to start the next deal / second half. */
  phaseAt: number | null;
  seepsBySeat: number[];
}

export interface RoomRecord {
  code: string;
  dbId: string;
  hostId: string;
  mode: TableMode;
  rules: RuleConfig;
  visibility: RoomVisibility;
  status: RoomStatus;
  turnTimerSeconds: number;
  createdAt: number;
  seats: SeatState[];
  members: Record<string, MemberState>;
  kicked: string[];
  rematchVotes: string[];
  swapRequests: SwapRequest[];
  game: GameRecord | null;
  /** When the last connected human left (idle cleanup timer), or null while someone is connected. */
  emptySince: number | null;
  botCounter: number;
}

export const ROOM_CHANNEL = (code: string): string => `r:${code}`;
export const USER_CHANNEL = (code: string, userId: string): string => `ru:${code}:${userId}`;
export const SPECTATOR_CHANNEL = (code: string): string => `rs:${code}`;

export const MAX_MEMBERS = 60;
export const SWAP_REQUEST_TTL_MS = 60_000;

export function emptySeat(): SeatState {
  return {
    kind: 'EMPTY',
    userId: null,
    playerId: null,
    username: null,
    avatar: null,
    botLevel: null,
    ready: false,
    botControlled: false,
    timeouts: 0,
  };
}

export function newRoomRecord(input: {
  code: string;
  dbId: string;
  host: { id: string; username: string; avatar: string };
  mode: TableMode;
  rules: RuleConfig;
  visibility: RoomVisibility;
  turnTimerSeconds: number;
  now: number;
}): RoomRecord {
  const seats = Array.from({ length: seatCount(input.mode) }, emptySeat);
  seats[0] = {
    ...emptySeat(),
    kind: 'HUMAN',
    userId: input.host.id,
    playerId: input.host.id,
    username: input.host.username,
    avatar: input.host.avatar,
  };
  return {
    code: input.code,
    dbId: input.dbId,
    hostId: input.host.id,
    mode: input.mode,
    rules: input.rules,
    visibility: input.visibility,
    status: 'LOBBY',
    turnTimerSeconds: input.turnTimerSeconds,
    createdAt: input.now,
    seats,
    members: {
      [input.host.id]: {
        userId: input.host.id,
        username: input.host.username,
        avatar: input.host.avatar,
        connected: false,
        disconnectedAt: input.now,
      },
    },
    kicked: [],
    rematchVotes: [],
    swapRequests: [],
    game: null,
    emptySince: input.now,
    botCounter: 0,
  };
}

export function seatOfUser(room: RoomRecord, userId: string): Seat {
  return room.seats.findIndex((s) => s.kind === 'HUMAN' && s.userId === userId);
}

export function humanSeats(room: RoomRecord): SeatState[] {
  return room.seats.filter((s) => s.kind === 'HUMAN');
}

export function spectatorIds(room: RoomRecord): string[] {
  return Object.keys(room.members).filter((id) => seatOfUser(room, id) === -1);
}

export function hasConnectedHuman(room: RoomRecord): boolean {
  return Object.values(room.members).some((m) => m.connected);
}

export function toRoomView(room: RoomRecord): RoomView {
  const seats: SeatView[] = room.seats.map((s, seat) => ({
    seat,
    side: sideOf(room.mode, seat),
    kind: s.kind,
    userId: s.userId,
    playerId: s.playerId,
    username: s.username,
    avatar: s.avatar,
    botLevel: s.botLevel,
    ready: s.kind === 'BOT' ? true : s.ready,
    connected:
      s.kind === 'BOT' ? true : s.userId !== null && room.members[s.userId]?.connected === true,
    botControlled: s.botControlled,
  }));
  return {
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    rules: structuredClone(room.rules),
    visibility: room.visibility,
    status: room.status,
    turnTimerSeconds: room.turnTimerSeconds,
    seats,
    teams:
      room.mode === 'FOUR'
        ? [
            [0, 2],
            [1, 3],
          ]
        : [],
    spectatorCount: spectatorIds(room).length,
    matchId: room.game?.matchId ?? null,
    rematchVotes: [...room.rematchVotes],
    createdAt: new Date(room.createdAt).toISOString(),
  };
}
