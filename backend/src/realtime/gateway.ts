import type { Server as HttpServer } from 'node:http';
import { APP_NAME, type ClientToServerEvents, type ServerToClientEvents } from '@seep/shared';
import { Server } from 'socket.io';

export type RealtimeServer = Server<ClientToServerEvents, ServerToClientEvents>;

/** Socket.IO gateway. Phase 0: hello + ping only. Rooms, auth and game events arrive in Phase 2. */
export function attachRealtime(httpServer: HttpServer, corsOrigin: string): RealtimeServer {
  const io: RealtimeServer = new Server(httpServer, {
    cors: { origin: corsOrigin, credentials: true },
  });

  io.on('connection', (socket) => {
    socket.emit('server:hello', { message: `Welcome to ${APP_NAME}` });
    socket.on('client:ping', (ack) => {
      ack({ pong: true, at: new Date().toISOString() });
    });
  });

  return io;
}
