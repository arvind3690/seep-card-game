/**
 * Legal move enumeration (RULES.md §12 getLegalMoves).
 *
 * Candidates are generated combinatorially and then confirmed through `resolvePlay`, so the enumerator and the
 * validator can never disagree about a listed move.
 */
import { bit, fullMask, maskIndices, packings, subsetMasks } from './combos';
import { value, type CardId } from './cards';
import { MAX_HOUSE_VALUE, MIN_HOUSE_VALUE } from './config';
import { canCaptureValue, resolvePlay } from './rules';
import { holdsValue, houseOfValue, partnerOf, playerAt, seatOf } from './table';
import type { BidMove, CaptureTarget, MatchState, Move, PlayMove, PlayerId, Seat } from './types';

function idsOf(loose: readonly CardId[], mask: bigint): CardId[] {
  return maskIndices(mask, loose.length).map((i) => loose[i] as CardId);
}

/** Distinct bids the bidder may make: values 9–13 they hold (§3.4). */
export function legalBids(hand: readonly CardId[]): BidMove[] {
  const values = new Set(hand.map(value).filter((v) => v >= MIN_HOUSE_VALUE));
  return [...values].sort((a, b) => a - b).map((v) => ({ type: 'BID', value: v }));
}

/** Every maximal capture for a card of value `v` (§6). Each option lists the house (if any) then loose sets. */
export function captureOptions(state: MatchState, v: number): CaptureTarget[][] {
  const loose = state.loose;
  const values = loose.map(value);
  const sets = subsetMasks(values, v, fullMask(loose.length));
  const house = houseOfValue(state.houses, v);
  const options: CaptureTarget[][] = [];
  for (const [union, path] of packings(sets, 0n, true)) {
    if (union === 0n && !house) continue;
    const targets: CaptureTarget[] = [];
    if (house) targets.push({ kind: 'HOUSE', houseId: house.id });
    for (const set of path) targets.push({ kind: 'LOOSE_SET', cardIds: idsOf(loose, set) });
    options.push(targets);
  }
  return options;
}

/**
 * Loose-card unions that can go into a house of value `target` when the hand card contributes `cardValue`
 * and `firstTarget` more must come from the floor (0 = the hand card is a full copy on its own).
 * Single loose cards of `target` are always included; extra loose sets follow `absorbLooseSums`.
 */
function houseUnions(state: MatchState, firstTarget: number, target: number): bigint[] {
  const values = state.loose.map(value);
  let singles = 0n;
  values.forEach((v, i) => {
    if (v === target) singles |= bit(i);
  });
  const pool = fullMask(values.length) & ~singles;
  const firsts = firstTarget === 0 ? [0n] : subsetMasks(values, firstTarget, pool);
  if (firsts.length === 0) return [];
  const sets = subsetMasks(values, target, pool);
  const maximal = state.config.rules.absorbLooseSums === 'MAXIMAL';
  const unions = new Set<bigint>();
  for (const first of firsts) {
    for (const u of packings(sets, first | singles, maximal).keys()) unions.add(u);
  }
  return [...unions];
}

function candidatePlays(state: MatchState, seat: Seat): PlayMove[] {
  const hand = state.hands[seat] ?? [];
  const mover: PlayerId = playerAt(state, seat);
  const partner = partnerOf(state.config.mode, seat);
  const partnerId = partner === null ? null : playerAt(state, partner);
  const out: PlayMove[] = [];
  const unionCache = new Map<string, bigint[]>();
  const unions = (firstTarget: number, target: number): bigint[] => {
    const key = `${firstTarget}:${target}`;
    let cached = unionCache.get(key);
    if (!cached) {
      cached = houseUnions(state, firstTarget, target);
      unionCache.set(key, cached);
    }
    return cached;
  };

  for (const cardId of hand) {
    const v = value(cardId);
    const rest = hand.filter((c) => c !== cardId);

    // CAPTURE / THROW
    if (canCaptureValue(state, v)) {
      for (const targets of captureOptions(state, v))
        out.push({ type: 'CAPTURE', cardId, targets });
    } else {
      out.push({ type: 'THROW', cardId });
    }

    // BUILD (a house of the same value already on the floor is offered as CEMENT instead; see DECISIONS R-003)
    for (let target = Math.max(v, MIN_HOUSE_VALUE); target <= MAX_HOUSE_VALUE; target++) {
      if (houseOfValue(state.houses, target) || !holdsValue(rest, target)) continue;
      for (const union of unions(target - v, target)) {
        if (union === 0n) continue;
        out.push({ type: 'BUILD', cardId, looseCardIds: idsOf(state.loose, union), value: target });
      }
    }

    for (const house of state.houses) {
      // BREAK
      const breakable =
        !house.cemented &&
        !house.owners.includes(mover) &&
        (state.config.rules.allowBreakPartnerHouse ||
          partnerId === null ||
          !house.owners.includes(partnerId));
      if (breakable) {
        for (let target = house.value + v; target <= MAX_HOUSE_VALUE; target++) {
          if (!holdsValue(rest, target)) continue;
          for (const union of unions(target - house.value - v, target)) {
            const looseCardIds = idsOf(state.loose, union);
            out.push({ type: 'BREAK', cardId, houseId: house.id, newValue: target, looseCardIds });
          }
        }
      }
      // CEMENT
      if (v <= house.value) {
        for (const union of unions(house.value - v, house.value)) {
          out.push({
            type: 'CEMENT',
            cardId,
            houseId: house.id,
            looseCardIds: idsOf(state.loose, union),
          });
        }
      }
    }
  }
  return out.filter((m) => resolvePlay(state, seat, m).ok);
}

/** Opening restriction (§3.6): BUILD/CAPTURE at the bid value; THROW of a bid-value card only if neither exists. */
export function filterOpening(moves: readonly PlayMove[], bid: number): PlayMove[] {
  const primary = moves.filter(
    (m) =>
      (m.type === 'CAPTURE' && value(m.cardId) === bid) || (m.type === 'BUILD' && m.value === bid),
  );
  if (primary.length > 0) return primary;
  return moves.filter((m) => m.type === 'THROW' && value(m.cardId) === bid);
}

/**
 * Forced seep (§6, `ownerMustSeep`): true when `move` is a CAPTURE by an owner of the only house on the floor,
 * with that house's value, that takes the house and every loose card (so the floor ends up empty).
 */
export function isOwnerSeep(state: MatchState, seat: Seat, move: Move): boolean {
  if (move.type !== 'CAPTURE' || state.houses.length !== 1) return false;
  const house = state.houses[0];
  if (!house || !house.owners.includes(playerAt(state, seat))) return false;
  if (value(move.cardId) !== house.value) return false;
  const takesHouse = move.targets.some((t) => t.kind === 'HOUSE' && t.houseId === house.id);
  const taken = new Set(move.targets.flatMap((t) => (t.kind === 'LOOSE_SET' ? t.cardIds : [])));
  return takesHouse && state.loose.every((c) => taken.has(c));
}

/**
 * Cheap pre-check for the forced seep: the mover owns the only house, holds its value, and some maximal capture
 * with that value takes every loose card.
 */
export function ownerSeepPossible(state: MatchState, seat: Seat): boolean {
  if (!state.config.rules.ownerMustSeep || state.houses.length !== 1) return false;
  const house = state.houses[0];
  if (!house || !house.owners.includes(playerAt(state, seat))) return false;
  if (!holdsValue(state.hands[seat] ?? [], house.value)) return false;
  return captureOptions(state, house.value).some((targets) => {
    const taken = targets.reduce((n, t) => n + (t.kind === 'LOOSE_SET' ? t.cardIds.length : 0), 0);
    return taken === state.loose.length;
  });
}

/** True when `move` adds a card to a house the mover owns (§7 `throwMustJoinOwnHouse`). */
function joinsOwnHouse(state: MatchState, mover: PlayerId, move: PlayMove): boolean {
  if (move.type !== 'CEMENT') return false;
  return state.houses.some((h) => h.id === move.houseId && h.owners.includes(mover));
}

/**
 * §7 `throwMustJoinOwnHouse`: a card that can be added to a house the mover owns may not be thrown loose.
 * Returns the cards (from `plays`) that are blocked from THROW.
 */
export function cardsThatMustJoin(
  state: MatchState,
  seat: Seat,
  plays: readonly PlayMove[],
): Set<CardId> {
  if (!state.config.rules.throwMustJoinOwnHouse) return new Set();
  const mover = playerAt(state, seat);
  return new Set(plays.filter((m) => joinsOwnHouse(state, mover, m)).map((m) => m.cardId));
}

/** Legal card plays for a seat, ignoring whose turn it is (phase rules still apply). */
export function legalPlaysForSeat(state: MatchState, seat: Seat): PlayMove[] {
  let plays = candidatePlays(state, seat);
  const mustJoin = cardsThatMustJoin(state, seat, plays);
  if (mustJoin.size > 0) plays = plays.filter((m) => m.type !== 'THROW' || !mustJoin.has(m.cardId));
  if (state.phase === 'OPENING' && state.bid !== null) plays = filterOpening(plays, state.bid);
  if (ownerSeepPossible(state, seat)) {
    const seeps = plays.filter((m) => isOwnerSeep(state, seat, m));
    if (seeps.length > 0) return seeps;
  }
  return plays;
}

/**
 * Every legal move for `playerId` right now: BID options while bidding, card plays on their turn, otherwise [].
 */
export function getLegalMoves(state: MatchState, playerId: PlayerId): Move[] {
  const seat = seatOf(state, playerId);
  if (seat === -1 || seat !== state.turn) return [];
  if (state.phase === 'BIDDING') return legalBids(state.hands[seat] ?? []);
  if (state.phase !== 'OPENING' && state.phase !== 'PLAYING') return [];
  return legalPlaysForSeat(state, seat);
}
