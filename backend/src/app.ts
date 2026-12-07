import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Env } from './env';
import { healthRoutes } from './modules/health/routes';
import { attachRealtime, type RealtimeServer } from './realtime/gateway';

export interface App {
  fastify: FastifyInstance;
  io: RealtimeServer;
}

export async function buildApp(env: Env): Promise<App> {
  const fastify = Fastify({
    logger:
      env.NODE_ENV === 'development'
        ? { level: env.LOG_LEVEL, transport: { target: 'pino-pretty' } }
        : { level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL },
  });

  await fastify.register(cors, { origin: env.CORS_ORIGIN, credentials: true });
  await fastify.register(healthRoutes);

  const io = attachRealtime(fastify.server, env.CORS_ORIGIN);
  fastify.addHook('onClose', async () => {
    await io.close();
  });

  return { fastify, io };
}
