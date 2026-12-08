import { healthResponseSchema, type HealthResponse } from '@seep/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppContext } from '../../context';

/** Liveness (`/health`) and readiness (`/health/ready`: Postgres and Redis reachable) for orchestrators. */
export function healthRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (fastify) => {
    fastify.get('/health', async (): Promise<HealthResponse> => {
      return healthResponseSchema.parse({
        status: 'ok',
        service: 'seep-backend',
        time: new Date().toISOString(),
      });
    });

    fastify.get('/health/ready', async (_request, reply) => {
      const check = async (fn: () => Promise<unknown>): Promise<boolean> => {
        try {
          await Promise.race([
            fn(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
          ]);
          return true;
        } catch {
          return false;
        }
      };
      const [database, redis] = await Promise.all([
        check(() => ctx.prisma.$queryRaw`SELECT 1`),
        check(() => ctx.redis.ping()),
      ]);
      const ok = database && redis;
      reply.code(ok ? 200 : 503);
      return { status: ok ? 'ready' : 'degraded', database, redis };
    });
  };
}
