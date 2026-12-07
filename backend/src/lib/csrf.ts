import { CSRF_HEADER } from '@seep/shared';
import type { FastifyInstance } from 'fastify';
import { AppError } from './errors';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Parses `CORS_ORIGIN` (comma-separated list). */
export function allowedOrigins(value: string): string[] {
  return value
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
}

/**
 * CSRF defence for cookie auth (on top of SameSite=Lax cookies):
 * - a request whose Origin header is present but not allowed is rejected;
 * - every unsafe request that is not using a Bearer token must send `x-seep-csrf: 1`. Browsers cannot add a custom
 *   header cross-origin without a CORS preflight, which only the allowed origins pass.
 */
export function registerCsrfGuard(fastify: FastifyInstance, origins: string[]): void {
  fastify.addHook('onRequest', async (request) => {
    const origin = request.headers.origin;
    if (origin && !origins.includes(origin.replace(/\/$/, ''))) {
      throw new AppError('FORBIDDEN', 'Cross-origin request refused.', 403);
    }
    if (!UNSAFE.has(request.method)) return;
    if (request.headers.authorization?.startsWith('Bearer ')) return;
    if (request.headers[CSRF_HEADER] !== '1') {
      throw new AppError('FORBIDDEN', 'Missing CSRF header.', 403);
    }
  });
}
