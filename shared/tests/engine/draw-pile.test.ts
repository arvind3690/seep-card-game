/**
 * 2- and 3-player table rules (RULES.md §3.8 draw pile, §6 seep takes the pile, §9.1 minimum 20 / target 100).
 * FOUR keeps the original deal and seep points.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyMove,
  createMatch,
  createMatchConfig,
  getLegalMoves,
  redactEventsFor,
  replay,
  settleDeal,
  startDeal,
  type MatchState,
  type Move,
  type TableMode,
} from '../../src/engine';
import { checkInvariants, play, playersFor, randomPlayout, scenario } from './helpers';

const RUNS = Number(process.env.SEEP_PROPERTY_RUNS ?? 150);

function afterOpening(mode: TableMode, seed: string): MatchState {
  let s = startDeal(createMatch(createMatchConfig(mode), playersFor(mode), seed));
  const bidder = s.players[s.bidder] as string;
  s = applyMove(s, bidder, getLegalMoves(s, bidder)[0] as Move).state;
  return applyMove(s, bidder, getLegalMoves(s, bidder)[0] as Move).state;
}

describe('§3.8 draw pile (TWO and THREE)', () => {
  it.each([
    ['TWO', 2],
    ['THREE', 3],
  ] as const)('%s: after the opening everyone holds 4 and the rest is the draw pile', (mode, n) => {
    const s = afterOpening(mode, `draw-${mode}`);
    expect(s.hands.map((h) => h.length)).toEqual(Array.from({ length: n }, () => 4));
    // 4 floor cards, 4 per hand, and the bidder’s opening card is already on the floor or in a pile.
    expect(s.stock).toHaveLength(52 - 4 - 4 * n - 1);
    expect(s.reserves).toEqual([]);
  });

  it('each play is followed by a draw, so the mover is back at 4', () => {
    const s = afterOpening('THREE', 'refill');
    const pid = s.players[s.turn] as string;
    const { state, events } = applyMove(s, pid, getLegalMoves(s, pid)[0] as Move);
    expect(state.hands[s.turn]).toHaveLength(4);
    expect(state.stock).toHaveLength(s.stock.length - 1);
    const drawn = events.find((e) => e.type === 'DEALT');
    expect(drawn).toMatchObject({ seat: s.turn, count: 1, cardIds: [s.stock[0]] });
    // Other players only learn that a card was drawn.
    const other = s.players[(s.turn + 1) % 3] as string;
    expect(redactEventsFor(state, events, other).find((e) => e.type === 'DEALT')).toMatchObject({
      cardIds: [],
      count: 1,
    });
  });

  it('when the draw pile is empty nobody draws', () => {
    const s = scenario({
      mode: 'TWO',
      hands: [
        ['5S', '9C'],
        ['2H', '3C'],
      ],
      loose: ['KD'],
    });
    const { state, events } = play(s, 0, { type: 'THROW', cardId: '9C' });
    expect(state.hands[0]).toEqual(['5S']);
    expect(events.some((e) => e.type === 'DEALT')).toBe(false);
  });

  it('FOUR still deals full hands of 12', () => {
    const s = afterOpening('FOUR', 'four');
    expect(s.hands.map((h) => h.length).sort()).toEqual([11, 12, 12, 12]);
    expect(s.stock).toHaveLength(0);
  });

  describe.each(['TWO', 'THREE'] as const)('%s random play-outs', (mode) => {
    it('never more than 4 cards in hand, no half break, every card accounted for, replay exact', () => {
      fc.assert(
        fc.property(fc.string({ maxLength: 12 }), fc.integer(), (seed, moveSeed) => {
          const { state, steps } = randomPlayout({
            mode,
            seed,
            moveSeed,
            deals: 2,
            onMove: (_before, after) => {
              checkInvariants(after.state);
              expect(after.state.phase).not.toBe('HALF_BREAK');
              for (const hand of after.state.hands) expect(hand.length).toBeLessThanOrEqual(4);
              for (const e of after.events) if (e.type === 'SEEP') expect(e.points).toBe(0);
              if (after.state.phase === 'DEAL_SCORED' || after.state.phase === 'MATCH_OVER') {
                const r = after.state.history.at(-1);
                expect(r?.cardPoints.reduce((a, b) => a + b, 0)).toBe(100);
                expect(r?.seepPoints.every((p) => p === 0)).toBe(true);
              }
            },
          });
          const again = replay(state.config, state.players, seed, steps);
          expect(again).toEqual(state);
        }),
        { numRuns: RUNS },
      );
    });
  });
});

describe('§6 a seep takes the previous player’s pile (TWO and THREE)', () => {
  const sweep: Move = {
    type: 'CAPTURE',
    cardId: '5S',
    targets: [{ kind: 'LOOSE_SET', cardIds: ['2D', '3D'] }],
  };

  it('TWO: the sweeper takes the opponent’s whole pile and scores no seep points', () => {
    const s = scenario({
      mode: 'TWO',
      hands: [['5S', 'KC'], ['4H']],
      loose: ['2D', '3D'],
      captured: [['AH'], ['KS', '10D', 'AC']],
    });
    const { state, events } = play(s, 0, sweep);
    expect(events).toContainEqual(expect.objectContaining({ type: 'SEEP', seat: 0, points: 0 }));
    expect(events).toContainEqual({
      type: 'PILE_TAKEN',
      seat: 0,
      fromSide: 1,
      toSide: 0,
      cardIds: ['KS', '10D', 'AC'],
    });
    expect(state.captured[1]).toEqual([]);
    expect([...(state.captured[0] ?? [])].sort()).toEqual(
      ['AH', '5S', '2D', '3D', 'KS', '10D', 'AC'].sort(),
    );
  });

  it('THREE: only the player who played just before the sweeper loses their pile', () => {
    const s = scenario({
      mode: 'THREE',
      turn: 1,
      hands: [['4C'], ['5S', 'KC'], ['4H']],
      loose: ['2D', '3D'],
      captured: [['KS', '10D'], ['AH'], ['QS']],
    });
    const { state, events } = play(s, 1, sweep);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'PILE_TAKEN', fromSide: 0, toSide: 1 }),
    );
    expect(state.captured[0]).toEqual([]);
    expect(state.captured[2]).toEqual(['QS']);
    expect(state.captured[1]).toEqual(expect.arrayContaining(['AH', 'KS', '10D', '5S']));
  });

  it('nothing to take when the previous player has no pile yet', () => {
    const s = scenario({ mode: 'TWO', hands: [['5S', 'KC'], ['4H']], loose: ['2D', '3D'] });
    const { events } = play(s, 0, sweep);
    expect(events.some((e) => e.type === 'PILE_TAKEN')).toBe(false);
  });

  it('FOUR keeps seep points and piles stay put', () => {
    const s = scenario({
      hands: [['5S', 'KC'], ['4H'], ['4D'], ['4S']],
      loose: ['2D', '3D'],
      captured: [[], ['KS']],
    });
    const { state, events } = play(s, 0, sweep);
    expect(events).toContainEqual(expect.objectContaining({ type: 'SEEP', points: 50 }));
    expect(events.some((e) => e.type === 'PILE_TAKEN')).toBe(false);
    expect(state.captured[1]).toEqual(['KS']);
  });
});

describe('§9.1 minimum 20 and target 100 for every table size', () => {
  const dealScore = (totals: number[]) => ({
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
  });

  it.each(['FOUR', 'TWO'] as const)('%s: under 20 in a deal loses the baazi', (mode) => {
    const s = scenario({ mode, hands: mode === 'FOUR' ? [[], [], [], []] : [[], []] });
    expect(settleDeal(s, dealScore([19, 81])).result.baaziReason).toBe('MINIMUM_RULE');
    expect(settleDeal(s, dealScore([20, 80])).result.baaziReason).toBeNull();
  });

  it('THREE: under 20 scores nothing for the deal; first to 100 wins', () => {
    const s = scenario({ mode: 'THREE', hands: [[], [], []], totals: [60, 0, 0] });
    const r = settleDeal(s, dealScore([45, 19, 36]));
    expect(r.totals).toEqual([105, 0, 36]);
    expect(r.winner).toBe(0);
  });
});
