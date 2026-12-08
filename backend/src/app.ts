import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import type { AppContext } from './context';
import { createPrismaClient } from './db';
import type { Env } from './env';
import { allowedOrigins, registerCsrfGuard } from './lib/csrf';
import { ErrorReporter } from './lib/error-reporter';
import { AppError } from './lib/errors';
import { createRedis } from './lib/redis';
import { authPlugin } from './modules/auth/plugin';
import { authRoutes } from './modules/auth/routes';
import { TokenService } from './modules/auth/tokens';
import { MatchRecorder } from './modules/game/recorder';
import { matchRoutes } from './modules/game/routes';
import { healthRoutes } from './modules/health/routes';
import { roomRoutes } from './modules/rooms/routes';
import { adminRoutes } from './modules/admin/routes';
import { reportRoutes } from './modules/reports/routes';
import { statusRoutes } from './modules/settings/routes';
import { SettingsService } from './modules/settings/service';
import { userRoutes } from './modules/users/routes';
import { attachGateway, createRealtimeServer, type RealtimeServer } from './realtime/gateway';
import type { EmitObserver } from './realtime/outbox';
import { RoomManager } from './realtime/room-manager';
import { RoomStore } from './realtime/room-store';

export interface App {
  fastify: FastifyInstance;
  io: RealtimeServer;
  ctx: AppContext;
  rooms: RoomManager;
}

export interface BuildOptions {
  /** Sees every payload the realtime server emits (tests use it to check for hidden-information leaks). */
  observer?: EmitObserver;
  /** Seeded randomness for bots and bot delays (tests). */
  random?: () => number;
}

export async function buildApp(env: Env, options: BuildOptions = {}): Promise<App> {
  const fastify = Fastify({
    logger:
      env.NODE_ENV === 'development'
        ? { level: env.LOG_LEVEL, transport: { target: 'pino-pretty' } }
        : { level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL },
    trustProxy: true,
  });

  const prisma = createPrismaClient(env.DATABASE_URL);
  const redis = createRedis(env.REDIS_URL, (err) => fastify.log.error({ err }, 'redis error'));
  const ctx: AppContext = {
    env,
    prisma,
    redis,
    tokens: new TokenService(env),
    settings: new SettingsService(prisma, env),
    log: fastify.log,
    errors: new ErrorReporter(env, fastify.log),
    key: (suffix) => `${env.REDIS_PREFIX}${suffix}`,
  };

  fastify.setErrorHandler((error: FastifyError | AppError, request, reply) => {
    if (error instanceof AppError) {
      return reply
        .code(error.status)
        .send({ error: { code: error.code, message: error.message, details: error.details } });
    }
    if (error.statusCode === 429) {
      return reply
        .code(429)
        .send({ error: { code: 'RATE_LIMITED', message: 'Too many requests.' } });
    }
    if (error.statusCode && error.statusCode < 500) {
      return reply
        .code(error.statusCode)
        .send({ error: { code: 'INVALID_PAYLOAD', message: error.message } });
    }
    request.log.error({ err: error }, 'request failed');
    ctx.errors.capture(error, {
      tags: { route: request.routeOptions.url ?? request.url, method: request.method },
      ...(request.auth ? { userId: request.auth.userId } : {}),
    });
    return reply.code(500).send({ error: { code: 'INTERNAL', message: 'Something went wrong.' } });
  });

  const origins = allowedOrigins(env.CORS_ORIGIN);
  // API responses are JSON only: lock everything down (no inline content, no framing).
  await fastify.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });
  await fastify.register(cors, {
    origin: origins,
    credentials: true,
    // The default only allows GET/HEAD/POST; PATCH /me and the admin API need the rest.
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  await fastify.register(cookie);
  registerCsrfGuard(fastify, origins);
  await fastify.register(rateLimit, {
    global: true,
    max: env.RATE_LIMIT_REST_PER_MIN,
    timeWindow: '1 minute',
    redis,
    nameSpace: ctx.key('rl:rest:'),
    skipOnError: true,
  });
  await fastify.register(authPlugin, { ctx });
  await fastify.register(healthRoutes(ctx));
  await fastify.register(authRoutes(ctx));
  await fastify.register(userRoutes(ctx));
  await fastify.register(matchRoutes(ctx));
  await fastify.register(reportRoutes(ctx));
  await fastify.register(statusRoutes(ctx));

  const { io, closeAdapter } = createRealtimeServer(fastify.server, ctx);
  const rooms = new RoomManager({
    ctx,
    store: new RoomStore(redis, ctx.key),
    recorder: new MatchRecorder(prisma),
    io,
    ...(options.observer ? { observer: options.observer } : {}),
    ...(options.random ? { random: options.random } : {}),
  });
  attachGateway(io, ctx, rooms);
  await fastify.register(roomRoutes(ctx, rooms));
  await fastify.register(adminRoutes(ctx, rooms, io));

  fastify.addHook('onReady', async () => {
    rooms.start();
  });
  fastify.addHook('onClose', async () => {
    await rooms.stop();
    await io.close();
    await closeAdapter();
    await prisma.$disconnect();
    await redis.quit().catch(() => redis.disconnect());
  });

  return { fastify, io, ctx, rooms };
}
