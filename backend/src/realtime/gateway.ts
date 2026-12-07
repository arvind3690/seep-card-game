import type { Server as HttpServer } from 'node:http';
import {
  APP_NAME,
  chatSendSchema,
  emoteSendSchema,
  gameBidSchema,
  gameMoveSchema,
  gameRematchSchema,
  gameResumeSchema,
  gameStartSchema,
  roomAddBotSchema,
  roomJoinSchema,
  roomKickSchema,
  roomLeaveSchema,
  roomReadySchema,
  roomRemoveBotSchema,
  roomUpdateConfigSchema,
  RuleError,
  seatSwapRespondSchema,
  seatSwapSchema,
  seatTakeSchema,
  type AckResult,
  type ChatMessage,
  type ServerErrorCode,
} from '@seep/shared';
import { createAdapter } from '@socket.io/redis-adapter';
import { Server } from 'socket.io';
import type { z } from 'zod';
import type { AppContext } from '../context';
import { randomId } from '../lib/ids';
import { ACCESS_COOKIE, readCookie } from '../modules/auth/tokens';
import { isBanned } from '../modules/users/serialize';
import { allowedOrigins } from '../lib/csrf';
import { maskProfanity } from '../modules/chat/profanity';
import { allowRate, claimAction } from './guards';
import { ROOM_CHANNEL } from './room-model';
import type { RoomManager } from './room-manager';
import { RoomError, USER_SOCKETS_CHANNEL, type GameSocket, type RealtimeServer } from './types';

export type { RealtimeServer } from './types';

/** Creates the Socket.IO server with the Redis adapter (so several server replicas share rooms). */
export function createRealtimeServer(
  httpServer: HttpServer,
  ctx: AppContext,
): { io: RealtimeServer; closeAdapter: () => Promise<void> } {
  const pub = ctx.redis.duplicate();
  const sub = ctx.redis.duplicate();
  pub.on('error', (err: Error) => ctx.log.error({ err }, 'redis adapter pub error'));
  sub.on('error', (err: Error) => ctx.log.error({ err }, 'redis adapter sub error'));
  const io: RealtimeServer = new Server(httpServer, {
    cors: { origin: allowedOrigins(ctx.env.CORS_ORIGIN), credentials: true },
    // WebSockets ignore CORS: refuse handshakes from other web origins (cross-site WebSocket hijacking).
    allowRequest: (req, callback) => {
      const origin = req.headers.origin?.replace(/\/$/, '');
      callback(null, !origin || allowedOrigins(ctx.env.CORS_ORIGIN).includes(origin));
    },
    adapter: createAdapter(pub, sub, { key: ctx.key('socket.io') }),
  });
  return {
    io,
    // quit() waits for pending replies (the adapter publishes without awaiting), unlike disconnect().
    closeAdapter: async () => {
      await Promise.allSettled([pub.quit(), sub.quit()]);
    },
  };
}

class InvalidPayload extends Error {}

function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input ?? {});
  if (!result.success)
    throw new InvalidPayload(result.error.issues[0]?.message ?? 'Invalid payload');
  return result.data;
}

function toFailure(error: unknown): { code: ServerErrorCode; message: string } | null {
  if (error instanceof RoomError || error instanceof RuleError)
    return { code: error.code, message: error.message };
  if (error instanceof InvalidPayload) return { code: 'INVALID_PAYLOAD', message: error.message };
  return null;
}

type AckFn = (result: AckResult<unknown>) => void;

/** Acks arrive from untrusted clients: only call them if they really are functions. */
function asAck(ack: unknown): AckFn | undefined {
  return typeof ack === 'function' ? (ack as AckFn) : undefined;
}

/** Wires authentication and every client → server event to the room manager. */
export function attachGateway(io: RealtimeServer, ctx: AppContext, rooms: RoomManager): void {
  io.use((socket, next) => {
    void (async () => {
      const authToken: unknown = socket.handshake.auth?.token;
      const token =
        readCookie(socket.handshake.headers.cookie, ACCESS_COOKIE) ??
        (typeof authToken === 'string' ? authToken : undefined);
      const claims = await ctx.tokens.verifyAccess(token);
      if (!claims) return next(new Error('UNAUTHORIZED'));
      const user = await ctx.prisma.user.findUnique({ where: { id: claims.userId } });
      if (!user) return next(new Error('UNAUTHORIZED'));
      if (isBanned(user)) return next(new Error('BANNED'));
      socket.data.userId = user.id;
      socket.data.username = user.username;
      socket.data.avatar = user.avatar;
      socket.data.role = user.role;
      socket.data.roomCode = null;
      next();
    })().catch((error: unknown) => {
      ctx.log.error({ err: error }, 'socket auth failed');
      next(new Error('INTERNAL'));
    });
  });

  io.on('connection', (socket: GameSocket) => {
    const userId = socket.data.userId;
    void socket.join(USER_SOCKETS_CHANNEL(userId));
    socket.emit('server:hello', { message: `Welcome to ${APP_NAME}`, userId });

    socket.on('client:ping', (ack) => {
      if (typeof ack === 'function') ack({ pong: true, at: new Date().toISOString() });
    });

    const fail = (
      ack: AckFn | undefined,
      code: ServerErrorCode,
      message: string,
      actionId?: string,
    ): void => {
      socket.emit('game:error', { code, message, ...(actionId ? { actionId } : {}) });
      ack?.({ ok: false, code, message });
    };

    const roomOf = (): string => {
      const code = socket.data.roomCode;
      if (!code) throw new RoomError('NOT_IN_ROOM', 'Join a room first.');
      return code;
    };

    /**
     * Runs one intent: rate limit → validate → idempotency (actionId) → handler → ack. Expected failures are
     * acked with their code and also sent as `game:error`.
     */
    function handle<S extends z.ZodType, T>(
      event: string,
      schema: S,
      run: (payload: z.output<S>) => Promise<T>,
      options: { chat?: boolean } = {},
    ) {
      return (raw: unknown, rawAck?: unknown): void => {
        const ack = asAck(rawAck);
        void (async () => {
          let actionId: string | undefined;
          try {
            const allowed = await allowRate(
              ctx.redis,
              ctx.key(`rl:sock:${userId}`),
              ctx.env.RATE_LIMIT_SOCKET_PER_10S,
              10_000,
            );
            const chatAllowed =
              !options.chat ||
              (await allowRate(
                ctx.redis,
                ctx.key(`rl:chat:${userId}`),
                ctx.env.RATE_LIMIT_CHAT_PER_10S,
                10_000,
              ));
            if (!allowed || !chatAllowed) {
              fail(ack, 'RATE_LIMITED', 'Slow down a little.');
              return;
            }
            const payload = parse(schema, raw);
            const maybeId: unknown = (payload as { actionId?: unknown } | null)?.actionId;
            actionId = typeof maybeId === 'string' ? maybeId : undefined;
            if (actionId && !(await claimAction(ctx.redis, ctx.key(`act:${userId}:${actionId}`)))) {
              ack?.({ ok: true, duplicate: true });
              return;
            }
            const data = await run(payload);
            ack?.(data === undefined ? { ok: true } : { ok: true, data });
          } catch (error) {
            const failure = toFailure(error);
            if (failure) {
              fail(ack, failure.code, failure.message, actionId);
            } else {
              ctx.log.error({ err: error, event, userId }, 'socket handler failed');
              ctx.errors.capture(error, { tags: { event }, userId });
              fail(ack, 'INTERNAL', 'Something went wrong.', actionId);
            }
          }
        })();
      };
    }

    const actor = () => ({
      userId,
      username: socket.data.username,
      avatar: socket.data.avatar,
      role: socket.data.role,
    });

    socket.on(
      'room:join',
      handle('room:join', roomJoinSchema, async ({ code, spectate }) => {
        const previous = socket.data.roomCode;
        if (previous && previous !== code) {
          for (const channel of socket.rooms) if (channel !== socket.id) void socket.leave(channel);
          socket.data.roomCode = null;
          await rooms.socketGone(previous, userId);
        }
        return rooms.join(actor(), socket, code, spectate === true);
      }),
    );
    socket.on(
      'room:leave',
      handle('room:leave', roomLeaveSchema, async () => {
        const code = roomOf();
        await rooms.leave(userId, code);
        socket.data.roomCode = null;
      }),
    );
    socket.on(
      'seat:take',
      handle('seat:take', seatTakeSchema, (p) => rooms.takeSeat(userId, roomOf(), p.seat)),
    );
    socket.on(
      'seat:swap',
      handle('seat:swap', seatSwapSchema, (p) => rooms.requestSwap(userId, roomOf(), p.seat)),
    );
    socket.on(
      'seat:swapRespond',
      handle('seat:swapRespond', seatSwapRespondSchema, (p) =>
        rooms.respondSwap(userId, roomOf(), p.requestId, p.accept),
      ),
    );
    socket.on(
      'room:ready',
      handle('room:ready', roomReadySchema, (p) => rooms.setReady(userId, roomOf(), p.ready)),
    );
    socket.on(
      'room:addBot',
      handle('room:addBot', roomAddBotSchema, (p) =>
        rooms.addBot(userId, roomOf(), p.seat, p.level),
      ),
    );
    socket.on(
      'room:removeBot',
      handle('room:removeBot', roomRemoveBotSchema, (p) =>
        rooms.removeBot(userId, roomOf(), p.seat),
      ),
    );
    socket.on(
      'room:kick',
      handle('room:kick', roomKickSchema, (p) => rooms.kick(userId, roomOf(), p.userId)),
    );
    socket.on(
      'room:updateConfig',
      handle('room:updateConfig', roomUpdateConfigSchema, (p) =>
        rooms.updateConfig(userId, roomOf(), {
          ...(p.rules ? { rules: p.rules } : {}),
          ...(p.visibility ? { visibility: p.visibility } : {}),
          ...(p.turnTimerSeconds !== undefined ? { turnTimerSeconds: p.turnTimerSeconds } : {}),
        }),
      ),
    );
    socket.on(
      'game:start',
      handle('game:start', gameStartSchema, () => rooms.startGame(userId, roomOf())),
    );
    socket.on(
      'game:bid',
      handle('game:bid', gameBidSchema, (p) =>
        rooms.move(userId, roomOf(), { type: 'BID', value: p.value }),
      ),
    );
    socket.on(
      'game:move',
      handle('game:move', gameMoveSchema, (p) => rooms.move(userId, roomOf(), p.move)),
    );
    socket.on(
      'game:resume',
      handle('game:resume', gameResumeSchema, () => rooms.resume(userId, roomOf())),
    );
    socket.on(
      'game:rematch',
      handle('game:rematch', gameRematchSchema, () => rooms.rematch(userId, roomOf())),
    );

    const sendChat = async (kind: ChatMessage['kind'], text: string): Promise<void> => {
      const code = roomOf();
      const sender = await rooms.chatSender(userId, code);
      if (kind === 'text' && (await ctx.settings.get()).profanityFilter) text = maskProfanity(text);
      const message: ChatMessage = {
        id: randomId('msg_'),
        kind,
        userId,
        username: sender.username,
        seat: sender.seat,
        text,
        at: Date.now(),
      };
      io.to(ROOM_CHANNEL(code)).emit('chat:message', message);
    };
    socket.on(
      'chat:send',
      handle('chat:send', chatSendSchema, (p) => sendChat('text', p.text), { chat: true }),
    );
    socket.on(
      'emote:send',
      handle('emote:send', emoteSendSchema, (p) => sendChat('emote', p.emote), { chat: true }),
    );

    socket.on('disconnect', () => {
      const code = socket.data.roomCode;
      if (!code) return;
      rooms.socketGone(code, userId).catch((error: unknown) => {
        ctx.log.error({ err: error, room: code }, 'disconnect handling failed');
      });
    });
  });
}
