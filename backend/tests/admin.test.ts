import type {
  AdminDashboard,
  AdminReport,
  AdminSettings,
  AdminUserDetail,
  AdminUserRow,
  Announcement,
  AuditEntry,
  CreateRoomResponse,
  MatchDetailResponse,
  Paged,
  PublicStatus,
  RoomView,
} from '@seep/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  api,
  createRoom,
  guest,
  player,
  Player,
  startServer,
  waitFor,
  type Session,
  type TestServer,
} from './support/harness';

describe('admin API', () => {
  let server: TestServer;
  let admin: Session;
  let user: Session;
  const open: Player[] = [];

  beforeAll(async () => {
    server = await startServer();
    admin = await guest(server, 'Boss');
    // Admins are registered users with role ADMIN (set in the DB, as the seed script does).
    await api(server, 'POST', '/auth/register', {
      cookie: admin.cookie,
      body: { username: 'Boss', email: `boss${Date.now()}@test.seep`, password: 'password123' },
    });
    await server.app.ctx.prisma.user.update({
      where: { id: admin.user.id },
      data: { role: 'ADMIN' },
    });
    user = await guest(server, 'Regular');
  });

  afterAll(async () => {
    open.forEach((p) => p.close());
    await server.close();
  });

  const as = <T>(s: Session, method: string, path: string, body?: unknown) =>
    api<T>(server, method, path, { cookie: s.cookie, ...(body !== undefined ? { body } : {}) });

  it('refuses every admin route to anonymous users (401) and regular users (403)', async () => {
    const routes: [string, string][] = [
      ['GET', '/admin/dashboard'],
      ['GET', '/admin/rooms'],
      ['POST', '/admin/rooms/ABCDEF/close'],
      ['GET', '/admin/users'],
      ['GET', `/admin/users/${user.user.id}`],
      ['POST', `/admin/users/${user.user.id}/chips`],
      ['POST', `/admin/users/${user.user.id}/ban`],
      ['POST', `/admin/users/${user.user.id}/unban`],
      ['POST', `/admin/users/${user.user.id}/reset`],
      ['POST', `/admin/users/${user.user.id}/role`],
      ['GET', '/admin/matches'],
      ['GET', '/admin/matches/x'],
      ['GET', '/admin/reports'],
      ['POST', '/admin/reports/x/resolve'],
      ['GET', '/admin/settings'],
      ['PUT', '/admin/settings'],
      ['GET', '/admin/announcements'],
      ['POST', '/admin/announcements'],
      ['PATCH', '/admin/announcements/x'],
      ['DELETE', '/admin/announcements/x'],
      ['GET', '/admin/audit'],
    ];
    for (const [method, path] of routes) {
      const anon = await api(
        server,
        method,
        path,
        method === 'GET' || method === 'DELETE' ? {} : { body: {} },
      );
      expect(anon.status, `${method} ${path} anon`).toBe(401);
      const regular = await as(
        user,
        method,
        path,
        method === 'GET' || method === 'DELETE' ? undefined : {},
      );
      expect(regular.status, `${method} ${path} user`).toBe(403);
    }
  });

  it('serves the dashboard', async () => {
    const res = await as<AdminDashboard>(admin, 'GET', '/admin/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.gamesPerDay).toHaveLength(30);
    expect(res.body.totalUsers).toBeGreaterThanOrEqual(2);
  });

  it('searches users, adjusts chips with a reason, and logs it', async () => {
    const list = await as<Paged<AdminUserRow>>(admin, 'GET', '/admin/users?q=regular');
    expect(list.body.items.some((u) => u.id === user.user.id)).toBe(true);
    const bad = await as<{ error: { code: string } }>(
      admin,
      'POST',
      `/admin/users/${user.user.id}/chips`,
      { amount: 50, reason: '' },
    );
    expect(bad.status).toBe(400);
    const tooMuch = await as(admin, 'POST', `/admin/users/${user.user.id}/chips`, {
      amount: -999_999,
      reason: 'oops',
    });
    expect(tooMuch.status).toBe(400);
    const res = await as<AdminUserRow>(admin, 'POST', `/admin/users/${user.user.id}/chips`, {
      amount: 250,
      reason: 'Tournament prize',
    });
    expect(res.body.chips).toBe(1250);
    const detail = await as<AdminUserDetail>(admin, 'GET', `/admin/users/${user.user.id}`);
    expect(detail.body.ledger[0]).toMatchObject({
      amount: 250,
      reason: 'ADMIN_ADJUST',
      note: 'Tournament prize',
      actorName: 'Boss',
    });
    const auditLog = await as<Paged<AuditEntry>>(admin, 'GET', '/admin/audit?action=user.chips');
    expect(auditLog.body.items[0]).toMatchObject({
      action: 'user.chips',
      targetId: user.user.id,
      admin: { username: 'Boss' },
    });
  });

  it('bans (blocks login, refresh and sockets, disconnects live sockets) and unbans', async () => {
    const victim = await player(server, 'Banned Bob');
    open.push(victim);
    const disconnected = new Promise<void>((resolve) =>
      victim.socket.once('disconnect', () => resolve()),
    );
    const res = await as<AdminUserRow>(admin, 'POST', `/admin/users/${victim.userId}/ban`, {
      hours: 24,
      reason: 'Abusive chat',
    });
    expect(res.body.bannedUntil).not.toBeNull();
    await disconnected;
    const me = await api(server, 'GET', '/me', { cookie: victim.session.cookie });
    expect(me.status).toBe(200); // access token still valid briefly…
    const again = new Player(server, victim.session);
    open.push(again);
    await expect(again.connected()).rejects.toThrow('BANNED');
    expect(
      (await as(admin, 'POST', `/admin/users/${admin.user.id}/ban`, { hours: 1, reason: 'self' }))
        .status,
    ).toBe(400);
    const unbanned = await as<AdminUserRow>(admin, 'POST', `/admin/users/${victim.userId}/unban`, {
      reason: 'Appeal accepted',
    });
    expect(unbanned.body.bannedUntil).toBeNull();
  });

  it('resets names and changes roles, refusing self-demotion and guest admins', async () => {
    const res = await as<AdminUserRow>(admin, 'POST', `/admin/users/${user.user.id}/reset`, {
      username: true,
      avatar: true,
    });
    expect(res.body.username).toMatch(/^Player-/);
    expect(
      (
        await as(admin, 'POST', `/admin/users/${admin.user.id}/role`, {
          role: 'USER',
          reason: 'test',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await as(admin, 'POST', `/admin/users/${user.user.id}/role`, {
          role: 'ADMIN',
          reason: 'test',
        })
      ).status,
    ).toBe(400);
  });

  it('applies settings: default rules for new rooms, reconnect grace, maintenance mode', async () => {
    const res = await as<AdminSettings>(admin, 'PUT', '/admin/settings', {
      defaultRules: { FOUR: { seepValue: 75 }, THREE: {}, TWO: {} },
      turnTimerSeconds: 45,
      reconnectGraceSeconds: 120,
    });
    expect(res.body).toMatchObject({ turnTimerSeconds: 45, reconnectGraceSeconds: 120 });
    const room = await as<CreateRoomResponse>(user, 'POST', '/rooms', { mode: 'FOUR' });
    expect(room.body.room.rules.seepValue).toBe(75);
    expect(room.body.room.turnTimerSeconds).toBe(45);
    expect(
      (
        await as(admin, 'PUT', '/admin/settings', {
          defaultRules: { FOUR: { variant: 'THIRTY' }, THREE: {}, TWO: {} },
        })
      ).status,
    ).toBe(400);

    await as(admin, 'PUT', '/admin/settings', { maintenanceMode: true });
    expect((await as(user, 'POST', '/rooms', { mode: 'TWO' })).status).toBe(503);
    expect((await api<PublicStatus>(server, 'GET', '/status')).body.maintenanceMode).toBe(true);
    await as(admin, 'PUT', '/admin/settings', {
      maintenanceMode: false,
      defaultRules: { FOUR: {}, THREE: {}, TWO: {} },
      turnTimerSeconds: 30,
      reconnectGraceSeconds: 90,
    });
  });

  it('manages announcements shown on the public status endpoint', async () => {
    const created = await as<Announcement>(admin, 'POST', '/admin/announcements', {
      message: 'Weekend tournament!',
    });
    expect(created.status).toBe(201);
    let status = await api<PublicStatus>(server, 'GET', '/status');
    expect(status.body.announcements.map((a) => a.message)).toContain('Weekend tournament!');
    await as(admin, 'PATCH', `/admin/announcements/${created.body.id}`, { active: false });
    status = await api<PublicStatus>(server, 'GET', '/status');
    expect(status.body.announcements.map((a) => a.message)).not.toContain('Weekend tournament!');
    expect((await as(admin, 'DELETE', `/admin/announcements/${created.body.id}`)).status).toBe(204);
  });

  it('players report others; admins resolve reports', async () => {
    expect(
      (await as(user, 'POST', '/reports', { targetUserId: user.user.id, reason: 'OTHER' })).status,
    ).toBe(400);
    const filed = await as<{ id: string }>(user, 'POST', '/reports', {
      targetUserId: admin.user.id,
      reason: 'CHAT_ABUSE',
      details: 'rude',
      roomCode: 'abcdef',
    });
    expect(filed.status).toBe(201);
    const list = await as<Paged<AdminReport>>(admin, 'GET', '/admin/reports?status=OPEN');
    expect(list.body.items.find((r) => r.id === filed.body.id)).toMatchObject({
      reason: 'CHAT_ABUSE',
      roomCode: 'ABCDEF',
    });
    const resolved = await as<AdminReport>(
      admin,
      'POST',
      `/admin/reports/${filed.body.id}/resolve`,
      {
        status: 'DISMISSED',
        resolution: 'No abuse found',
      },
    );
    expect(resolved.body).toMatchObject({ status: 'DISMISSED', resolvedBy: 'Boss' });
  });

  it('lists live rooms, lets admins watch private rooms, force-closes rooms, and reveals running matches', async () => {
    const host = await player(server, 'Room Host');
    open.push(host);
    const room = await createRoom(server, host.session, { mode: 'TWO' });
    await host.ok('room:join', { code: room.code });
    await host.ok('room:addBot', { seat: 1 });
    const started = await host.ok<{ matchId: string }>('game:start', {});

    const rooms = await as<{ items: { code: string; status: string }[] }>(
      admin,
      'GET',
      '/admin/rooms',
    );
    expect(rooms.body.items.find((r) => r.code === room.code)?.status).toBe('PLAYING');

    // A regular user cannot watch a private room; an admin can (read-only spectator view).
    const nosy = await player(server, 'Nosy');
    open.push(nosy);
    expect(await nosy.request('room:join', { code: room.code, spectate: true })).toMatchObject({
      code: 'GAME_IN_PROGRESS',
    });
    const watcher = new Player(server, admin);
    open.push(watcher);
    await watcher.connected();
    const view = await watcher.ok<RoomView>('room:join', { code: room.code, spectate: true });
    expect(view?.seats.every((s) => s.userId !== admin.user.id)).toBe(true);
    const spectated = await waitFor(() => watcher.view, 3000, 'admin spectator view');
    expect(spectated.hand).toEqual([]);

    const detail = await as<MatchDetailResponse>(
      admin,
      'GET',
      `/admin/matches/${started?.matchId ?? ''}`,
    );
    expect(detail.body.seed).toBeTruthy();
    const publicDetail = await api<MatchDetailResponse>(
      server,
      'GET',
      `/matches/${started?.matchId ?? ''}`,
    );
    expect(publicDetail.body.seed).toBeNull();
    const search = await as<Paged<{ id: string }>>(
      admin,
      'GET',
      `/admin/matches?roomCode=${room.code}`,
    );
    expect(search.body.items[0]?.id).toBe(started?.matchId);

    const closed = new Promise<{ reason: string }>((resolve) =>
      host.socket.once('room:closed', resolve),
    );
    expect((await as(admin, 'POST', `/admin/rooms/${room.code}/close`)).status).toBe(200);
    expect((await closed).reason).toBe('ADMIN');
    expect((await api(server, 'GET', `/rooms/${room.code}`)).status).toBe(404);
    const match = await server.app.ctx.prisma.match.findUnique({
      where: { id: started?.matchId ?? '' },
    });
    expect(match?.status).toBe('ABANDONED');
    const auditLog = await as<Paged<AuditEntry>>(admin, 'GET', '/admin/audit?action=room.close');
    expect(auditLog.body.items[0]?.targetId).toBe(room.code);
  });
});
