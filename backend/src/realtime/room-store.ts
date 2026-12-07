import type { Redis } from 'ioredis';
import { randomToken } from '../lib/ids';
import type { RoomRecord } from './room-model';

const ROOM_TTL_SECONDS = 24 * 60 * 60;
const LOCK_TTL_MS = 15_000;
const LOCK_WAIT_MS = 10_000;

const RELEASE_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;

/**
 * Live room state in Redis. Every mutation goes through `withLock`, which serializes work per room inside this
 * process (promise queue) and across processes (Redis lock), so several server replicas can share rooms.
 */
export class RoomStore {
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(
    private readonly redis: Redis,
    private readonly key: (suffix: string) => string,
  ) {}

  private roomKey(code: string): string {
    return this.key(`room:${code}`);
  }

  private get indexKey(): string {
    return this.key('rooms');
  }

  async get(code: string): Promise<RoomRecord | null> {
    const raw = await this.redis.get(this.roomKey(code));
    return raw ? (JSON.parse(raw) as RoomRecord) : null;
  }

  async exists(code: string): Promise<boolean> {
    return (await this.redis.exists(this.roomKey(code))) === 1;
  }

  async save(room: RoomRecord): Promise<void> {
    await this.redis
      .multi()
      .set(this.roomKey(room.code), JSON.stringify(room), 'EX', ROOM_TTL_SECONDS)
      .sadd(this.indexKey, room.code)
      .exec();
  }

  async delete(code: string): Promise<void> {
    await this.redis.multi().del(this.roomKey(code)).srem(this.indexKey, code).exec();
  }

  async codes(): Promise<string[]> {
    return this.redis.smembers(this.indexKey);
  }

  async all(): Promise<RoomRecord[]> {
    const codes = await this.codes();
    if (codes.length === 0) return [];
    const raws = await this.redis.mget(codes.map((c) => this.roomKey(c)));
    const rooms: RoomRecord[] = [];
    const stale: string[] = [];
    raws.forEach((raw, i) => {
      if (raw) rooms.push(JSON.parse(raw) as RoomRecord);
      else if (codes[i]) stale.push(codes[i]);
    });
    if (stale.length > 0) await this.redis.srem(this.indexKey, ...stale);
    return rooms;
  }

  /** Runs `fn` with exclusive access to the room (in-process queue + Redis lock). */
  async withLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(code) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(() => this.withRedisLock(code, fn));
    const tail = run.catch(() => undefined);
    this.queues.set(code, tail);
    void tail.then(() => {
      if (this.queues.get(code) === tail) this.queues.delete(code);
    });
    return run;
  }

  private async withRedisLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
    const lockKey = this.key(`lock:${code}`);
    const token = randomToken(12);
    const deadline = Date.now() + LOCK_WAIT_MS;
    for (;;) {
      const ok = await this.redis.set(lockKey, token, 'PX', LOCK_TTL_MS, 'NX');
      if (ok === 'OK') break;
      if (Date.now() > deadline) throw new Error(`Timed out waiting for room lock ${code}`);
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    try {
      return await fn();
    } finally {
      await this.redis.eval(RELEASE_SCRIPT, 1, lockKey, token);
    }
  }
}
