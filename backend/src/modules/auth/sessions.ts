import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppContext } from '../../context';
import type { User } from '../../generated/prisma/client';
import { randomId, randomToken } from '../../lib/ids';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './tokens';

/** Creates a refresh session and sets both auth cookies. */
export async function issueSession(
  ctx: AppContext,
  request: FastifyRequest,
  reply: FastifyReply,
  user: User,
  family: string = randomId('fam_'),
): Promise<void> {
  const refresh = randomToken();
  await ctx.prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: ctx.tokens.hashRefresh(refresh),
      family,
      expiresAt: new Date(Date.now() + ctx.tokens.refreshTtlMs),
      userAgent: request.headers['user-agent']?.slice(0, 255) ?? null,
      ip: request.ip,
    },
  });
  const access = await ctx.tokens.signAccess({
    userId: user.id,
    role: user.role,
    isGuest: user.isGuest,
  });
  const base = { httpOnly: true, sameSite: 'lax' as const, secure: ctx.tokens.cookieSecure };
  reply.setCookie(ACCESS_COOKIE, access, {
    ...base,
    path: '/',
    maxAge: ctx.env.ACCESS_TOKEN_TTL_SECONDS,
  });
  reply.setCookie(REFRESH_COOKIE, refresh, {
    ...base,
    path: `${ctx.env.COOKIE_PATH_PREFIX}/auth`,
    maxAge: Math.floor(ctx.tokens.refreshTtlMs / 1000),
  });
}

export function clearAuthCookies(ctx: AppContext, reply: FastifyReply): void {
  reply.clearCookie(ACCESS_COOKIE, { path: '/' });
  reply.clearCookie(REFRESH_COOKIE, { path: `${ctx.env.COOKIE_PATH_PREFIX}/auth` });
}
