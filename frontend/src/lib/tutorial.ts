/**
 * Scripted how-to-play lessons. Each lesson is a hand-built 2-player position run on the shared engine locally
 * (practice only — real games are always decided by the server).
 */
import {
  createMatch,
  createMatchConfig,
  type CardId,
  type House,
  type MatchState,
  type Move,
} from '@seep/shared';

export const YOU = 'you';
export const RIVAL = 'rival';

export interface Lesson {
  id: string;
  title: string;
  teach: string;
  hint: string;
  hand: CardId[];
  rivalHand: CardId[];
  loose: CardId[];
  houses: House[];
  /** Did the learner do what the lesson asks? */
  goal: (move: Move, after: MatchState) => boolean;
  success: string;
}

export const LESSONS: Lesson[] = [
  {
    id: 'capture',
    title: '1 · Capture',
    teach:
      'Play a card to take every loose card (or set of cards) on the floor that adds up to its value. Ace = 1, J = 11, Q = 12, K = 13.',
    hint: 'Your 7♥ can take 3♣ + 4♦ (3 + 4 = 7).',
    hand: ['7H', 'KS', '2C'],
    rivalHand: ['5C', '8C'],
    loose: ['3C', '4D', '9S'],
    houses: [],
    goal: (m) => m.type === 'CAPTURE' && m.cardId === '7H',
    success: 'Captured! Spades, aces and the 10♦ are worth points — collect them.',
  },
  {
    id: 'build',
    title: '2 · Build a house',
    teach:
      'Put a card on loose cards to make a house worth 9 to 13. You must keep a card of that value in your hand to capture it later.',
    hint: 'Play 5♦ onto 5♠ to build a house of 10 — you hold 10♣ to take it.',
    hand: ['5D', '10C', '2H'],
    rivalHand: ['3C', '7C'],
    loose: ['5S', 'AH'],
    houses: [],
    goal: (m) => m.type === 'BUILD' && m.value === 10,
    success: 'A house of 10! Next turn you can capture it with your 10♣.',
  },
  {
    id: 'break',
    title: '3 · Raise a house',
    teach:
      "A house that isn't pakka can be raised to a higher value with a card from your hand — it becomes yours too.",
    hint: 'Add your A♥ to the rival’s house of 9 to make it 10 (you hold 10♠).',
    hand: ['AH', '10S', '3D'],
    rivalHand: ['9C', '6C'],
    loose: ['8H'],
    houses: [{ id: 'h1', cardIds: ['4S', '5D'], value: 9, owners: [RIVAL], cemented: false }],
    goal: (m) => m.type === 'BREAK' && m.newValue === 10,
    success: 'Raised to 10. The house is yours now — and only you hold a 10.',
  },
  {
    id: 'cement',
    title: '4 · Cement (pakka)',
    teach:
      'Drop a card of the same value onto your house to make it pakka: a cemented house can no longer be raised.',
    hint: 'Your house is worth 11. Put the J♦ on it.',
    hand: ['JD', 'JS', '4C'],
    rivalHand: ['2C', '6D'],
    loose: ['7S'],
    houses: [{ id: 'h1', cardIds: ['6H', '5C'], value: 11, owners: [YOU], cemented: false }],
    goal: (m) => m.type === 'CEMENT',
    success: 'Pakka! Nobody can raise this house any more.',
  },
  {
    id: 'seep',
    title: '5 · Seep!',
    teach:
      'Clear the whole floor in one capture: a Seep. With 2 or 3 players you also take every card the player before you has captured (with 4 players a Seep is worth 50 points).',
    hint: 'The floor adds up to 10. Sweep it with the 10♦.',
    hand: ['10D', '2S', 'QH'],
    rivalHand: ['3H', '5H'],
    loose: ['6C', '4H'],
    houses: [],
    goal: (m, after) =>
      m.type === 'CAPTURE' && after.loose.length === 0 && after.houses.length === 0,
    success: 'SEEP! You swept the floor, and any cards your rival had captured are yours now.',
  },
];

/** Builds the engine state for a lesson: a 2-player deal in progress with the learner to play. */
export function lessonState(lesson: Lesson): MatchState {
  const base = createMatch(createMatchConfig('TWO'), [YOU, RIVAL], `tutorial-${lesson.id}`);
  const used = new Set<CardId>([
    ...lesson.hand,
    ...lesson.rivalHand,
    ...lesson.loose,
    ...lesson.houses.flatMap((h) => h.cardIds),
  ]);
  return {
    ...base,
    phase: 'PLAYING',
    dealIndex: 0,
    dealer: 1,
    bidder: 0,
    turn: 0,
    bid: 9,
    half: 2,
    hands: [[...lesson.hand], [...lesson.rivalHand]],
    stock: [],
    reserves: [],
    floorFaceDown: false,
    loose: [...lesson.loose],
    houses: structuredClone(lesson.houses),
    nextHouseNo: 2,
    plays: 6,
    // The remaining cards count as already captured, so the deal stays a valid 52-card position.
    captured: [[], [...ALL_CARDS().filter((c) => !used.has(c))]],
  };
}

function ALL_CARDS(): CardId[] {
  const suits = ['S', 'H', 'D', 'C'] as const;
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
  return suits.flatMap((s) => ranks.map((r): CardId => `${r}${s}`));
}
