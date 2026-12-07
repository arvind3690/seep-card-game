import type { PresencePayload } from '@seep/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  api,
  createRoom,
  Player,
  player,
  startServer,
  waitFor,
  type TestServer,
} from './support/harness';

/** TIMER_SCALE 0.02: 30 s turn timer → 600 ms, 90 s reconnect grace → 1.8 s. */
describe('turn timer, bot takeover and reconnection', () => {
  let server: TestServer;
  const open: Player[] = [];

  beforeAll(async () => {
    server = await startServer({ TIMER_SCALE: '0.02', SWEEP_INTERVAL_MS: '200' });
  });

  afterAll(async () => {
    open.forEach((p) => p.close());
    await server.close();
  });

  async function p(name: string): Promise<Player> {
    const pl = await player(server, name);
    open.push(pl);
    return pl;
  }

  async function twoPlayerGame(idleName: string, activeName: string) {
    const idle = await p(idleName);
    const room = await createRoom(server, idle.session, { mode: 'TWO' });
    await idle.ok('room:join', { code: room.code });
    const active = await p(activeName);
    await active.ok('room:join', { code: room.code });
    await active.ok('room:ready', { ready: true });
    active.autoplay = true;
    const started = await idle.ok<{ matchId: string }>('game:start', {});
    return { idle, active, code: room.code, matchId: started?.matchId ?? '' };
  }

  it('sends turn:timer, auto-plays on timeout and hands the seat to a bot after 2 timeouts', async () => {
    const { idle, active, matchId } = await twoPlayerGame('Sleepy', 'Awake');
    const timer = await waitFor(
      () =>
        idle.received.find(
          (r) => r.event === 'turn:timer' && (r.payload as { endsAt: number | null }).endsAt,
        ),
      3000,
      'turn timer',
    );
    expect((timer.payload as { durationMs: number }).durationMs).toBe(600);

    const takeover = await waitFor(
      () =>
        idle.received.find(
          (r) =>
            r.event === 'presence:update' &&
            (r.payload as PresencePayload).userId === idle.userId &&
            (r.payload as PresencePayload).botControlled,
        ),
      10_000,
      'bot takeover',
    );
    expect((takeover.payload as PresencePayload).connected).toBe(true);
    expect(idle.room?.seats.find((s) => s.userId === idle.userId)?.botControlled).toBe(true);

    // The player comes back and takes the seat again.
    await idle.ok('game:resume', {});
    await waitFor(
      () => idle.room?.seats.find((s) => s.userId === idle.userId)?.botControlled === false,
      2000,
      'resume',
    );
    idle.autoplay = true;
    if (idle.myTurn()) void idle.play(idle.view?.legalMoves[0] ?? { type: 'BID', value: 9 });
    await waitFor(() => idle.ended && active.ended, 120_000, 'match end');

    const sources = await server.app.ctx.prisma.moveLog.groupBy({
      by: ['source'],
      where: { deal: { matchId } },
      _count: true,
    });
    const bySource = Object.fromEntries(sources.map((s) => [s.source, s._count]));
    expect(bySource.TIMEOUT).toBeGreaterThanOrEqual(2);
    expect(bySource.PLAYER).toBeGreaterThan(0);
  }, 150_000);

  it('a player who refreshes gets their seat and full view back within the grace period', async () => {
    const host = await p('Refresher');
    const room = await createRoom(server, host.session, { mode: 'TWO', turnTimerSeconds: 120 });
    await host.ok('room:join', { code: room.code });
    await host.ok('room:addBot', { seat: 1 });
    await host.ok('game:start', {});
    await waitFor(() => host.view, 3000, 'view');

    host.close();
    const record = async () => server.app.rooms.view(room.code);
    await waitFor(async () => (await record())?.seats[0]?.connected === false, 3000, 'disconnect');
    const back = new Player(server, host.session);
    open.push(back);
    await back.connected();
    const joined = await back.ok<{ seats: { userId: string | null; botControlled: boolean }[] }>(
      'room:join',
      {
        code: room.code,
      },
    );
    expect(joined?.seats[0]).toMatchObject({ userId: host.userId, botControlled: false });
    const view = await waitFor(() => back.view, 3000, 'restored view');
    expect(view.viewerSeat).toBe(0);
    const state = (await server.app.rooms.listRooms()).find((r) => r.code === room.code)?.game
      ?.state;
    expect(view.hand).toEqual(state?.hands[0]);
  });

  it('after the grace period a bot plays the seat until the player returns', async () => {
    const host = await p('Dropper');
    const room = await createRoom(server, host.session, { mode: 'TWO', turnTimerSeconds: 120 });
    await host.ok('room:join', { code: room.code });
    const b = await p('Stayer');
    await b.ok('room:join', { code: room.code });
    await b.ok('room:ready', { ready: true });
    b.autoplay = true;
    await host.ok('game:start', {});
    await waitFor(() => host.view, 3000, 'view');
    host.close();

    await waitFor(
      () => b.room?.seats[0]?.botControlled === true && b.room.seats[0].connected === false,
      6000,
      'grace expiry takeover',
    );
    const back = new Player(server, host.session);
    open.push(back);
    await back.connected();
    await back.ok('room:join', { code: room.code });
    await waitFor(() => b.room?.seats[0]?.botControlled === false, 3000, 'returned');
  });

  it('frees a lobby seat when the grace period expires', async () => {
    const host = await p('LobbyHost');
    const room = await createRoom(server, host.session, { mode: 'FOUR' });
    await host.ok('room:join', { code: room.code });
    const b = await p('LobbyLeaver');
    await b.ok('room:join', { code: room.code });
    b.close();
    await waitFor(() => host.room?.seats[1]?.kind === 'EMPTY', 6000, 'seat freed');
  });
});

describe('idle room cleanup', () => {
  let server: TestServer;

  beforeAll(async () => {
    // 0.05 min × 0.02 = 60 ms idle limit.
    server = await startServer({
      TIMER_SCALE: '0.02',
      ROOM_IDLE_MINUTES: '0.05',
      SWEEP_INTERVAL_MS: '100',
    });
  });

  afterAll(async () => {
    await server.close();
  });

  it('closes rooms with no connected humans', async () => {
    const host = await player(server, 'Ghost');
    const room = await createRoom(server, host.session, { mode: 'TWO' });
    await waitFor(
      async () => (await api(server, 'GET', `/rooms/${room.code}`)).status === 404,
      5000,
      'cleanup',
    );
    const row = await server.app.ctx.prisma.room.findUnique({ where: { code: room.code } });
    expect(row?.status).toBe('CLOSED');
    host.close();
  });
});
