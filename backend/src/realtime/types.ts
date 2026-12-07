import type {
  ClientToServerEvents,
  ServerErrorCode,
  ServerToClientEvents,
  UserRole,
} from '@seep/shared';
import type { Server, Socket } from 'socket.io';

export interface SocketData {
  userId: string;
  username: string;
  avatar: string;
  role: UserRole;
  /** The room this socket is currently in. */
  roomCode: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export type InterServerEvents = {};

export type RealtimeServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;
export type GameSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

/** Expected failure of a room/game intent; reported to the client as an ack error + `game:error`. */
export class RoomError extends Error {
  constructor(
    readonly code: ServerErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'RoomError';
  }
}

export interface Actor {
  userId: string;
  username: string;
  avatar: string;
  role?: UserRole;
}

/** Every socket of a user joins this channel (used to disconnect banned users). */
export const USER_SOCKETS_CHANNEL = (userId: string): string => `u:${userId}`;
