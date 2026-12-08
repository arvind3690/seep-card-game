import { createMatchConfig, replay, type MatchDetailResponse, type TableMode } from '@seep/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findLeaks } from './support/leaks';
import {
  api,
  createRoom,
  player,
  startServer,
  waitFor,
  type Player,
  type TestServer,
} from './support/harness';

describe('full matches over sockets', () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startServer();
  });

  afterAll(async () => {
    await server.close();
  });

  async function playFullMatch(
    mode: TableMode,
    humans: number,
    botLevel: 'easy' | 'medium' | 'hard' = 'easy',
    rules: Record<string, unknown> = {},
  ): Promise<{ players: Player[]; matchId: string }> {
    const players: Player[] = [];
    for (let i = 0; i < humans; i += 1) players.push(await player(server, `${mode}-p${i}`));
    const [host, ...others] = players;
    if (!host) throw new Error('need a host');
    const room = await createRoom(server, host.session, { mode, visibility: 'PUBLIC', rules });
    await host.ok('room:join', { code: room.code });
    for (const p of others) {
      await p.ok('room:join', { code: room.code });
      await p.ok('room:ready', { ready: true });
    }
    const seats = room.seats.length;
    for (let seat = humans; seat < seats; seat += 1) {
      await host.ok('room:addBot', { seat, level: botLevel });
    }
    for (const p of players) p.autoplay = true;
    const started = await host.ok<{ matchId: string }>('game:start', {});
    const matchId = started?.matchId ?? '';
    await waitFor(() => players.every((p) => p.ended), 240_000, `${mode} match to end`);
    return { players, matchId };
  }

  async function checkMatch(matchId: string, players: Player[]): Promise<void> {
    for (const p of players) expect(p.rejected).toEqual([]);
    const { status, body } = await api<MatchDetailResponse>(server, 'GET', `/matches/${matchId}`);
    expect(status).toBe(200);
    expect(body.status).toBe('FINISHED');
    expect(body.seed).toBeTruthy();
    expect(body.moves.length).toBeGreaterThan(0);
    expect(body.deals.every((d) => d.scores !== null)).toBe(true);
    // The persisted move log replays to the same final result.
    const final = replay(
      createMatchConfig(body.config.mode, body.config.rules),
      body.playerIds,
      body.seed ?? '',
      body.moves.map((m) => ({ playerId: m.playerId, move: m.move })),
    );
    expect(final.phase).toBe('MATCH_OVER');
    expect(final.winner).toBe(body.result?.winnerSide);
    expect(final.history.length).toBe(body.deals.length);
    // Stats were updated for every human.
    for (const p of players) {
      const me = await api<{ stats: { gamesPlayed: number } }>(server, 'GET', '/me', {
        cookie: p.session.cookie,
      });
      expect(me.body.stats.gamesPlayed).toBe(1);
    }
  }

  it('FOUR: 4 humans play a full match', async () => {
    const { players, matchId } = await playFullMatch('FOUR', 4);
    await checkMatch(matchId, players);
    players.forEach((p) => p.close());
  }, 300_000);

  it('THREE: 1 human + 2 bots play a full match', async () => {
    const { players, matchId } = await playFullMatch('THREE', 1);
    await checkMatch(matchId, players);
    players.forEach((p) => p.close());
  }, 300_000);

  it('TWO: 2 humans play a full match with the draw pile', async () => {
    const { players, matchId } = await playFullMatch('TWO', 2);
    await checkMatch(matchId, players);
    // Hands of 4 refilled one card at a time from the draw pile; no reserve hands or second half.
    const events = players[0]?.events.flatMap((b) => b.events) ?? [];
    expect(events.some((e) => e.type === 'DEALT' && e.count === 1)).toBe(true);
    expect(events.some((e) => e.type === 'RESERVE_PICKED' || e.type === 'HALF_ENDED')).toBe(false);
    players.forEach((p) => p.close());
  }, 300_000);

  it('TWO: a human against a hard bot (async Monte-Carlo decisions) plays a full match', async () => {
    const { players, matchId } = await playFullMatch('TWO', 1, 'hard');
    await checkMatch(matchId, players);
    const bySource = await server.app.ctx.prisma.moveLog.groupBy({
      by: ['source'],
      where: { deal: { matchId } },
      _count: true,
    });
    expect(bySource.find((s) => s.source === 'BOT')?._count ?? 0).toBeGreaterThan(10);
    players.forEach((p) => p.close());
  }, 300_000);

  it('THREE: medium bots play a full match', async () => {
    const { players, matchId } = await playFullMatch('THREE', 1, 'medium');
    await checkMatch(matchId, players);
    players.forEach((p) => p.close());
  }, 300_000);

  it('THIRTY (30-point variant): 4 humans play a full match', async () => {
    const { players, matchId } = await playFullMatch('FOUR', 4, 'easy', { variant: 'THIRTY' });
    await checkMatch(matchId, players);
    const detail = await server.app.ctx.prisma.match.findUnique({ where: { id: matchId } });
    expect((detail?.config as { rules: { variant: string } }).rules.variant).toBe('THIRTY');
    players.forEach((p) => p.close());
  }, 300_000);

  it('never leaks hidden information in any emitted payload', () => {
    expect(server.emits.some((e) => e.event === 'game:view')).toBe(true);
    expect(findLeaks(server.emits)).toEqual([]);
  });

  it('the leak checker flags a view that reveals an opponent card', () => {
    const emit = server.emits.find((e) => {
      const state = e.room.game?.state;
      return e.event === 'game:view' && state && state.hands.filter((h) => h.length > 0).length > 1;
    });
    if (!emit) throw new Error('no suitable view');
    const state = emit.room.game?.state;
    const view = emit.payload as { hand: string[]; viewerSeat: number | null };
    const other = state?.hands.find((h, seat) => seat !== view.viewerSeat && h.length > 0)?.[0];
    const tampered = {
      ...emit,
      payload: { ...view, floor: { loose: [other], houses: [], faceDownCount: 0 } },
    };
    expect(findLeaks([tampered]).some((p) => p.includes('reveals hidden card'))).toBe(true);
  });
});
