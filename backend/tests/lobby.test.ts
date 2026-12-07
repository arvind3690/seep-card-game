import type { RoomView, SwapRequestPayload } from '@seep/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createRoom,
  player,
  startServer,
  waitFor,
  type Player,
  type TestServer,
} from './support/harness';

describe('room lobby over sockets', () => {
  let server: TestServer;
  const open: Player[] = [];

  beforeAll(async () => {
    server = await startServer();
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

  it('seats joiners in free seats, shows FOUR teams, and handles ready/start rules', async () => {
    const host = await p('Host');
    const room = await createRoom(server, host.session, { mode: 'FOUR' });
    const joined = await host.ok<RoomView>('room:join', { code: room.code });
    expect(joined?.seats[0]).toMatchObject({ kind: 'HUMAN', userId: host.userId, connected: true });

    const b = await p('Bee');
    const view = await b.ok<RoomView>('room:join', { code: room.code });
    expect(view?.seats[1]?.userId).toBe(b.userId);
    expect(view?.seats.map((s) => s.side)).toEqual([0, 1, 0, 1]);

    let start = await host.request('game:start', {});
    expect(start).toMatchObject({ ok: false, code: 'SEATS_NOT_FILLED' });

    // Only the host adds bots.
    expect(await b.request('room:addBot', { seat: 2, level: 'easy' })).toMatchObject({
      ok: false,
      code: 'NOT_HOST',
    });
    await host.ok('room:addBot', { seat: 2, level: 'medium' });
    await host.ok('room:addBot', { seat: 3 });
    expect(await host.request('room:addBot', { seat: 3 })).toMatchObject({
      ok: false,
      code: 'SEAT_TAKEN',
    });

    start = await host.request('game:start', {});
    expect(start).toMatchObject({ ok: false, code: 'PLAYERS_NOT_READY' });
    await b.ok('room:ready', { ready: true });
    await waitFor(() => host.room?.seats[1]?.ready, 2000, 'ready broadcast');

    // Changing the rules resets ready flags.
    await host.ok('room:updateConfig', { rules: { seepValue: 40 }, turnTimerSeconds: 20 });
    await waitFor(
      () => host.room?.rules.seepValue === 40 && host.room.seats[1]?.ready === false,
      2000,
      'config',
    );
    expect(await b.request('room:updateConfig', { visibility: 'PUBLIC' })).toMatchObject({
      code: 'NOT_HOST',
    });
    await b.ok('room:ready', { ready: true });

    const started = await host.ok<{ matchId: string }>('game:start', {});
    expect(started?.matchId).toBeTruthy();
    await waitFor(() => host.view && b.view, 3000, 'game views');
    expect(host.room?.status).toBe('PLAYING');
    // Lobby actions are blocked mid-game.
    expect(await host.request('room:addBot', { seat: 1 })).toMatchObject({
      code: 'GAME_IN_PROGRESS',
    });
  });

  it('takes, swaps and trades seats (with the other player’s consent)', async () => {
    const host = await p('SwapHost');
    const room = await createRoom(server, host.session, { mode: 'THREE' });
    await host.ok('room:join', { code: room.code });
    const b = await p('SwapB');
    await b.ok('room:join', { code: room.code });
    expect(b.room?.seats[1]?.userId).toBe(b.userId);

    await b.ok('seat:take', { seat: 2 });
    await waitFor(() => host.room?.seats[2]?.userId === b.userId, 2000, 'seat move');
    expect(await b.request('seat:take', { seat: 0 })).toMatchObject({ code: 'SEAT_TAKEN' });
    expect(await b.request('seat:take', { seat: 3 })).toMatchObject({ code: 'INVALID_SEAT' });
    expect(await b.request('seat:take', { seat: 9 })).toMatchObject({ code: 'INVALID_PAYLOAD' });

    const requested = new Promise<SwapRequestPayload>((resolve) =>
      host.socket.once('seat:swapRequested', resolve),
    );
    const res = await b.ok<{ requestId: string }>('seat:swap', { seat: 0 });
    const req = await requested;
    expect(req.requestId).toBe(res?.requestId);
    await host.ok('seat:swapRespond', { requestId: req.requestId, accept: true });
    await waitFor(
      () => b.room?.seats[0]?.userId === b.userId && b.room.seats[2]?.userId === host.userId,
      2000,
      'swap',
    );
    expect(
      await host.request('seat:swapRespond', { requestId: req.requestId, accept: true }),
    ).toMatchObject({
      code: 'SWAP_NOT_FOUND',
    });
  });

  it('kicks players (who cannot rejoin) and transfers host when the host leaves', async () => {
    const host = await p('KickHost');
    const room = await createRoom(server, host.session, { mode: 'FOUR' });
    await host.ok('room:join', { code: room.code });
    const b = await p('Kicked');
    const c = await p('Stays');
    await b.ok('room:join', { code: room.code });
    await c.ok('room:join', { code: room.code });

    const kicked = new Promise((resolve) => b.socket.once('room:kicked', resolve));
    await host.ok('room:kick', { userId: b.userId });
    await kicked;
    expect(await b.request('room:join', { code: room.code })).toMatchObject({ code: 'KICKED' });

    await host.ok('room:leave', {});
    await waitFor(() => c.room?.hostId === c.userId, 2000, 'host transfer');
    expect(c.room?.seats[0]?.kind).toBe('EMPTY');
  });

  it('private rooms reject extra players; public rooms let them watch', async () => {
    const host = await p('PrivHost');
    const room = await createRoom(server, host.session, { mode: 'TWO' });
    await host.ok('room:join', { code: room.code });
    const b = await p('PrivB');
    await b.ok('room:join', { code: room.code });
    const c = await p('PrivC');
    expect(await c.request('room:join', { code: room.code })).toMatchObject({ code: 'ROOM_FULL' });

    const pub = await createRoom(server, host.session, { mode: 'TWO', visibility: 'PUBLIC' });
    await host.ok('room:join', { code: pub.code });
    await host.ok('room:addBot', { seat: 1 });
    const watcher = await p('Watcher');
    await watcher.ok('room:join', { code: pub.code, spectate: true });
    await waitFor(() => host.room?.spectatorCount === 1, 2000, 'spectator count');
    await host.ok('game:start', {});
    const v = await waitFor(() => watcher.view, 3000, 'spectator view');
    expect(v.viewerSeat).toBeNull();
    expect(v.hand).toEqual([]);
    expect(v.legalMoves).toEqual([]);
    expect(await watcher.request('game:bid', { value: 9, actionId: 'w1' })).toMatchObject({
      code: 'NOT_SEATED',
    });
  });

  it('validates payloads, rejects out-of-turn moves and ignores duplicate actionIds', async () => {
    const host = await p('DupHost');
    const room = await createRoom(server, host.session, { mode: 'TWO' });
    await host.ok('room:join', { code: room.code });
    const b = await p('DupB');
    await b.ok('room:join', { code: room.code });
    await b.ok('room:ready', { ready: true });

    expect(await host.request('room:join', { code: '!!' })).toMatchObject({
      code: 'INVALID_PAYLOAD',
    });
    expect(
      await host.request('game:move', { move: { type: 'THROW' }, actionId: 'x' }),
    ).toMatchObject({
      code: 'INVALID_PAYLOAD',
    });
    expect(await host.request('game:bid', { value: 9, actionId: 'early' })).toMatchObject({
      code: 'NO_GAME',
    });

    await host.ok('game:start', {});
    await waitFor(() => host.view && b.view, 3000, 'views');
    const bidder = host.myTurn() ? host : b;
    const other = bidder === host ? b : host;
    expect(await other.request('game:bid', { value: 9, actionId: 'other-1' })).toMatchObject({
      ok: false,
      code: 'NOT_YOUR_TURN',
    });
    const errorEvent = other.errors.at(-1);
    expect(errorEvent).toMatchObject({ code: 'NOT_YOUR_TURN', actionId: 'other-1' });

    const bid = bidder.view?.legalMoves.find((m) => m.type === 'BID');
    if (!bid || bid.type !== 'BID') throw new Error('bidder has no bid');
    const first = await bidder.request('game:bid', { value: bid.value, actionId: 'bid-1' });
    expect(first).toEqual({ ok: true });
    const again = await bidder.request('game:bid', { value: bid.value, actionId: 'bid-1' });
    expect(again).toEqual({ ok: true, duplicate: true });
    await waitFor(() => bidder.view?.phase === 'OPENING', 2000, 'opening');
  });

  it('broadcasts chat and emotes to the room', async () => {
    const host = await p('ChatHost');
    const room = await createRoom(server, host.session, { mode: 'TWO' });
    await host.ok('room:join', { code: room.code });
    const b = await p('ChatB');
    await b.ok('room:join', { code: room.code });
    const got = new Promise<{ text: string; kind: string; seat: number | null }>((resolve) =>
      b.socket.once('chat:message', resolve),
    );
    await host.ok('chat:send', { text: '  hello\u0007 table  ' });
    expect(await got).toMatchObject({ kind: 'text', text: 'hello  table', seat: 0 });
    await host.ok('emote:send', { emote: 'wave' });
    expect(await host.request('emote:send', { emote: 'nope' })).toMatchObject({
      code: 'INVALID_PAYLOAD',
    });
    expect(await host.request('chat:send', { text: 'x'.repeat(500) })).toMatchObject({
      code: 'INVALID_PAYLOAD',
    });
  });
});
