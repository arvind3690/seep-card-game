import type { ChatMessage } from '@seep/shared';
import { io as connect } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRoom, guest, player, startServer, type TestServer } from './support/harness';

describe('security hardening', () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startServer({ RATE_LIMIT_ROOMS_PER_MIN: '3' });
  });

  afterAll(async () => {
    await server.close();
  });

  it('sends security headers (helmet)', async () => {
    const res = await fetch(`${server.baseUrl}/health`);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('x-frame-options')).toBeTruthy();
  });

  it('refuses cookie-authenticated writes without the CSRF header', async () => {
    const g = await guest(server, 'Csrf Carl');
    const res = await fetch(`${server.baseUrl}/rooms`, {
      method: 'POST',
      headers: { cookie: g.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'TWO' }),
    });
    expect(res.status).toBe(403);
    // Reads need no header.
    const me = await fetch(`${server.baseUrl}/me`, { headers: { cookie: g.cookie } });
    expect(me.status).toBe(200);
  });

  it('refuses requests from other web origins', async () => {
    const res = await fetch(`${server.baseUrl}/auth/guest`, {
      method: 'POST',
      headers: {
        origin: 'https://evil.example',
        'x-seep-csrf': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ nickname: 'Evil' }),
    });
    expect(res.status).toBe(403);
    const ok = await fetch(`${server.baseUrl}/auth/guest`, {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'x-seep-csrf': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ nickname: 'Friendly' }),
    });
    expect(ok.status).toBe(201);
  });

  it('lets Bearer-token clients write without the CSRF header', async () => {
    const g = await guest(server, 'Bearer Bo');
    const token = g.cookie.replace(/^seep_at=/, '');
    const res = await fetch(`${server.baseUrl}/me`, {
      method: 'PATCH',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ avatar: 'tiger' }),
    });
    expect(res.status).toBe(200);
  });

  it('refuses socket handshakes from other web origins', async () => {
    const g = await guest(server, 'Socket Sid');
    const socket = connect(server.baseUrl, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { cookie: g.cookie, origin: 'https://evil.example' },
    });
    const error = await new Promise<Error>((resolve) => socket.once('connect_error', resolve));
    expect(error).toBeInstanceOf(Error);
    socket.close();
  });

  it('rate-limits room creation per user', async () => {
    const g = await guest(server, 'Room Spammer');
    const statuses: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const res = await fetch(`${server.baseUrl}/rooms`, {
        method: 'POST',
        headers: { cookie: g.cookie, 'x-seep-csrf': '1', 'content-type': 'application/json' },
        body: JSON.stringify({ mode: 'TWO' }),
      });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 3)).toEqual([201, 201, 201]);
    expect(statuses.slice(3)).toEqual([429, 429]);
  });

  it('masks profanity in chat (admin toggle) and strips control characters', async () => {
    const host = await player(server, 'Potty Mouth');
    await server.app.ctx.settings.update({ profanityFilter: true });
    const room = await createRoom(server, host.session, { mode: 'TWO' });
    await host.ok('room:join', { code: room.code });
    const got = new Promise<ChatMessage>((resolve) => host.socket.once('chat:message', resolve));
    await host.ok('chat:send', { text: 'what the fuck\u0007' });
    expect((await got).text).toBe('what the f***');

    await server.app.ctx.settings.update({ profanityFilter: false });
    const raw = new Promise<ChatMessage>((resolve) => host.socket.once('chat:message', resolve));
    await host.ok('chat:send', { text: 'what the fuck' });
    expect((await raw).text).toBe('what the fuck');
    await server.app.ctx.settings.update({ profanityFilter: true });
    host.close();
  });
});
