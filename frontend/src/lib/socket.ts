import type { ClientToServerEvents, ServerToClientEvents } from '@seep/shared';
import { io, type Socket } from 'socket.io-client';
import { socketUrl } from './config';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** Creates a (not yet connected) Socket.IO client for the game server. */
export function createGameSocket(url: string = socketUrl): GameSocket {
  return io(url, { autoConnect: false, withCredentials: true });
}
