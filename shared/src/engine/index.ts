/**
 * Pure, deterministic Seep rules engine.
 * Phase 0 placeholder: only the card model basics. The full engine (RULES.md §12) arrives in Phase 1.
 */

export const SUITS = ['S', 'H', 'D', 'C'] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export type Rank = (typeof RANKS)[number];

/** Card id format from RULES.md §1, e.g. "KS", "10D", "AH". */
export type CardId = `${Rank}${Suit}`;

/** Capture value: A=1, 2–10 face value, J=11, Q=12, K=13 (RULES.md §1). */
export function rankValue(rank: Rank): number {
  return RANKS.indexOf(rank) + 1;
}

/** All 52 card ids in a fixed canonical order. */
export function fullDeck(): CardId[] {
  return SUITS.flatMap((suit) => RANKS.map((rank): CardId => `${rank}${suit}`));
}
