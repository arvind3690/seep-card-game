/** Shared constants and socket event contracts. Filled out in Phase 2. */

export const APP_NAME = 'Seep';
export const ROOM_CODE_LENGTH = 6;

export const DEFAULT_PORTS = {
  frontend: 3000,
  backend: 4000,
} as const;

export type TableMode = 'FOUR' | 'THREE' | 'TWO';

export const PLAYERS_PER_MODE: Record<TableMode, number> = {
  FOUR: 4,
  THREE: 3,
  TWO: 2,
};

/** Server → client socket events (placeholder; expanded in Phase 2). */
export interface ServerToClientEvents {
  'server:hello': (payload: { message: string }) => void;
}

/** Client → server socket events (placeholder; expanded in Phase 2). */
export interface ClientToServerEvents {
  'client:ping': (ack: (payload: { pong: true; at: string }) => void) => void;
}
