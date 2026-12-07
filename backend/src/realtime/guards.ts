import type { Redis } from 'ioredis';

/** Fixed-window rate limiter in Redis. Returns false when the limit is exceeded. */
export async function allowRate(
  redis: Redis,
  key: string,
  limit: number,
  windowMs: number,
): Promise<boolean> {
  const window = Math.floor(Date.now() / windowMs);
  const k = `${key}:${window}`;
  const results = await redis
    .multi()
    .incr(k)
    .pexpire(k, windowMs * 2)
    .exec();
  const count = Number(results?.[0]?.[1] ?? 0);
  return count <= limit;
}

const IDEMPOTENCY_TTL_SECONDS = 10 * 60;

/**
 * Claims an actionId for a user. Returns true the first time; false for duplicates (which must be ignored).
 */
export async function claimAction(redis: Redis, key: string): Promise<boolean> {
  const ok = await redis.set(key, '1', 'EX', IDEMPOTENCY_TTL_SECONDS, 'NX');
  return ok === 'OK';
}
