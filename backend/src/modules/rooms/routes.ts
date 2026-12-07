import {
  createMatchConfig,
  createRoomBodySchema,
  roomCodeSchema,
  type CreateRoomResponse,
  type RoomListItem,
  type RoomView,
} from '@seep/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context';
import { Prisma } from '../../generated/prisma/client';
import { AppError, parseInput } from '../../lib/errors';
import { randomRoomCode } from '../../lib/ids';
import { hasConnectedHuman, spectatorIds } from '../../realtime/room-model';
import type { RoomManager } from '../../realtime/room-manager';
import { authOf, requireAuth } from '../auth/plugin';

const codeParamSchema = z.object({ code: roomCodeSchema });

export function roomRoutes(ctx: AppContext, rooms: RoomManager): FastifyPluginAsync {
  return async (fastify) => {
    /** Creates a room; the creator is the host in seat 0 and joins it over Socket.IO with `room:join`. */
    fastify.post(
      '/rooms',
      {
        preHandler: requireAuth,
        config: {
          rateLimit: {
            max: ctx.env.RATE_LIMIT_ROOMS_PER_MIN,
            timeWindow: '1 minute',
            keyGenerator: (request) => request.auth?.userId ?? request.ip,
          },
        },
      },
      async (request, reply): Promise<CreateRoomResponse> => {
        const body = parseInput(createRoomBodySchema, request.body);
        if (await ctx.settings.maintenanceMode()) {
          throw new AppError('MAINTENANCE', 'New rooms are paused for maintenance.', 503);
        }
        // Admin-set defaults for this mode, then the creator's choices.
        const defaults = await ctx.settings.defaultRules(body.mode);
        const rules = createMatchConfig(body.mode, { ...defaults, ...body.rules }).rules;
        if (rules.variant === 'THIRTY' && body.mode === 'THREE') {
          throw new AppError(
            'VARIANT_NOT_SUPPORTED',
            'The 30-point variant is for 2 or 4 players.',
          );
        }
        const user = await ctx.prisma.user.findUnique({ where: { id: authOf(request).userId } });
        if (!user) throw new AppError('UNAUTHORIZED', 'Account not found.', 401);
        const turnTimerSeconds = body.turnTimerSeconds ?? (await ctx.settings.turnTimerSeconds());

        for (let attempt = 0; attempt < 8; attempt += 1) {
          const code = randomRoomCode();
          if (await rooms.view(code)) continue;
          try {
            const row = await ctx.prisma.room.create({
              data: {
                code,
                hostId: user.id,
                mode: body.mode,
                config: JSON.parse(JSON.stringify({ rules, turnTimerSeconds })),
                visibility: body.visibility,
              },
            });
            const room = await rooms.createRoom({
              host: { userId: user.id, username: user.username, avatar: user.avatar },
              code,
              dbId: row.id,
              mode: body.mode,
              rules,
              visibility: body.visibility,
              turnTimerSeconds,
            });
            reply.code(201);
            return { room, shareUrl: `${ctx.env.PUBLIC_WEB_URL.replace(/\/$/, '')}/room/${code}` };
          } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
              continue;
            throw error;
          }
        }
        throw new AppError('INTERNAL', 'Could not allocate a room code. Try again.', 500);
      },
    );

    /** Public lobby list: open public rooms that someone is in. */
    fastify.get('/rooms', async (): Promise<{ rooms: RoomListItem[] }> => {
      const all = await rooms.listRooms();
      const list = all
        .filter((r) => r.visibility === 'PUBLIC' && r.status !== 'CLOSED' && hasConnectedHuman(r))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 100)
        .map((r): RoomListItem => ({
          code: r.code,
          mode: r.mode,
          status: r.status,
          hostName:
            r.members[r.hostId]?.username ??
            r.seats.find((s) => s.userId === r.hostId)?.username ??
            'Host',
          seatsTaken: r.seats.filter((s) => s.kind !== 'EMPTY').length,
          seatsTotal: r.seats.length,
          humans: r.seats.filter((s) => s.kind === 'HUMAN').length,
          bots: r.seats.filter((s) => s.kind === 'BOT').length,
          spectatorCount: spectatorIds(r).length,
          createdAt: new Date(r.createdAt).toISOString(),
        }));
      return { rooms: list };
    });

    fastify.get('/rooms/:code', async (request): Promise<{ room: RoomView }> => {
      const { code } = parseInput(codeParamSchema, request.params);
      const room = await rooms.view(code);
      if (!room) throw new AppError('ROOM_NOT_FOUND', 'Room not found.', 404);
      return { room };
    });
  };
}
