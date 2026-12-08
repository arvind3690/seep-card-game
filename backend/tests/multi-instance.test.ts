import type { ChatMessage, MatchDetailResponse } from '@seep/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomId } from '../src/lib/ids';
import { findLeaks } from './support/leaks';
import { api, createRoom, player, startServer, waitFor, type TestServer } from './support/harness';

/**
 * Two backend instances sharing Postgres and Redis (room store, locks, Socket.IO Redis adapter), like the two
 * replicas behind Caddy in production. Players connected to different instances play one match together.
 */
describe('two server replicas', () => {
  let a: TestServer;
  let b: TestServer;

  beforeAll(async () => {
    const prefix = `seeptest:${randomId()}:`;
    a = await startServer({ REDIS_PREFIX: prefix });
    b = await startServer({ REDIS_PREFIX: prefix });
  });

  afterAll(async () => {
    await b.close();
    await a.close();
  });

  it('players on different replicas share a room, chat and a full match', async () => {
    const host = await player(a, 'Replica A');
    const guest = await player(b, 'Replica B');
    // The room is created through replica A's REST API and is visible on replica B.
    const room = await createRoom(a, host.session, { mode: 'TWO' });
    expect((await api(b, 'GET', `/rooms/${room.code}`)).status).toBe(200);

    await host.ok('room:join', { code: room.code });
    await guest.ok('room:join', { code: room.code });
    await waitFor(
      () => host.room?.seats[1]?.userId === guest.userId,
      3000,
      'cross-replica room:state',
    );

    const heard = new Promise<ChatMessage>((resolve) => host.socket.once('chat:message', resolve));
    await guest.ok('chat:send', { text: 'hello from replica B' });
    expect((await heard).text).toBe('hello from replica B');

    await guest.ok('room:ready', { ready: true });
    host.autoplay = true;
    guest.autoplay = true;
    const started = await host.ok<{ matchId: string }>('game:start', {});
    await waitFor(() => host.ended && guest.ended, 240_000, 'match end on both replicas');
    expect(host.rejected).toEqual([]);
    expect(guest.rejected).toEqual([]);

    const detail = await api<MatchDetailResponse>(b, 'GET', `/matches/${started?.matchId ?? ''}`);
    expect(detail.body.status).toBe('FINISHED');
    expect(findLeaks([...a.emits, ...b.emits])).toEqual([]);
    host.close();
    guest.close();
  }, 300_000);
});
