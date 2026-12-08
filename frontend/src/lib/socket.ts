import type { ClientToServerEvents, ServerToClientEvents } from '@seep/shared';
import { io, type Socket } from 'socket.io-client';
import { socketUrl } from './config';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Creates a (not yet connected) Socket.IO client for the game server. */
export function createGameSocket(url: string = socketUrl): GameSocket {
  // WebSocket first (no sticky sessions needed); long-polling only as a fallback.
  const options = {
    autoConnect: false,
    withCredentials: true,
    transports: ['websocket', 'polling'],
  };
  return url ? io(url, options) : io(options);
}
