/**
 * What a bot can deduce from public information: unseen cards, odds that an opponent holds a value, which card
 * values would sweep (seep) a floor, and the floor a move leaves behind.
 */
import {
  fullDeck,
  value,
  type CardId,
  type House,
  type Move,
  type PlayerId,
  type PublicMatchView,
} from '@seep/shared';
import type { BotMemory } from './types';

/** Cards this viewer cannot see: not in hand, not face up on the floor, not captured this deal. */
export function unseenCards(view: PublicMatchView, memory: BotMemory): CardId[] {
  const seen = new Set<CardId>([
    ...view.hand,
    ...view.floor.loose,
    ...view.floor.houses.flatMap((h) => h.cardIds),
    ...memory.capturedBySide.flat(),
  ]);
  return fullDeck().filter((c) => !seen.has(c));
}

/** How many hidden card slots the unseen cards must fill (other hands, reserves, deck, face-down floor). */
export function hiddenSlots(view: PublicMatchView): number {
  const others = view.players
    .filter((p) => p.seat !== view.viewerSeat)
    .reduce((n, p) => n + p.handCount, 0);
  const reserves = view.players.reduce((n, p) => n + p.reserveCount, 0);
  return others + reserves + view.stockCount + view.floor.faceDownCount;
}

/** Whether memory and view agree (they always should; bots fall back to simpler play if not). */
export function knowledgeConsistent(view: PublicMatchView, memory: BotMemory): boolean {
  return unseenCards(view, memory).length === hiddenSlots(view);
}

/** P(a hand of `h` cards drawn from `pool` unseen cards contains at least one of `k` specific cards). */
export function chanceHolds(k: number, h: number, pool: number): number {
  if (k <= 0 || h <= 0 || pool <= 0) return 0;
  if (h >= pool || k > pool - h) return 1;
  let none = 1;
  for (let i = 0; i < h; i += 1) none *= (pool - k - i) / (pool - i);
  return 1 - none;
}

/** Counts unseen cards per capture value (index 1..13). */
export function unseenByValue(unseen: readonly CardId[]): number[] {
  const counts = Array.from({ length: 14 }, () => 0);
  for (const c of unseen) counts[value(c)] = (counts[value(c)] ?? 0) + 1;
  return counts;
}

/** Can `values` be split into groups that each sum to exactly `target`? (Small floors: bitmask search.) */
export function canPartition(values: readonly number[], target: number): boolean {
  const total = values.reduce((a, b) => a + b, 0);
  if (values.length === 0) return true;
  if (total % target !== 0 || values.some((v) => v > target)) return false;
  if (values.length > 14) return false;
  const n = values.length;
  const full = (1 << n) - 1;
  const memo = new Map<number, boolean>();
  // Fill groups one at a time; the open group's sum is (sum of used values) % target.
  const go = (mask: number, used: number): boolean => {
    if (mask === full) return true;
    const cached = memo.get(mask);
    if (cached !== undefined) return cached;
    const open = used % target;
    let ok = false;
    for (let i = 0; i < n && !ok; i += 1) {
      const v = values[i] ?? 0;
      if (!(mask & (1 << i)) && open + v <= target) ok = go(mask | (1 << i), used + v);
    }
    memo.set(mask, ok);
    return ok;
  };
  return go(0, 0);
}

/** Card values (1..13) that would capture everything on this floor in one play — a seep. */
export function seepValues(loose: readonly CardId[], houses: readonly House[]): number[] {
  if (loose.length === 0 && houses.length === 0) return [];
  const looseValues = loose.map(value);
  const houseValues = new Set(houses.map((h) => h.value));
  if (houseValues.size > 1) return [];
  const candidates =
    houseValues.size === 1 ? [...houseValues] : Array.from({ length: 13 }, (_, i) => i + 1);
  return candidates.filter((v) => canPartition(looseValues, v));
}

export interface Floor {
  loose: CardId[];
  houses: House[];
}

/** Approximate floor after a play (exact for captures and throws; house merges are simplified). */
export function floorAfter(move: Move, floor: Floor, me: PlayerId): Floor {
  const without = (ids: readonly CardId[] = []): CardId[] =>
    floor.loose.filter((c) => !ids.includes(c));
  switch (move.type) {
    case 'BID':
      return floor;
    case 'THROW':
      return { loose: [...floor.loose, move.cardId], houses: floor.houses };
    case 'CAPTURE': {
      const takenLoose = move.targets.flatMap((t) => (t.kind === 'LOOSE_SET' ? t.cardIds : []));
      const takenHouses = new Set(
        move.targets.flatMap((t) => (t.kind === 'HOUSE' ? [t.houseId] : [])),
      );
      return {
        loose: without(takenLoose),
        houses: floor.houses.filter((h) => !takenHouses.has(h.id)),
      };
    }
    case 'BUILD': {
      const existing = floor.houses.find((h) => h.value === move.value);
      const cards = [move.cardId, ...move.looseCardIds];
      const houses = existing
        ? floor.houses.map((h) =>
            h === existing
              ? {
                  ...h,
                  cardIds: [...h.cardIds, ...cards],
                  cemented: true,
                  owners: [...new Set([...h.owners, me])],
                }
              : h,
          )
        : [
            ...floor.houses,
            { id: 'new', cardIds: cards, value: move.value, owners: [me], cemented: false },
          ];
      return { loose: without(move.looseCardIds), houses };
    }
    case 'BREAK':
      return {
        loose: without(move.looseCardIds),
        houses: floor.houses.map((h) =>
          h.id === move.houseId
            ? {
                ...h,
                value: move.newValue,
                cardIds: [...h.cardIds, move.cardId, ...(move.looseCardIds ?? [])],
                owners: [me],
              }
            : h,
        ),
      };
    case 'CEMENT':
      return {
        loose: without(move.looseCardIds),
        houses: floor.houses.map((h) =>
          h.id === move.houseId
            ? {
                ...h,
                cemented: true,
                cardIds: [...h.cardIds, move.cardId, ...(move.looseCardIds ?? [])],
                owners: [...new Set([...h.owners, me])],
              }
            : h,
        ),
      };
  }
}
