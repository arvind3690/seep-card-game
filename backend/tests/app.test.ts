import type { AddressInfo } from 'node:net';
import type { ClientToServerEvents, ServerToClientEvents } from '@seep/shared';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp, type App } from '../src/app';
import { loadEnv } from '../src/env';

describe('backend scaffold', () => {
  let app: App;
  let baseUrl: string;

  beforeAll(async () => {
    app = await buildApp(loadEnv({ NODE_ENV: 'test' }));
    await app.fastify.listen({ host: '127.0.0.1', port: 0 });
    const { port } = app.fastify.server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await app.fastify.close();
  });

  it('GET /health returns ok', async () => {
    const res = await app.fastify.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', service: 'seep-backend' });
  });

  it('accepts a Socket.IO connection and answers ping', async () => {
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = connect(baseUrl, {
      transports: ['websocket'],
      forceNew: true,
    });
    try {
      const hello = await new Promise<{ message: string }>((resolve) =>
        socket.once('server:hello', resolve),
      );
      expect(hello.message).toContain('Seep');
      const pong = await new Promise<{ pong: true; at: string }>((resolve) =>
        socket.emit('client:ping', resolve),
      );
      expect(pong.pong).toBe(true);
    } finally {
      socket.disconnect();
    }
  });
});
