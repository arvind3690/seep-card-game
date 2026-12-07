import { describe, expect, it } from 'vitest';
import { fullDeck, rankValue } from './index';

describe('engine placeholder', () => {
  it('has a 52-card deck with unique ids', () => {
    const deck = fullDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck).size).toBe(52);
    expect(deck).toContain('10D');
  });

  it('maps ranks to capture values', () => {
    expect(rankValue('A')).toBe(1);
    expect(rankValue('10')).toBe(10);
    expect(rankValue('K')).toBe(13);
  });
});
