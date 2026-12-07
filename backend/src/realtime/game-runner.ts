/**
 * Drives the engine for one room: start a match, apply moves (human, timeout, bot), advance between deals and
 * halves, and emit per-viewer redacted views/events. Every function runs inside a locked room mutation.
 */
import {
  applyMove,
  createMatch,
  createMatchConfig,
  redactEventsFor,
  redactFor,
  RuleError,
  SPECTATOR,
  seatsOfSide,
  startDealWithEvents,
  startSecondHalfWithEvents,
  type GameEvent,
  type MatchState,
  type Move,
  type MoveSource,
  type PlayerId,
  type Seat,
  type Viewer,
} from '@seep/shared';
import { emptyMemory, rememberEvents, safeMove, type BotInput, type BotLevel } from '../bots';
import { randomToken } from '../lib/ids';
import type { MatchRecorder } from '../modules/game/recorder';
import type { Outbox } from './outbox';
import {
  ROOM_CHANNEL,
  SPECTATOR_CHANNEL,
  USER_CHANNEL,
  type GameRecord,
  type RoomRecord,
} from './room-model';
import { RoomError } from './types';

export interface GameTiming {
  now: () => number;
  random: () => number;
  /** Turn timer for a room, in ms (already scaled). */
  turnMs: (room: RoomRecord) => number;
  botDelayMs: () => number;
  /** Hard bot thinking budget (ms). */
  hardBudgetMs: number;
  dealPauseMs: number;
}

export interface GameDeps {
  recorder: MatchRecorder;
  timing: GameTiming;
}

const ACTIVE_PHASES = new Set(['BIDDING', 'OPENING', 'PLAYING']);

export function requireGame(room: RoomRecord): GameRecord {
  if (!room.game || room.status !== 'PLAYING')
    throw new RoomError('NO_GAME', 'No game is running.');
  return room.game;
}

function playerIdAt(room: RoomRecord, seat: Seat): PlayerId {
  const id = room.seats[seat]?.playerId;
  if (!id) throw new Error(`Seat ${seat} has no player id`);
  return id;
}

/** Sends the current view (and optional events) to every seated human and to spectators. */
export function emitGame(room: RoomRecord, out: Outbox, events: readonly GameEvent[]): void {
  const g = room.game;
  if (!g) return;
  const state = g.state;
  const send = (channel: string, viewer: Viewer): void => {
    if (events.length > 0) {
      out.emit(channel, 'game:events', {
        matchId: g.matchId,
        dealIndex: state.dealIndex,
        seq: g.eventSeq,
        events: redactEventsFor(state, events, viewer),
      });
    }
    out.emit(channel, 'game:view', { ...redactFor(state, viewer), matchId: g.matchId });
  };
  for (const s of room.seats) {
    if (s.kind === 'HUMAN' && s.userId && s.playerId)
      send(USER_CHANNEL(room.code, s.userId), s.playerId);
  }
  send(SPECTATOR_CHANNEL(room.code), SPECTATOR);
  if (events.length > 0) g.eventSeq += 1;
}

/** Sets the turn timer or bot deadline for whoever is to act, and announces it. */
export function scheduleTurn(room: RoomRecord, out: Outbox, deps: GameDeps): void {
  const g = room.game;
  if (!g) return;
  g.turnDeadline = null;
  g.botAt = null;
  if (!ACTIVE_PHASES.has(g.state.phase)) return;
  const seat = g.state.turn;
  const s = room.seats[seat];
  const now = deps.timing.now();
  g.botThinking = null;
  if (!s || s.kind === 'BOT' || s.botControlled) {
    // The hard bot's thinking time is part of its human-like delay.
    const thinking = botLevelOf(room, seat) === 'hard' ? deps.timing.hardBudgetMs : 0;
    g.botAt = now + Math.max(0, deps.timing.botDelayMs() - thinking);
    out.emit(ROOM_CHANNEL(room.code), 'turn:timer', { seat, endsAt: null, durationMs: 0 });
    return;
  }
  const durationMs = deps.timing.turnMs(room);
  g.turnDeadline = { seat, endsAt: now + durationMs };
  out.emit(ROOM_CHANNEL(room.code), 'turn:timer', { seat, endsAt: now + durationMs, durationMs });
}

async function afterTransition(
  room: RoomRecord,
  out: Outbox,
  events: GameEvent[],
  deps: GameDeps,
): Promise<void> {
  const g = room.game;
  if (!g) return;
  emitGame(room, out, events);
  g.botMemory = rememberEvents(g.botMemory ?? emptyMemory(g.state.captured.length), events);
  for (const event of events) {
    if (event.type === 'SEEP') g.seepsBySeat[event.seat] = (g.seepsBySeat[event.seat] ?? 0) + 1;
    if (event.type === 'DEAL_ENDED' && g.dealDbId)
      await deps.recorder.endDeal(g.dealDbId, event.result);
  }
  g.phaseAt = null;
  const phase = g.state.phase;
  if (phase === 'DEAL_SCORED' || phase === 'HALF_BREAK') {
    g.turnDeadline = null;
    g.botAt = null;
    g.phaseAt = deps.timing.now() + deps.timing.dealPauseMs;
  } else if (phase === 'MATCH_OVER') {
    g.turnDeadline = null;
    g.botAt = null;
    await finishMatch(room, out, g.state, deps);
  } else {
    scheduleTurn(room, out, deps);
  }
}

async function beginDeal(room: RoomRecord, out: Outbox, deps: GameDeps): Promise<void> {
  const g = requireGame(room);
  const { state, events } = startDealWithEvents(g.state);
  g.state = state;
  g.dealDbId = await deps.recorder.startDeal(g.matchId, state.dealIndex);
  g.moveSeq = 0;
  await afterTransition(room, out, events, deps);
}

/** Creates the match from the current seats and deals the first hand. */
export async function startMatch(room: RoomRecord, out: Outbox, deps: GameDeps): Promise<string> {
  const players = room.seats.map((s, seat) => {
    if (s.kind === 'EMPTY' || !s.playerId)
      throw new RoomError('SEATS_NOT_FILLED', `Seat ${seat + 1} is empty.`);
    return s.playerId;
  });
  let state: MatchState;
  try {
    state = createMatch(createMatchConfig(room.mode, room.rules), players, randomToken(16));
  } catch (error) {
    if (error instanceof RuleError) throw new RoomError(error.code, error.message);
    throw error;
  }
  const matchId = await deps.recorder.createMatch(room, state);
  room.game = {
    matchId,
    state,
    dealDbId: null,
    moveSeq: 0,
    eventSeq: 0,
    turnDeadline: null,
    botAt: null,
    botThinking: null,
    botMemory: emptyMemory(state.captured.length),
    phaseAt: null,
    seepsBySeat: room.seats.map(() => 0),
  };
  room.status = 'PLAYING';
  room.rematchVotes = [];
  for (const s of room.seats) {
    s.timeouts = 0;
    s.ready = false;
    // Seats of humans who are away start under bot control; they take over again when they come back.
    s.botControlled =
      s.kind === 'HUMAN' && (!s.userId || room.members[s.userId]?.connected !== true);
  }
  out.roomChanged = true;
  await beginDeal(room, out, deps);
  return matchId;
}

/** Applies one move for a seat. Throws `RuleError` (converted by the caller) if the move is illegal. */
export async function playMove(
  room: RoomRecord,
  out: Outbox,
  seat: Seat,
  move: Move,
  source: MoveSource,
  deps: GameDeps,
): Promise<void> {
  const g = requireGame(room);
  const playerId = playerIdAt(room, seat);
  const { state, events } = applyMove(g.state, playerId, move);
  g.state = state;
  g.moveSeq += 1;
  if (g.dealDbId) {
    await deps.recorder.logMove({
      dealId: g.dealDbId,
      seq: g.moveSeq,
      playerId,
      move,
      events,
      source,
    });
  }
  await afterTransition(room, out, events, deps);
}

/** Starts the next deal or the second half once the pause after a scored deal / half break is over. */
export async function advancePhase(room: RoomRecord, out: Outbox, deps: GameDeps): Promise<void> {
  const g = requireGame(room);
  g.phaseAt = null;
  if (g.state.phase === 'DEAL_SCORED') {
    await beginDeal(room, out, deps);
  } else if (g.state.phase === 'HALF_BREAK') {
    const { state, events } = startSecondHalfWithEvents(g.state);
    g.state = state;
    await afterTransition(room, out, events, deps);
  }
}

/** Auto-plays a safe legal move for a human whose timer ran out. Two in a row hands the seat to a bot. */
export async function playTimeout(room: RoomRecord, out: Outbox, deps: GameDeps): Promise<void> {
  const g = requireGame(room);
  const seat = g.state.turn;
  const s = room.seats[seat];
  if (!s) return;
  s.timeouts += 1;
  if (s.timeouts >= 2 && s.kind === 'HUMAN') {
    s.botControlled = true;
    out.roomChanged = true;
    emitPresence(room, out, seat);
  }
  const move = safeMove(redactFor(g.state, playerIdAt(room, seat)));
  await playMove(room, out, seat, move, 'TIMEOUT', deps);
}

/** Level of the bot acting for a seat (a takeover bot for a human seat plays at medium). */
export function botLevelOf(room: RoomRecord, seat: Seat): BotLevel {
  const s = room.seats[seat];
  return s?.kind === 'BOT' ? (s.botLevel ?? 'medium') : 'medium';
}

/** What a bot needs to decide, captured under the room lock and decided outside it. */
export interface BotTask {
  code: string;
  seat: Seat;
  level: BotLevel;
  input: BotInput;
  key: { dealIndex: number; moveSeq: number };
}

/** Starts a bot turn: marks it as thinking and returns its redacted input (no hidden state). */
export function beginBotTurn(room: RoomRecord, deps: GameDeps): BotTask | null {
  const g = requireGame(room);
  g.botAt = null;
  if (!ACTIVE_PHASES.has(g.state.phase)) return null;
  const seat = g.state.turn;
  const key = { dealIndex: g.state.dealIndex, moveSeq: g.moveSeq };
  g.botThinking = { seat, ...key, since: deps.timing.now() };
  return {
    code: room.code,
    seat,
    level: botLevelOf(room, seat),
    input: {
      view: redactFor(g.state, playerIdAt(room, seat)),
      memory: g.botMemory ?? emptyMemory(g.state.captured.length),
    },
    key,
  };
}

/** Plays a bot's decision if the position has not changed since it started thinking. */
export async function finishBotTurn(
  room: RoomRecord,
  out: Outbox,
  task: BotTask,
  move: Move,
  deps: GameDeps,
): Promise<boolean> {
  const g = room.game;
  const t = g?.botThinking;
  if (
    !g ||
    room.status !== 'PLAYING' ||
    !t ||
    t.seat !== task.seat ||
    t.dealIndex !== task.key.dealIndex ||
    t.moveSeq !== task.key.moveSeq ||
    g.state.turn !== task.seat
  ) {
    return false;
  }
  g.botThinking = null;
  await playMove(room, out, task.seat, move, 'BOT', deps);
  return true;
}

export function emitPresence(room: RoomRecord, out: Outbox, seat: Seat): void {
  const s = room.seats[seat];
  if (!s || s.kind !== 'HUMAN' || !s.userId) return;
  out.emit(ROOM_CHANNEL(room.code), 'presence:update', {
    userId: s.userId,
    seat,
    connected: room.members[s.userId]?.connected === true,
    botControlled: s.botControlled,
  });
}

async function finishMatch(
  room: RoomRecord,
  out: Outbox,
  state: MatchState,
  deps: GameDeps,
): Promise<void> {
  const g = requireGame(room);
  const result = await deps.recorder.finishMatch(room, g.matchId, state, g.seepsBySeat);
  room.status = 'FINISHED';
  out.roomChanged = true;
  out.emit(ROOM_CHANNEL(room.code), 'match:ended', {
    matchId: g.matchId,
    winnerSide: result.winnerSide,
    winners: seatsOfSide(room.mode, result.winnerSide).map((seat) => playerIdAt(room, seat)),
    result,
  });
}
