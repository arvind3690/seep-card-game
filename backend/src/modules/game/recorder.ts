import {
  sideOf,
  type DealResult,
  type GameEvent,
  type MatchResult,
  type MatchState,
  type Move,
  type MoveSource,
} from '@seep/shared';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import type { RoomRecord } from '../../realtime/room-model';

function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/** Durable match records: Match, MatchPlayer, Deal, MoveLog (full move log for replay). */
export class MatchRecorder {
  constructor(private readonly prisma: PrismaClient) {}

  async createMatch(room: RoomRecord, state: MatchState): Promise<string> {
    const match = await this.prisma.match.create({
      data: {
        roomId: room.dbId,
        seed: state.seed,
        config: json(state.config),
        playerIds: json(state.players),
        players: {
          create: room.seats.map((s, seat) => ({
            seat,
            side: sideOf(room.mode, seat),
            playerId: s.playerId ?? '',
            userId: s.kind === 'HUMAN' ? s.userId : null,
            username: s.username ?? 'Player',
            isBot: s.kind === 'BOT',
          })),
        },
      },
    });
    await this.prisma.room.update({ where: { id: room.dbId }, data: { status: 'PLAYING' } });
    return match.id;
  }

  async startDeal(matchId: string, index: number): Promise<string> {
    const deal = await this.prisma.deal.upsert({
      where: { matchId_index: { matchId, index } },
      update: {},
      create: { matchId, index },
    });
    return deal.id;
  }

  async logMove(input: {
    dealId: string;
    seq: number;
    playerId: string;
    move: Move;
    events: GameEvent[];
    source: MoveSource;
  }): Promise<void> {
    await this.prisma.moveLog.create({
      data: {
        dealId: input.dealId,
        seq: input.seq,
        playerId: input.playerId,
        move: json(input.move),
        events: json(input.events),
        source: input.source,
      },
    });
  }

  async endDeal(dealId: string, result: DealResult): Promise<void> {
    await this.prisma.deal.update({
      where: { id: dealId },
      data: { scores: json(result), endedAt: new Date() },
    });
  }

  /** Marks the match finished and updates every human's stats. */
  async finishMatch(
    room: RoomRecord,
    matchId: string,
    state: MatchState,
    seepsBySeat: number[],
  ): Promise<MatchResult> {
    const winnerSide = state.winner ?? 0;
    const result: MatchResult = {
      winnerSide,
      lead: state.lead,
      totals: [...state.totals],
      baazisWon: [...state.baazisWon],
      deals: state.history.length,
    };
    const bestBySide = new Map<number, number>();
    for (const deal of state.history) {
      deal.totals.forEach((total, side) => {
        bestBySide.set(side, Math.max(bestBySide.get(side) ?? 0, total));
      });
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.match.update({
        where: { id: matchId },
        data: { status: 'FINISHED', result: json(result), endedAt: new Date() },
      });
      for (let seat = 0; seat < room.seats.length; seat += 1) {
        const side = sideOf(room.mode, seat);
        const won = side === winnerSide;
        await tx.matchPlayer.update({
          where: { matchId_seat: { matchId, seat } },
          data: { won },
        });
        const s = room.seats[seat];
        if (s?.kind !== 'HUMAN' || !s.userId) continue;
        const best = bestBySide.get(side) ?? 0;
        await tx.user.update({
          where: { id: s.userId },
          data: {
            gamesPlayed: { increment: 1 },
            gamesWon: { increment: won ? 1 : 0 },
            seeps: { increment: seepsBySeat[seat] ?? 0 },
          },
        });
        await tx.$executeRaw`UPDATE "User" SET "bestDeal" = GREATEST("bestDeal", ${best}) WHERE "id" = ${s.userId}`;
      }
      await tx.room.update({ where: { id: room.dbId }, data: { status: 'FINISHED' } });
    });
    return result;
  }

  async abandonMatch(matchId: string): Promise<void> {
    await this.prisma.match.updateMany({
      where: { id: matchId, status: 'IN_PROGRESS' },
      data: { status: 'ABANDONED', endedAt: new Date() },
    });
  }

  async setRoomStatus(roomDbId: string, status: 'LOBBY' | 'CLOSED'): Promise<void> {
    await this.prisma.room.update({
      where: { id: roomDbId },
      data: { status, ...(status === 'CLOSED' ? { closedAt: new Date() } : {}) },
    });
  }
}
