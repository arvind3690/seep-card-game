/**
 * Room lifecycle on top of the Redis room store: membership, seats, bots, host controls, game intents,
 * reconnect grace, turn timers and idle cleanup. Every mutation runs under the room lock and emits through an
 * Outbox that is flushed only after the new state is saved.
 */
import {
  createMatchConfig,
  redactFor,
  RuleError,
  SPECTATOR,
  type BotLevel,
  type Move,
  type RoomView,
  type RoomVisibility,
  type RuleConfig,
  type Seat,
  type TableMode,
} from '@seep/shared';
import { botName, decideBotMove, safeMove } from '../bots';
import type { AppContext } from '../context';
import { randomId } from '../lib/ids';
import type { MatchRecorder } from '../modules/game/recorder';
import {
  advancePhase,
  emitPresence,
  beginBotTurn,
  finishBotTurn,
  type BotTask,
  playMove,
  playTimeout,
  requireGame,
  scheduleTurn,
  startMatch,
  type GameDeps,
} from './game-runner';
import { Outbox, type EmitObserver } from './outbox';
import {
  emptySeat,
  hasConnectedHuman,
  MAX_MEMBERS,
  newRoomRecord,
  ROOM_CHANNEL,
  seatOfUser,
  SPECTATOR_CHANNEL,
  SWAP_REQUEST_TTL_MS,
  toRoomView,
  USER_CHANNEL,
  type RoomRecord,
} from './room-model';
import type { RoomStore } from './room-store';
import { RoomError, type Actor, type GameSocket, type RealtimeServer } from './types';

/** A bot that has been "thinking" this long (e.g. the server restarted mid-decision) is asked again. */
const BOT_THINK_TIMEOUT_MS = 10_000;

export interface RoomManagerOptions {
  ctx: AppContext;
  store: RoomStore;
  recorder: MatchRecorder;
  io: RealtimeServer;
  observer?: EmitObserver;
  random?: () => number;
}

type Mutation<T> = (room: RoomRecord, out: Outbox) => Promise<T> | T;

export class RoomManager {
  private readonly ctx: AppContext;
  private readonly store: RoomStore;
  private readonly recorder: MatchRecorder;
  private readonly io: RealtimeServer;
  private readonly observer: EmitObserver | undefined;
  private readonly random: () => number;
  private readonly timers = new Map<string, { at: number; handle: NodeJS.Timeout }>();
  private sweeper: NodeJS.Timeout | null = null;
  private closed = false;
  /** Mutations in flight, awaited on shutdown so Redis/Prisma are not closed under them. */
  private readonly inflight = new Set<Promise<unknown>>();
  readonly deps: GameDeps;

  constructor(options: RoomManagerOptions) {
    this.ctx = options.ctx;
    this.store = options.store;
    this.recorder = options.recorder;
    this.io = options.io;
    this.observer = options.observer;
    this.random = options.random ?? Math.random;
    const env = this.ctx.env;
    this.deps = {
      recorder: this.recorder,
      timing: {
        now: () => Date.now(),
        random: this.random,
        turnMs: (room) => Math.round(room.turnTimerSeconds * 1000 * env.TIMER_SCALE),
        hardBudgetMs: env.BOT_HARD_BUDGET_MS,
        botDelayMs: () => {
          const min = Math.min(env.BOT_DELAY_MIN_MS, env.BOT_DELAY_MAX_MS);
          const max = Math.max(env.BOT_DELAY_MIN_MS, env.BOT_DELAY_MAX_MS);
          return Math.round(min + this.random() * (max - min));
        },
        dealPauseMs: env.DEAL_PAUSE_MS,
      },
    };
  }

  private get graceMs(): number {
    // Admin-editable (cached settings snapshot, refreshed by the sweeper).
    return Math.round(
      this.ctx.settings.current().reconnectGraceSeconds * 1000 * this.ctx.env.TIMER_SCALE,
    );
  }

  private get idleMs(): number {
    return Math.round(this.ctx.env.ROOM_IDLE_MINUTES * 60_000 * this.ctx.env.TIMER_SCALE);
  }

  // -------------------------------------------------------------------------------------------------------------
  // Plumbing
  // -------------------------------------------------------------------------------------------------------------

  /** Locks the room, runs `fn`, saves (or deletes), flushes emits and re-arms the room's timer. */
  private async mutate<T>(code: string, fn: Mutation<T>): Promise<T> {
    const run = this.runMutation(code, fn);
    this.inflight.add(run);
    void run.catch(() => undefined).finally(() => this.inflight.delete(run));
    return run;
  }

  private async runMutation<T>(code: string, fn: Mutation<T>): Promise<T> {
    return this.store.withLock(code, async () => {
      const room = await this.store.get(code);
      if (!room) throw new RoomError('ROOM_NOT_FOUND', 'Room not found.');
      const out = new Outbox();
      const result = await fn(room, out);
      if (out.deleted) {
        await this.store.delete(code);
      } else {
        this.touchIdle(room);
        if (out.roomChanged) out.emit(ROOM_CHANNEL(code), 'room:state', toRoomView(room));
        await this.store.save(room);
      }
      out.flush(this.io, room, this.observer);
      if (out.deleted) this.clearTimer(code);
      else this.arm(room);
      return result;
    });
  }

  private touchIdle(room: RoomRecord): void {
    if (hasConnectedHuman(room)) room.emptySince = null;
    else room.emptySince ??= Date.now();
  }

  private nextDeadline(room: RoomRecord): number | null {
    const times: number[] = [];
    if (room.emptySince !== null) times.push(room.emptySince + this.idleMs);
    for (const m of Object.values(room.members)) {
      if (!m.connected && m.disconnectedAt !== null) times.push(m.disconnectedAt + this.graceMs);
    }
    for (const r of room.swapRequests) times.push(r.at + SWAP_REQUEST_TTL_MS);
    const g = room.status === 'PLAYING' ? room.game : null;
    if (g?.phaseAt != null) times.push(g.phaseAt);
    if (g?.botAt != null) times.push(g.botAt);
    if (g?.botThinking) times.push(g.botThinking.since + BOT_THINK_TIMEOUT_MS);
    if (g?.turnDeadline) times.push(g.turnDeadline.endsAt);
    return times.length > 0 ? Math.min(...times) : null;
  }

  private arm(room: RoomRecord): void {
    const at = this.nextDeadline(room);
    const existing = this.timers.get(room.code);
    if (existing && existing.at === at) return;
    this.clearTimer(room.code);
    if (at === null || this.closed) return;
    const handle = setTimeout(
      () => {
        this.timers.delete(room.code);
        void this.tick(room.code);
      },
      Math.max(0, at - Date.now()),
    );
    handle.unref();
    this.timers.set(room.code, { at, handle });
  }

  private clearTimer(code: string): void {
    const existing = this.timers.get(code);
    if (existing) clearTimeout(existing.handle);
    this.timers.delete(code);
  }

  /** Periodic safety net (and multi-replica handover): re-arms timers for every room in Redis. */
  start(): void {
    if (this.sweeper) return;
    this.sweeper = setInterval(() => void this.sweep(), this.ctx.env.SWEEP_INTERVAL_MS);
    this.sweeper.unref();
    void this.sweep();
  }

  async stop(): Promise<void> {
    this.closed = true;
    if (this.sweeper) clearInterval(this.sweeper);
    this.sweeper = null;
    for (const code of [...this.timers.keys()]) this.clearTimer(code);
    await Promise.allSettled([...this.inflight]);
  }

  private async sweep(): Promise<void> {
    if (this.closed) return;
    try {
      await this.ctx.settings.get();
      const rooms = await this.store.all();
      for (const room of rooms) {
        const at = this.nextDeadline(room);
        if (at !== null && at <= Date.now()) void this.tick(room.code);
        else this.arm(room);
      }
    } catch (error) {
      this.ctx.log.error({ err: error }, 'room sweep failed');
    }
  }

  /** Handles every deadline that is due: idle cleanup, reconnect grace, swap expiry, deal pauses, bots, timeouts. */
  async tick(code: string): Promise<void> {
    if (this.closed) return;
    try {
      const task = await this.mutate(code, async (room, out): Promise<BotTask | null> => {
        const now = Date.now();
        if (room.emptySince !== null && now - room.emptySince >= this.idleMs) {
          await this.closeRoom(room, out, 'IDLE');
          return null;
        }
        for (const m of Object.values(room.members)) {
          if (!m.connected && m.disconnectedAt !== null && now - m.disconnectedAt >= this.graceMs) {
            this.graceExpired(room, out, m.userId);
          }
        }
        const before = room.swapRequests.length;
        room.swapRequests = room.swapRequests.filter((r) => now - r.at < SWAP_REQUEST_TTL_MS);
        if (room.swapRequests.length !== before) out.roomChanged = true;

        const g = room.status === 'PLAYING' ? room.game : null;
        if (!g) return null;
        const staleThinking =
          g.botThinking !== null && now - g.botThinking.since >= BOT_THINK_TIMEOUT_MS;
        if (g.phaseAt !== null && g.phaseAt <= now) await advancePhase(room, out, this.deps);
        else if ((g.botAt !== null && g.botAt <= now) || staleThinking)
          return beginBotTurn(room, this.deps);
        else if (g.turnDeadline && g.turnDeadline.endsAt <= now)
          await playTimeout(room, out, this.deps);
        return null;
      });
      if (task) void this.runBot(task);
    } catch (error) {
      if (error instanceof RoomError && error.code === 'ROOM_NOT_FOUND') {
        this.clearTimer(code);
        return;
      }
      this.ctx.log.error({ err: error, room: code }, 'room tick failed');
      this.ctx.errors.capture(error, { tags: { room: code } });
    }
  }

  /** Decides a bot move outside the room lock, then plays it if the position is unchanged. */
  private async runBot(task: BotTask): Promise<void> {
    let move: Move;
    try {
      move = await decideBotMove(task.input, task.level, {
        random: this.random,
        budgetMs: this.ctx.env.BOT_HARD_BUDGET_MS,
      });
    } catch (error) {
      this.ctx.log.error(
        { err: error, room: task.code },
        'bot decision failed; playing a safe move',
      );
      move = safeMove(task.input.view);
    }
    if (this.closed) return;
    try {
      await this.mutate(task.code, (room, out) => finishBotTurn(room, out, task, move, this.deps));
    } catch (error) {
      if (error instanceof RuleError) {
        // Should not happen (bots pick from legalMoves); recover with a safe move on the next tick.
        this.ctx.log.error({ err: error, room: task.code }, 'bot move rejected');
        await this.mutate(task.code, (room, out) =>
          finishBotTurn(room, out, task, safeMove(task.input.view), this.deps),
        ).catch(() => undefined);
      } else if (!(error instanceof RoomError && error.code === 'ROOM_NOT_FOUND')) {
        this.ctx.log.error({ err: error, room: task.code }, 'bot move failed');
        this.ctx.errors.capture(error, { tags: { room: task.code } });
      }
    }
  }

  // -------------------------------------------------------------------------------------------------------------
  // Room creation and lookup (REST)
  // -------------------------------------------------------------------------------------------------------------

  async createRoom(input: {
    host: Actor;
    code: string;
    dbId: string;
    mode: TableMode;
    rules: RuleConfig;
    visibility: RoomVisibility;
    turnTimerSeconds: number;
  }): Promise<RoomView> {
    const room = newRoomRecord({
      code: input.code,
      dbId: input.dbId,
      host: { id: input.host.userId, username: input.host.username, avatar: input.host.avatar },
      mode: input.mode,
      rules: input.rules,
      visibility: input.visibility,
      turnTimerSeconds: input.turnTimerSeconds,
      now: Date.now(),
    });
    await this.store.save(room);
    this.arm(room);
    return toRoomView(room);
  }

  async view(code: string): Promise<RoomView | null> {
    const room = await this.store.get(code);
    return room ? toRoomView(room) : null;
  }

  listRooms(): Promise<RoomRecord[]> {
    return this.store.all();
  }

  // -------------------------------------------------------------------------------------------------------------
  // Membership
  // -------------------------------------------------------------------------------------------------------------

  /**
   * Joins (or re-joins) a room with one socket. Seated players get their seat and full view back; newcomers take
   * the first free seat in the lobby, otherwise watch (public rooms only).
   */
  async join(actor: Actor, socket: GameSocket, code: string, spectate: boolean): Promise<RoomView> {
    return this.mutate(code, (room, out) => {
      if (room.status === 'CLOSED') throw new RoomError('ROOM_CLOSED', 'This room is closed.');
      if (room.kicked.includes(actor.userId)) {
        throw new RoomError('KICKED', 'The host removed you from this room.');
      }
      let seat = seatOfUser(room, actor.userId);
      const isMember = room.members[actor.userId] !== undefined;
      if (seat === -1 && !isMember) {
        if (Object.keys(room.members).length >= MAX_MEMBERS)
          throw new RoomError('ROOM_FULL', 'Room is full.');
        const free = room.seats.findIndex((s) => s.kind === 'EMPTY');
        // Admins may watch any room (read-only), including private ones.
        const mayWatch = room.visibility === 'PUBLIC' || actor.role === 'ADMIN';
        const canSit = room.status === 'LOBBY' && free !== -1 && !(spectate && mayWatch);
        if (canSit) {
          room.seats[free] = {
            ...emptySeat(),
            kind: 'HUMAN',
            userId: actor.userId,
            playerId: actor.userId,
            username: actor.username,
            avatar: actor.avatar,
          };
          seat = free;
        } else if (!mayWatch) {
          throw room.status === 'LOBBY'
            ? new RoomError('ROOM_FULL', 'All seats are taken.')
            : new RoomError('GAME_IN_PROGRESS', 'This private room is already playing.');
        }
      }
      const member = room.members[actor.userId];
      room.members[actor.userId] = {
        userId: actor.userId,
        username: member?.username ?? actor.username,
        avatar: member?.avatar ?? actor.avatar,
        connected: true,
        disconnectedAt: null,
      };
      const s = seat === -1 ? undefined : room.seats[seat];
      if (s && s.botControlled) {
        // Coming back takes the seat back from the bot.
        s.botControlled = false;
        s.timeouts = 0;
        this.retimeIfTurn(room, out, seat);
      }
      out.roomChanged = true;
      if (seat !== -1) emitPresence(room, out, seat);

      const channels = [ROOM_CHANNEL(room.code), USER_CHANNEL(room.code, actor.userId)];
      if (seat === -1) channels.push(SPECTATOR_CHANNEL(room.code));
      void socket.join(channels);
      socket.data.roomCode = room.code;

      const view = toRoomView(room);
      socket.emit('room:state', view);
      if (room.game && (room.status === 'PLAYING' || room.status === 'FINISHED')) {
        const viewer = seat === -1 ? SPECTATOR : (room.seats[seat]?.playerId ?? SPECTATOR);
        socket.emit('game:view', {
          ...redactFor(room.game.state, viewer),
          matchId: room.game.matchId,
        });
        const deadline = room.game.turnDeadline;
        if (deadline) {
          socket.emit('turn:timer', {
            seat: deadline.seat,
            endsAt: deadline.endsAt,
            durationMs: this.deps.timing.turnMs(room),
          });
        }
      }
      return view;
    });
  }

  /** Called when one of a user's sockets disconnects; starts the reconnect grace if it was the last one. */
  async socketGone(code: string, userId: string): Promise<void> {
    // During shutdown every socket disconnects; their seats are kept (reconnect works after a restart).
    if (this.closed) return;
    const remaining = await this.io.in(USER_CHANNEL(code, userId)).fetchSockets();
    if (remaining.length > 0) return;
    try {
      await this.mutate(code, (room, out) => {
        const m = room.members[userId];
        if (!m || !m.connected) return;
        m.connected = false;
        m.disconnectedAt = Date.now();
        const seat = seatOfUser(room, userId);
        if (seat !== -1) emitPresence(room, out, seat);
        out.roomChanged = true;
      });
    } catch (error) {
      if (!(error instanceof RoomError && error.code === 'ROOM_NOT_FOUND')) throw error;
    }
  }

  /** Explicit leave. In the lobby the seat is freed; mid-match a bot keeps playing it until the user returns. */
  async leave(userId: string, code: string): Promise<void> {
    await this.mutate(code, (room, out) => {
      if (!room.members[userId] && seatOfUser(room, userId) === -1) {
        throw new RoomError('NOT_IN_ROOM', 'You are not in this room.');
      }
      this.removeMember(room, out, userId);
      out.leave(USER_CHANNEL(code, userId), [
        ROOM_CHANNEL(code),
        SPECTATOR_CHANNEL(code),
        USER_CHANNEL(code, userId),
      ]);
    });
  }

  private removeMember(room: RoomRecord, out: Outbox, userId: string): void {
    room.members = Object.fromEntries(Object.entries(room.members).filter(([id]) => id !== userId));
    room.rematchVotes = room.rematchVotes.filter((id) => id !== userId);
    room.swapRequests = room.swapRequests.filter((r) => r.fromUserId !== userId);
    const seat = seatOfUser(room, userId);
    const s = seat === -1 ? undefined : room.seats[seat];
    if (s) {
      if (room.status === 'PLAYING') {
        if (!s.botControlled) {
          s.botControlled = true;
          this.retimeIfTurn(room, out, seat);
        }
        emitPresence(room, out, seat);
      } else {
        room.seats[seat] = emptySeat();
      }
    }
    if (room.hostId === userId) this.transferHost(room);
    out.roomChanged = true;
  }

  private graceExpired(room: RoomRecord, out: Outbox, userId: string): void {
    const m = room.members[userId];
    if (!m) return;
    m.disconnectedAt = null;
    const seat = seatOfUser(room, userId);
    if (seat !== -1 && room.status === 'PLAYING') {
      const s = room.seats[seat];
      if (s && !s.botControlled) {
        s.botControlled = true;
        this.retimeIfTurn(room, out, seat);
        emitPresence(room, out, seat);
        out.roomChanged = true;
      }
      return;
    }
    this.removeMember(room, out, userId);
  }

  /** Re-runs the turn schedule when control of the seat to act changes (human ↔ bot). */
  private retimeIfTurn(room: RoomRecord, out: Outbox, seat: Seat): void {
    const g = room.status === 'PLAYING' ? room.game : null;
    if (g && g.state.turn === seat && g.phaseAt === null) scheduleTurn(room, out, this.deps);
  }

  private transferHost(room: RoomRecord): void {
    const connected = (id: string | null): boolean =>
      id !== null && room.members[id]?.connected === true;
    const seated = room.seats.find(
      (s) => s.kind === 'HUMAN' && s.userId !== room.hostId && connected(s.userId),
    );
    const next =
      seated?.userId ??
      Object.values(room.members).find((m) => m.userId !== room.hostId && m.connected)?.userId;
    if (next) room.hostId = next;
  }

  private async closeRoom(room: RoomRecord, out: Outbox, reason: 'IDLE' | 'ADMIN'): Promise<void> {
    if (room.game && room.status === 'PLAYING') await this.recorder.abandonMatch(room.game.matchId);
    await this.recorder.setRoomStatus(room.dbId, 'CLOSED');
    room.status = 'CLOSED';
    out.emit(ROOM_CHANNEL(room.code), 'room:closed', { code: room.code, reason });
    for (const userId of Object.keys(room.members)) {
      out.leave(USER_CHANNEL(room.code, userId), [
        ROOM_CHANNEL(room.code),
        SPECTATOR_CHANNEL(room.code),
      ]);
    }
    out.deleted = true;
  }

  /** Admin force-close: abandons a running match and removes the room. */
  async adminClose(code: string): Promise<void> {
    await this.mutate(code, (room, out) => this.closeRoom(room, out, 'ADMIN'));
  }

  // -------------------------------------------------------------------------------------------------------------
  // Lobby actions
  // -------------------------------------------------------------------------------------------------------------

  private assertLobby(room: RoomRecord): void {
    if (room.status !== 'LOBBY' && room.status !== 'FINISHED') {
      throw new RoomError('GAME_IN_PROGRESS', 'Not possible while a game is running.');
    }
  }

  private assertHost(room: RoomRecord, userId: string): void {
    if (room.hostId !== userId) throw new RoomError('NOT_HOST', 'Only the host can do that.');
  }

  private assertMember(room: RoomRecord, userId: string): void {
    if (!room.members[userId]) throw new RoomError('NOT_IN_ROOM', 'Join the room first.');
  }

  private seatAt(room: RoomRecord, seat: Seat) {
    const s = room.seats[seat];
    if (!s) throw new RoomError('INVALID_SEAT', 'That seat does not exist at this table.');
    return s;
  }

  /** Moves a member (seated or watching) to an empty seat. */
  async takeSeat(userId: string, code: string, seat: Seat): Promise<void> {
    await this.mutate(code, (room, out) => {
      this.assertMember(room, userId);
      this.assertLobby(room);
      const target = this.seatAt(room, seat);
      if (target.kind !== 'EMPTY') throw new RoomError('SEAT_TAKEN', 'That seat is taken.');
      this.moveToSeat(room, out, userId, seat);
    });
  }

  private moveToSeat(room: RoomRecord, out: Outbox, userId: string, seat: Seat): void {
    const member = room.members[userId];
    if (!member) throw new RoomError('NOT_IN_ROOM', 'Join the room first.');
    const from = seatOfUser(room, userId);
    if (from !== -1) room.seats[from] = emptySeat();
    else out.leave(USER_CHANNEL(room.code, userId), [SPECTATOR_CHANNEL(room.code)]);
    room.seats[seat] = {
      ...emptySeat(),
      kind: 'HUMAN',
      userId,
      playerId: userId,
      username: member.username,
      avatar: member.avatar,
    };
    room.swapRequests = room.swapRequests.filter((r) => r.fromUserId !== userId);
    this.resetReady(room);
    out.roomChanged = true;
  }

  /** Swap seats: free seat → move; bot seat → host only; human seat → ask that player. */
  async requestSwap(userId: string, code: string, seat: Seat): Promise<{ requestId?: string }> {
    return this.mutate(code, (room, out) => {
      this.assertMember(room, userId);
      this.assertLobby(room);
      const from = seatOfUser(room, userId);
      if (from === -1) throw new RoomError('NOT_SEATED', 'Take a seat first.');
      if (from === seat) throw new RoomError('INVALID_SEAT', 'You are already in that seat.');
      const target = this.seatAt(room, seat);
      if (target.kind === 'EMPTY') {
        this.moveToSeat(room, out, userId, seat);
        return {};
      }
      if (target.kind === 'BOT') {
        this.assertHost(room, userId);
        const mine = room.seats[from];
        if (!mine) throw new RoomError('INVALID_SEAT', 'Invalid seat.');
        room.seats[from] = target;
        room.seats[seat] = mine;
        this.resetReady(room);
        out.roomChanged = true;
        return {};
      }
      if (!target.userId) throw new RoomError('INVALID_SEAT', 'Invalid seat.');
      const request = {
        id: randomId('swap_'),
        fromUserId: userId,
        fromSeat: from,
        toSeat: seat,
        at: Date.now(),
      };
      room.swapRequests = [...room.swapRequests.filter((r) => r.fromUserId !== userId), request];
      out.emit(USER_CHANNEL(room.code, target.userId), 'seat:swapRequested', {
        requestId: request.id,
        fromUserId: userId,
        fromUsername: room.members[userId]?.username ?? 'Player',
        fromSeat: from,
        toSeat: seat,
      });
      return { requestId: request.id };
    });
  }

  async respondSwap(
    userId: string,
    code: string,
    requestId: string,
    accept: boolean,
  ): Promise<void> {
    await this.mutate(code, (room, out) => {
      const request = room.swapRequests.find((r) => r.id === requestId);
      if (!request || room.seats[request.toSeat]?.userId !== userId) {
        throw new RoomError('SWAP_NOT_FOUND', 'That swap request has expired.');
      }
      room.swapRequests = room.swapRequests.filter((r) => r.id !== requestId);
      if (!accept) return;
      this.assertLobby(room);
      const a = room.seats[request.fromSeat];
      const b = room.seats[request.toSeat];
      if (!a || !b || a.userId !== request.fromUserId) {
        throw new RoomError('SWAP_NOT_FOUND', 'That swap request has expired.');
      }
      room.seats[request.fromSeat] = b;
      room.seats[request.toSeat] = a;
      this.resetReady(room);
      out.roomChanged = true;
    });
  }

  private resetReady(room: RoomRecord): void {
    for (const s of room.seats) s.ready = false;
  }

  async setReady(userId: string, code: string, ready: boolean): Promise<void> {
    await this.mutate(code, (room, out) => {
      this.assertLobby(room);
      const seat = seatOfUser(room, userId);
      const s = seat === -1 ? undefined : room.seats[seat];
      if (!s) throw new RoomError('NOT_SEATED', 'Take a seat first.');
      s.ready = ready;
      out.roomChanged = true;
    });
  }

  async addBot(userId: string, code: string, seat: Seat, level: BotLevel): Promise<void> {
    await this.mutate(code, (room, out) => {
      this.assertHost(room, userId);
      this.assertLobby(room);
      const target = this.seatAt(room, seat);
      if (target.kind !== 'EMPTY') throw new RoomError('SEAT_TAKEN', 'That seat is taken.');
      room.botCounter += 1;
      room.seats[seat] = {
        ...emptySeat(),
        kind: 'BOT',
        playerId: `bot_${room.code}_${room.botCounter}`,
        username: botName(room.botCounter - 1, level),
        avatar: `bot-${level}`,
        botLevel: level,
        ready: true,
      };
      out.roomChanged = true;
    });
  }

  async removeBot(userId: string, code: string, seat: Seat): Promise<void> {
    await this.mutate(code, (room, out) => {
      this.assertHost(room, userId);
      this.assertLobby(room);
      if (this.seatAt(room, seat).kind !== 'BOT')
        throw new RoomError('INVALID_SEAT', 'There is no bot in that seat.');
      room.seats[seat] = emptySeat();
      out.roomChanged = true;
    });
  }

  async kick(userId: string, code: string, targetId: string): Promise<void> {
    await this.mutate(code, (room, out) => {
      this.assertHost(room, userId);
      this.assertLobby(room);
      if (targetId === userId) throw new RoomError('INVALID_PAYLOAD', 'You cannot kick yourself.');
      if (!room.members[targetId] && seatOfUser(room, targetId) === -1) {
        throw new RoomError('NOT_IN_ROOM', 'That player is not in this room.');
      }
      this.removeMember(room, out, targetId);
      room.kicked = [...room.kicked, targetId];
      out.emit(USER_CHANNEL(code, targetId), 'room:kicked', { code });
      out.leave(USER_CHANNEL(code, targetId), [
        ROOM_CHANNEL(code),
        SPECTATOR_CHANNEL(code),
        USER_CHANNEL(code, targetId),
      ]);
    });
  }

  async updateConfig(
    userId: string,
    code: string,
    patch: { rules?: Partial<RuleConfig>; visibility?: RoomVisibility; turnTimerSeconds?: number },
  ): Promise<void> {
    await this.mutate(code, async (room, out) => {
      this.assertHost(room, userId);
      this.assertLobby(room);
      if (patch.rules) {
        const rules = createMatchConfig(room.mode, { ...room.rules, ...patch.rules }).rules;
        if (rules.variant === 'THIRTY' && room.mode === 'THREE') {
          throw new RoomError(
            'VARIANT_NOT_SUPPORTED',
            'The 30-point variant is for 2 or 4 players.',
          );
        }
        room.rules = rules;
      }
      if (patch.visibility) room.visibility = patch.visibility;
      if (patch.turnTimerSeconds !== undefined) room.turnTimerSeconds = patch.turnTimerSeconds;
      await this.ctx.prisma.room.update({
        where: { id: room.dbId },
        data: {
          config: JSON.parse(
            JSON.stringify({ rules: room.rules, turnTimerSeconds: room.turnTimerSeconds }),
          ),
          visibility: room.visibility,
        },
      });
      this.resetReady(room);
      out.roomChanged = true;
    });
  }

  // -------------------------------------------------------------------------------------------------------------
  // Game intents
  // -------------------------------------------------------------------------------------------------------------

  async startGame(userId: string, code: string): Promise<{ matchId: string }> {
    return this.mutate(code, async (room, out) => {
      this.assertHost(room, userId);
      this.assertLobby(room);
      const empty = room.seats.findIndex((s) => s.kind === 'EMPTY');
      if (empty !== -1)
        throw new RoomError('SEATS_NOT_FILLED', 'Fill every seat (players or bots) first.');
      const notReady = room.seats.find(
        (s) => s.kind === 'HUMAN' && s.userId !== room.hostId && !s.ready,
      );
      if (notReady)
        throw new RoomError(
          'PLAYERS_NOT_READY',
          `${notReady.username ?? 'A player'} is not ready.`,
        );
      return { matchId: await startMatch(room, out, this.deps) };
    });
  }

  /** A bid or a card play from a seated human. */
  async move(userId: string, code: string, move: Move): Promise<void> {
    await this.mutate(code, async (room, out) => {
      const g = requireGame(room);
      const seat = seatOfUser(room, userId);
      const s = seat === -1 ? undefined : room.seats[seat];
      if (!s) throw new RoomError('NOT_SEATED', 'You are not playing in this game.');
      if (g.phaseAt !== null)
        throw new RuleError('WRONG_PHASE', 'The next deal is about to start.');
      if (s.botControlled) {
        s.botControlled = false;
        emitPresence(room, out, seat);
        out.roomChanged = true;
      }
      await playMove(room, out, seat, move, 'PLAYER', this.deps);
      s.timeouts = 0;
    });
  }

  /** Takes the seat back from the takeover bot. */
  async resume(userId: string, code: string): Promise<void> {
    await this.mutate(code, (room, out) => {
      requireGame(room);
      const seat = seatOfUser(room, userId);
      const s = seat === -1 ? undefined : room.seats[seat];
      if (!s) throw new RoomError('NOT_SEATED', 'You are not playing in this game.');
      if (!s.botControlled) return;
      s.botControlled = false;
      s.timeouts = 0;
      this.retimeIfTurn(room, out, seat);
      emitPresence(room, out, seat);
      out.roomChanged = true;
    });
  }

  /** Rematch vote after a match. When every seated human has voted, a new match starts (or the lobby reopens). */
  async rematch(userId: string, code: string): Promise<void> {
    await this.mutate(code, async (room, out) => {
      if (room.status !== 'FINISHED')
        throw new RoomError('GAME_IN_PROGRESS', 'The match is not over yet.');
      if (seatOfUser(room, userId) === -1)
        throw new RoomError('NOT_SEATED', 'Only players can vote for a rematch.');
      if (!room.rematchVotes.includes(userId)) room.rematchVotes = [...room.rematchVotes, userId];
      out.roomChanged = true;
      // Seats of humans who left the room are freed.
      room.seats.forEach((s, seat) => {
        if (s.kind === 'HUMAN' && s.userId && !room.members[s.userId])
          room.seats[seat] = emptySeat();
      });
      const humans = room.seats.filter((s) => s.kind === 'HUMAN' && s.userId);
      if (!humans.every((s) => s.userId && room.rematchVotes.includes(s.userId))) return;
      if (room.seats.every((s) => s.kind !== 'EMPTY')) {
        await startMatch(room, out, this.deps);
      } else {
        room.status = 'LOBBY';
        room.game = null;
        room.rematchVotes = [];
        this.resetReady(room);
        await this.recorder.setRoomStatus(room.dbId, 'LOBBY');
      }
    });
  }

  /** Validates membership and returns what chat needs (seat + display name). */
  async chatSender(userId: string, code: string): Promise<{ seat: Seat | null; username: string }> {
    const room = await this.store.get(code);
    if (!room) throw new RoomError('ROOM_NOT_FOUND', 'Room not found.');
    const m = room.members[userId];
    if (!m) throw new RoomError('NOT_IN_ROOM', 'Join the room first.');
    const seat = seatOfUser(room, userId);
    return { seat: seat === -1 ? null : seat, username: m.username };
  }
}
