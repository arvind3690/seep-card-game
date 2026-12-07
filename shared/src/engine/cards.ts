/**
 * Card model (RULES.md §1).
 */
import type { Variant } from './config';

export const SUITS = ['S', 'H', 'D', 'C'] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export type Rank = (typeof RANKS)[number];

/** Card id format from RULES.md §1, e.g. "KS", "10D", "AH". */
export type CardId = `${Rank}${Suit}`;

export interface Card {
  readonly id: CardId;
  readonly rank: Rank;
  readonly suit: Suit;
  /** Capture value: A=1, 2–10 face value, J=11, Q=12, K=13. */
  readonly value: number;
}

/** Capture value of a rank: A=1, 2–10 face value, J=11, Q=12, K=13 (RULES.md §1). */
export function rankValue(rank: Rank): number {
  return RANKS.indexOf(rank) + 1;
}

const CARDS: ReadonlyMap<string, Card> = new Map(
  SUITS.flatMap((suit) =>
    RANKS.map((rank) => {
      const id: CardId = `${rank}${suit}`;
      const card: Card = { id, rank, suit, value: rankValue(rank) };
      return [id, card] as const;
    }),
  ),
);

const DECK: readonly CardId[] = [...CARDS.values()].map((c) => c.id);

/** All 52 card ids in a fixed canonical order (spades, hearts, diamonds, clubs; A..K). */
export function fullDeck(): CardId[] {
  return [...DECK];
}

export function isCardId(id: unknown): id is CardId {
  return typeof id === 'string' && CARDS.has(id);
}

/** Looks up a card. Throws on an unknown id. */
export function getCard(id: string): Card {
  const card = CARDS.get(id);
  if (!card) throw new Error(`Unknown card id: ${id}`);
  return card;
}

/** Capture value of a card id (RULES.md §1). */
export function value(id: CardId): number {
  return getCard(id).value;
}

export function sumValues(ids: readonly CardId[]): number {
  let sum = 0;
  for (const id of ids) sum += value(id);
  return sum;
}

/**
 * Scoring points of a captured card (RULES.md §9.1 / §9.3).
 * HUNDRED: spades = capture value (91), other aces 1 each (3), 10♦ = 6. Total 100.
 * THIRTY: 10♦ = 12, 9♠ = 9, 2♠ = 1, each ace = 1 (26; the 4 "more cards" points are awarded per side).
 */
export function cardPoints(id: CardId, variant: Variant = 'HUNDRED'): number {
  const card = getCard(id);
  if (variant === 'HUNDRED') {
    if (card.suit === 'S') return card.value;
    if (card.rank === 'A') return 1;
    return id === '10D' ? 6 : 0;
  }
  if (id === '10D') return 12;
  if (id === '9S') return 9;
  if (id === '2S') return 1;
  return card.rank === 'A' ? 1 : 0;
}

export function isScoringCard(id: CardId, variant: Variant = 'HUNDRED'): boolean {
  return cardPoints(id, variant) > 0;
}

/** Human-readable label, e.g. "10♦". */
export function cardLabel(id: CardId): string {
  const card = getCard(id);
  const symbol = { S: '♠', H: '♥', D: '♦', C: '♣' }[card.suit];
  return `${card.rank}${symbol}`;
}
