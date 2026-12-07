import {
  adminBanBodySchema,
  adminChipsBodySchema,
  adminResetBodySchema,
  adminRoleBodySchema,
  adminUnbanBodySchema,
  adminUsersQuerySchema,
  idParamSchema,
  type AdminMatchRow,
  type AdminUserDetail,
  type AdminUserRow,
  type Paged,
} from '@seep/shared';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context';
import type { Prisma, User } from '../../generated/prisma/client';
import { AppError, parseInput } from '../../lib/errors';
import { randomRoomCode } from '../../lib/ids';
import { USER_SOCKETS_CHANNEL, type RealtimeServer } from '../../realtime/types';
import { grantChips } from '../users/chips';
import { statsOf, toPublicUser } from '../users/serialize';
import { audit } from './audit';
import { adminOf } from './guard';

/** "Permanent" bans end in year 9999. */
const PERMANENT = new Date('9999-12-31T00:00:00Z');

export function toAdminUser(user: User): AdminUserRow {
  return {
    ...toPublicUser(user),
    email: user.email,
    role: user.role,
    chips: user.chips,
    stats: statsOf(user),
    bannedUntil:
      user.bannedUntil && user.bannedUntil.getTime() > Date.now()
        ? user.bannedUntil.toISOString()
        : null,
    createdAt: user.createdAt.toISOString(),
  };
}

export const matchRowInclude = {
  room: true,
  players: { orderBy: { seat: 'asc' as const } },
  _count: { select: { deals: true } },
} satisfies Prisma.MatchInclude;

export function toMatchRow(
  m: Prisma.MatchGetPayload<{ include: typeof matchRowInclude }>,
): AdminMatchRow {
  return {
    id: m.id,
    roomCode: m.room.code,
    mode: m.room.mode,
    status: m.status,
    players: m.players.map((p) => ({
      seat: p.seat,
      username: p.username,
      isBot: p.isBot,
      won: p.won,
      userId: p.userId,
    })),
    deals: m._count.deals,
    startedAt: m.startedAt.toISOString(),
    endedAt: m.endedAt?.toISOString() ?? null,
  };
}

export function adminUserRoutes(
  fastify: FastifyInstance,
  ctx: AppContext,
  io: RealtimeServer,
): void {
  async function target(id: string): Promise<User> {
    const user = await ctx.prisma.user.findUnique({ where: { id } });
    if (!user) throw new AppError('NOT_FOUND', 'User not found.', 404);
    return user;
  }

  fastify.get('/admin/users', async (request): Promise<Paged<AdminUserRow>> => {
    const q = parseInput(adminUsersQuerySchema, request.query);
    const now = new Date();
    const where: Prisma.UserWhereInput = {
      ...(q.q
        ? {
            OR: [
              { username: { contains: q.q, mode: 'insensitive' } },
              { email: { contains: q.q, mode: 'insensitive' } },
              { id: q.q },
            ],
          }
        : {}),
      ...(q.role ? { role: q.role } : {}),
      ...(q.guest ? { isGuest: q.guest === 'true' } : {}),
      ...(q.banned === 'true' ? { bannedUntil: { gt: now } } : {}),
      ...(q.banned === 'false'
        ? { OR: [{ bannedUntil: null }, { bannedUntil: { lte: now } }] }
        : {}),
    };
    const [items, total] = await Promise.all([
      ctx.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: q.limit,
        skip: q.offset,
      }),
      ctx.prisma.user.count({ where }),
    ]);
    return { items: items.map(toAdminUser), total };
  });

  fastify.get('/admin/users/:id', async (request): Promise<AdminUserDetail> => {
    const { id } = parseInput(idParamSchema, request.params);
    const user = await target(id);
    const [ledger, matches, reportsAgainst] = await Promise.all([
      ctx.prisma.chipTransaction.findMany({
        where: { userId: id },
        include: { actor: true },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      ctx.prisma.match.findMany({
        where: { players: { some: { userId: id } } },
        include: matchRowInclude,
        orderBy: { startedAt: 'desc' },
        take: 30,
      }),
      ctx.prisma.report.count({ where: { targetUserId: id } }),
    ]);
    return {
      ...toAdminUser(user),
      banReason: user.banReason,
      ledger: ledger.map((t) => ({
        id: t.id,
        amount: t.amount,
        balanceAfter: t.balanceAfter,
        reason: t.reason,
        note: t.note,
        actorName: t.actor?.username ?? null,
        createdAt: t.createdAt.toISOString(),
      })),
      matches: matches.map(toMatchRow),
      reportsAgainst,
    };
  });

  /** Adjust virtual chips (never below zero). Logged in the chip ledger and the audit log. */
  fastify.post('/admin/users/:id/chips', async (request): Promise<AdminUserRow> => {
    const admin = adminOf(request);
    const { id } = parseInput(idParamSchema, request.params);
    const body = parseInput(adminChipsBodySchema, request.body);
    const user = await target(id);
    if (user.chips + body.amount < 0) {
      throw new AppError(
        'INVALID_PAYLOAD',
        `That would leave ${user.chips + body.amount} chips (minimum 0).`,
      );
    }
    const updated = await ctx.prisma.$transaction((tx) =>
      grantChips(tx, id, body.amount, 'ADMIN_ADJUST', { note: body.reason, actorId: admin.id }),
    );
    await audit(
      ctx,
      admin.id,
      'user.chips',
      { type: 'user', id },
      { amount: body.amount, reason: body.reason, balance: updated.chips },
    );
    return toAdminUser(updated);
  });

  /** Ban for N hours (or permanently): revokes sessions and disconnects live sockets. */
  fastify.post('/admin/users/:id/ban', async (request): Promise<AdminUserRow> => {
    const admin = adminOf(request);
    const { id } = parseInput(idParamSchema, request.params);
    const body = parseInput(adminBanBodySchema, request.body);
    if (id === admin.id) throw new AppError('INVALID_PAYLOAD', 'You cannot ban yourself.');
    await target(id);
    const until =
      body.hours === null ? PERMANENT : new Date(Date.now() + body.hours * 60 * 60 * 1000);
    const updated = await ctx.prisma.user.update({
      where: { id },
      data: { bannedUntil: until, banReason: body.reason },
    });
    await ctx.prisma.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    io.in(USER_SOCKETS_CHANNEL(id)).disconnectSockets(true);
    await audit(
      ctx,
      admin.id,
      'user.ban',
      { type: 'user', id },
      { until: until.toISOString(), reason: body.reason },
    );
    return toAdminUser(updated);
  });

  fastify.post('/admin/users/:id/unban', async (request): Promise<AdminUserRow> => {
    const admin = adminOf(request);
    const { id } = parseInput(idParamSchema, request.params);
    const body = parseInput(adminUnbanBodySchema, request.body ?? {});
    await target(id);
    const updated = await ctx.prisma.user.update({
      where: { id },
      data: { bannedUntil: null, banReason: null },
    });
    await audit(ctx, admin.id, 'user.unban', { type: 'user', id }, { reason: body.reason ?? null });
    return toAdminUser(updated);
  });

  fastify.post('/admin/users/:id/reset', async (request): Promise<AdminUserRow> => {
    const admin = adminOf(request);
    const { id } = parseInput(idParamSchema, request.params);
    const body = parseInput(adminResetBodySchema, request.body);
    const before = await target(id);
    const updated = await ctx.prisma.user.update({
      where: { id },
      data: {
        ...(body.username ? { username: `Player-${randomRoomCode(4)}` } : {}),
        ...(body.avatar ? { avatar: 'default' } : {}),
      },
    });
    await audit(
      ctx,
      admin.id,
      'user.reset',
      { type: 'user', id },
      {
        username: body.username ? { from: before.username, to: updated.username } : undefined,
        avatar: body.avatar ? { from: before.avatar } : undefined,
      },
    );
    return toAdminUser(updated);
  });

  fastify.post('/admin/users/:id/role', async (request): Promise<AdminUserRow> => {
    const admin = adminOf(request);
    const { id } = parseInput(idParamSchema, request.params);
    const body = parseInput(adminRoleBodySchema, request.body);
    if (id === admin.id && body.role !== 'ADMIN') {
      throw new AppError('INVALID_PAYLOAD', 'You cannot remove your own admin role.');
    }
    const before = await target(id);
    if (before.isGuest && body.role === 'ADMIN') {
      throw new AppError('INVALID_PAYLOAD', 'Guests cannot be admins. They must register first.');
    }
    const updated = await ctx.prisma.user.update({ where: { id }, data: { role: body.role } });
    await audit(
      ctx,
      admin.id,
      'user.role',
      { type: 'user', id },
      { from: before.role, to: body.role, reason: body.reason },
    );
    return toAdminUser(updated);
  });
}
