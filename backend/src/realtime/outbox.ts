import type { ServerToClientEvents } from '@seep/shared';
import type { RoomRecord } from './room-model';
import type { RealtimeServer } from './types';

type EventName = keyof ServerToClientEvents;

type OutItem =
  | { kind: 'emit'; channel: string; event: EventName; payload: unknown }
  | { kind: 'join'; target: string; channels: string[] }
  | { kind: 'leave'; target: string; channels: string[] };

/** Observes every payload the server emits (used by tests to assert that no hidden information leaks). */
export type EmitObserver = (emit: {
  channel: string;
  event: EventName;
  payload: unknown;
  room: RoomRecord;
}) => void;

/**
 * Collects emits and channel changes during a locked room mutation; flushed after the room is saved so clients
 * never see state that was rolled back.
 */
export class Outbox {
  private readonly items: OutItem[] = [];
  roomChanged = false;
  deleted = false;

  emit<E extends EventName>(
    channel: string,
    event: E,
    payload: Parameters<ServerToClientEvents[E]>[0],
  ): void {
    this.items.push({ kind: 'emit', channel, event, payload });
  }

  /** Makes every socket in `target` join `channels` (works across server replicas via the Redis adapter). */
  join(target: string, channels: string[]): void {
    this.items.push({ kind: 'join', target, channels });
  }

  leave(target: string, channels: string[]): void {
    this.items.push({ kind: 'leave', target, channels });
  }

  flush(io: RealtimeServer, room: RoomRecord, observer: EmitObserver | undefined): void {
    for (const item of this.items) {
      if (item.kind === 'emit') {
        observer?.({ channel: item.channel, event: item.event, payload: item.payload, room });
        const emitter = io.to(item.channel) as unknown as {
          emit: (event: string, payload: unknown) => boolean;
        };
        emitter.emit(item.event, item.payload);
      } else if (item.kind === 'join') {
        io.in(item.target).socketsJoin(item.channels);
      } else {
        io.in(item.target).socketsLeave(item.channels);
      }
    }
    this.items.length = 0;
  }
}
