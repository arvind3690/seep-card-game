/**
 * Move resolution: given a state, a seat and a card play, compute the resulting floor (or a rule error).
 * Pure — never mutates the input state. Turn/phase/opening checks live in validate.ts.
 */
import { canSplit, hasSubsetSum } from './combos';
import { sumValues, value, type CardId } from './cards';
import { MAX_HOUSE_VALUE, MIN_HOUSE_VALUE } from './config';
import { RULE_ERROR_MESSAGES } from './errors';
import { holdsValue, houseOfValue, partnerOf, playerAt, seatOf } from './table';
import type {
  BreakMove,
  BuildMove,
  CaptureMove,
  CementMove,
  GameEvent,
  House,
  MatchState,
  PlayMove,
  PlayerId,
  RuleErrorCode,
  Seat,
  ThrowMove,
} from './types';

export interface Fail {
  ok: false;
  code: RuleErrorCode;
  message: string;
}
export type Result<T> = { ok: true; value: T } | Fail;

export function fail(code: RuleErrorCode, message: string = RULE_ERROR_MESSAGES[code]): Fail {
  return { ok: false, code, message };
}

function ok<T>(v: T): { ok: true; value: T } {
  return { ok: true, value: v };
}

export interface PlayResolution {
  loose: CardId[];
  houses: House[];
  /** Floor cards captured (excluding the played card). Empty for non-captures. */
  capturedFloorCards: CardId[];
  capturedLoose: CardId[];
  capturedHouseIds: string[];
  isCapture: boolean;
  nextHouseNo: number;
  events: GameEvent[];
}

export function isHouseValue(v: unknown): v is number {
  return (
    typeof v === 'number' && Number.isInteger(v) && v >= MIN_HOUSE_VALUE && v <= MAX_HOUSE_VALUE
  );
}

/** Could `cardValue` capture something on this floor? */
export function canCaptureValue(state: MatchState, cardValue: number): boolean {
  if (houseOfValue(state.houses, cardValue)) return true;
  return hasSubsetSum(state.loose.map(value), cardValue);
}

interface LoosePick {
  picked: CardId[];
  remaining: CardId[];
}

function takeLoose(loose: readonly CardId[], ids: unknown): Result<LoosePick> {
  if (!Array.isArray(ids)) return fail('INVALID_MOVE', 'looseCardIds must be an array.');
  const seen = new Set<string>();
  for (const id of ids as unknown[]) {
    if (typeof id !== 'string') return fail('INVALID_MOVE', 'Card ids must be strings.');
    if (seen.has(id)) return fail('OVERLAPPING_SETS');
    seen.add(id);
    if (!(loose as readonly string[]).includes(id)) return fail('CARD_NOT_ON_FLOOR');
  }
  return ok({
    picked: ids as CardId[],
    remaining: loose.filter((c) => !seen.has(c)),
  });
}

/** §5: single loose cards of the house value are always absorbed; with MAXIMAL, every loose V-set is too. */
function checkAbsorption(state: MatchState, remaining: readonly CardId[], v: number): Fail | null {
  if (remaining.some((c) => value(c) === v)) return fail('MUST_ABSORB_LOOSE');
  if (state.config.rules.absorbLooseSums === 'MAXIMAL' && hasSubsetSum(remaining.map(value), v)) {
    return fail('ABSORB_NOT_MAXIMAL');
  }
  return null;
}

function union(a: readonly PlayerId[], b: readonly PlayerId[]): PlayerId[] {
  return [...new Set([...a, ...b])];
}

function replaceHouse(houses: readonly House[], id: string, next: House): House[] {
  return houses.map((h) => (h.id === id ? next : h));
}

function handAfter(state: MatchState, seat: Seat, cardId: CardId): CardId[] {
  const hand = state.hands[seat] ?? [];
  const i = hand.indexOf(cardId);
  return i === -1 ? [...hand] : [...hand.slice(0, i), ...hand.slice(i + 1)];
}

/** §5 ownership invariant: every owner of every house still holds a card of that house's value. */
export function checkOwnership(
  state: MatchState,
  houses: readonly House[],
  seat: Seat,
  moverHandAfter: readonly CardId[],
): Fail | null {
  for (const house of houses) {
    for (const owner of house.owners) {
      const ownerSeat = seatOf(state, owner);
      const hand = ownerSeat === seat ? moverHandAfter : (state.hands[ownerSeat] ?? []);
      if (!holdsValue(hand, house.value)) {
        return fail(
          'MUST_HOLD_HOUSE_CARD',
          `You must keep a card of value ${house.value} for the house you own.`,
        );
      }
    }
  }
  return null;
}

function resolveThrow(state: MatchState, seat: Seat, move: ThrowMove): Result<PlayResolution> {
  const invariant = checkOwnership(state, state.houses, seat, handAfter(state, seat, move.cardId));
  if (invariant) return invariant;
  if (canCaptureValue(state, value(move.cardId))) return fail('MUST_CAPTURE');
  return ok({
    loose: [...state.loose, move.cardId],
    houses: state.houses,
    capturedFloorCards: [],
    capturedLoose: [],
    capturedHouseIds: [],
    isCapture: false,
    nextHouseNo: state.nextHouseNo,
    events: [{ type: 'CARD_THROWN', seat, cardId: move.cardId }],
  });
}

function resolveCapture(state: MatchState, seat: Seat, move: CaptureMove): Result<PlayResolution> {
  const v = value(move.cardId);
  if (!Array.isArray(move.targets)) return fail('INVALID_MOVE', 'targets must be an array.');
  if (move.targets.length === 0) return fail('EMPTY_CAPTURE');
  const used = new Set<string>();
  const houseIds: string[] = [];
  const looseTaken: CardId[] = [];
  for (const target of move.targets) {
    if (target.kind === 'HOUSE') {
      const house = state.houses.find((h) => h.id === target.houseId);
      if (!house) return fail('HOUSE_NOT_FOUND');
      if (houseIds.includes(house.id)) return fail('OVERLAPPING_SETS');
      if (house.value !== v) {
        return fail(
          'SUM_MISMATCH',
          `A house of ${house.value} can only be taken by a ${house.value}.`,
        );
      }
      houseIds.push(house.id);
    } else if (target.kind === 'LOOSE_SET') {
      if (!Array.isArray(target.cardIds) || target.cardIds.length === 0) {
        return fail('INVALID_MOVE', 'A loose set needs at least one card.');
      }
      for (const id of target.cardIds) {
        if (used.has(id)) return fail('OVERLAPPING_SETS');
        if (!state.loose.includes(id)) return fail('CARD_NOT_ON_FLOOR');
        used.add(id);
      }
      if (sumValues(target.cardIds) !== v) {
        return fail('SUM_MISMATCH', `Each captured set must add up to ${v}.`);
      }
      looseTaken.push(...target.cardIds);
    } else {
      return fail('INVALID_MOVE', 'Unknown capture target.');
    }
  }
  const house = houseOfValue(state.houses, v);
  if (house && !houseIds.includes(house.id)) {
    return fail('CAPTURE_NOT_MAXIMAL', `You must also take the house of ${v}.`);
  }
  const remaining = state.loose.filter((c) => !used.has(c));
  if (hasSubsetSum(remaining.map(value), v)) {
    return fail('CAPTURE_NOT_MAXIMAL', `More loose cards adding up to ${v} must be taken too.`);
  }
  const houseCards = state.houses.filter((h) => houseIds.includes(h.id)).flatMap((h) => h.cardIds);
  const captured = [...houseCards, ...looseTaken];
  return ok({
    loose: remaining,
    houses: state.houses.filter((h) => !houseIds.includes(h.id)),
    capturedFloorCards: captured,
    capturedLoose: looseTaken,
    capturedHouseIds: houseIds,
    isCapture: true,
    nextHouseNo: state.nextHouseNo,
    events: [],
  });
}

function resolveBuild(state: MatchState, seat: Seat, move: BuildMove): Result<PlayResolution> {
  const target = move.value;
  if (!isHouseValue(target)) return fail('HOUSE_VALUE_OUT_OF_RANGE');
  const maxHouses = state.config.rules.maxHouses ?? null;
  if (
    maxHouses !== null &&
    !houseOfValue(state.houses, target) &&
    state.houses.length >= maxHouses
  ) {
    return fail(
      'HOUSE_LIMIT',
      `There are already ${maxHouses} houses on the floor, so you cannot build another.`,
    );
  }
  const cardValue = value(move.cardId);
  if (cardValue > target) return fail('SUM_MISMATCH');
  const pick = takeLoose(state.loose, move.looseCardIds);
  if (!pick.ok) return pick;
  const { picked, remaining } = pick.value;
  if (picked.length === 0) return fail('BUILD_NEEDS_LOOSE_CARDS');
  if (!canSplit(picked.map(value), target - cardValue, target)) {
    return fail('SUM_MISMATCH', `Those cards do not make a house of ${target}.`);
  }
  if (!holdsValue(handAfter(state, seat, move.cardId), target)) {
    return fail(
      'MUST_HOLD_HOUSE_CARD',
      `You need another ${target} in hand to build a house of ${target}.`,
    );
  }
  const absorb = checkAbsorption(state, remaining, target);
  if (absorb) return absorb;

  const mover = playerAt(state, seat);
  const pile = [move.cardId, ...picked];
  const copies = (cardValue + sumValues(picked)) / target;
  const existing = houseOfValue(state.houses, target);
  const events: GameEvent[] = [];
  let houses: House[];
  let nextHouseNo = state.nextHouseNo;
  if (existing) {
    const merged: House = {
      ...existing,
      cardIds: [...existing.cardIds, ...pile],
      owners: union(existing.owners, [mover]),
      cemented: true,
    };
    houses = replaceHouse(state.houses, existing.id, merged);
    events.push(
      {
        type: 'HOUSE_BUILT',
        seat,
        houseId: existing.id,
        cardId: move.cardId,
        looseCardIds: picked,
        value: target,
        cemented: true,
      },
      {
        type: 'HOUSES_MERGED',
        houseId: existing.id,
        mergedHouseId: null,
        value: target,
        owners: merged.owners,
      },
    );
  } else {
    const house: House = {
      id: `h${nextHouseNo}`,
      cardIds: pile,
      value: target,
      owners: [mover],
      cemented: copies >= 2,
    };
    nextHouseNo += 1;
    houses = [...state.houses, house];
    events.push({
      type: 'HOUSE_BUILT',
      seat,
      houseId: house.id,
      cardId: move.cardId,
      looseCardIds: picked,
      value: target,
      cemented: house.cemented,
    });
  }
  return ok({
    loose: remaining,
    houses,
    capturedFloorCards: [],
    capturedLoose: [],
    capturedHouseIds: [],
    isCapture: false,
    nextHouseNo,
    events,
  });
}

function resolveBreak(state: MatchState, seat: Seat, move: BreakMove): Result<PlayResolution> {
  const house = state.houses.find((h) => h.id === move.houseId);
  if (!house) return fail('HOUSE_NOT_FOUND');
  const mover = playerAt(state, seat);
  if (house.owners.includes(mover)) return fail('CANNOT_BREAK_OWN_HOUSE');
  if (house.cemented) return fail('CANNOT_BREAK_CEMENTED');
  const partner = partnerOf(state.config.mode, seat);
  if (
    partner !== null &&
    !state.config.rules.allowBreakPartnerHouse &&
    house.owners.includes(playerAt(state, partner))
  ) {
    return fail('CANNOT_BREAK_PARTNER_HOUSE');
  }
  const target = move.newValue;
  if (!isHouseValue(target)) return fail('HOUSE_VALUE_OUT_OF_RANGE');
  const raise = target - house.value - value(move.cardId);
  if (raise < 0) return fail('SUM_MISMATCH', `That card takes the house past ${target}.`);
  const pick = takeLoose(state.loose, move.looseCardIds ?? []);
  if (!pick.ok) return pick;
  const { picked, remaining } = pick.value;
  if (!canSplit(picked.map(value), raise, target)) {
    return fail('SUM_MISMATCH', `Those cards do not raise the house to ${target}.`);
  }
  if (!holdsValue(handAfter(state, seat, move.cardId), target)) {
    return fail(
      'MUST_HOLD_HOUSE_CARD',
      `You need a ${target} in hand to raise the house to ${target}.`,
    );
  }
  const absorb = checkAbsorption(state, remaining, target);
  if (absorb) return absorb;

  const absorbedCopies = (sumValues(picked) - raise) / target;
  const broken: House = {
    id: house.id,
    cardIds: [...house.cardIds, move.cardId, ...picked],
    value: target,
    owners: [mover],
    cemented: absorbedCopies > 0,
  };
  const events: GameEvent[] = [
    {
      type: 'HOUSE_BROKEN',
      seat,
      houseId: house.id,
      cardId: move.cardId,
      looseCardIds: picked,
      fromValue: house.value,
      toValue: target,
      previousOwners: house.owners,
      cemented: broken.cemented,
    },
  ];
  const existing = houseOfValue(state.houses, target);
  let houses: House[];
  if (existing) {
    const merged: House = {
      ...existing,
      cardIds: [...existing.cardIds, ...broken.cardIds],
      owners: union(existing.owners, [mover]),
      cemented: true,
    };
    houses = replaceHouse(state.houses, existing.id, merged).filter((h) => h.id !== house.id);
    events.push({
      type: 'HOUSES_MERGED',
      houseId: existing.id,
      mergedHouseId: house.id,
      value: target,
      owners: merged.owners,
    });
  } else {
    houses = replaceHouse(state.houses, house.id, broken);
  }
  return ok({
    loose: remaining,
    houses,
    capturedFloorCards: [],
    capturedLoose: [],
    capturedHouseIds: [],
    isCapture: false,
    nextHouseNo: state.nextHouseNo,
    events,
  });
}

function resolveCement(state: MatchState, seat: Seat, move: CementMove): Result<PlayResolution> {
  const house = state.houses.find((h) => h.id === move.houseId);
  if (!house) return fail('HOUSE_NOT_FOUND');
  const target = house.value;
  const cardValue = value(move.cardId);
  if (cardValue > target) return fail('SUM_MISMATCH', `That card is worth more than ${target}.`);
  const pick = takeLoose(state.loose, move.looseCardIds ?? []);
  if (!pick.ok) return pick;
  const { picked, remaining } = pick.value;
  if (!canSplit(picked.map(value), target - cardValue, target)) {
    return fail('SUM_MISMATCH', `The cards you add must make another ${target}.`);
  }
  const absorb = checkAbsorption(state, remaining, target);
  if (absorb) return absorb;

  const mover = playerAt(state, seat);
  const partner = partnerOf(state.config.mode, seat);
  const partnerOwns = partner !== null && house.owners.includes(playerAt(state, partner));
  const owners =
    house.owners.includes(mover) || partnerOwns ? house.owners : [...house.owners, mover];
  const cemented: House = {
    ...house,
    cardIds: [...house.cardIds, move.cardId, ...picked],
    owners,
    cemented: true,
  };
  return ok({
    loose: remaining,
    houses: replaceHouse(state.houses, house.id, cemented),
    capturedFloorCards: [],
    capturedLoose: [],
    capturedHouseIds: [],
    isCapture: false,
    nextHouseNo: state.nextHouseNo,
    events: [
      {
        type: 'HOUSE_CEMENTED',
        seat,
        houseId: house.id,
        cardId: move.cardId,
        looseCardIds: picked,
        value: target,
        owners,
      },
    ],
  });
}

/**
 * Resolves a card play for `seat` (card ownership, move rules, ownership invariant). Does not check turn,
 * phase or the opening-move restriction.
 */
export function resolvePlay(state: MatchState, seat: Seat, move: PlayMove): Result<PlayResolution> {
  const hand = state.hands[seat] ?? [];
  if (!hand.includes(move.cardId)) {
    if (move.type === 'BREAK' && state.loose.includes(move.cardId))
      return fail('BREAK_NEEDS_HAND_CARD');
    return fail('CARD_NOT_IN_HAND');
  }
  let result: Result<PlayResolution>;
  switch (move.type) {
    case 'THROW':
      return resolveThrow(state, seat, move);
    case 'CAPTURE':
      result = resolveCapture(state, seat, move);
      break;
    case 'BUILD':
      result = resolveBuild(state, seat, move);
      break;
    case 'BREAK':
      result = resolveBreak(state, seat, move);
      break;
    case 'CEMENT':
      result = resolveCement(state, seat, move);
      break;
    default:
      return fail('INVALID_MOVE', 'Unknown move type.');
  }
  if (!result.ok) return result;
  const invariant = checkOwnership(
    state,
    result.value.houses,
    seat,
    handAfter(state, seat, move.cardId),
  );
  return invariant ?? result;
}
