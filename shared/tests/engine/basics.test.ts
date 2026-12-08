import { describe, expect, it } from 'vitest';
import {
  RULE_ERROR_MESSAGES,
  RuleError,
  SeededRng,
  cardLabel,
  cardPoints,
  createMatchConfig,
  defaultRuleConfig,
  fullDeck,
  getCard,
  hashSeed,
  isCardId,
  isScoringCard,
  nextInt,
  nextUint32,
  rankValue,
  shuffle,
  sumValues,
  value,
} from '../../src/engine';
import {
  canPartition,
  canSplit,
  fullMask,
  hasSubsetSum,
  maskIndices,
  packings,
  subsetMasks,
} from '../../src/engine/combos';

describe('cards (§1)', () => {
  it('has 52 unique ids in "<rank><suit>" format', () => {
    const deck = fullDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck).size).toBe(52);
    expect(deck).toContain('10D');
    expect(deck).toContain('KS');
    expect(deck).toContain('AH');
  });

  it('maps capture values A=1 … K=13', () => {
    expect(rankValue('A')).toBe(1);
    expect(rankValue('10')).toBe(10);
    expect(value('JC')).toBe(11);
    expect(value('QH')).toBe(12);
    expect(value('KS')).toBe(13);
    expect(sumValues(['AS', '2S', 'KD'])).toBe(16);
    expect(getCard('9H')).toEqual({ id: '9H', rank: '9', suit: 'H', value: 9 });
  });

  it('rejects unknown ids', () => {
    expect(isCardId('1S')).toBe(false);
    expect(isCardId(42)).toBe(false);
    expect(isCardId('10C')).toBe(true);
    expect(() => getCard('ZZ')).toThrow(/Unknown card/);
  });

  it('HUNDRED card points total 100 (§9.1)', () => {
    const total = fullDeck().reduce((sum, c) => sum + cardPoints(c), 0);
    expect(total).toBe(100);
    expect(cardPoints('KS')).toBe(13);
    expect(cardPoints('AS')).toBe(1);
    expect(cardPoints('AH')).toBe(1);
    expect(cardPoints('10D')).toBe(6);
    expect(cardPoints('10H')).toBe(0);
    expect(isScoringCard('5C')).toBe(false);
  });

  it('THIRTY card points total 26 before the "more cards" bonus (§9.3)', () => {
    const total = fullDeck().reduce((sum, c) => sum + cardPoints(c, 'THIRTY'), 0);
    expect(total).toBe(26);
    expect(cardPoints('10D', 'THIRTY')).toBe(12);
    expect(cardPoints('9S', 'THIRTY')).toBe(9);
    expect(cardPoints('2S', 'THIRTY')).toBe(1);
    expect(cardPoints('AC', 'THIRTY')).toBe(1);
    expect(cardPoints('KS', 'THIRTY')).toBe(0);
  });

  it('labels cards with suit symbols', () => {
    expect(cardLabel('10D')).toBe('10♦');
    expect(cardLabel('AS')).toBe('A♠');
  });
});

describe('seeded RNG', () => {
  it('is deterministic per seed', () => {
    expect(hashSeed('abc')).toBe(hashSeed('abc'));
    expect(hashSeed('abc')).not.toBe(hashSeed('abd'));
    const a = shuffle(fullDeck(), hashSeed('x'));
    const b = shuffle(fullDeck(), hashSeed('x'));
    expect(a).toEqual(b);
    expect(sortedCopy(a.value)).toEqual(sortedCopy(fullDeck()));
    expect(a.value).not.toEqual(fullDeck());
  });

  it('produces uint32 values and bounded ints', () => {
    let state = 1;
    for (let i = 0; i < 1000; i++) {
      const u = nextUint32(state);
      expect(u.value).toBeGreaterThanOrEqual(0);
      expect(u.value).toBeLessThan(2 ** 32);
      const r = nextInt(state, 7);
      expect(r.value).toBeGreaterThanOrEqual(0);
      expect(r.value).toBeLessThan(7);
      state = r.state;
    }
    expect(() => nextInt(1, 0)).toThrow();
    expect(() => nextInt(1, 2.5)).toThrow();
  });

  it('SeededRng wrapper picks deterministically', () => {
    const a = new SeededRng('s');
    const b = new SeededRng('s');
    const items = ['a', 'b', 'c', 'd'];
    expect(Array.from({ length: 20 }, () => a.pick(items))).toEqual(
      Array.from({ length: 20 }, () => b.pick(items)),
    );
    expect(new SeededRng(5).int(10)).toBe(new SeededRng(5).int(10));
    expect(() => a.pick([])).toThrow();
  });
});

function sortedCopy(ids: readonly string[]): string[] {
  return [...ids].sort();
}

describe('subset-sum helpers', () => {
  it('hasSubsetSum', () => {
    expect(hasSubsetSum([2, 3, 5], 8)).toBe(true);
    expect(hasSubsetSum([2, 3, 5], 9)).toBe(false);
    expect(hasSubsetSum([], 0)).toBe(true);
    expect(hasSubsetSum([4], -1)).toBe(false);
    expect(hasSubsetSum([20, 0, 13], 13)).toBe(true);
  });

  it('subsetMasks enumerates exact-sum subsets within a pool', () => {
    const values = [2, 3, 5, 6];
    const masks = subsetMasks(values, 11, fullMask(4));
    expect(masks.map((m) => maskIndices(m, 4))).toEqual(
      expect.arrayContaining([
        [0, 1, 3],
        [2, 3],
      ]),
    );
    expect(masks).toHaveLength(2);
    expect(subsetMasks(values, 0, fullMask(4))).toEqual([]);
    expect(subsetMasks(values, 5, 0b0011n).map((m) => maskIndices(m, 4))).toEqual([[0, 1]]);
  });

  it('packings lists all or only maximal unions', () => {
    const sets = [0b0011n, 0b1100n, 0b0110n];
    const all = packings(sets, 0n, false);
    expect([...all.keys()].sort()).toEqual([0n, 0b0011n, 0b0110n, 0b1100n, 0b1111n].sort());
    const maximal = packings(sets, 0n, true);
    expect([...maximal.keys()].sort()).toEqual([0b0110n, 0b1111n].sort());
  });

  it('canPartition / canSplit', () => {
    expect(canPartition([], 9)).toBe(true);
    expect(canPartition([4, 5, 9], 9)).toBe(true);
    expect(canPartition([4, 5, 8], 9)).toBe(false);
    expect(canPartition([10], 9)).toBe(false);
    expect(canPartition([3], 0)).toBe(false);
    expect(canPartition([6, 3, 3, 6], 9)).toBe(true);
    expect(canPartition([5, 5, 4, 4], 9)).toBe(true);
    expect(canPartition([6, 6, 3, 3, 3, 3, 4], 9)).toBe(false);
    expect(canSplit([4, 2, 7], 4, 9)).toBe(true);
    expect(canSplit([4, 2, 7], 5, 9)).toBe(false);
    expect(canSplit([4, 5], 0, 9)).toBe(true);
    expect(canSplit([4], -1, 9)).toBe(false);
  });
});

describe('config', () => {
  it('has the RULES.md defaults', () => {
    const four = defaultRuleConfig('FOUR');
    expect(four).toMatchObject({
      variant: 'HUNDRED',
      maxRedeals: null,
      absorbLooseSums: 'PLAYER_CHOICE',
      seepValue: 50,
      seepFirstPlay: 25,
      seepLastPlay: 0,
      minimumRule: true,
      minimumPoints: 20,
      baaziTarget: 100,
      baazisToWin: 1,
      targetScore: 100,
      rebidSecondHalf: false,
      firstHalfLastSeepIsLastPlay: false,
    });
    expect(defaultRuleConfig('TWO').minimumRule).toBe(true);
    expect(defaultRuleConfig('THREE').minimumRule).toBe(true);
    expect(four).toMatchObject({ dealStyle: 'PACKETS', seepTakesPile: false, maxHouses: 2 });
    for (const mode of ['TWO', 'THREE'] as const) {
      expect(defaultRuleConfig(mode)).toMatchObject({ dealStyle: 'DRAW', seepTakesPile: true });
    }
    expect(createMatchConfig('THREE', { targetScore: 150 }).rules.targetScore).toBe(150);
  });

  it('RuleError carries a code and default message', () => {
    const err = new RuleError('MUST_CAPTURE');
    expect(err.code).toBe('MUST_CAPTURE');
    expect(err.message).toBe(RULE_ERROR_MESSAGES.MUST_CAPTURE);
    expect(err).toBeInstanceOf(Error);
  });
});
