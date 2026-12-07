/**
 * Seat / side helpers.
 */
import { value, type CardId } from './cards';
import { PLAYERS_PER_MODE, type TableMode } from './config';
import type { House, MatchState, PlayerId, Seat, Side } from './types';

export function seatCount(mode: TableMode): number {
  return PLAYERS_PER_MODE[mode];
}

export function sideCount(mode: TableMode): number {
  return mode === 'FOUR' ? 2 : PLAYERS_PER_MODE[mode];
}

export function sideOf(mode: TableMode, seat: Seat): Side {
  return mode === 'FOUR' ? seat % 2 : seat;
}

/** Partner seat in FOUR (opposite seat), null otherwise. */
export function partnerOf(mode: TableMode, seat: Seat): Seat | null {
  return mode === 'FOUR' ? (seat + 2) % 4 : null;
}

export function nextSeat(mode: TableMode, seat: Seat): Seat {
  return (seat + 1) % seatCount(mode);
}

export function seatsOfSide(mode: TableMode, side: Side): Seat[] {
  return mode === 'FOUR' ? [side, side + 2] : [side];
}

export function seatOf(state: MatchState, playerId: PlayerId): Seat {
  return state.players.indexOf(playerId);
}

export function playerAt(state: MatchState, seat: Seat): PlayerId {
  const id = state.players[seat];
  if (id === undefined) throw new Error(`No player at seat ${seat}`);
  return id;
}

export function houseOfValue(houses: readonly House[], v: number): House | undefined {
  return houses.find((h) => h.value === v);
}

export function holdsValue(hand: readonly CardId[], v: number): boolean {
  return hand.some((c) => value(c) === v);
}

/** Every card currently anywhere in the state (hands, stock, reserves, floor, houses, captured piles). */
export function allCards(state: MatchState): CardId[] {
  return [
    ...state.hands.flat(),
    ...state.stock,
    ...state.reserves.flat(),
    ...state.loose,
    ...state.houses.flatMap((h) => h.cardIds),
    ...state.captured.flat(),
  ];
}
