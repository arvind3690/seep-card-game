import {
  idParamSchema,
  type MatchDetailResponse,
  type MatchResult,
  type Move,
  type RuleConfig,
  type TableMode,
} from '@seep/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { AppContext } from '../../context';
import { AppError, parseInput } from '../../lib/errors';

/**
 * Loads a match with its players, deals and move log. Without `reveal`, the seed and moves are only included once
 * the match is over (they would expose hidden cards of a running game). Admins may reveal them.
 */
export async function loadMatchDetail(
  ctx: AppContext,
  id: string,
  reveal = false,
): Promise<MatchDetailResponse> {
  const match = await ctx.prisma.match.findUnique({
    where: { id },
    include: {
      room: true,
      players: { orderBy: { seat: 'asc' } },
      deals: { orderBy: { index: 'asc' }, include: { moves: { orderBy: { seq: 'asc' } } } },
    },
  });
  if (!match) throw new AppError('NOT_FOUND', 'Match not found.', 404);
  const show = reveal || match.status !== 'IN_PROGRESS';
  const config = match.config as unknown as { mode: TableMode; rules: RuleConfig };
  return {
    id: match.id,
    roomCode: match.room.code,
    status: match.status,
    config,
    players: match.players.map((p) => ({
      seat: p.seat,
      side: p.side,
      playerId: p.playerId,
      userId: p.userId,
      username: p.username,
      isBot: p.isBot,
      won: p.won,
    })),
    playerIds: match.playerIds as unknown as string[],
    seed: show ? match.seed : null,
    result: (match.result as unknown as MatchResult | null) ?? null,
    deals: match.deals.map((d) => ({ index: d.index, scores: d.scores })),
    moves: show
      ? match.deals.flatMap((d) =>
          d.moves.map((m) => ({
            dealIndex: d.index,
            seq: m.seq,
            playerId: m.playerId,
            move: m.move as unknown as Move,
            source: m.source,
            at: m.at.toISOString(),
          })),
        )
      : [],
    startedAt: match.startedAt.toISOString(),
    endedAt: match.endedAt?.toISOString() ?? null,
  };
}

/** Match history and replay data. The seed and move list are only revealed once the match is over. */
export function matchRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (fastify) => {
    fastify.get('/matches/:id', async (request): Promise<MatchDetailResponse> => {
      const { id } = parseInput(idParamSchema, request.params);
      return loadMatchDetail(ctx, id);
    });
  };
}
