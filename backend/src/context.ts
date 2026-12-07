import type { FastifyBaseLogger } from 'fastify';
import type { Redis } from 'ioredis';
import type { Env } from './env';
import type { ErrorReporter } from './lib/error-reporter';
import type { PrismaClient } from './generated/prisma/client';
import type { TokenService } from './modules/auth/tokens';
import type { SettingsService } from './modules/settings/service';

/** Long-lived services shared by REST routes and the realtime gateway. */
export interface AppContext {
  env: Env;
  prisma: PrismaClient;
  redis: Redis;
  tokens: TokenService;
  settings: SettingsService;
  log: FastifyBaseLogger;
  errors: ErrorReporter;
  /** Prefixes a Redis key with `REDIS_PREFIX`. */
  key: (suffix: string) => string;
}
