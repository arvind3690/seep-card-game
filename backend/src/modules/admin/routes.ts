import {
  adminAuditQuerySchema,
  adminMatchesQuerySchema,
  adminReportsQuerySchema,
  adminResolveReportBodySchema,
  adminSettingsBodySchema,
  announcementBodySchema,
  announcementPatchSchema,
  idParamSchema,
  roomCodeSchema,
  TABLE_MODES,
  type AdminDashboard,
  type AdminMatchRow,
  type AdminReport,
  type AdminRoomRow,
  type AdminSettings,
  type Announcement,
  type AuditEntry,
  type MatchDetailResponse,
  type Paged,
} from '@seep/shared';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context';
import type { Prisma } from '../../generated/prisma/client';
import { AppError, parseInput } from '../../lib/errors';
import { spectatorIds } from '../../realtime/room-model';
import type { RoomManager } from '../../realtime/room-manager';
import type { RealtimeServer } from '../../realtime/types';
import { loadMatchDetail } from '../game/routes';
import { audit } from './audit';
import { buildDashboard } from './dashboard';
import { adminOf, requireAdmin } from './guard';
import { adminUserRoutes, matchRowInclude, toMatchRow } from './users';

const codeParam = z.object({ code: roomCodeSchema });

const reportInclude = {
  reporter: true,
  target: true,
  resolvedBy: true,
} satisfies Prisma.ReportInclude;

function toReport(r: Prisma.ReportGetPayload<{ include: typeof reportInclude }>): AdminReport {
  return {
    id: r.id,
    reporter: { id: r.reporter.id, username: r.reporter.username },
    target: {
      id: r.target.id,
      username: r.target.username,
      bannedUntil:
        r.target.bannedUntil && r.target.bannedUntil.getTime() > Date.now()
          ? r.target.bannedUntil.toISOString()
          : null,
    },
    roomCode: r.roomCode,
    reason: r.reason,
    details: r.details,
    status: r.status,
    resolution: r.resolution,
    resolvedBy: r.resolvedBy?.username ?? null,
    resolvedAt: r.resolvedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

function toAnnouncement(
  a: Prisma.AnnouncementGetPayload<{ include: { createdBy: true } }>,
): Announcement {
  return {
    id: a.id,
    message: a.message,
    active: a.active,
    startsAt: a.startsAt.toISOString(),
    endsAt: a.endsAt?.toISOString() ?? null,
    createdBy: a.createdBy.username,
    createdAt: a.createdAt.toISOString(),
  };
}

/** Every route under /admin. The preHandler re-checks role = ADMIN in the database on each request. */
export function adminRoutes(
  ctx: AppContext,
  rooms: RoomManager,
  io: RealtimeServer,
): FastifyPluginAsync {
  return async (fastify) => {
    fastify.decorateRequest('admin', null);
    fastify.addHook('preHandler', requireAdmin(ctx));

    fastify.get('/admin/dashboard', async (): Promise<AdminDashboard> =>
      buildDashboard(ctx, rooms, io),
    );

    // ---- Live rooms -------------------------------------------------------------------------------------------
    fastify.get('/admin/rooms', async (): Promise<{ items: AdminRoomRow[] }> => {
      const all = await rooms.listRooms();
      const items = all
        .filter((r) => r.status !== 'CLOSED')
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((r): AdminRoomRow => ({
          code: r.code,
          mode: r.mode,
          status: r.status,
          visibility: r.visibility,
          hostName:
            r.members[r.hostId]?.username ??
            r.seats.find((s) => s.userId === r.hostId)?.username ??
            '—',
          players: r.seats.map((s, seat) => ({
            seat,
            name: s.username,
            kind: s.kind,
            connected:
              s.kind === 'BOT' || (s.userId !== null && r.members[s.userId]?.connected === true),
          })),
          spectators: spectatorIds(r).length,
          matchId: r.game?.matchId ?? null,
          createdAt: new Date(r.createdAt).toISOString(),
        }));
      return { items };
    });

    fastify.post('/admin/rooms/:code/close', async (request) => {
      const admin = adminOf(request);
      const { code } = parseInput(codeParam, request.params);
      if (!(await rooms.view(code))) throw new AppError('ROOM_NOT_FOUND', 'Room not found.', 404);
      await rooms.adminClose(code);
      await audit(ctx, admin.id, 'room.close', { type: 'room', id: code });
      return { ok: true };
    });

    // ---- Matches ----------------------------------------------------------------------------------------------
    fastify.get('/admin/matches', async (request): Promise<Paged<AdminMatchRow>> => {
      const q = parseInput(adminMatchesQuerySchema, request.query);
      const where: Prisma.MatchWhereInput = {
        ...(q.userId ? { players: { some: { userId: q.userId } } } : {}),
        ...(q.roomCode ? { room: { code: q.roomCode } } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(q.from || q.to
          ? { startedAt: { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) } }
          : {}),
      };
      const [items, total] = await Promise.all([
        ctx.prisma.match.findMany({
          where,
          include: matchRowInclude,
          orderBy: { startedAt: 'desc' },
          take: q.limit,
          skip: q.offset,
        }),
        ctx.prisma.match.count({ where }),
      ]);
      return { items: items.map(toMatchRow), total };
    });

    /** Full match incl. seed and move log (also for running matches) — replay and JSON export. */
    fastify.get('/admin/matches/:id', async (request): Promise<MatchDetailResponse> => {
      const { id } = parseInput(idParamSchema, request.params);
      return loadMatchDetail(ctx, id, true);
    });

    // ---- Reports ----------------------------------------------------------------------------------------------
    fastify.get('/admin/reports', async (request): Promise<Paged<AdminReport>> => {
      const q = parseInput(adminReportsQuerySchema, request.query);
      const where: Prisma.ReportWhereInput = q.status ? { status: q.status } : {};
      const [items, total] = await Promise.all([
        ctx.prisma.report.findMany({
          where,
          include: reportInclude,
          orderBy: { createdAt: 'desc' },
          take: q.limit,
          skip: q.offset,
        }),
        ctx.prisma.report.count({ where }),
      ]);
      return { items: items.map(toReport), total };
    });

    fastify.post('/admin/reports/:id/resolve', async (request): Promise<AdminReport> => {
      const admin = adminOf(request);
      const { id } = parseInput(idParamSchema, request.params);
      const body = parseInput(adminResolveReportBodySchema, request.body);
      const exists = await ctx.prisma.report.findUnique({ where: { id } });
      if (!exists) throw new AppError('NOT_FOUND', 'Report not found.', 404);
      const report = await ctx.prisma.report.update({
        where: { id },
        data: {
          status: body.status,
          resolution: body.resolution || null,
          resolvedById: admin.id,
          resolvedAt: new Date(),
        },
        include: reportInclude,
      });
      await audit(ctx, admin.id, 'report.resolve', { type: 'report', id }, body);
      return toReport(report);
    });

    // ---- Settings ---------------------------------------------------------------------------------------------
    fastify.get('/admin/settings', async (): Promise<AdminSettings> => ctx.settings.get());

    fastify.put('/admin/settings', async (request): Promise<AdminSettings> => {
      const admin = adminOf(request);
      const body = parseInput(adminSettingsBodySchema, request.body);
      if (
        body.defaultRules &&
        TABLE_MODES.some((m) => body.defaultRules?.[m].variant === 'THIRTY')
      ) {
        throw new AppError('VARIANT_NOT_SUPPORTED', 'The THIRTY variant is not available yet.');
      }
      const before = await ctx.settings.get();
      const after = await ctx.settings.update(body);
      await audit(ctx, admin.id, 'settings.update', { type: 'settings' }, { before, after: body });
      return after;
    });

    // ---- Announcements ----------------------------------------------------------------------------------------
    fastify.get('/admin/announcements', async (): Promise<{ items: Announcement[] }> => {
      const items = await ctx.prisma.announcement.findMany({
        include: { createdBy: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return { items: items.map(toAnnouncement) };
    });

    fastify.post('/admin/announcements', async (request, reply): Promise<Announcement> => {
      const admin = adminOf(request);
      const body = parseInput(announcementBodySchema, request.body);
      const created = await ctx.prisma.announcement.create({
        data: {
          message: body.message,
          active: body.active,
          endsAt: body.endsAt ?? null,
          createdById: admin.id,
        },
        include: { createdBy: true },
      });
      await audit(
        ctx,
        admin.id,
        'announcement.create',
        { type: 'announcement', id: created.id },
        { message: body.message },
      );
      reply.code(201);
      return toAnnouncement(created);
    });

    fastify.patch('/admin/announcements/:id', async (request): Promise<Announcement> => {
      const admin = adminOf(request);
      const { id } = parseInput(idParamSchema, request.params);
      const body = parseInput(announcementPatchSchema, request.body);
      if (!(await ctx.prisma.announcement.findUnique({ where: { id } }))) {
        throw new AppError('NOT_FOUND', 'Announcement not found.', 404);
      }
      const updated = await ctx.prisma.announcement.update({
        where: { id },
        data: body,
        include: { createdBy: true },
      });
      await audit(ctx, admin.id, 'announcement.update', { type: 'announcement', id }, body);
      return toAnnouncement(updated);
    });

    fastify.delete('/admin/announcements/:id', async (request, reply) => {
      const admin = adminOf(request);
      const { id } = parseInput(idParamSchema, request.params);
      const deleted = await ctx.prisma.announcement.deleteMany({ where: { id } });
      if (deleted.count === 0) throw new AppError('NOT_FOUND', 'Announcement not found.', 404);
      await audit(ctx, admin.id, 'announcement.delete', { type: 'announcement', id });
      return reply.code(204).send();
    });

    // ---- Audit log --------------------------------------------------------------------------------------------
    fastify.get('/admin/audit', async (request): Promise<Paged<AuditEntry>> => {
      const q = parseInput(adminAuditQuerySchema, request.query);
      const where: Prisma.AdminAuditLogWhereInput = q.action
        ? { action: { startsWith: q.action } }
        : {};
      const [items, total] = await Promise.all([
        ctx.prisma.adminAuditLog.findMany({
          where,
          include: { admin: true },
          orderBy: { createdAt: 'desc' },
          take: q.limit,
          skip: q.offset,
        }),
        ctx.prisma.adminAuditLog.count({ where }),
      ]);
      return {
        items: items.map((a) => ({
          id: a.id,
          admin: { id: a.admin.id, username: a.admin.username },
          action: a.action,
          targetType: a.targetType,
          targetId: a.targetId,
          details: a.details,
          createdAt: a.createdAt.toISOString(),
        })),
        total,
      };
    });

    adminUserRoutes(fastify, ctx, io);
  };
}
