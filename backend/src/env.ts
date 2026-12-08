import 'dotenv/config';
import { z } from 'zod';

const bool = z.enum(['true', 'false', '1', '0']).transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(0).default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
  /**
   * Path prefix under which a reverse proxy serves this API (e.g. "/api" when Caddy maps /api/* → backend with the
   * prefix stripped). Used for the refresh cookie path so the browser sends it to /api/auth/*.
   */
  COOKIE_PATH_PREFIX: z
    .string()
    .regex(/^(\/[A-Za-z0-9._-]+)*$/, 'Use "" or a path like /api')
    .default(''),
  /** Base URL of the player web app, used to build room share links. */
  PUBLIC_WEB_URL: z.string().default('http://localhost:3000'),
  DATABASE_URL: z.string().default('postgresql://seep:seep@localhost:5432/seep?schema=public'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  /** Prefix for every Redis key and the Socket.IO adapter channel (lets tests share one Redis). */
  REDIS_PREFIX: z.string().default('seep:'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-access-secret-change-me'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-refresh-secret-change-me'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(15 * 60),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  COOKIE_SECURE: bool.optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  /** Game timing defaults (seconds). Rooms may override the turn timer. */
  TURN_TIMER_SECONDS: z.coerce.number().int().min(10).max(120).default(30),
  RECONNECT_GRACE_SECONDS: z.coerce.number().int().positive().default(90),
  ROOM_IDLE_MINUTES: z.coerce.number().positive().default(5),
  /** Pause between a scored deal / half break and the next deal, so clients can animate. */
  DEAL_PAUSE_MS: z.coerce.number().int().min(0).default(4000),
  BOT_DELAY_MIN_MS: z.coerce.number().int().min(0).default(800),
  BOT_DELAY_MAX_MS: z.coerce.number().int().min(0).default(2000),
  /** Hard bot thinking budget per move (counts towards the human-like delay). Must stay well under 1.5 s. */
  BOT_HARD_BUDGET_MS: z.coerce.number().int().min(50).max(1400).default(900),
  /** Multiplies turn timer, reconnect grace and idle cleanup (tests use a small value). */
  TIMER_SCALE: z.coerce.number().positive().max(10).default(1),
  /** How often the room sweeper checks for overdue deadlines and idle rooms. */
  SWEEP_INTERVAL_MS: z.coerce.number().int().positive().default(5000),

  /** Rate limits. */
  RATE_LIMIT_REST_PER_MIN: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_AUTH_PER_MIN: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_SOCKET_PER_10S: z.coerce.number().int().positive().default(80),
  RATE_LIMIT_CHAT_PER_10S: z.coerce.number().int().positive().default(8),
  RATE_LIMIT_ROOMS_PER_MIN: z.coerce.number().int().positive().default(10),

  /** Virtual chips. */
  SIGNUP_CHIPS: z.coerce.number().int().min(0).default(1000),
  DAILY_CHIPS: z.coerce.number().int().min(0).default(500),

  /** Optional error tracking (Sentry or GlitchTip DSN). */
  SENTRY_DSN: z.string().optional(),
  SENTRY_ENVIRONMENT: z.string().optional(),
  RELEASE: z.string().optional(),

  ADMIN_EMAIL: z.string().optional(),
  ADMIN_PASSWORD: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

const DEV_SECRETS = new Set(['dev-access-secret-change-me', 'dev-refresh-secret-change-me']);

export function loadEnv(
  source: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): Env {
  const env = envSchema.parse(source);
  // Production must never run with the development defaults (or one secret reused for both token types).
  if (env.NODE_ENV === 'production') {
    const secrets = [env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET];
    const weak = secrets.some((s) => DEV_SECRETS.has(s) || s.length < 32);
    if (weak || env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      throw new Error(
        'Set JWT_ACCESS_SECRET and JWT_REFRESH_SECRET to two different random strings of 32+ characters in production.',
      );
    }
  }
  return env;
}
