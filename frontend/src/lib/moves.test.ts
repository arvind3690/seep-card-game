import type { House, Move } from '@seep/shared';
import { describe, expect, it } from 'vitest';
import {
  cardLabel,
  cardName,
  describeMove,
  friendlyError,
  legalBids,
  movesForCard,
  moveTargets,
  playableCards,
  sortHand,
  touches,
} from './moves';

const house: House = { id: 'h1', cardIds: ['4S', '5D'], value: 9, owners: ['p1'], cemented: false };

const moves: Move[] = [
  { type: 'THROW', cardId: '2C' },
  {
    type: 'CAPTURE',
    cardId: '9H',
    targets: [
      { kind: 'LOOSE_SET', cardIds: ['4C', '5H'] },
      { kind: 'HOUSE', houseId: 'h1' },
    ],
  },
  { type: 'BUILD', cardId: '2C', looseCardIds: ['8D'], value: 10 },
  { type: 'BREAK', cardId: 'AS', houseId: 'h1', newValue: 10 },
  { type: 'CEMENT', cardId: '9H', houseId: 'h1', looseCardIds: ['9S'] },
];

describe('move helpers', () => {
  it('labels cards', () => {
    expect(cardLabel('10D')).toBe('10♦');
    expect(cardName('QH')).toBe('Queen of hearts');
  });

  it('sorts hands by suit or value', () => {
    expect(sortHand(['KS', '2H', 'AS', '2S'], 'suit')).toEqual(['AS', '2S', 'KS', '2H']);
    expect(sortHand(['KS', '2H', 'AS', '2S'], 'value')).toEqual(['AS', '2S', '2H', 'KS']);
  });

  it('groups moves by hand card and lists playable cards', () => {
    expect(movesForCard(moves, '2C').map((m) => m.type)).toEqual(['THROW', 'BUILD']);
    expect([...playableCards(moves)].sort()).toEqual(['2C', '9H', 'AS']);
  });

  it('extracts bids', () => {
    expect(legalBids([{ type: 'BID', value: 12 }, { type: 'BID', value: 9 }, ...moves])).toEqual([
      9, 12,
    ]);
  });

  it('finds floor targets', () => {
    expect(moveTargets(moves[1] as Move)).toEqual({ cardIds: ['4C', '5H'], houseIds: ['h1'] });
    expect(moveTargets(moves[0] as Move)).toEqual({ cardIds: [], houseIds: [] });
    expect(touches(moves[2] as Move, { cardId: '8D' })).toBe(true);
    expect(touches(moves[3] as Move, { houseId: 'h1' })).toBe(true);
    expect(touches(moves[3] as Move, { cardId: '8D' })).toBe(false);
  });

  it('describes every move type', () => {
    expect(moves.map((m) => describeMove(m, [house]))).toEqual([
      'Throw 2♣ to the floor',
      'Capture 4♣ + 5♥, the house of 9',
      'Build a house of 10 with 8♦',
      'Raise the house of 9 to 10',
      'Cement the house of 9 with 9♠',
    ]);
    expect(describeMove({ type: 'BID', value: 11 })).toBe('Bid 11');
  });

  it('maps error codes to friendly messages', () => {
    expect(friendlyError('MUST_CAPTURE')).toBe('That card can capture, so it cannot be thrown.');
    expect(friendlyError('NOT_HOST')).toBe('Only the host can do that.');
    expect(friendlyError('WHATEVER', 'fallback')).toBe('fallback');
  });
});
