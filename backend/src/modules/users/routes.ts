import {
  idParamSchema,
  paginationQuerySchema,
  patchMeBodySchema,
  type DailyClaimResponse,
  type LeaderboardEntry,
  type MatchSummary,
  type MeResponse,
  type UserStatsResponse,
} from '@seep/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppContext } from '../../context';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, requireAuth } from '../auth/plugin';
import { nextDailyClaimAt, statsOf, toMe, toPublicUser } from './serialize';

export function userRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (fastify) => {
    async function loadMe(userId: string) {
      const user = await ctx.prisma.user.findUnique({ where: { id: userId } });
      if (!user) throw new AppError('UNAUTHORIZED', 'Account not found.', 401);
      return user;
    }

    fastify.get('/me', { preHandler: requireAuth }, async (request): Promise<MeResponse> => {
      return toMe(await loadMe(authOf(request).userId));
    });

    fastify.patch('/me', { preHandler: requireAuth }, async (request): Promise<MeResponse> => {
      const body = parseInput(patchMeBodySchema, request.body);
      const user = await ctx.prisma.user.update({
        where: { id: authOf(request).userId },
        data: {
          ...(body.username !== undefined ? { username: body.username } : {}),
          ...(body.avatar !== undefined ? { avatar: body.avatar } : {}),
        },
      });
      return toMe(user);
    });

    /** Free virtual chips once per UTC day. Virtual only — nothing can be bought or cashed out. */
    fastify.post(
      '/me/daily-chips',
      { preHandler: requireAuth },
      async (request): Promise<DailyClaimResponse> => {
        const userId = authOf(request).userId;
        const amount = await ctx.settings.dailyChipAmount();
        const now = new Date();
        const todayStart = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
        );
        const user = await ctx.prisma.$transaction(async (tx) => {
          const claimed = await tx.user.updateMany({
            where: {
              id: userId,
              OR: [{ lastDailyClaimAt: null }, { lastDailyClaimAt: { lt: todayStart } }],
            },
            data: { lastDailyClaimAt: now, chips: { increment: amount } },
          });
          if (claimed.count === 0) return null;
          const updated = await tx.user.findUniqueOrThrow({ where: { id: userId } });
          await tx.chipTransaction.create({
            data: { userId, amount, balanceAfter: updated.chips, reason: 'DAILY_CLAIM' },
          });
          return updated;
        });
        if (!user) {
          const current = await loadMe(userId);
          throw new AppError(
            'ALREADY_CLAIMED',
            `Daily chips already claimed. Come back at ${nextDailyClaimAt(current.lastDailyClaimAt).toISOString()}.`,
            409,
          );
        }
        return {
          amount,
          chips: user.chips,
          nextDailyClaimAt: nextDailyClaimAt(user.lastDailyClaimAt).toISOString(),
        };
      },
    );

    fastify.get('/users/:id/stats', async (request): Promise<UserStatsResponse> => {
      const { id } = parseInput(idParamSchema, request.params);
      const user = await ctx.prisma.user.findUnique({ where: { id } });
      if (!user) throw new AppError('NOT_FOUND', 'User not found.', 404);
      const rows = await ctx.prisma.matchPlayer.findMany({
        where: { userId: id },
        include: { match: { include: { room: true } } },
        orderBy: { match: { startedAt: 'desc' } },
        take: 20,
      });
      const recentMatches: MatchSummary[] = rows.map((row) => ({
        id: row.matchId,
        roomCode: row.match.room.code,
        mode: row.match.room.mode,
        status: row.match.status,
        startedAt: row.match.startedAt.toISOString(),
        endedAt: row.match.endedAt?.toISOString() ?? null,
        seat: row.seat,
        won: row.won,
      }));
      return { ...toPublicUser(user), stats: statsOf(user), recentMatches };
    });

    fastify.get('/leaderboard', async (request): Promise<{ entries: LeaderboardEntry[] }> => {
      const { limit, offset } = parseInput(paginationQuerySchema, request.query);
      const users = await ctx.prisma.user.findMany({
        where: { gamesPlayed: { gt: 0 } },
        orderBy: [
          { gamesWon: 'desc' },
          { seeps: 'desc' },
          { gamesPlayed: 'asc' },
          { createdAt: 'asc' },
        ],
        take: limit,
        skip: offset,
      });
      return {
        entries: users.map((user, i) => ({
          ...toPublicUser(user),
          rank: offset + i + 1,
          stats: statsOf(user),
          chips: user.chips,
        })),
      };
    });
  };
}
