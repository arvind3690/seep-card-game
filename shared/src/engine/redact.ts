/**
 * Per-player redaction (CLAUDE.md rule 2): own hand visible, other hands as counts, face-down floor and
 * reserve cards hidden, deck order never included.
 */
import type { CardId } from './cards';
import type { MatchConfig } from './config';
import { getLegalMoves } from './legal';
import { seatOf, sideOf } from './table';
import type {
  DealResult,
  GameEvent,
  House,
  MatchState,
  Move,
  Phase,
  PlayerId,
  Seat,
  SeepRecord,
  Side,
} from './types';

export const SPECTATOR = 'SPECTATOR' as const;
export type Viewer = PlayerId | typeof SPECTATOR;

export interface PublicPlayer {
  playerId: PlayerId;
  seat: Seat;
  side: Side;
  handCount: number;
  /** TWO: cards in this player's face-down reserve hand (0 otherwise). */
  reserveCount: number;
}

export interface PublicMatchView {
  viewer: Viewer;
  /** null for spectators. */
  viewerSeat: Seat | null;
  config: MatchConfig;
  players: PublicPlayer[];
  phase: Phase;
  dealIndex: number;
  half: 1 | 2;
  dealer: Seat;
  bidder: Seat;
  turn: Seat;
  bid: number | null;
  /** Viewer's own hand (empty for spectators). */
  hand: CardId[];
  floor: {
    /** Face-up loose cards (empty while the floor is face down). */
    loose: CardId[];
    faceDownCount: number;
    houses: House[];
  };
  stockCount: number;
  capturedCounts: number[];
  seeps: SeepRecord[];
  lastCapturer: Side | null;
  lead: number;
  totals: number[];
  baazisWon: number[];
  history: DealResult[];
  winner: Side | null;
  /** Legal moves — only for the player whose turn it is. */
  legalMoves: Move[];
}

export function redactFor(state: MatchState, viewer: Viewer): PublicMatchView {
  const seat = viewer === SPECTATOR ? -1 : seatOf(state, viewer);
  const viewerSeat = seat === -1 ? null : seat;
  const mode = state.config.mode;
  const reserveOwners: Seat[] = state.reserves.length > 0 ? [state.bidder, state.dealer] : [];
  return structuredClone({
    viewer,
    viewerSeat,
    config: state.config,
    players: state.players.map((playerId, s) => ({
      playerId,
      seat: s,
      side: sideOf(mode, s),
      handCount: state.hands[s]?.length ?? 0,
      reserveCount: state.reserves[reserveOwners.indexOf(s)]?.length ?? 0,
    })),
    phase: state.phase,
    dealIndex: state.dealIndex,
    half: state.half,
    dealer: state.dealer,
    bidder: state.bidder,
    turn: state.turn,
    bid: state.bid,
    hand: viewerSeat === null ? [] : (state.hands[viewerSeat] ?? []),
    floor: {
      loose: state.floorFaceDown ? [] : state.loose,
      faceDownCount: state.floorFaceDown ? state.loose.length : 0,
      houses: state.houses,
    },
    stockCount: state.stock.length,
    capturedCounts: state.captured.map((pile) => pile.length),
    seeps: state.seeps,
    lastCapturer: state.lastCapturer,
    lead: state.lead,
    totals: state.totals,
    baazisWon: state.baazisWon,
    history: state.history,
    winner: state.winner,
    legalMoves: viewerSeat === null ? [] : getLegalMoves(state, state.players[viewerSeat] ?? ''),
  });
}

/** Strips hidden card identities from events for one viewer (other players' dealt cards, face-down cards). */
export function redactEventsFor(
  state: MatchState,
  events: readonly GameEvent[],
  viewer: Viewer,
): GameEvent[] {
  const seat = viewer === SPECTATOR ? -1 : seatOf(state, viewer);
  return events.map((event): GameEvent => {
    switch (event.type) {
      case 'DEALT':
      case 'RESERVE_PICKED':
        return event.seat === seat ? structuredClone(event) : { ...event, cardIds: [] };
      case 'FLOOR_DEALT':
        return event.faceDown ? { ...event, cardIds: [] } : structuredClone(event);
      default:
        return structuredClone(event);
    }
  });
}
