import type { FastifyReply, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import type { AppContext } from '../../context';
import { AppError } from '../../lib/errors';
import { ACCESS_COOKIE, type AccessClaims } from './tokens';

declare module 'fastify' {
  interface FastifyRequest {
    auth: AccessClaims | null;
  }
}

/** Reads the access token from the httpOnly cookie (or a Bearer header) on every request. */
export const authPlugin = fp<{ ctx: AppContext }>(async (fastify, { ctx }) => {
  fastify.decorateRequest('auth', null);
  fastify.addHook('onRequest', async (request) => {
    const header = request.headers.authorization;
    const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    request.auth = await ctx.tokens.verifyAccess(request.cookies[ACCESS_COOKIE] ?? bearer);
  });
});

/** preHandler: 401 unless signed in. */
export async function requireAuth(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  if (!request.auth) throw new AppError('UNAUTHORIZED', 'Please sign in.', 401);
}

export function authOf(request: FastifyRequest): AccessClaims {
  if (!request.auth) throw new AppError('UNAUTHORIZED', 'Please sign in.', 401);
  return request.auth;
}
