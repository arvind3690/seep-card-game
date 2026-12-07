import type { PublicStatus } from '@seep/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppContext } from '../../context';

/** Public banner data for the lobby: maintenance mode and active announcements. */
export function statusRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (fastify) => {
    fastify.get('/status', async (): Promise<PublicStatus> => {
      const now = new Date();
      const [settings, announcements] = await Promise.all([
        ctx.settings.get(),
        ctx.prisma.announcement.findMany({
          where: {
            active: true,
            startsAt: { lte: now },
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
      ]);
      return {
        maintenanceMode: settings.maintenanceMode,
        announcements: announcements.map((a) => ({ id: a.id, message: a.message })),
      };
    });
  };
}
