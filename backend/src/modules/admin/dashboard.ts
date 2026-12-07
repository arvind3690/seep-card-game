import type { AdminDashboard, TableMode } from '@seep/shared';
import type { AppContext } from '../../context';
import type { RealtimeServer } from '../../realtime/types';
import type { RoomManager } from '../../realtime/room-manager';

const DAY_MS = 24 * 60 * 60 * 1000;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const n = typeof v === 'bigint' ? Number(v) : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Live numbers (sockets, Redis rooms) plus 30-day aggregates from Postgres. */
export async function buildDashboard(
  ctx: AppContext,
  rooms: RoomManager,
  io: RealtimeServer,
): Promise<AdminDashboard> {
  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const since = new Date(todayStart.getTime() - 29 * DAY_MS);

  const [sockets, live, perDay, durations, deals, seeps, bots, modes, totalUsers, openReports] =
    await Promise.all([
      io.fetchSockets(),
      rooms.listRooms(),
      ctx.prisma.$queryRaw<{ day: Date; games: bigint; finished: bigint }[]>`
      SELECT date_trunc('day', "startedAt" AT TIME ZONE 'UTC') AS day,
             count(*) AS games,
             count(*) FILTER (WHERE status = 'FINISHED') AS finished
      FROM "Match" WHERE "startedAt" >= ${since}
      GROUP BY 1 ORDER BY 1`,
      ctx.prisma.$queryRaw<{ minutes: number | null }[]>`
      SELECT avg(EXTRACT(EPOCH FROM ("endedAt" - "startedAt")) / 60.0) AS minutes
      FROM "Match" WHERE status = 'FINISHED' AND "startedAt" >= ${since}`,
      ctx.prisma.$queryRaw<{ deals: number | null }[]>`
      SELECT avg(c) AS deals FROM (
        SELECT count(d.id) AS c FROM "Match" m JOIN "Deal" d ON d."matchId" = m.id
        WHERE m.status = 'FINISHED' AND m."startedAt" >= ${since} GROUP BY m.id
      ) t`,
      ctx.prisma.$queryRaw<{ seeps: number | null }[]>`
      SELECT avg((SELECT coalesce(sum(x::int), 0) FROM jsonb_array_elements_text(d.scores -> 'seepCounts') x)) AS seeps
      FROM "Deal" d WHERE d.scores IS NOT NULL AND d."startedAt" >= ${since}`,
      ctx.prisma.$queryRaw<{ share: number | null }[]>`
      SELECT avg(CASE WHEN p."isBot" THEN 1.0 ELSE 0.0 END) AS share
      FROM "MatchPlayer" p JOIN "Match" m ON m.id = p."matchId" WHERE m."startedAt" >= ${since}`,
      ctx.prisma.$queryRaw<{ mode: TableMode; games: bigint }[]>`
      SELECT r.mode AS mode, count(*) AS games FROM "Match" m JOIN "Room" r ON r.id = m."roomId"
      WHERE m."startedAt" >= ${since} GROUP BY r.mode`,
      ctx.prisma.user.count(),
      ctx.prisma.report.count({ where: { status: 'OPEN' } }),
    ]);

  const byDay = new Map(perDay.map((r) => [r.day.toISOString().slice(0, 10), r]));
  const gamesPerDay = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(since.getTime() + i * DAY_MS).toISOString().slice(0, 10);
    const row = byDay.get(day);
    return { day, games: num(row?.games) ?? 0, finished: num(row?.finished) ?? 0 };
  });
  const sum = (days: number): number => gamesPerDay.slice(-days).reduce((n, d) => n + d.games, 0);
  const round = (v: number | null, digits = 2): number | null =>
    v === null ? null : Math.round(v * 10 ** digits) / 10 ** digits;

  return {
    onlineUsers: new Set(sockets.map((s) => s.data.userId)).size,
    activeRooms: live.filter((r) => r.status !== 'CLOSED').length,
    playingRooms: live.filter((r) => r.status === 'PLAYING').length,
    gamesToday: sum(1),
    games7d: sum(7),
    games30d: sum(30),
    gamesPerDay,
    avgMatchMinutes: round(num(durations[0]?.minutes), 1),
    avgDealsPerMatch: round(num(deals[0]?.deals), 1),
    seepsPerDeal: round(num(seeps[0]?.seeps)),
    botSeatShare: round(num(bots[0]?.share), 3),
    modeSplit: modes.map((m) => ({ mode: m.mode, games: num(m.games) ?? 0 })),
    totalUsers,
    openReports,
  };
}
