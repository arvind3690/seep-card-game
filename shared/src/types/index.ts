/** Shared constants and socket event contracts. Socket contracts are filled out in Phase 2. */

export type { TableMode } from '../engine/config';
export { PLAYERS_PER_MODE } from '../engine/config';

export const APP_NAME = 'Seep';
export const ROOM_CODE_LENGTH = 6;

export const DEFAULT_PORTS = {
  frontend: 3000,
  backend: 4000,
} as const;

/** Server → client socket events (placeholder; expanded in Phase 2). */
export interface ServerToClientEvents {
  'server:hello': (payload: { message: string }) => void;
}

/** Client → server socket events (placeholder; expanded in Phase 2). */
export interface ClientToServerEvents {
  'client:ping': (ack: (payload: { pong: true; at: string }) => void) => void;
}
