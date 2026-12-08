import {
  guestBodySchema,
  loginBodySchema,
  registerBodySchema,
  type AuthResponse,
} from '@seep/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppContext } from '../../context';
import type { User } from '../../generated/prisma/client';
import { AppError, parseInput } from '../../lib/errors';
import { grantChips } from '../users/chips';
import { isBanned, toMe } from '../users/serialize';
import { hashPassword, verifyPassword } from './password';
import { clearAuthCookies, issueSession } from './sessions';
import { REFRESH_COOKIE } from './tokens';

function assertNotBanned(user: User): void {
  if (isBanned(user)) {
    throw new AppError(
      'BANNED',
      `This account is banned until ${user.bannedUntil?.toISOString() ?? 'further notice'}.`,
      403,
    );
  }
}

export function authRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (fastify) => {
    const limited = {
      config: { rateLimit: { max: ctx.env.RATE_LIMIT_AUTH_PER_MIN, timeWindow: '1 minute' } },
    };

    fastify.post('/auth/guest', limited, async (request, reply): Promise<AuthResponse> => {
      const body = parseInput(guestBodySchema, request.body);
      const user = await ctx.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({ data: { username: body.nickname, isGuest: true } });
        return grantChips(tx, created.id, ctx.env.SIGNUP_CHIPS, 'SIGNUP_BONUS');
      });
      await issueSession(ctx, request, reply, user);
      reply.code(201);
      return { user: toMe(user) };
    });

    /** Registers a new account, or upgrades the signed-in guest account (keeping chips and stats). */
    fastify.post('/auth/register', limited, async (request, reply): Promise<AuthResponse> => {
      const body = parseInput(registerBodySchema, request.body);
      const existing = await ctx.prisma.user.findUnique({ where: { email: body.email } });
      if (existing) throw new AppError('EMAIL_TAKEN', 'That email is already registered.', 409);
      const passwordHash = await hashPassword(body.password);
      const guest =
        request.auth?.isGuest === true
          ? await ctx.prisma.user.findUnique({ where: { id: request.auth.userId } })
          : null;
      let user: User;
      if (guest?.isGuest) {
        assertNotBanned(guest);
        user = await ctx.prisma.user.update({
          where: { id: guest.id },
          data: { username: body.username, email: body.email, passwordHash, isGuest: false },
        });
      } else {
        user = await ctx.prisma.$transaction(async (tx) => {
          const created = await tx.user.create({
            data: { username: body.username, email: body.email, passwordHash, isGuest: false },
          });
          return grantChips(tx, created.id, ctx.env.SIGNUP_CHIPS, 'SIGNUP_BONUS');
        });
      }
      await issueSession(ctx, request, reply, user);
      reply.code(201);
      return { user: toMe(user) };
    });

    fastify.post('/auth/login', limited, async (request, reply): Promise<AuthResponse> => {
      const body = parseInput(loginBodySchema, request.body);
      const user = await ctx.prisma.user.findUnique({ where: { email: body.email } });
      const ok = user?.passwordHash
        ? await verifyPassword(body.password, user.passwordHash)
        : false;
      if (!user || !ok) throw new AppError('INVALID_CREDENTIALS', 'Wrong email or password.', 401);
      assertNotBanned(user);
      await issueSession(ctx, request, reply, user);
      return { user: toMe(user) };
    });

    /** Rotates the refresh token. Reusing an already-rotated token revokes the whole session family. */
    fastify.post('/auth/refresh', limited, async (request, reply): Promise<AuthResponse> => {
      const token = request.cookies[REFRESH_COOKIE];
      if (!token) throw new AppError('UNAUTHORIZED', 'No session.', 401);
      const session = await ctx.prisma.session.findUnique({
        where: { tokenHash: ctx.tokens.hashRefresh(token) },
        include: { user: true },
      });
      if (!session) {
        clearAuthCookies(ctx, reply);
        throw new AppError('UNAUTHORIZED', 'Session expired.', 401);
      }
      if (session.revokedAt) {
        await ctx.prisma.session.updateMany({
          where: { family: session.family, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        clearAuthCookies(ctx, reply);
        throw new AppError('UNAUTHORIZED', 'Session expired.', 401);
      }
      if (session.expiresAt.getTime() <= Date.now()) {
        clearAuthCookies(ctx, reply);
        throw new AppError('UNAUTHORIZED', 'Session expired.', 401);
      }
      assertNotBanned(session.user);
      await ctx.prisma.session.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      await issueSession(ctx, request, reply, session.user, session.family);
      return { user: toMe(session.user) };
    });

    fastify.post('/auth/logout', async (request, reply) => {
      const token = request.cookies[REFRESH_COOKIE];
      if (token) {
        await ctx.prisma.session.updateMany({
          where: { tokenHash: ctx.tokens.hashRefresh(token), revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      clearAuthCookies(ctx, reply);
      return reply.code(204).send();
    });
  };
}
