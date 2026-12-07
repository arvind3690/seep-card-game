import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppContext } from '../../context';
import type { User } from '../../generated/prisma/client';
import { AppError } from '../../lib/errors';
import { isBanned } from '../users/serialize';

declare module 'fastify' {
  interface FastifyRequest {
    admin: User | null;
  }
}

/**
 * preHandler for every admin route: signed in AND role ADMIN in the database (not just in the token), so a demoted
 * or banned admin loses access immediately.
 */
export function requireAdmin(ctx: AppContext) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    if (!request.auth) throw new AppError('UNAUTHORIZED', 'Please sign in.', 401);
    const user = await ctx.prisma.user.findUnique({ where: { id: request.auth.userId } });
    if (!user || user.role !== 'ADMIN' || isBanned(user)) {
      throw new AppError('FORBIDDEN', 'Admins only.', 403);
    }
    request.admin = user;
  };
}

export function adminOf(request: FastifyRequest): User {
  if (!request.admin) throw new AppError('FORBIDDEN', 'Admins only.', 403);
  return request.admin;
}
