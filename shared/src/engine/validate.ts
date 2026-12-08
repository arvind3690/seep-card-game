/**
 * validateMove (RULES.md §12): turn, phase, bid and opening checks on top of `resolvePlay`.
 */
import { isCardId, value } from './cards';
import {
  cardsThatMustJoin,
  filterOpening,
  isOwnerSeep,
  legalPlaysForSeat,
  ownerSeepPossible,
} from './legal';
import { fail, isHouseValue, resolvePlay, type PlayResolution, type Result } from './rules';
import { holdsValue, seatOf } from './table';
import type { MatchState, Move, PlayerId, Seat, ValidationResult } from './types';

const PLAY_TYPES = new Set(['THROW', 'CAPTURE', 'BUILD', 'BREAK', 'CEMENT']);

export interface CheckedMove {
  seat: Seat;
  /** Present for card plays. */
  resolution: PlayResolution | null;
}

/** Full validation; on success also returns the resolved floor so applyMove doesn't recompute it. */
export function checkMove(state: MatchState, playerId: PlayerId, move: Move): Result<CheckedMove> {
  const seat = seatOf(state, playerId);
  if (seat === -1) return fail('UNKNOWN_PLAYER');
  const phase = state.phase;
  if (phase !== 'BIDDING' && phase !== 'OPENING' && phase !== 'PLAYING') return fail('WRONG_PHASE');
  if (seat !== state.turn) return fail('NOT_YOUR_TURN');
  if (typeof move !== 'object' || move === null) return fail('INVALID_MOVE');

  if (phase === 'BIDDING') {
    if (move.type !== 'BID') return fail('WRONG_PHASE', 'You must bid before playing.');
    if (!isHouseValue(move.value)) return fail('BID_OUT_OF_RANGE');
    if (!holdsValue(state.hands[seat] ?? [], move.value)) return fail('BID_CARD_NOT_HELD');
    return { ok: true, value: { seat, resolution: null } };
  }

  if (move.type === 'BID') return fail('WRONG_PHASE', 'Bidding is over.');
  if (!PLAY_TYPES.has(move.type)) return fail('INVALID_MOVE', 'Unknown move type.');
  if (!isCardId(move.cardId)) return fail('CARD_NOT_IN_HAND');

  const bid = state.bid;
  if (phase === 'OPENING' && bid !== null) {
    const v = value(move.cardId);
    const usesBid =
      (move.type === 'CAPTURE' && v === bid) ||
      (move.type === 'BUILD' && move.value === bid) ||
      (move.type === 'THROW' && v === bid);
    if (!usesBid) {
      return fail(
        'OPENING_MUST_USE_BID',
        `Your opening move must build, capture or throw a ${bid}.`,
      );
    }
  }

  const resolved = resolvePlay(state, seat, move);
  if (!resolved.ok) return resolved;

  if (phase === 'OPENING' && bid !== null && move.type === 'THROW') {
    const alternatives = filterOpening(
      legalPlaysForSeat({ ...state, phase: 'PLAYING' }, seat),
      bid,
    );
    if (alternatives.some((m) => m.type !== 'THROW')) {
      return fail(
        'OPENING_MUST_USE_BID',
        `You can build or capture ${bid}, so you cannot throw on the opening move.`,
      );
    }
  }

  // §7: a card that can join a house the mover owns cannot be thrown loose.
  if (
    move.type === 'THROW' &&
    state.config.rules.throwMustJoinOwnHouse &&
    state.houses.some((h) => h.owners.includes(state.players[seat] ?? ''))
  ) {
    const plays = legalPlaysForSeat({ ...state, config: noJoinRule(state) }, seat);
    if (cardsThatMustJoin(state, seat, plays).has(move.cardId)) {
      return fail('MUST_JOIN_HOUSE');
    }
  }

  // Forced seep (§6): an owner who can sweep the floor with their house must take it.
  if (ownerSeepPossible(state, seat) && !isOwnerSeep(state, seat, move)) {
    const seeps = legalPlaysForSeat(state, seat).filter((m) => isOwnerSeep(state, seat, m));
    if (seeps.length > 0) {
      const v = state.houses[0]?.value ?? 0;
      return fail(
        'MUST_SEEP',
        `You own the house of ${v} and can sweep the whole floor with a ${v}, so you must take the seep.`,
      );
    }
  }
  return { ok: true, value: { seat, resolution: resolved.value } };
}

/** The config with the §7 throw restriction off, to list every candidate play for the check itself. */
function noJoinRule(state: MatchState): MatchState['config'] {
  return { ...state.config, rules: { ...state.config.rules, throwMustJoinOwnHouse: false } };
}

export function validateMove(state: MatchState, playerId: PlayerId, move: Move): ValidationResult {
  const result = checkMove(state, playerId, move);
  return result.ok ? { ok: true } : { ok: false, code: result.code, message: result.message };
}
