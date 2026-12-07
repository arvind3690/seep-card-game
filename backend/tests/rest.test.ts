import type { AuthResponse, CreateRoomResponse, MeResponse, RoomListItem } from '@seep/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, guest, player, startServer, type TestServer } from './support/harness';

function cookies(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

describe('REST API', () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startServer();
  });

  afterAll(async () => {
    await server.close();
  });

  it('allows browser preflights for every method the web app uses', async () => {
    for (const method of ['PATCH', 'PUT', 'DELETE']) {
      const res = await fetch(`${server.baseUrl}/me`, {
        method: 'OPTIONS',
        headers: {
          origin: 'http://localhost:3000',
          'access-control-request-method': method,
          'access-control-request-headers': 'content-type',
        },
      });
      expect(res.status).toBeLessThan(300);
      expect(res.headers.get('access-control-allow-methods')).toContain(method);
      expect(res.headers.get('access-control-allow-credentials')).toBe('true');
    }
  });

  it('GET /health returns ok', async () => {
    const res = await api<{ status: string; service: string }>(server, 'GET', '/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', service: 'seep-backend' });
  });

  it('guest sign-in sets httpOnly cookies and grants signup chips', async () => {
    const res = await api<AuthResponse>(server, 'POST', '/auth/guest', {
      body: { nickname: 'Guesty' },
    });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      username: 'Guesty',
      isGuest: true,
      role: 'USER',
      chips: 1000,
    });
    const setCookie = res.res.headers.getSetCookie();
    expect(setCookie.some((c) => c.startsWith('seep_at=') && /HttpOnly/i.test(c))).toBe(true);
    expect(setCookie.some((c) => c.startsWith('seep_rt=') && /HttpOnly/i.test(c))).toBe(true);
  });

  it('validates bodies with the shared Zod schemas', async () => {
    const res = await api<{ error: { code: string } }>(server, 'POST', '/auth/guest', {
      body: { nickname: 'x' },
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_PAYLOAD');
  });

  it('register → me → patch me → login → refresh → logout', async () => {
    const email = `u${Date.now()}@test.seep`;
    const reg = await api<AuthResponse>(server, 'POST', '/auth/register', {
      body: { username: 'Reggie', email, password: 'password123' },
    });
    expect(reg.status).toBe(201);
    const dup = await api<{ error: { code: string } }>(server, 'POST', '/auth/register', {
      body: { username: 'Reggie2', email, password: 'password123' },
    });
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');

    const bad = await api<{ error: { code: string } }>(server, 'POST', '/auth/login', {
      body: { email, password: 'wrong-password' },
    });
    expect(bad.status).toBe(401);

    const login = await api<AuthResponse>(server, 'POST', '/auth/login', {
      body: { email, password: 'password123' },
    });
    expect(login.status).toBe(200);
    const jar = cookies(login.res);

    const me = await api<MeResponse>(server, 'GET', '/me', { cookie: jar });
    expect(me.body).toMatchObject({ email, isGuest: false, canClaimDaily: true });

    const patched = await api<MeResponse>(server, 'PATCH', '/me', {
      cookie: jar,
      body: { username: 'Reginald', avatar: 'tiger' },
    });
    expect(patched.body).toMatchObject({ username: 'Reginald', avatar: 'tiger' });

    const refreshed = await api<AuthResponse>(server, 'POST', '/auth/refresh', { cookie: jar });
    expect(refreshed.status).toBe(200);
    // The old refresh token was rotated: reusing it fails (and revokes the family).
    const reused = await api(server, 'POST', '/auth/refresh', { cookie: jar });
    expect(reused.status).toBe(401);

    const out = await api(server, 'POST', '/auth/logout', { cookie: cookies(refreshed.res) });
    expect(out.status).toBe(204);
  });

  it('upgrades a guest to a registered account, keeping the same user', async () => {
    const g = await guest(server, 'Upgrader');
    const reg = await api<AuthResponse>(server, 'POST', '/auth/register', {
      cookie: g.cookie,
      body: { username: 'Upgraded', email: `g${Date.now()}@test.seep`, password: 'password123' },
    });
    expect(reg.body.user.id).toBe(g.user.id);
    expect(reg.body.user.isGuest).toBe(false);
  });

  it('requires auth for /me', async () => {
    const res = await api<{ error: { code: string } }>(server, 'GET', '/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('daily virtual chips can be claimed once per day', async () => {
    const g = await guest(server, 'Daily');
    const first = await api<{ amount: number; chips: number }>(server, 'POST', '/me/daily-chips', {
      cookie: g.cookie,
    });
    expect(first.status).toBe(200);
    expect(first.body.chips).toBe(1500);
    const second = await api<{ error: { code: string } }>(server, 'POST', '/me/daily-chips', {
      cookie: g.cookie,
    });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('ALREADY_CLAIMED');
  });

  it('creates rooms, lists public rooms and fetches a room by code', async () => {
    const host = await player(server, 'Hosty');
    const created = await api<CreateRoomResponse>(server, 'POST', '/rooms', {
      cookie: host.session.cookie,
      body: { mode: 'FOUR', visibility: 'PUBLIC', rules: { seepValue: 50 } },
    });
    expect(created.status).toBe(201);
    const code = created.body.room.code;
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(created.body.shareUrl).toContain(`/room/${code}`);
    expect(created.body.room.teams).toEqual([
      [0, 2],
      [1, 3],
    ]);

    // Not listed until someone is connected.
    let list = await api<{ rooms: RoomListItem[] }>(server, 'GET', '/rooms');
    expect(list.body.rooms.some((r) => r.code === code)).toBe(false);
    await host.ok('room:join', { code });
    list = await api<{ rooms: RoomListItem[] }>(server, 'GET', '/rooms');
    expect(list.body.rooms.find((r) => r.code === code)).toMatchObject({
      seatsTaken: 1,
      seatsTotal: 4,
    });

    const one = await api<{ room: { code: string } }>(
      server,
      'GET',
      `/rooms/${code.toLowerCase()}`,
    );
    expect(one.body.room.code).toBe(code);
    const missing = await api(server, 'GET', '/rooms/ZZZZZZ');
    expect(missing.status).toBe(404);
    host.close();
  });

  it('rejects unauthenticated room creation and invalid configs', async () => {
    const anon = await api(server, 'POST', '/rooms', { body: { mode: 'TWO' } });
    expect(anon.status).toBe(401);
    const g = await guest(server, 'Configgy');
    const bad = await api(server, 'POST', '/rooms', { cookie: g.cookie, body: { mode: 'FIVE' } });
    expect(bad.status).toBe(400);
    // THIRTY (30-point Punjab) is for 2 or 4 players.
    const thirty = await api<CreateRoomResponse>(server, 'POST', '/rooms', {
      cookie: g.cookie,
      body: { mode: 'TWO', rules: { variant: 'THIRTY' } },
    });
    expect(thirty.status).toBe(201);
    expect(thirty.body.room.rules.variant).toBe('THIRTY');
    const three = await api<{ error: { code: string } }>(server, 'POST', '/rooms', {
      cookie: g.cookie,
      body: { mode: 'THREE', rules: { variant: 'THIRTY' } },
    });
    expect(three.body.error.code).toBe('VARIANT_NOT_SUPPORTED');
  });

  it('blocks new rooms in maintenance mode', async () => {
    const g = await guest(server, 'Maint');
    await server.app.ctx.settings.update({ maintenanceMode: true });
    try {
      const res = await api<{ error: { code: string } }>(server, 'POST', '/rooms', {
        cookie: g.cookie,
        body: { mode: 'TWO' },
      });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('MAINTENANCE');
    } finally {
      await server.app.ctx.settings.update({ maintenanceMode: false });
    }
  });

  it('serves stats, leaderboard and 404 for unknown matches', async () => {
    const g = await guest(server, 'Statty');
    const stats = await api<{ stats: { gamesPlayed: number } }>(
      server,
      'GET',
      `/users/${g.user.id}/stats`,
    );
    expect(stats.body.stats.gamesPlayed).toBe(0);
    const board = await api<{ entries: unknown[] }>(server, 'GET', '/leaderboard?limit=5');
    expect(Array.isArray(board.body.entries)).toBe(true);
    const match = await api(server, 'GET', '/matches/nope');
    expect(match.status).toBe(404);
  });

  it('rejects socket connections without a valid session', async () => {
    const { io } = await import('socket.io-client');
    const socket = io(server.baseUrl, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    const error = await new Promise<Error>((resolve) => socket.once('connect_error', resolve));
    expect(error.message).toBe('UNAUTHORIZED');
    socket.close();
  });

  it('answers socket ping', async () => {
    const p = await player(server, 'Pinger');
    const pong = await new Promise<{ pong: true }>((resolve) =>
      p.socket.emit('client:ping', resolve),
    );
    expect(pong.pong).toBe(true);
    p.close();
  });
});
