/**
 * Deal lifecycle, bidding, seeps, end of deal, scoring and match flow (RULES.md §3, §6, §8, §9, §10, §11;
 * §13 items 1, 12, 13, 15, 16, 17).
 */
import { describe, expect, it } from 'vitest';
import {
  RuleError,
  advance,
  applyMove,
  createMatch,
  createMatchConfig,
  fullDeck,
  getLegalMoves,
  replay,
  scoreDeal,
  settleDeal,
  startDeal,
  startDealWithEvents,
  startSecondHalf,
  startSecondHalfWithEvents,
  validateMove,
  value,
  type CardId,
  type DealScore,
  type MatchState,
  type Move,
  type TableMode,
} from '../../src/engine';
import {
  CLASSIC,
  expectRejected,
  legal,
  play,
  playersFor,
  randomPlayout,
  scenario,
} from './helpers';

function newDeal(mode: TableMode, seed: string, rules = {}): MatchState {
  return startDeal(createMatch(createMatchConfig(mode, rules), playersFor(mode), seed));
}

function findSeed(predicate: (seed: string) => boolean): string {
  for (let i = 0; i < 2000; i++) {
    if (predicate(`seed-${i}`)) return `seed-${i}`;
  }
  throw new Error('no seed found');
}

describe('match setup (§3.1–3.3)', () => {
  it('validates players and variant', () => {
    const cfg = createMatchConfig('FOUR');
    expect(() => createMatch(cfg, ['a', 'b', 'c'], 's')).toThrowError(
      expect.objectContaining({ code: 'INVALID_SETUP' }),
    );
    expect(() => createMatch(cfg, ['a', 'a', 'b', 'c'], 's')).toThrow(RuleError);
    expect(() => createMatch(cfg, ['a', '', 'b', 'c'], 's')).toThrow(RuleError);
    // THIRTY is for 2 or 4 players (R-017).
    expect(() =>
      createMatch(createMatchConfig('THREE', { variant: 'THIRTY' }), ['a', 'b', 'c'], 's'),
    ).toThrowError(expect.objectContaining({ code: 'VARIANT_NOT_SUPPORTED' }));
    expect(
      createMatch(createMatchConfig('FOUR', { variant: 'THIRTY' }), ['a', 'b', 'c', 'd'], 's')
        .phase,
    ).toBe('NOT_STARTED');
  });

  it('picks the first dealer with the seeded RNG and is deterministic', () => {
    const dealers = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const m = createMatch(createMatchConfig('FOUR'), playersFor('FOUR'), `d${i}`);
      expect(m.phase).toBe('NOT_STARTED');
      dealers.add(m.dealer);
    }
    expect(dealers.size).toBe(4);
    expect(newDeal('FOUR', 'same')).toEqual(newDeal('FOUR', 'same'));
  });

  it.each(['FOUR', 'THREE', 'TWO'] as const)(
    '%s: bidder = next(dealer) gets 4 cards incl. a 9+, 4 face-down floor cards',
    (mode) => {
      const { state, events } = startDealWithEvents(
        createMatch(createMatchConfig(mode), playersFor(mode), 'setup'),
      );
      const n = playersFor(mode).length;
      expect(state.phase).toBe('BIDDING');
      expect(state.bidder).toBe((state.dealer + 1) % n);
      expect(state.turn).toBe(state.bidder);
      expect(state.hands[state.bidder]).toHaveLength(4);
      expect(state.hands[state.bidder]?.some((c) => value(c) >= 9)).toBe(true);
      expect(state.loose).toHaveLength(4);
      expect(state.floorFaceDown).toBe(true);
      expect(state.stock).toHaveLength(44);
      expect(events[0]).toMatchObject({ type: 'DEAL_STARTED', dealIndex: 0 });
      expect(() => startDeal(state)).toThrowError(expect.objectContaining({ code: 'WRONG_PHASE' }));
    },
  );
});

describe('§13.1 void deal → redeal', () => {
  it('redeals with the same dealer when the bidder has no 9+', () => {
    const seed = findSeed((s) =>
      startDealWithEvents(
        createMatch(createMatchConfig('FOUR'), playersFor('FOUR'), s),
      ).events.some((e) => e.type === 'REDEAL'),
    );
    const before = createMatch(createMatchConfig('FOUR'), playersFor('FOUR'), seed);
    const { state, events } = startDealWithEvents(before);
    const redeal = events.find((e) => e.type === 'REDEAL');
    expect(redeal).toBeDefined();
    if (redeal?.type !== 'REDEAL') return;
    expect(redeal.shownHand).toHaveLength(4);
    expect(redeal.shownHand.every((c) => value(c) < 9)).toBe(true);
    expect(redeal.dealerChanged).toBe(false);
    expect(state.dealer).toBe(before.dealer);
    expect(state.redeals).toBeGreaterThan(0);
    expect(state.hands[state.bidder]?.some((c) => value(c) >= 9)).toBe(true);
  });

  it('passes the deal on after maxRedeals voids', () => {
    const cfg = createMatchConfig('FOUR', { maxRedeals: 0 });
    const seed = findSeed((s) =>
      startDealWithEvents(createMatch(cfg, playersFor('FOUR'), s)).events.some(
        (e) => e.type === 'REDEAL',
      ),
    );
    const before = createMatch(cfg, playersFor('FOUR'), seed);
    const { state, events } = startDealWithEvents(before);
    expect(events.find((e) => e.type === 'REDEAL')).toMatchObject({ dealerChanged: true });
    expect(state.dealer).not.toBe(before.dealer);
    expect(state.bidder).toBe((state.dealer + 1) % 4);
  });
});

describe('bidding (§3.4–3.6)', () => {
  const state = newDeal('FOUR', 'bids');
  const bidder = state.players[state.bidder] as string;
  const hand = state.hands[state.bidder] ?? [];
  const highs = [...new Set(hand.map(value).filter((v) => v >= 9))].sort((a, b) => a - b);

  it('offers exactly the held values 9–13', () => {
    expect(getLegalMoves(state, bidder)).toEqual(highs.map((v) => ({ type: 'BID', value: v })));
    const other = state.players[(state.bidder + 1) % 4] as string;
    expect(getLegalMoves(state, other)).toEqual([]);
  });

  it('rejects bad bids and plays during bidding', () => {
    expectRejected(state, state.bidder, { type: 'BID', value: 8 }, 'BID_OUT_OF_RANGE');
    expectRejected(state, state.bidder, { type: 'BID', value: 14 }, 'BID_OUT_OF_RANGE');
    const missing = [9, 10, 11, 12, 13].find((v) => !highs.includes(v));
    if (missing !== undefined) {
      expectRejected(state, state.bidder, { type: 'BID', value: missing }, 'BID_CARD_NOT_HELD');
    }
    expectRejected(
      state,
      state.bidder,
      { type: 'THROW', cardId: hand[0] as CardId },
      'WRONG_PHASE',
    );
    expectRejected(state, (state.bidder + 1) % 4, { type: 'BID', value: 9 }, 'NOT_YOUR_TURN');
    expect(validateMove(state, 'stranger', { type: 'BID', value: 9 })).toMatchObject({
      code: 'UNKNOWN_PLAYER',
    });
  });

  it('a bid reveals the floor and moves to the opening', () => {
    const { state: after, events } = applyMove(state, bidder, {
      type: 'BID',
      value: highs[0] as number,
    });
    expect(after.phase).toBe('OPENING');
    expect(after.bid).toBe(highs[0]);
    expect(after.floorFaceDown).toBe(false);
    expect(events.map((e) => e.type)).toEqual(['BID_MADE', 'FLOOR_REVEALED', 'TURN']);
    expectRejected(after, after.bidder, { type: 'BID', value: 9 }, 'WRONG_PHASE');
    expect(getLegalMoves(after, bidder).length).toBeGreaterThan(0);
  });
});

describe('general validation', () => {
  it('rejects moves outside play phases and malformed moves', () => {
    const fresh = createMatch(createMatchConfig('TWO'), playersFor('TWO'), 'x');
    expect(validateMove(fresh, 'p0', { type: 'BID', value: 9 })).toMatchObject({
      code: 'WRONG_PHASE',
    });
    expect(getLegalMoves(fresh, 'p0')).toEqual([]);
    expect(advance(advance(fresh))).toEqual(advance(fresh));

    const s = scenario({ hands: [['5S'], ['2H'], ['3H'], ['4H']] });
    expect(validateMove(s, 'p0', null as never)).toMatchObject({ code: 'INVALID_MOVE' });
    expect(validateMove(s, 'p0', { type: 'JUMP' } as never)).toMatchObject({
      code: 'INVALID_MOVE',
    });
    expect(validateMove(s, 'p0', { type: 'THROW', cardId: 'XX' } as never)).toMatchObject({
      code: 'CARD_NOT_IN_HAND',
    });
    expectRejected(s, 0, { type: 'THROW', cardId: '9S' }, 'CARD_NOT_IN_HAND');
    expectRejected(s, 0, { type: 'BID', value: 9 }, 'WRONG_PHASE');
  });
});

describe('§3.7 / §11 dealing the rest after the opening', () => {
  function afterOpening(mode: TableMode): MatchState {
    let s = newDeal(mode, `open-${mode}`, CLASSIC);
    const bidder = s.players[s.bidder] as string;
    s = applyMove(s, bidder, getLegalMoves(s, bidder)[0] as never).state;
    return applyMove(s, bidder, getLegalMoves(s, bidder)[0] as never).state;
  }

  it('FOUR: bidder 11, others 12', () => {
    const s = afterOpening('FOUR');
    expect(s.hands.map((h) => h.length).sort()).toEqual([11, 12, 12, 12]);
    expect(s.hands[s.bidder]).toHaveLength(11);
    expect(s.turn).toBe((s.bidder + 1) % 4);
  });

  it('§13.17 THREE: 16 cards each (bidder 15 after the opening)', () => {
    const s = afterOpening('THREE');
    expect(s.hands[s.bidder]).toHaveLength(15);
    expect(s.hands.filter((h) => h.length === 16)).toHaveLength(2);
    expect(s.stock).toHaveLength(0);
  });

  it('TWO: 12 each plus two face-down reserve hands of 12', () => {
    const s = afterOpening('TWO');
    expect(s.hands[s.bidder]).toHaveLength(11);
    expect(s.hands[s.dealer]).toHaveLength(12);
    expect(s.reserves.map((r) => r.length)).toEqual([12, 12]);
    expect(s.stock).toHaveLength(0);
  });
});

describe('§13.12 seep values', () => {
  it('opening seep scores 25', () => {
    const base = scenario({
      phase: 'OPENING',
      dealer: 0,
      turn: 1,
      bid: 10,
      plays: 0,
      hands: [[], ['10H', '2C', '3D', 'KS'], [], []],
      loose: ['3H', '7D', '4C', '6S'],
    });
    const used = new Set([...base.hands.flat(), ...base.loose]);
    const state = { ...base, stock: fullDeck().filter((c) => !used.has(c)) };
    const capture = legal(state).find((m) => m.type === 'CAPTURE');
    expect(capture).toBeDefined();
    const { state: after, events } = play(state, 1, capture as never);
    expect(events.find((e) => e.type === 'SEEP')).toMatchObject({
      points: 25,
      kind: 'FIRST',
      side: 1,
    });
    expect(after.seeps).toHaveLength(1);
    expect(scoreDeal(after).seepPoints).toEqual([0, 25]);
  });

  it('a mid-deal seep scores 50', () => {
    const s = scenario({ hands: [['5S', '2C'], ['3C'], ['4C'], ['6C']], loose: ['2D', '3D'] });
    const { events } = play(s, 0, {
      type: 'CAPTURE',
      cardId: '5S',
      targets: [{ kind: 'LOOSE_SET', cardIds: ['2D', '3D'] }],
    });
    expect(events.find((e) => e.type === 'SEEP')).toMatchObject({ points: 50, kind: 'NORMAL' });
  });

  it('a seep with the last card of the deal scores 0', () => {
    const s = scenario({ hands: [['5S'], [], [], []], loose: ['2D', '3D'] });
    const { state: after, events } = play(s, 0, {
      type: 'CAPTURE',
      cardId: '5S',
      targets: [{ kind: 'LOOSE_SET', cardIds: ['2D', '3D'] }],
    });
    expect(events.find((e) => e.type === 'SEEP')).toMatchObject({ points: 0, kind: 'LAST' });
    expect(after.phase).toBe('DEAL_SCORED');
  });

  it('TWO: a seep on the last play of the first half is a normal 50 (configurable)', () => {
    const reserves: CardId[][] = [
      ['AH', '2H', '3H', '4H', '5H', '6H', '7H', '8H', '9H', '10H', 'JH', 'QH'],
      ['AC', '2C', '3C', '4C', '5C', '6C', '7C', '8C', '9C', '10C', 'JC', 'QC'],
    ];
    const opts = {
      mode: 'TWO' as const,
      hands: [['5S'], []] as CardId[][],
      loose: ['2D', '3D'] as CardId[],
      reserves,
      dealer: 1,
      rules: CLASSIC,
    };
    const move: Move = {
      type: 'CAPTURE',
      cardId: '5S',
      targets: [{ kind: 'LOOSE_SET', cardIds: ['2D', '3D'] }],
    };
    const normal = play(scenario(opts), 0, move);
    expect(normal.events.find((e) => e.type === 'SEEP')).toMatchObject({
      points: 50,
      kind: 'NORMAL',
    });
    expect(normal.state.phase).toBe('HALF_BREAK');
    const last = play(
      scenario({ ...opts, rules: { ...CLASSIC, firstHalfLastSeepIsLastPlay: true } }),
      0,
      move,
    );
    expect(last.events.find((e) => e.type === 'SEEP')).toMatchObject({ points: 0, kind: 'LAST' });
  });

  it('TWO: a seep on the very last play of the second half scores 0', () => {
    const s = scenario({ mode: 'TWO', half: 2, hands: [['5S'], []], loose: ['2D', '3D'] });
    const { events } = play(s, 0, {
      type: 'CAPTURE',
      cardId: '5S',
      targets: [{ kind: 'LOOSE_SET', cardIds: ['2D', '3D'] }],
    });
    expect(events.find((e) => e.type === 'SEEP')).toMatchObject({ points: 0, kind: 'LAST' });
  });
});

describe('§13.13 leftover loose cards', () => {
  it('go to the last capturer', () => {
    const s = scenario({ hands: [['9D'], [], [], []], loose: ['2C', '3C'], lastCapturer: 1 });
    const { state: after, events } = play(s, 0, { type: 'THROW', cardId: '9D' });
    expect(after.captured[1]).toEqual(['2C', '3C', '9D']);
    expect(after.loose).toEqual([]);
    expect(events.find((e) => e.type === 'LEFTOVER_COLLECTED')).toMatchObject({
      side: 1,
      reason: 'LAST_CAPTURER',
    });
  });

  it("go to the dealer's side when nobody captured", () => {
    const s = scenario({ hands: [['9D'], [], [], []], loose: ['2C'], dealer: 2 });
    const { state: after, events } = play(s, 0, { type: 'THROW', cardId: '9D' });
    expect(after.captured[0]).toEqual(['2C', '9D']);
    expect(events.find((e) => e.type === 'LEFTOVER_COLLECTED')).toMatchObject({ reason: 'DEALER' });
  });
});

function dealScore(totals: number[]): DealScore {
  return {
    dealIndex: 0,
    dealer: 0,
    bidder: 1,
    bid: 9,
    cardPoints: totals,
    seepPoints: totals.map(() => 0),
    seepCounts: totals.map(() => 0),
    totals,
    capturedCounts: totals.map(() => 0),
    scoringCards: totals.map(() => []),
    moreCards: totals.map(() => 0),
    satthi: null,
  };
}

describe('§13.15 scoring, baazi and dealer rotation', () => {
  const four = (o: { lead?: number; dealer?: number; rules?: object } = {}): MatchState =>
    scenario({ hands: [[], [], [], []], dealer: o.dealer ?? 0, lead: o.lead ?? 0, rules: o.rules });

  it('scoreDeal counts card points and seeps per side', () => {
    const s = scenario({ hands: [[], [], [], []], captured: [['KS', 'AH', '10D', '2H'], ['QS']] });
    s.seeps = [{ seat: 0, side: 0, cardId: 'KS', points: 50, kind: 'NORMAL', play: 3, half: 1 }];
    const score = scoreDeal(s);
    expect(score.cardPoints).toEqual([20, 12]);
    expect(score.seepPoints).toEqual([50, 0]);
    expect(score.seepCounts).toEqual([1, 0]);
    expect(score.totals).toEqual([70, 12]);
    expect(score.capturedCounts).toEqual([4, 1]);
    expect(score.scoringCards).toEqual([['KS', 'AH', '10D'], ['QS']]);
  });

  it('adds the difference to the lead; dealer behind or level deals again, ahead passes on', () => {
    const ahead = settleDeal(four(), dealScore([60, 40]));
    expect(ahead.lead).toBe(20);
    expect(ahead.result.nextDealer).toBe(1);
    const behind = settleDeal(four(), dealScore([40, 60]));
    expect(behind.lead).toBe(-20);
    expect(behind.result.nextDealer).toBe(0);
    const level = settleDeal(four(), dealScore([50, 50]));
    expect(level.lead).toBe(0);
    expect(level.result.nextDealer).toBe(0);
    expect(ahead.winner).toBeNull();
  });

  it('a lead of 100 wins the baazi; the deal passes to the partner of who would have dealt', () => {
    const s = settleDeal(four({ lead: 90 }), dealScore([60, 40]));
    expect(s.result.baaziWinner).toBe(0);
    expect(s.result.baaziReason).toBe('TARGET');
    expect(s.lead).toBe(0);
    expect(s.baazisWon).toEqual([1, 0]);
    expect(s.result.nextDealer).toBe(3);
    expect(s.winner).toBe(0);
    const negative = settleDeal(four({ lead: -95 }), dealScore([40, 60]));
    expect(negative.result.baaziWinner).toBe(1);
    expect(negative.result.nextDealer).toBe(2);
    const longer = settleDeal(four({ lead: 90, rules: { baazisToWin: 2 } }), dealScore([60, 40]));
    expect(longer.result.baaziWinner).toBe(0);
    expect(longer.winner).toBeNull();
  });

  it('9-point rule: a team under 9 loses the baazi immediately', () => {
    const s = settleDeal(four({ lead: 50 }), dealScore([8, 92]));
    expect(s.result.belowMinimum).toEqual([0]);
    expect(s.result.baaziWinner).toBe(1);
    expect(s.result.baaziReason).toBe('MINIMUM_RULE');
    expect(s.lead).toBe(0);
    expect(s.result.nextDealer).toBe(2);
    const off = settleDeal(four({ rules: { minimumRule: false } }), dealScore([8, 92]));
    expect(off.result.baaziWinner).toBeNull();
    expect(off.lead).toBe(-84);
  });

  it('TWO: after a baazi the deal passes to next(dealer)', () => {
    const s = scenario({ mode: 'TWO', hands: [[], []], dealer: 1, lead: 95 });
    const result = settleDeal(s, dealScore([60, 40]));
    expect(result.result.baaziWinner).toBe(0);
    expect(result.result.nextDealer).toBe(0);
  });

  it('THREE: cumulative totals, target score, ties continue, simple rotation', () => {
    const classicThree = { minimumRule: false, minimumPoints: 9, targetScore: 200 };
    const base = scenario({
      mode: 'THREE',
      hands: [[], [], []],
      dealer: 2,
      totals: [190, 0, 0],
      rules: classicThree,
    });
    const win = settleDeal(base, dealScore([20, 50, 30]));
    expect(win.totals).toEqual([210, 50, 30]);
    expect(win.winner).toBe(0);
    expect(win.result.nextDealer).toBe(0);
    const tie = settleDeal({ ...base, totals: [190, 190, 0] }, dealScore([20, 20, 60]));
    expect(tie.winner).toBeNull();
    const below = settleDeal({ ...base, totals: [0, 0, 0] }, dealScore([5, 60, 35]));
    expect(below.totals).toEqual([5, 60, 35]);
    const minimum = settleDeal(
      {
        ...base,
        totals: [0, 0, 0],
        config: createMatchConfig('THREE', { ...classicThree, minimumRule: true }),
      },
      dealScore([5, 60, 35]),
    );
    expect(minimum.totals).toEqual([0, 60, 35]);
    expect(minimum.result.belowMinimum).toEqual([0]);
  });

  it('a full deal ends in DEAL_SCORED or MATCH_OVER with a history entry', () => {
    const { state } = randomPlayout({ mode: 'FOUR', seed: 'full', moveSeed: 1, deals: 1 });
    expect(['DEAL_SCORED', 'MATCH_OVER']).toContain(state.phase);
    expect(state.history).toHaveLength(1);
    const entry = state.history[0];
    expect((entry?.cardPoints ?? []).reduce((a, b) => a + b, 0)).toBe(100);
    if (state.phase === 'DEAL_SCORED') {
      const next = startDeal(state);
      expect(next.dealIndex).toBe(1);
      expect(next.dealer).toBe(entry?.nextDealer);
    }
  });

  it('MATCH_OVER blocks further moves', () => {
    const { state } = randomPlayout({ mode: 'TWO', seed: 'over', moveSeed: 2 });
    expect(state.phase).toBe('MATCH_OVER');
    expect(state.winner).not.toBeNull();
    expect(getLegalMoves(state, 'p0')).toEqual([]);
    expect(() => startDeal(state)).toThrow(RuleError);
    expect(advance(state)).toBe(state);
  });
});

describe('§13.16 TWO-player halves', () => {
  it('reserve hands are picked up, loose cards carry over, no house survives the half', () => {
    let state = newDeal('TWO', 'halves', CLASSIC);
    let checkedHalf = false;
    for (let i = 0; i < 200 && state.phase !== 'DEAL_SCORED' && state.phase !== 'MATCH_OVER'; i++) {
      if (state.phase === 'HALF_BREAK') {
        expect(state.houses).toEqual([]);
        expect(state.hands.every((h) => h.length === 0)).toBe(true);
        expect(state.reserves.map((r) => r.length)).toEqual([12, 12]);
        const loose = [...state.loose];
        const [bidderReserve, dealerReserve] = state.reserves;
        const { state: next, events } = startSecondHalfWithEvents(state);
        expect(next.loose).toEqual(loose);
        expect(next.hands[next.bidder]).toEqual(bidderReserve);
        expect(next.hands[next.dealer]).toEqual(dealerReserve);
        expect(next.half).toBe(2);
        expect(next.phase).toBe('PLAYING');
        expect(events.filter((e) => e.type === 'RESERVE_PICKED')).toHaveLength(2);
        expect(next.turn).toBe(next.bidder);
        state = next;
        checkedHalf = true;
        continue;
      }
      const pid = state.players[state.turn] as string;
      state = applyMove(state, pid, getLegalMoves(state, pid)[0] as never).state;
    }
    expect(checkedHalf).toBe(true);
    expect(state.history[0]?.cardPoints.reduce((a, b) => a + b, 0)).toBe(100);
    expect(() => startSecondHalf(state)).toThrowError(
      expect.objectContaining({ code: 'WRONG_PHASE' }),
    );
  });

  it('rebidSecondHalf: the first player of the second half bids and opens with it', () => {
    const reserves: CardId[][] = [
      ['KH', '2H', '3H', '4H', '5H', '6H', '7H', '8H', '9H', '10H', 'JH', 'QH'],
      ['AC', '2C', '3C', '4C', '5C', '6C', '7C', '8C', '9C', '10C', 'JC', 'QC'],
    ];
    const s = scenario({
      mode: 'TWO',
      phase: 'HALF_BREAK',
      dealer: 1,
      turn: 0,
      hands: [[], []],
      reserves,
      loose: ['AS', '3S'],
      rules: { rebidSecondHalf: true },
    });
    const half = startSecondHalf(s);
    expect(half.phase).toBe('BIDDING');
    expect(legal(half).map((m) => (m.type === 'BID' ? m.value : 0))).toEqual([9, 10, 11, 12, 13]);
    const { state: opening, events } = play(half, 0, { type: 'BID', value: 13 });
    expect(opening.phase).toBe('OPENING');
    expect(events.some((e) => e.type === 'FLOOR_REVEALED')).toBe(false);
    expectRejected(opening, 0, { type: 'THROW', cardId: '2H' }, 'OPENING_MUST_USE_BID');
    const moves = legal(opening);
    expect(moves.length).toBeGreaterThan(0);
    expect(
      moves.every((m) =>
        m.type === 'BUILD' ? m.value === 13 : m.type !== 'BID' && value(m.cardId) === 13,
      ),
    ).toBe(true);
    const { state: after } = play(opening, 0, moves[0] as never);
    expect(after.phase).toBe('PLAYING');
    expect(after.seeps).toEqual([]);

    const noHigh = scenario({
      mode: 'TWO',
      phase: 'HALF_BREAK',
      dealer: 1,
      turn: 0,
      hands: [[], []],
      reserves: [
        ['AH', '2H', '3H', '4H', '5H', '6H', '7H', '8H', 'AD', '2D', '3D', '4D'],
        reserves[1] as CardId[],
      ],
      rules: { rebidSecondHalf: true },
    });
    expect(startSecondHalf(noHigh).phase).toBe('PLAYING');
  });
});

describe('replay', () => {
  it('replay with no moves starts the first deal', () => {
    const cfg = createMatchConfig('THREE');
    const s = replay(cfg, playersFor('THREE'), 'r', []);
    expect(s.phase).toBe('BIDDING');
    expect(s).toEqual(startDeal(createMatch(cfg, playersFor('THREE'), 'r')));
  });

  it('applyMove never mutates its input', () => {
    const s = scenario({ hands: [['5S', '9D'], ['2H'], ['3H'], ['4H']], loose: ['2C', '3D'] });
    const snapshot = structuredClone(s);
    play(s, 0, {
      type: 'CAPTURE',
      cardId: '5S',
      targets: [{ kind: 'LOOSE_SET', cardIds: ['2C', '3D'] }],
    });
    expect(s).toEqual(snapshot);
  });
});
