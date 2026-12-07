import { createReportBodySchema } from '@seep/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppContext } from '../../context';
import { AppError, parseInput } from '../../lib/errors';
import { authOf, requireAuth } from '../auth/plugin';

/** Players report others (chat abuse, cheating, names…). Admins review them in /admin/reports. */
export function reportRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (fastify) => {
    fastify.post(
      '/reports',
      { preHandler: requireAuth, config: { rateLimit: { max: 10, timeWindow: '1 hour' } } },
      async (request, reply) => {
        const reporterId = authOf(request).userId;
        const body = parseInput(createReportBodySchema, request.body);
        if (body.targetUserId === reporterId)
          throw new AppError('INVALID_PAYLOAD', 'You cannot report yourself.');
        const target = await ctx.prisma.user.findUnique({ where: { id: body.targetUserId } });
        if (!target) throw new AppError('NOT_FOUND', 'Player not found.', 404);
        const report = await ctx.prisma.report.create({
          data: {
            reporterId,
            targetUserId: body.targetUserId,
            reason: body.reason,
            details: body.details,
            roomCode: body.roomCode?.toUpperCase() ?? null,
          },
        });
        reply.code(201);
        return { id: report.id };
      },
    );
  };
}
