/**
 * Rule scenarios from RULES.md §13 (items 2–11) plus edge cases.
 */
import { describe, expect, it } from 'vitest';
import {
  captureOptions,
  fullDeck,
  allCards,
  type CaptureTarget,
  type CardId,
  type MatchState,
  type Move,
} from '../../src/engine';
import { expectAccepted, expectRejected, legal, play, scenario, sorted } from './helpers';

/** Puts every card not yet placed into the stock, so the opening move can deal the rest. */
function withStock(state: MatchState): MatchState {
  const used = new Set(allCards(state));
  return { ...state, stock: fullDeck().filter((c) => !used.has(c)) };
}

function opening(bid: number, bidderHand: CardId[], loose: CardId[]): MatchState {
  return withStock(
    scenario({
      phase: 'OPENING',
      dealer: 0,
      turn: 1,
      bid,
      plays: 0,
      hands: [[], bidderHand, [], []],
      loose,
    }),
  );
}

describe('§13.2 opening move must use the bid value', () => {
  const state = opening(10, ['10H', '4C', '2D', 'KS'], ['6S', '3H', '7D', 'QC']);

  it('offers only bid-value captures and builds', () => {
    const moves = legal(state);
    expect(moves).toHaveLength(3);
    expect(moves).toContainEqual({
      type: 'CAPTURE',
      cardId: '10H',
      targets: [{ kind: 'LOOSE_SET', cardIds: ['3H', '7D'] }],
    });
    expect(moves).toContainEqual({ type: 'BUILD', cardId: '4C', looseCardIds: ['6S'], value: 10 });
    expect(moves).toContainEqual({
      type: 'BUILD',
      cardId: '4C',
      looseCardIds: ['6S', '3H', '7D'],
      value: 10,
    });
  });

  it('rejects moves that do not use the bid', () => {
    expectRejected(state, 1, { type: 'THROW', cardId: 'KS' }, 'OPENING_MUST_USE_BID');
    expectRejected(
      state,
      1,
      { type: 'CAPTURE', cardId: 'KS', targets: [{ kind: 'LOOSE_SET', cardIds: ['QC'] }] },
      'OPENING_MUST_USE_BID',
    );
    expectRejected(
      state,
      1,
      { type: 'BUILD', cardId: '2D', looseCardIds: ['QC'], value: 14 },
      'OPENING_MUST_USE_BID',
    );
    expectRejected(
      state,
      1,
      { type: 'CEMENT', cardId: '2D', houseId: 'h1' },
      'OPENING_MUST_USE_BID',
    );
    expectRejected(state, 1, { type: 'THROW', cardId: '10H' }, 'MUST_CAPTURE');
  });

  it('allows a THROW of the bid card only when nothing else is possible', () => {
    const onlyThrow = opening(10, ['10H', 'KD', 'QS', 'JC'], ['AS', '3H', '5C', 'JD']);
    expect(legal(onlyThrow)).toEqual([{ type: 'THROW', cardId: '10H' }]);
    expectRejected(
      onlyThrow,
      1,
      { type: 'CAPTURE', cardId: 'JC', targets: [{ kind: 'LOOSE_SET', cardIds: ['JD'] }] },
      'OPENING_MUST_USE_BID',
    );

    const canBuild = opening(10, ['10H', '9C', 'KD', 'QS'], ['AS', '3H', '5C', 'JD']);
    expectRejected(canBuild, 1, { type: 'THROW', cardId: '10H' }, 'OPENING_MUST_USE_BID');
    expect(legal(canBuild)).toEqual([
      { type: 'BUILD', cardId: '9C', looseCardIds: ['AS'], value: 10 },
    ]);
  });

  it('deals the rest of the deck after the opening move (FOUR: 11/12/12/12)', () => {
    const onlyThrow = opening(10, ['10H', 'KD', 'QS', 'JC'], ['AS', '3H', '5C', 'JD']);
    const { state: after, events } = play(onlyThrow, 1, { type: 'THROW', cardId: '10H' });
    expect(after.hands.map((h) => h.length)).toEqual([12, 11, 12, 12]);
    expect(after.stock).toHaveLength(0);
    expect(after.phase).toBe('PLAYING');
    expect(after.turn).toBe(2);
    const dealt = events.filter((e) => e.type === 'DEALT');
    expect(dealt.every((e) => e.type === 'DEALT' && e.count <= 4)).toBe(true);
    expect(dealt[0]).toMatchObject({ seat: 1 });
  });
});

describe('§13.3 capture combinations', () => {
  const state = scenario({
    hands: [['JH', '4S'], ['2C'], ['3C'], ['5D']],
    loose: ['2D', '3S', '5H', '6C'],
  });

  it('a jack on 2,3,5,6 can take {2,3,6} or {5,6}, never both', () => {
    const captures = legal(state).filter((m) => m.type === 'CAPTURE' && m.cardId === 'JH');
    const unions = captures.map((m) =>
      m.type === 'CAPTURE'
        ? sorted(m.targets.flatMap((t) => (t.kind === 'LOOSE_SET' ? t.cardIds : [])))
        : [],
    );
    expect(unions).toHaveLength(2);
    expect(unions).toContainEqual(sorted(['2D', '3S', '6C']));
    expect(unions).toContainEqual(sorted(['5H', '6C']));
    expect(captureOptions(state, 11)).toHaveLength(2);
    expectRejected(
      state,
      0,
      {
        type: 'CAPTURE',
        cardId: 'JH',
        targets: [
          { kind: 'LOOSE_SET', cardIds: ['5H', '6C'] },
          { kind: 'LOOSE_SET', cardIds: ['2D', '3S', '6C'] },
        ],
      },
      'OVERLAPPING_SETS',
    );
  });

  it('applies a capture: cards to the side pile, lastCapturer set', () => {
    const { state: after, events } = play(state, 0, {
      type: 'CAPTURE',
      cardId: 'JH',
      targets: [{ kind: 'LOOSE_SET', cardIds: ['5H', '6C'] }],
    });
    expect(after.loose).toEqual(['2D', '3S']);
    expect(sorted(after.captured[0] ?? [])).toEqual(sorted(['JH', '5H', '6C']));
    expect(after.lastCapturer).toBe(0);
    expect(after.turn).toBe(1);
    expect(events[0]).toMatchObject({ type: 'CAPTURED', seat: 0, side: 0, cardId: 'JH' });
  });

  it('enforces maximal capture over loose sets', () => {
    const s = scenario({
      hands: [['5S', 'KD'], ['2H'], ['3H'], ['4H']],
      loose: ['5H', '2C', '3D', '9S'],
    });
    expectRejected(
      s,
      0,
      { type: 'CAPTURE', cardId: '5S', targets: [{ kind: 'LOOSE_SET', cardIds: ['5H'] }] },
      'CAPTURE_NOT_MAXIMAL',
    );
    expectAccepted(s, 0, {
      type: 'CAPTURE',
      cardId: '5S',
      targets: [
        { kind: 'LOOSE_SET', cardIds: ['5H'] },
        { kind: 'LOOSE_SET', cardIds: ['2C', '3D'] },
      ],
    });
    expectRejected(
      s,
      0,
      { type: 'CAPTURE', cardId: '5S', targets: [{ kind: 'LOOSE_SET', cardIds: ['2C'] }] },
      'SUM_MISMATCH',
    );
  });

  it('a house of the card value must be taken, by a single card of exactly its value', () => {
    const s = scenario({
      hands: [['JH', 'QH', 'AS'], ['JS', '2H'], ['3H'], ['4H']],
      loose: ['4C', '7S'],
      houses: [{ cards: ['5C', '6D'], value: 11, owners: [1] }],
    });
    const house: CaptureTarget = { kind: 'HOUSE', houseId: 'h1' };
    const set: CaptureTarget = { kind: 'LOOSE_SET', cardIds: ['4C', '7S'] };
    expectRejected(s, 0, { type: 'CAPTURE', cardId: 'JH', targets: [set] }, 'CAPTURE_NOT_MAXIMAL');
    expectRejected(
      s,
      0,
      { type: 'CAPTURE', cardId: 'JH', targets: [house] },
      'CAPTURE_NOT_MAXIMAL',
    );
    expectRejected(s, 0, { type: 'CAPTURE', cardId: 'QH', targets: [house] }, 'SUM_MISMATCH');
    expectRejected(
      s,
      0,
      { type: 'CAPTURE', cardId: 'JH', targets: [house, house, set] },
      'OVERLAPPING_SETS',
    );
    expect(legal(s).filter((m) => m.type === 'CAPTURE' && m.cardId === 'JH')).toEqual([
      { type: 'CAPTURE', cardId: 'JH', targets: [house, set] },
    ]);
    const { state: after } = play(s, 0, { type: 'CAPTURE', cardId: 'JH', targets: [house, set] });
    expect(after.houses).toEqual([]);
    expect(sorted(after.captured[0] ?? [])).toEqual(sorted(['JH', '5C', '6D', '4C', '7S']));
    // A house can never be part of a summed set: AS can't take anything here.
    const aceMoves = legal(s).filter((m) => m.type !== 'BID' && m.cardId === 'AS');
    expect(aceMoves.some((m) => m.type === 'CAPTURE')).toBe(false);
    expect(aceMoves).toContainEqual({ type: 'THROW', cardId: 'AS' });
  });

  it('rejects malformed captures', () => {
    const s = scenario({ hands: [['5S', 'KD'], ['2H'], ['3H'], ['4H']], loose: ['5H'] });
    const cap = (targets: unknown): Move => ({ type: 'CAPTURE', cardId: '5S', targets }) as Move;
    expectRejected(s, 0, cap([]), 'EMPTY_CAPTURE');
    expectRejected(s, 0, cap('x'), 'INVALID_MOVE');
    expectRejected(s, 0, cap([{ kind: 'LOOSE_SET', cardIds: [] }]), 'INVALID_MOVE');
    expectRejected(s, 0, cap([{ kind: 'WHAT' }]), 'INVALID_MOVE');
    expectRejected(s, 0, cap([{ kind: 'LOOSE_SET', cardIds: ['5C'] }]), 'CARD_NOT_ON_FLOOR');
    expectRejected(s, 0, cap([{ kind: 'HOUSE', houseId: 'h9' }]), 'HOUSE_NOT_FOUND');
  });
});

describe('§13.4 THROW', () => {
  const s = scenario({ hands: [['5S', '9D'], ['2H'], ['3H'], ['4H']], loose: ['2C', '3D'] });

  it('is rejected when the card could capture', () => {
    expectRejected(s, 0, { type: 'THROW', cardId: '5S' }, 'MUST_CAPTURE');
    expect(legal(s)).not.toContainEqual({ type: 'THROW', cardId: '5S' });
  });

  it('leaves the card loose otherwise', () => {
    const { state: after, events } = play(s, 0, { type: 'THROW', cardId: '9D' });
    expect(after.loose).toEqual(['2C', '3D', '9D']);
    expect(after.hands[0]).toEqual(['5S']);
    expect(events[0]).toEqual({ type: 'CARD_THROWN', seat: 0, cardId: '9D' });
  });
});

describe('§13.5 BUILD', () => {
  const base = {
    hands: [['5S', '9D', '2C'], ['2H'], ['3H'], ['4H']] as CardId[][],
    loose: ['4H', 'KC'] as CardId[],
  };

  it('builds 5+4 → 9 when the builder holds another 9', () => {
    const s = scenario(base);
    const { state: after, events } = play(s, 0, {
      type: 'BUILD',
      cardId: '5S',
      looseCardIds: ['4H'],
      value: 9,
    });
    expect(after.houses).toEqual([
      { id: 'h1', cardIds: ['5S', '4H'], value: 9, owners: ['p0'], cemented: false },
    ]);
    expect(after.loose).toEqual(['KC']);
    expect(events[0]).toMatchObject({
      type: 'HOUSE_BUILT',
      houseId: 'h1',
      value: 9,
      cemented: false,
    });
  });

  it('is rejected without another card of the house value', () => {
    const s = scenario({ ...base, hands: [['5S', '2C', '3C'], ['2H'], ['3H'], ['4H']] });
    expectRejected(
      s,
      0,
      { type: 'BUILD', cardId: '5S', looseCardIds: ['4H'], value: 9 },
      'MUST_HOLD_HOUSE_CARD',
    );
    expect(legal(s).some((m) => m.type === 'BUILD')).toBe(false);
  });

  it('rejects malformed builds', () => {
    const s = scenario(base);
    const build = (cardId: CardId, looseCardIds: unknown, v: number): Move =>
      ({ type: 'BUILD', cardId, looseCardIds, value: v }) as Move;
    expectRejected(s, 0, build('5S', ['4H'], 8), 'HOUSE_VALUE_OUT_OF_RANGE');
    expectRejected(s, 0, build('5S', ['4H'], 14), 'HOUSE_VALUE_OUT_OF_RANGE');
    expectRejected(s, 0, build('5S', ['KC'], 9), 'SUM_MISMATCH');
    expectRejected(s, 0, build('5S', [], 9), 'BUILD_NEEDS_LOOSE_CARDS');
    expectRejected(s, 0, build('5S', ['4H', '4H'], 9), 'OVERLAPPING_SETS');
    expectRejected(s, 0, build('5S', ['4D'], 9), 'CARD_NOT_ON_FLOOR');
    expectRejected(s, 0, build('5S', 'nope', 9), 'INVALID_MOVE');
    expectRejected(s, 0, build('5S', [7], 9), 'INVALID_MOVE');
    const high = scenario({ ...base, hands: [['KH', '9D'], ['2H'], ['3H'], ['4H']] });
    expectRejected(high, 0, build('KH', ['4H'], 9), 'SUM_MISMATCH');
  });

  it('playing a V card onto loose cards summing to V gives a cemented house', () => {
    const s = scenario({
      hands: [['9D', '9S', '2C'], ['2H'], ['3H'], ['4H']],
      loose: ['4H', '5C'],
    });
    const { state: after } = play(s, 0, {
      type: 'BUILD',
      cardId: '9D',
      looseCardIds: ['4H', '5C'],
      value: 9,
    });
    expect(after.houses[0]).toMatchObject({ value: 9, cemented: true, owners: ['p0'] });
  });
});

describe('§13.7 / §5 merging houses of the same value', () => {
  it('building a second house of an existing value merges into one cemented house', () => {
    const s = scenario({
      hands: [['6S', '3H', '9D'], ['9S', '2H'], ['3S'], ['4S']],
      loose: ['3C'],
      houses: [{ cards: ['4C', '5D'], value: 9, owners: [1] }],
    });
    const { state: after, events } = play(s, 0, {
      type: 'BUILD',
      cardId: '6S',
      looseCardIds: ['3C'],
      value: 9,
    });
    expect(after.houses).toHaveLength(1);
    expect(after.houses[0]).toMatchObject({
      id: 'h1',
      value: 9,
      cemented: true,
      owners: ['p1', 'p0'],
    });
    expect(sorted(after.houses[0]?.cardIds ?? [])).toEqual(sorted(['4C', '5D', '6S', '3C']));
    expect(events.map((e) => e.type)).toEqual(['HOUSE_BUILT', 'HOUSES_MERGED', 'TURN']);
    // The canonical legal-move list offers the equivalent CEMENT instead of a BUILD onto an existing value.
    const moves = legal(s);
    expect(moves.some((m) => m.type === 'BUILD' && m.value === 9)).toBe(false);
    expect(moves).toContainEqual({
      type: 'CEMENT',
      cardId: '6S',
      houseId: 'h1',
      looseCardIds: ['3C'],
    });
  });

  it('breaking into an existing value merges and cements', () => {
    const s = scenario({
      hands: [['AH', '10D', '2S'], ['9S'], ['3S'], ['10C']],
      houses: [
        { cards: ['4C', '5D'], value: 9, owners: [1] },
        { cards: ['7C', '3S'], value: 10, owners: [3], cemented: true },
      ],
    });
    const { state: after, events } = play(s, 0, {
      type: 'BREAK',
      cardId: 'AH',
      houseId: 'h1',
      newValue: 10,
    });
    expect(after.houses).toHaveLength(1);
    expect(after.houses[0]).toMatchObject({
      id: 'h2',
      value: 10,
      cemented: true,
      owners: ['p3', 'p0'],
    });
    expect(after.houses[0]?.cardIds).toHaveLength(5);
    expect(events.find((e) => e.type === 'HOUSES_MERGED')).toMatchObject({
      houseId: 'h2',
      mergedHouseId: 'h1',
    });
  });
});

describe('§13.8 / §5 absorbing loose cards', () => {
  it('a loose card of value V is pulled into a new V-house, which becomes cemented', () => {
    const s = scenario({
      hands: [['5S', '9D', '2C'], ['2H'], ['3H'], ['4H']],
      loose: ['4H', '9C', 'KC'],
    });
    expectRejected(
      s,
      0,
      { type: 'BUILD', cardId: '5S', looseCardIds: ['4H'], value: 9 },
      'MUST_ABSORB_LOOSE',
    );
    const { state: after } = play(s, 0, {
      type: 'BUILD',
      cardId: '5S',
      looseCardIds: ['4H', '9C'],
      value: 9,
    });
    expect(after.houses[0]).toMatchObject({ value: 9, cemented: true });
    expect(after.loose).toEqual(['KC']);
    expect(
      legal(s).filter((m) => m.type === 'BUILD' && m.value === 9 && m.cardId === '5S'),
    ).toEqual([{ type: 'BUILD', cardId: '5S', looseCardIds: ['4H', '9C'], value: 9 }]);
  });

  it('loose sets summing to V are optional with PLAYER_CHOICE and forced with MAXIMAL', () => {
    const opts = {
      hands: [['5S', '9D', '2C'], ['2H'], ['3H'], ['4H']] as CardId[][],
      loose: ['4H', '6C', '3D'] as CardId[],
    };
    const choice = scenario(opts);
    const builds = (st: MatchState): Move[] =>
      legal(st).filter((m) => m.type === 'BUILD' && m.cardId === '5S' && m.value === 9);
    expect(builds(choice)).toHaveLength(2);
    expectAccepted(choice, 0, { type: 'BUILD', cardId: '5S', looseCardIds: ['4H'], value: 9 });
    const { state: after } = play(choice, 0, {
      type: 'BUILD',
      cardId: '5S',
      looseCardIds: ['4H', '6C', '3D'],
      value: 9,
    });
    expect(after.houses[0]?.cemented).toBe(true);

    const maximal = scenario({ ...opts, rules: { absorbLooseSums: 'MAXIMAL' } });
    expect(builds(maximal)).toEqual([
      { type: 'BUILD', cardId: '5S', looseCardIds: ['4H', '6C', '3D'], value: 9 },
    ]);
    expectRejected(
      maximal,
      0,
      { type: 'BUILD', cardId: '5S', looseCardIds: ['4H'], value: 9 },
      'ABSORB_NOT_MAXIMAL',
    );
  });
});

describe('§13.6 BREAK', () => {
  const opp = { cards: ['4C', '5D'] as CardId[], value: 9, owners: [1] };

  it("raises an opponent's 9-house with an ace to 10; the breaker becomes sole owner", () => {
    const s = scenario({
      hands: [['AH', '10S', '3C'], ['9S', '2D'], ['3H'], ['4H']],
      houses: [opp],
    });
    const { state: after, events } = play(s, 0, {
      type: 'BREAK',
      cardId: 'AH',
      houseId: 'h1',
      newValue: 10,
    });
    expect(after.houses).toEqual([
      { id: 'h1', cardIds: ['4C', '5D', 'AH'], value: 10, owners: ['p0'], cemented: false },
    ]);
    expect(events[0]).toMatchObject({
      type: 'HOUSE_BROKEN',
      fromValue: 9,
      toValue: 10,
      previousOwners: ['p1'],
    });
    expect(legal(s)).toContainEqual({
      type: 'BREAK',
      cardId: 'AH',
      houseId: 'h1',
      newValue: 10,
      looseCardIds: [],
    });
  });

  it('requires the breaker to hold a card of the new value', () => {
    const s = scenario({ hands: [['AH', '3C', '4D'], ['9S'], ['3H'], ['4H']], houses: [opp] });
    expectRejected(
      s,
      0,
      { type: 'BREAK', cardId: 'AH', houseId: 'h1', newValue: 10 },
      'MUST_HOLD_HOUSE_CARD',
    );
  });

  it('rejects breaking your own house and cemented houses', () => {
    const own = scenario({
      hands: [['AH', '9S', '10S'], ['2S'], ['3H'], ['4H']],
      houses: [{ ...opp, owners: [0] }],
    });
    expectRejected(
      own,
      0,
      { type: 'BREAK', cardId: 'AH', houseId: 'h1', newValue: 10 },
      'CANNOT_BREAK_OWN_HOUSE',
    );
    const pakka = scenario({
      hands: [['AH', '10S'], ['9S'], ['3H'], ['4H']],
      houses: [{ ...opp, cemented: true }],
    });
    expectRejected(
      pakka,
      0,
      { type: 'BREAK', cardId: 'AH', houseId: 'h1', newValue: 10 },
      'CANNOT_BREAK_CEMENTED',
    );
    expect(legal(pakka).some((m) => m.type === 'BREAK')).toBe(false);
  });

  it("partner's house: breakable by default, blocked by allowBreakPartnerHouse=false", () => {
    const opts = {
      hands: [['AH', '10S'], ['2S'], ['9S'], ['4H']] as CardId[][],
      houses: [{ ...opp, owners: [2] }],
    };
    const move: Move = { type: 'BREAK', cardId: 'AH', houseId: 'h1', newValue: 10 };
    expectAccepted(scenario(opts), 0, move);
    const strict = scenario({ ...opts, rules: { allowBreakPartnerHouse: false } });
    expectRejected(strict, 0, move, 'CANNOT_BREAK_PARTNER_HOUSE');
    expect(legal(strict).some((m) => m.type === 'BREAK')).toBe(false);
  });

  it('only a hand card can start a break; values must be valid', () => {
    const s = scenario({
      hands: [['AH', 'QS', '10S'], ['9S'], ['3H'], ['4H']],
      houses: [opp],
      loose: ['2H'],
    });
    expectRejected(
      s,
      0,
      { type: 'BREAK', cardId: '2H', houseId: 'h1', newValue: 11 },
      'BREAK_NEEDS_HAND_CARD',
    );
    expectRejected(
      s,
      0,
      { type: 'BREAK', cardId: 'AH', houseId: 'h1', newValue: 14 },
      'HOUSE_VALUE_OUT_OF_RANGE',
    );
    expectRejected(
      s,
      0,
      { type: 'BREAK', cardId: 'QS', houseId: 'h1', newValue: 10 },
      'SUM_MISMATCH',
    );
    expectRejected(
      s,
      0,
      { type: 'BREAK', cardId: 'AH', houseId: 'h1', newValue: 13, looseCardIds: ['2H'] },
      'SUM_MISMATCH',
    );
    expectRejected(
      s,
      0,
      { type: 'BREAK', cardId: 'AH', houseId: 'h7', newValue: 10 },
      'HOUSE_NOT_FOUND',
    );
    expectRejected(
      s,
      0,
      { type: 'BREAK', cardId: 'AH', houseId: 'h1', newValue: 12, looseCardIds: ['2D'] },
      'CARD_NOT_ON_FLOOR',
    );
    const { state: after } = play(s, 0, {
      type: 'BREAK',
      cardId: 'AH',
      houseId: 'h1',
      newValue: 12,
      looseCardIds: ['2H'],
    });
    expect(after.houses[0]).toMatchObject({ value: 12, owners: ['p0'], cemented: false });
  });

  it('absorbs loose cards of the new value and cements', () => {
    const s = scenario({
      hands: [['AH', 'QS'], ['9S'], ['3H'], ['4H']],
      houses: [opp],
      loose: ['2H', 'QD'],
    });
    expectRejected(
      s,
      0,
      { type: 'BREAK', cardId: 'AH', houseId: 'h1', newValue: 12, looseCardIds: ['2H'] },
      'MUST_ABSORB_LOOSE',
    );
    const { state: after } = play(s, 0, {
      type: 'BREAK',
      cardId: 'AH',
      houseId: 'h1',
      newValue: 12,
      looseCardIds: ['2H', 'QD'],
    });
    expect(after.houses[0]).toMatchObject({ value: 12, cemented: true });
  });
});

describe('§13.9 / §13.10 CEMENT', () => {
  const oppHouse = { cards: ['4C', '5D'] as CardId[], value: 9, owners: [1] };

  it("cementing an opponent's house makes you a co-owner with the obligation", () => {
    const lastNine = scenario({
      hands: [['9H', '2C'], ['9S'], ['3H'], ['4H']],
      houses: [oppHouse],
    });
    expectRejected(
      lastNine,
      0,
      { type: 'CEMENT', cardId: '9H', houseId: 'h1' },
      'MUST_HOLD_HOUSE_CARD',
    );

    const s = scenario({ hands: [['9H', '9C', '2C'], ['9S'], ['3H'], ['4H']], houses: [oppHouse] });
    const { state: after, events } = play(s, 0, { type: 'CEMENT', cardId: '9H', houseId: 'h1' });
    expect(after.houses[0]).toMatchObject({ cemented: true, owners: ['p1', 'p0'] });
    expect(events[0]).toMatchObject({ type: 'HOUSE_CEMENTED', owners: ['p1', 'p0'] });
  });

  it("cementing a partner's house in FOUR carries no obligation", () => {
    const s = scenario({
      hands: [['9H', '3C'], ['2S'], ['9S'], ['4H']],
      houses: [{ ...oppHouse, owners: [2] }],
    });
    const { state: after } = play(s, 0, { type: 'CEMENT', cardId: '9H', houseId: 'h1' });
    expect(after.houses[0]).toMatchObject({ cemented: true, owners: ['p2'] });
    expect(after.hands[0]).toEqual(['3C']);
  });

  it('own house: adding a V card requires another V card', () => {
    const own = { ...oppHouse, owners: [0] };
    // A loose K keeps this from being a forced seep (capturing the house would not clear the floor).
    const ok = scenario({
      hands: [['9H', '9D', '3C'], ['2S'], ['3S'], ['4H']],
      houses: [own],
      loose: ['KH'],
    });
    expectAccepted(ok, 0, { type: 'CEMENT', cardId: '9H', houseId: 'h1' });
    const bad = scenario({
      hands: [['9H', '3C'], ['2S'], ['3S'], ['4H']],
      houses: [own],
      loose: ['KH'],
    });
    expectRejected(bad, 0, { type: 'CEMENT', cardId: '9H', houseId: 'h1' }, 'MUST_HOLD_HOUSE_CARD');
  });

  it('hand card + loose cards summing to V, onto an already cemented house', () => {
    const s = scenario({
      hands: [['5H', '9C'], ['9S'], ['3H'], ['4H']],
      houses: [{ ...oppHouse, cemented: true }],
      loose: ['4S', '2D'],
    });
    expectRejected(s, 0, { type: 'CEMENT', cardId: '5H', houseId: 'h1' }, 'SUM_MISMATCH');
    expectRejected(
      s,
      0,
      { type: 'CEMENT', cardId: '5H', houseId: 'h1', looseCardIds: ['2D'] },
      'SUM_MISMATCH',
    );
    const { state: after } = play(s, 0, {
      type: 'CEMENT',
      cardId: '5H',
      houseId: 'h1',
      looseCardIds: ['4S'],
    });
    expect(after.houses[0]?.cardIds).toEqual(['4C', '5D', '5H', '4S']);
    expect(after.houses[0]?.owners).toEqual(['p1', 'p0']);
  });

  it('rejects bad cement targets and absorbs loose V cards', () => {
    const s = scenario({
      hands: [['KH', '9H', '9C'], ['9S'], ['3H'], ['4H']],
      houses: [oppHouse],
      loose: ['9D'],
    });
    expectRejected(s, 0, { type: 'CEMENT', cardId: 'KH', houseId: 'h1' }, 'SUM_MISMATCH');
    expectRejected(s, 0, { type: 'CEMENT', cardId: '9H', houseId: 'hx' }, 'HOUSE_NOT_FOUND');
    expectRejected(s, 0, { type: 'CEMENT', cardId: '9H', houseId: 'h1' }, 'MUST_ABSORB_LOOSE');
    expectRejected(
      s,
      0,
      { type: 'CEMENT', cardId: '9H', houseId: 'h1', looseCardIds: ['9D', '9D'] },
      'OVERLAPPING_SETS',
    );
    expectAccepted(s, 0, { type: 'CEMENT', cardId: '9H', houseId: 'h1', looseCardIds: ['9D'] });
  });

  it('THREE: no partner exception — cementing anyone else’s house makes you co-owner', () => {
    const s = scenario({
      mode: 'THREE',
      hands: [['9H', '9C', '2C'], ['3S'], ['9S', '4S']],
      houses: [{ ...oppHouse, owners: [2] }],
    });
    const { state: after } = play(s, 0, { type: 'CEMENT', cardId: '9H', houseId: 'h1' });
    expect(after.houses[0]?.owners).toEqual(['p2', 'p0']);
  });

  it('THREE: anyone’s ordinary house can be broken', () => {
    const s = scenario({
      mode: 'THREE',
      rules: { allowBreakPartnerHouse: false },
      hands: [['AH', '10C'], ['3S'], ['9S', '4S']],
      houses: [{ ...oppHouse, owners: [2] }],
    });
    expectAccepted(s, 0, { type: 'BREAK', cardId: 'AH', houseId: 'h1', newValue: 10 });
  });
});

describe('§13.11 ownership invariant', () => {
  const s = scenario({
    hands: [['9H', '10C', '2C'], ['2S'], ['3S'], ['4H']],
    houses: [{ cards: ['4C', '5D'], value: 9, owners: [0] }],
    loose: ['AH', '6H'],
  });

  it('cannot throw the last matching card while owning that house', () => {
    expectRejected(s, 0, { type: 'THROW', cardId: '9H' }, 'MUST_HOLD_HOUSE_CARD');
  });

  it('cannot use that card to build another house', () => {
    expectRejected(
      s,
      0,
      { type: 'BUILD', cardId: '9H', looseCardIds: ['AH'], value: 10 },
      'MUST_HOLD_HOUSE_CARD',
    );
  });

  it('can capture its own house with it', () => {
    const moves = legal(s).filter((m) => m.type !== 'BID' && m.cardId === '9H');
    expect(moves).toEqual([
      { type: 'CAPTURE', cardId: '9H', targets: [{ kind: 'HOUSE', houseId: 'h1' }] },
    ]);
  });
});
