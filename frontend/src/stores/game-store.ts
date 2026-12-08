/**
 * Live room + game state for one room, fed by Socket.IO. Components read from here and send intents through the
 * actions; the server stays authoritative (every intent is acked with ok / error code).
 */
import type {
  AckResult,
  ChatMessage,
  ClientToServerEvents,
  DealResult,
  GameEvent,
  MatchEndedPayload,
  Move,
  PublicMatchView,
  RoomView,
  Seat,
  Side,
  SwapRequestPayload,
  TurnTimerPayload,
} from '@seep/shared';
import { create } from 'zustand';
import { refreshSession } from '@/lib/api';
import { friendlyError } from '@/lib/moves';
import { createGameSocket, type GameSocket } from '@/lib/socket';
import { buzz, playSound } from '@/lib/sound';

export type MatchView = PublicMatchView & { matchId: string };
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface Notice {
  id: number;
  code: string;
  message: string;
}

export interface SeepFlash {
  id: number;
  seat: Seat;
  side: Side;
  points: number;
  /** 2/3 players: the swept player's pile that the sweeper took (side = seat in those modes). */
  taken: { fromSide: Side; count: number } | null;
}

export interface CaptureFlash {
  id: number;
  side: Side;
  seat: Seat;
  cardIds: string[];
}

interface GameState {
  socket: GameSocket | null;
  connection: ConnectionStatus;
  code: string | null;
  myUserId: string | null;
  room: RoomView | null;
  view: MatchView | null;
  timer: (TurnTimerPayload & { receivedAt: number }) | null;
  chat: ChatMessage[];
  swapRequests: SwapRequestPayload[];
  matchEnded: MatchEndedPayload | null;
  dealResult: DealResult | null;
  seep: SeepFlash | null;
  capture: CaptureFlash | null;
  notice: Notice | null;
  /** Set when the room is gone for us (closed, kicked, not found). */
  fatal: Notice | null;
  /** Last events batch (for transient animations). */
  lastEvents: GameEvent[];
  eventSeq: number;

  connect: (code: string, userId: string, spectate?: boolean) => void;
  disconnect: () => void;
  send: <T = unknown>(event: keyof ClientToServerEvents, payload: object) => Promise<AckResult<T>>;
  bid: (value: number) => Promise<AckResult>;
  move: (move: Move) => Promise<AckResult>;
  notify: (code: string, message?: string) => void;
  dismissDeal: () => void;
  dismissSwap: (requestId: string) => void;
}

let counter = 0;
const nextId = (): number => {
  counter += 1;
  return counter;
};

function newActionId(): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `a-${rand}`;
}

const INITIAL = {
  socket: null,
  connection: 'idle' as ConnectionStatus,
  code: null,
  myUserId: null,
  room: null,
  view: null,
  timer: null,
  chat: [],
  swapRequests: [],
  matchEnded: null,
  dealResult: null,
  seep: null,
  capture: null,
  notice: null,
  fatal: null,
  lastEvents: [],
  eventSeq: -1,
};

export const useGame = create<GameState>()((set, get) => {
  function soundsFor(events: GameEvent[], mySeat: Seat | null): void {
    let sound: Parameters<typeof playSound>[0] | null = null;
    for (const e of events) {
      if (e.type === 'SEEP') sound = 'seep';
      else if (e.type === 'CAPTURED' && sound !== 'seep') sound = 'capture';
      else if (
        (e.type === 'HOUSE_BUILT' || e.type === 'HOUSE_BROKEN' || e.type === 'HOUSE_CEMENTED') &&
        sound === null
      )
        sound = 'build';
      else if (e.type === 'CARD_THROWN' && sound === null) sound = 'place';
      else if (e.type === 'BID_MADE' && sound === null) sound = 'bid';
      else if ((e.type === 'DEALT' || e.type === 'FLOOR_DEALT') && sound === null) sound = 'deal';
    }
    if (sound) playSound(sound);
    const last = events.at(-1);
    if (last?.type === 'TURN' && mySeat !== null && last.seat === mySeat) {
      setTimeout(() => playSound('turn'), sound ? 350 : 0);
      buzz(60);
    }
    if (events.some((e) => e.type === 'SEEP')) buzz([80, 60, 160]);
    else if (events.some((e) => e.type === 'CAPTURED')) buzz(25);
  }

  function wire(socket: GameSocket, code: string, spectate: boolean): void {
    const join = (): void => {
      socket.emit('room:join', { code, spectate }, (result) => {
        if (!result.ok) {
          const fatal = [
            'ROOM_NOT_FOUND',
            'ROOM_CLOSED',
            'KICKED',
            'ROOM_FULL',
            'GAME_IN_PROGRESS',
            'ROOM_PRIVATE',
          ];
          const notice = {
            id: nextId(),
            code: result.code,
            message: friendlyError(result.code, result.message),
          };
          if (fatal.includes(result.code)) set({ fatal: notice });
          else set({ notice });
        }
      });
    };
    socket.on('connect', () => {
      set({ connection: 'connected' });
      join();
    });
    socket.on('disconnect', (reason) => {
      if (reason === 'io client disconnect') return;
      set({ connection: 'reconnecting' });
    });
    socket.on('connect_error', (error) => {
      if (error.message === 'UNAUTHORIZED') {
        void refreshSession().then((ok) => {
          if (ok) socket.connect();
          else
            set({
              connection: 'error',
              fatal: { id: nextId(), code: 'UNAUTHORIZED', message: 'Please sign in again.' },
            });
        });
      } else if (error.message === 'BANNED') {
        set({
          connection: 'error',
          fatal: { id: nextId(), code: 'BANNED', message: friendlyError('BANNED') },
        });
      } else {
        set({ connection: 'reconnecting' });
      }
    });
    socket.on('room:state', (room) => set({ room }));
    socket.on('game:view', (view) => {
      const prev = get().view;
      // A new match resets end-of-match state.
      if (prev && prev.matchId !== view.matchId) set({ matchEnded: null, dealResult: null });
      set({ view });
    });
    socket.on('game:events', (batch) => {
      if (batch.seq <= get().eventSeq && get().view?.matchId === batch.matchId) return;
      const patch: Partial<GameState> = { lastEvents: batch.events, eventSeq: batch.seq };
      for (const e of batch.events) {
        if (e.type === 'SEEP')
          patch.seep = { id: nextId(), seat: e.seat, side: e.side, points: e.points, taken: null };
        if (e.type === 'PILE_TAKEN') {
          if (patch.seep)
            patch.seep = {
              ...patch.seep,
              taken: { fromSide: e.fromSide, count: e.cardIds.length },
            };
          const names = get().room?.seats;
          const taker = names?.[e.seat]?.username ?? 'A player';
          const loser = names?.[e.fromSide]?.username ?? 'the previous player';
          patch.chat = [
            ...(patch.chat ?? get().chat).slice(-99),
            {
              id: `pile-${batch.seq}-${nextId()}`,
              kind: 'system',
              userId: null,
              username: 'Dealer',
              seat: null,
              text: `${taker} swept the floor and took ${loser}'s ${e.cardIds.length} cards.`,
              at: Date.now(),
            },
          ];
        }
        if (e.type === 'CAPTURED') {
          patch.capture = { id: nextId(), side: e.side, seat: e.seat, cardIds: e.cardIds };
        }
        if (e.type === 'DEAL_ENDED') patch.dealResult = e.result;
        if (e.type === 'REDEAL') {
          const why =
            e.reason === 'FLOOR_POINT_CARD'
              ? '10♦ or 9♠ was on the floor (30-point rule)'
              : 'the bidder had no card of 9 or more';
          patch.chat = [
            ...(patch.chat ?? get().chat).slice(-99),
            {
              id: `redeal-${batch.seq}-${nextId()}`,
              kind: 'system',
              userId: null,
              username: 'Dealer',
              seat: null,
              text: `Redeal: ${why}.`,
              at: Date.now(),
            },
          ];
        }
      }
      set(patch);
      soundsFor(batch.events, get().view?.viewerSeat ?? null);
    });
    socket.on('turn:timer', (timer) => set({ timer: { ...timer, receivedAt: Date.now() } }));
    socket.on('chat:message', (message) => {
      if (message.userId !== get().myUserId && message.kind === 'text') playSound('chat');
      set((s) => ({ chat: [...s.chat.slice(-99), message] }));
    });
    socket.on('seat:swapRequested', (request) =>
      set((s) => ({
        swapRequests: [...s.swapRequests.filter((r) => r.requestId !== request.requestId), request],
      })),
    );
    socket.on('match:ended', (payload) => {
      set({ matchEnded: payload });
      const seat = get().view?.viewerSeat ?? null;
      const mySide = seat === null ? null : get().room?.seats[seat]?.side;
      if (mySide !== undefined && mySide !== null) {
        playSound(mySide === payload.winnerSide ? 'win' : 'lose');
        buzz(mySide === payload.winnerSide ? [60, 40, 60, 40, 200] : 120);
      }
    });
    socket.on('game:error', (error) => {
      // Acks already report errors for our own intents; this catches anything else.
      set({
        notice: {
          id: nextId(),
          code: error.code,
          message: friendlyError(error.code, error.message),
        },
      });
    });
    socket.on('room:kicked', () =>
      set({ fatal: { id: nextId(), code: 'KICKED', message: friendlyError('KICKED') } }),
    );
    socket.on('room:closed', (payload) =>
      set({
        fatal: {
          id: nextId(),
          code: 'ROOM_CLOSED',
          message:
            payload.reason === 'IDLE'
              ? 'This room closed because nobody was playing.'
              : 'This room was closed.',
        },
      }),
    );
  }

  return {
    ...INITIAL,

    connect: (code, userId, spectate = false) => {
      const current = get();
      if (current.socket && current.code === code && current.myUserId === userId) return;
      current.socket?.disconnect();
      const socket = createGameSocket();
      set({ ...INITIAL, socket, code, myUserId: userId, connection: 'connecting' });
      wire(socket, code, spectate);
      socket.connect();
    },

    disconnect: () => {
      get().socket?.disconnect();
      set({ ...INITIAL });
    },

    send: (event, payload) =>
      new Promise((resolve) => {
        const socket = get().socket;
        if (!socket?.connected) {
          resolve({ ok: false, code: 'INTERNAL', message: 'Not connected — reconnecting…' });
          return;
        }
        const emit = socket.emit.bind(socket) as unknown as (
          e: string,
          p: object,
          ack: (r: AckResult<never>) => void,
        ) => void;
        const timeout = setTimeout(
          () => resolve({ ok: false, code: 'INTERNAL', message: 'The server did not answer.' }),
          10_000,
        );
        emit(event, payload, (result) => {
          clearTimeout(timeout);
          resolve(result);
        });
      }),

    bid: (value) => get().send('game:bid', { value, actionId: newActionId() }),
    move: (move) => get().send('game:move', { move, actionId: newActionId() }),

    notify: (code, message) =>
      set({ notice: { id: nextId(), code, message: message ?? friendlyError(code) } }),
    dismissDeal: () => set({ dealResult: null }),
    dismissSwap: (requestId) =>
      set((s) => ({ swapRequests: s.swapRequests.filter((r) => r.requestId !== requestId) })),
  };
});

/** Result helper: shows a friendly notice for failed acks and returns whether it worked. */
export async function act(promise: Promise<AckResult<unknown>>): Promise<boolean> {
  const result = await promise;
  if (!result.ok) {
    useGame.getState().notify(result.code, friendlyError(result.code, result.message));
    playSound('error');
  }
  return result.ok;
}
