import type { AddressInfo } from 'node:net';
import {
  hashSeed,
  nextUint32,
  type AckResult,
  type ClientToServerEvents,
  type GameEventsPayload,
  type MeResponse,
  type Move,
  type PublicMatchView,
  type RoomView,
  type ServerToClientEvents,
} from '@seep/shared';
import { io as connect, type Socket } from 'socket.io-client';
import { buildApp, type App } from '../../src/app';
import { loadEnv } from '../../src/env';
import { randomId } from '../../src/lib/ids';
import type { RoomRecord } from '../../src/realtime/room-model';
import { TEST_DATABASE_URL } from './global-setup';

export interface ObservedEmit {
  channel: string;
  event: keyof ServerToClientEvents;
  payload: unknown;
  room: RoomRecord;
}

export interface TestServer {
  app: App;
  baseUrl: string;
  emits: ObservedEmit[];
  close: () => Promise<void>;
}

/** Deterministic random source (mulberry32) for bots in tests. */
export function seededRandom(seed: string): () => number {
  let state = hashSeed(seed);
  return () => {
    const r = nextUint32(state);
    state = r.state;
    return r.value / 2 ** 32;
  };
}

export async function startServer(overrides: Record<string, string> = {}): Promise<TestServer> {
  // Servers started with the same REDIS_PREFIX share rooms, like replicas behind a load balancer.
  const prefix = overrides.REDIS_PREFIX ?? `seeptest:${randomId()}:`;
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DATABASE_URL,
    REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379',
    REDIS_PREFIX: prefix,
    BOT_DELAY_MIN_MS: '0',
    BOT_DELAY_MAX_MS: '0',
    BOT_HARD_BUDGET_MS: '60',
    DEAL_PAUSE_MS: '0',
    SWEEP_INTERVAL_MS: '1000',
    RATE_LIMIT_REST_PER_MIN: '100000',
    RATE_LIMIT_AUTH_PER_MIN: '100000',
    RATE_LIMIT_SOCKET_PER_10S: '100000',
    RATE_LIMIT_ROOMS_PER_MIN: '100000',
    ...overrides,
  });
  const emits: ObservedEmit[] = [];
  const app = await buildApp(env, {
    observer: (emit) => emits.push({ ...emit, room: structuredClone(emit.room) }),
    random: seededRandom(prefix),
  });
  await app.fastify.listen({ host: '127.0.0.1', port: 0 });
  const { port } = app.fastify.server.address() as AddressInfo;
  return {
    app,
    baseUrl: `http://127.0.0.1:${port}`,
    emits,
    close: async () => {
      const redis = app.ctx.redis;
      let cursor = '0';
      do {
        const [next, keys] = await redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 500);
        if (keys.length > 0) await redis.del(...keys);
        cursor = next;
      } while (cursor !== '0');
      await app.fastify.close();
    },
  };
}

export interface Session {
  cookie: string;
  user: MeResponse;
}

function accessCookie(res: Response): string {
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith('seep_at='));
  if (!cookie) throw new Error('No access cookie in response');
  return cookie.split(';')[0] ?? '';
}

export async function api<T>(
  server: TestServer,
  method: string,
  path: string,
  options: { body?: unknown; cookie?: string } = {},
): Promise<{ status: number; body: T; res: Response }> {
  const res = await fetch(`${server.baseUrl}${path}`, {
    method,
    headers: {
      'x-seep-csrf': '1',
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T, res };
}

export async function guest(server: TestServer, nickname: string): Promise<Session> {
  const { status, body, res } = await api<{ user: MeResponse }>(server, 'POST', '/auth/guest', {
    body: { nickname },
  });
  if (status !== 201) throw new Error(`guest failed: ${status}`);
  return { cookie: accessCookie(res), user: body.user };
}

export async function createRoom(
  server: TestServer,
  session: Session,
  body: Record<string, unknown>,
): Promise<RoomView> {
  const { status, body: res } = await api<{ room: RoomView }>(server, 'POST', '/rooms', {
    body,
    cookie: session.cookie,
  });
  if (status !== 201) throw new Error(`create room failed: ${status} ${JSON.stringify(res)}`);
  return res.room;
}

export async function waitFor<T>(
  check: () => T | undefined | null | false | Promise<T | undefined | null | false>,
  timeoutMs = 10_000,
  label = 'condition',
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
type MatchView = PublicMatchView & { matchId: string };

/** A socket client that records what it receives and can auto-play legal moves. */
export class Player {
  readonly socket: ClientSocket;
  view: MatchView | null = null;
  room: RoomView | null = null;
  readonly events: GameEventsPayload[] = [];
  readonly errors: { code: string; message: string }[] = [];
  /** Moves the auto-player sent that the server rejected (should stay empty). */
  readonly rejected: string[] = [];
  readonly received: { event: string; payload: unknown }[] = [];
  ended = false;
  autoplay = false;
  private busy = false;
  private actionNo = 0;

  constructor(
    readonly server: TestServer,
    readonly session: Session,
    private readonly random: () => number = seededRandom(session.user.id),
  ) {
    this.socket = connect(server.baseUrl, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
      extraHeaders: { cookie: session.cookie },
    });
    this.socket.onAny((event: string, payload: unknown) => this.received.push({ event, payload }));
    this.socket.on('room:state', (room) => (this.room = room));
    this.socket.on('game:events', (batch) => this.events.push(batch));
    this.socket.on('game:error', (error) => this.errors.push(error));
    this.socket.on('match:ended', () => (this.ended = true));
    this.socket.on('game:view', (view) => {
      this.view = view;
      void this.maybePlay();
    });
  }

  get userId(): string {
    return this.session.user.id;
  }

  async connected(): Promise<this> {
    await new Promise<void>((resolve, reject) => {
      this.socket.once('server:hello', () => resolve());
      this.socket.once('connect_error', reject);
    });
    return this;
  }

  nextActionId(): string {
    this.actionNo += 1;
    return `${this.userId}-${this.actionNo}`;
  }

  /** Emits an event and resolves with the server's ack. */
  request<T = unknown>(event: keyof ClientToServerEvents, payload: unknown): Promise<AckResult<T>> {
    return new Promise((resolve) => {
      const emit = this.socket.emit.bind(this.socket) as unknown as (
        e: string,
        p: unknown,
        ack: (r: AckResult<T>) => void,
      ) => void;
      emit(event, payload, resolve);
    });
  }

  async ok<T = unknown>(
    event: keyof ClientToServerEvents,
    payload: unknown,
  ): Promise<T | undefined> {
    const result = await this.request<T>(event, payload);
    if (!result.ok) throw new Error(`${event} failed: ${result.code} ${result.message}`);
    return result.data;
  }

  myTurn(): boolean {
    const v = this.view;
    return v !== null && v.viewerSeat === v.turn && v.legalMoves.length > 0;
  }

  async play(move: Move): Promise<AckResult> {
    if (move.type === 'BID') {
      return this.request('game:bid', { value: move.value, actionId: this.nextActionId() });
    }
    return this.request('game:move', { move, actionId: this.nextActionId() });
  }

  private async maybePlay(): Promise<void> {
    if (!this.autoplay || this.busy || !this.myTurn() || !this.view) return;
    this.busy = true;
    try {
      const moves = this.view.legalMoves;
      const move = moves[Math.floor(this.random() * moves.length)];
      if (move) {
        const result = await this.play(move);
        if (!result.ok && result.code !== 'NOT_YOUR_TURN' && result.code !== 'WRONG_PHASE') {
          this.rejected.push(`${result.code}: ${result.message} (${JSON.stringify(move)})`);
        }
      }
    } finally {
      this.busy = false;
    }
    // A newer view may have arrived while the move was in flight.
    if (this.myTurn()) void this.maybePlay();
  }

  close(): void {
    this.socket.disconnect();
  }
}

export async function player(server: TestServer, nickname: string): Promise<Player> {
  return new Player(server, await guest(server, nickname)).connected();
}
