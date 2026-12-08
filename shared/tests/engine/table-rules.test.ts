/**
 * Table rules added after v1.0.0 (RULES.md §5 house limit, §6 forced seep) plus the existing
 * "a card that can capture cannot be thrown" rule, using the examples from the rule request.
 */
import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/engine';
import { expectAccepted, expectRejected, legal, play, scenario } from './helpers';

describe('§6 a card that can capture cannot be thrown', () => {
  // Floor: 3 and 5. Holding a 3, a 5 or an 8 (3 + 5) means that card must capture.
  const s = scenario({
    hands: [['3S', '5C', '8D', 'KC'], ['2S'], ['2H'], ['2D']],
    loose: ['3H', '5D'],
  });

  it('rejects throwing the 3, the 5 and the 8', () => {
    expectRejected(s, 0, { type: 'THROW', cardId: '3S' }, 'MUST_CAPTURE');
    expectRejected(s, 0, { type: 'THROW', cardId: '5C' }, 'MUST_CAPTURE');
    expectRejected(s, 0, { type: 'THROW', cardId: '8D' }, 'MUST_CAPTURE');
  });

  it('lets the 8 take both cards and still allows throwing an unrelated card', () => {
    expectAccepted(s, 0, {
      type: 'CAPTURE',
      cardId: '8D',
      targets: [{ kind: 'LOOSE_SET', cardIds: ['3H', '5D'] }],
    });
    expectAccepted(s, 0, { type: 'THROW', cardId: 'KC' });
  });
});

describe('§5 at most 2 houses on the floor', () => {
  // Houses of 13 (seat 1) and 11 (seat 2) are already down.
  const twoHouses = scenario({
    hands: [['3S', '9H', '5S', 'JD'], ['KH'], ['JH'], ['2D']],
    loose: ['6C'],
    houses: [
      { cards: ['9C', '4D'], value: 13, owners: [1] },
      { cards: ['5C', '6D'], value: 11, owners: [2] },
    ],
  });

  it('rejects building a third house', () => {
    expectRejected(
      twoHouses,
      0,
      { type: 'BUILD', cardId: '3S', looseCardIds: ['6C'], value: 9 },
      'HOUSE_LIMIT',
    );
    expect(legal(twoHouses).some((m) => m.type === 'BUILD')).toBe(false);
  });

  it('still allows adding to an existing house and throwing', () => {
    expectAccepted(twoHouses, 0, {
      type: 'CEMENT',
      cardId: '5S',
      houseId: 'h2',
      looseCardIds: ['6C'],
    });
    expectAccepted(twoHouses, 0, { type: 'THROW', cardId: '3S' });
  });

  it('still allows a build that merges into an existing house of the same value', () => {
    expectAccepted(twoHouses, 0, { type: 'BUILD', cardId: '5S', looseCardIds: ['6C'], value: 11 });
  });

  it('allows a second house while only one is down', () => {
    const oneHouse = scenario({
      hands: [['3S', '9H'], ['KH'], ['2H'], ['2D']],
      loose: ['6C'],
      houses: [{ cards: ['9C', '4D'], value: 13, owners: [1] }],
    });
    expectAccepted(oneHouse, 0, { type: 'BUILD', cardId: '3S', looseCardIds: ['6C'], value: 9 });
  });

  it('is unlimited for configs created before the rule existed', () => {
    const legacy = scenario({
      hands: [['3S', '9H'], ['KH'], ['JH'], ['2D']],
      loose: ['6C'],
      houses: [
        { cards: ['9C', '4D'], value: 13, owners: [1] },
        { cards: ['5C', '6D'], value: 11, owners: [2] },
      ],
      rules: { maxHouses: undefined },
    });
    expectAccepted(legacy, 0, { type: 'BUILD', cardId: '3S', looseCardIds: ['6C'], value: 9 });
  });
});

describe('§6 forced seep for house owners', () => {
  // Seat 0 owns a house of 13; a 5 is loose. Seat 3 (just before seat 0) throws an 8, so 5 + 8 = 13.
  const before = scenario({
    turn: 3,
    hands: [['KS', '2C', '7H'], ['QD'], ['4C'], ['8D', 'AC']],
    loose: ['5H'],
    houses: [{ cards: ['9C', '4D'], value: 13, owners: [0] }],
  });
  const seepCapture: Move = {
    type: 'CAPTURE',
    cardId: 'KS',
    targets: [
      { kind: 'HOUSE', houseId: 'h1' },
      { kind: 'LOOSE_SET', cardIds: ['5H', '8D'] },
    ],
  };

  it('the 8 may be thrown (it captures nothing)', () => {
    expectAccepted(before, 3, { type: 'THROW', cardId: '8D' });
  });

  it('the owner must then sweep: only the seep is legal', () => {
    const { state } = play(before, 3, { type: 'THROW', cardId: '8D' });
    expect(legal(state)).toEqual([seepCapture]);
    expectRejected(state, 0, { type: 'THROW', cardId: '2C' }, 'MUST_SEEP');
    expectRejected(state, 0, { type: 'THROW', cardId: '7H' }, 'MUST_SEEP');
    const { state: after, events } = play(state, 0, seepCapture);
    expect(after.loose).toEqual([]);
    expect(after.houses).toEqual([]);
    expect(events).toContainEqual(expect.objectContaining({ type: 'SEEP', seat: 0, points: 50 }));
  });

  it('the owner must also sweep when the house is the only thing on the floor', () => {
    const s = scenario({
      hands: [['KS', '2C'], ['QD'], ['4C'], ['AC']],
      houses: [{ cards: ['9C', '4D'], value: 13, owners: [0] }],
    });
    expectRejected(s, 0, { type: 'THROW', cardId: '2C' }, 'MUST_SEEP');
  });

  it('a player who did not contribute to the house may choose not to sweep', () => {
    // Seat 1 is not an owner but also holds a K and could sweep.
    const s = scenario({
      turn: 1,
      hands: [['KS', '2C'], ['KD', '2S'], ['4C'], ['AC']],
      loose: ['5H', '8D'],
      houses: [{ cards: ['9C', '4D'], value: 13, owners: [0] }],
    });
    expectAccepted(s, 1, { type: 'THROW', cardId: '2S' });
    expect(legal(s, 1).length).toBeGreaterThan(1);
  });

  it('a partner who did not contribute is not forced either (FOUR)', () => {
    const s = scenario({
      turn: 2,
      hands: [['KS', '2C'], ['3D'], ['KD', '2S'], ['AC']],
      loose: ['5H', '8D'],
      houses: [{ cards: ['9C', '4D'], value: 13, owners: [0] }],
    });
    expectAccepted(s, 2, { type: 'THROW', cardId: '2S' });
  });

  it('once both have contributed (co-owners), whoever gets the turn first must sweep', () => {
    const s = scenario({
      turn: 1,
      hands: [['KS', '2C'], ['KD', '2S'], ['4C'], ['AC']],
      loose: ['5H', '8D'],
      houses: [{ cards: ['9C', '4D', 'KH'], value: 13, owners: [0, 1], cemented: true }],
    });
    expectRejected(s, 1, { type: 'THROW', cardId: '2S' }, 'MUST_SEEP');
    expect(legal(s, 1).every((m) => m.type === 'CAPTURE' && m.cardId === 'KD')).toBe(true);
  });

  it('is not forced when the floor cannot be cleared', () => {
    // The 4 left over means capturing the house would not be a seep.
    const s = scenario({
      hands: [['KS', '2C'], ['QD'], ['4C'], ['AC']],
      loose: ['5H', '8D', '4S'],
      houses: [{ cards: ['9C', '4D'], value: 13, owners: [0] }],
    });
    expectAccepted(s, 0, { type: 'THROW', cardId: '2C' });
  });

  it('is not forced for configs created before the rule existed', () => {
    const s = scenario({
      hands: [['KS', '2C'], ['QD'], ['4C'], ['AC']],
      loose: ['5H', '8D'],
      houses: [{ cards: ['9C', '4D'], value: 13, owners: [0] }],
      rules: { ownerMustSeep: undefined },
    });
    expectAccepted(s, 0, { type: 'THROW', cardId: '2C' });
  });
});

describe('§7 a card that can join your own house cannot be thrown loose', () => {
  // Seat 0 owns a house of 12 and holds a Q for it. Floor: J, 4 and 9 loose.
  const s = scenario({
    hands: [['AH', '8S', 'QH', '2C', '10H'], ['AD', '3S'], ['5H'], ['6H']],
    loose: ['JC', '4S', '9D'],
    houses: [{ cards: ['8D', '4C'], value: 12, owners: [0] }],
  });

  it('rejects throwing the A (A + J = 12) and the 8 (8 + 4 = 12)', () => {
    expectRejected(s, 0, { type: 'THROW', cardId: 'AH' }, 'MUST_JOIN_HOUSE');
    expectRejected(s, 0, { type: 'THROW', cardId: '8S' }, 'MUST_JOIN_HOUSE');
    const throws = legal(s)
      .filter((m) => m.type === 'THROW')
      .map((m) => m.cardId);
    expect(throws).not.toContain('AH');
    expect(throws).not.toContain('8S');
  });

  it('lets them go into the 12 house instead', () => {
    expectAccepted(s, 0, { type: 'CEMENT', cardId: 'AH', houseId: 'h1', looseCardIds: ['JC'] });
    expectAccepted(s, 0, { type: 'CEMENT', cardId: '8S', houseId: 'h1', looseCardIds: ['4S'] });
  });

  it('still allows using the card to build another house', () => {
    // A + 9 = 10, and seat 0 holds a 10.
    expectAccepted(s, 0, { type: 'BUILD', cardId: 'AH', looseCardIds: ['9D'], value: 10 });
  });

  it('cards that cannot join the house may still be thrown', () => {
    expectAccepted(s, 0, { type: 'THROW', cardId: '2C' });
  });

  it('does not restrict players who do not own the house', () => {
    const other = { ...s, turn: 1 };
    expectAccepted(other, 1, { type: 'THROW', cardId: 'AD' });
  });

  it('is off for configs created before the rule existed', () => {
    const legacy = scenario({
      hands: [['AH', 'QH'], ['3S'], ['5H'], ['6H']],
      loose: ['JC', '9D'],
      houses: [{ cards: ['8D', '4C'], value: 12, owners: [0] }],
      rules: { throwMustJoinOwnHouse: undefined },
    });
    expectAccepted(legacy, 0, { type: 'THROW', cardId: 'AH' });
  });
});
