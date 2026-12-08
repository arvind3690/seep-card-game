/**
 * THIRTY (Punjab) variant, RULES.md §9.3: 10♦=12, 9♠=9, 2♠=1, aces 1, 4 for more cards (2/2 on a tie), floor
 * redeal on 10♦/9♠, seep = capture value of the sweeping card (also on the first play), no minimum rule, match won
 * at a 30-point lead, satthi = all 30 card points scored as 60.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createMatch,
  createMatchConfig,
  replay,
  scoreDeal,
  settleDeal,
  startDealWithEvents,
  value,
  type CardId,
  type MatchState,
} from '../../src/engine';
import { CLASSIC, checkInvariants, play, playersFor, randomPlayout, scenario } from './helpers';

const THIRTY = { variant: 'THIRTY' as const };
const RUNS = Number(process.env.SEEP_PROPERTY_RUNS ?? 300);

/** A finished TWO deal where side 0 captured `mine` and side 1 captured everything else. */
function capturedDeal(mine: CardId[], rules: object = {}): MatchState {
  const s = scenario({ mode: 'TWO', rules: { ...THIRTY, ...rules }, hands: [[], []] });
  const all = new Set<CardId>(mine);
  const rest: CardId[] = [];
  for (const suit of ['S', 'H', 'D', 'C'] as const) {
    for (const rank of [
      'A',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
      'J',
      'Q',
      'K',
    ] as const) {
      const id: CardId = `${rank}${suit}`;
      if (!all.has(id)) rest.push(id);
    }
  }
  return { ...s, captured: [mine, rest] };
}

describe('THIRTY setup', () => {
  it('is available for 2 and 4 players, not 3', () => {
    expect(createMatch(createMatchConfig('TWO', THIRTY), playersFor('TWO'), 's').phase).toBe(
      'NOT_STARTED',
    );
    expect(() =>
      createMatch(createMatchConfig('THREE', THIRTY), playersFor('THREE'), 's'),
    ).toThrowError(expect.objectContaining({ code: 'VARIANT_NOT_SUPPORTED' }));
  });

  it('redeals when 10♦ or 9♠ is among the floor cards (same dealer), and never keeps such a floor', () => {
    let floorRedeals = 0;
    for (let i = 0; i < 300; i += 1) {
      const m = createMatch(createMatchConfig('FOUR', THIRTY), playersFor('FOUR'), `floor-${i}`);
      const { state, events } = startDealWithEvents(m);
      expect(state.loose.some((c) => c === '10D' || c === '9S')).toBe(false);
      for (const e of events) {
        if (e.type === 'REDEAL' && e.reason === 'FLOOR_POINT_CARD') {
          floorRedeals += 1;
          expect(e.shownFloor.some((c) => c === '10D' || c === '9S')).toBe(true);
          expect(e.dealerChanged).toBe(false);
          expect(e.dealer).toBe(m.dealer);
        }
      }
    }
    // P(10♦ or 9♠ in 4 floor cards) ≈ 15%, so 300 deals must hit it.
    expect(floorRedeals).toBeGreaterThan(10);
  });

  it('keeps the HUNDRED floor rule unchanged (no floor redeals)', () => {
    for (let i = 0; i < 100; i += 1) {
      const m = createMatch(createMatchConfig('FOUR'), playersFor('FOUR'), `h-${i}`);
      const { events } = startDealWithEvents(m);
      expect(events.some((e) => e.type === 'REDEAL' && e.reason === 'FLOOR_POINT_CARD')).toBe(
        false,
      );
    }
  });
});

describe('THIRTY seeps', () => {
  it('score the capture value of the sweeping card', () => {
    const s = scenario({
      mode: 'TWO',
      rules: { ...THIRTY, ...CLASSIC },
      hands: [['9H', '2C'], ['3D']],
      loose: ['4C', '5D'],
    });
    const { events } = play(s, 0, {
      type: 'CAPTURE',
      cardId: '9H',
      targets: [{ kind: 'LOOSE_SET', cardIds: ['4C', '5D'] }],
    });
    expect(events.find((e) => e.type === 'SEEP')).toMatchObject({ points: 9, kind: 'NORMAL' });
  });

  it('score the capture value on the opening move too (not the HUNDRED 25)', () => {
    const s = scenario({
      mode: 'TWO',
      rules: { ...THIRTY, ...CLASSIC },
      phase: 'OPENING',
      bid: 11,
      plays: 0,
      hands: [['JH', '2C', '3C', '4C'], []],
      // A real opening floor has 4 cards: 5 + 6 and 4 + 7 are both 11, so the jack sweeps it.
      loose: ['5C', '6D', '4D', '7S'],
    });
    const withStock: MatchState = {
      ...s,
      stock: fullRest(['JH', '2C', '3C', '4C', '5C', '6D', '4D', '7S']),
    };
    const { events } = play(withStock, 0, {
      type: 'CAPTURE',
      cardId: 'JH',
      targets: [
        { kind: 'LOOSE_SET', cardIds: ['5C', '6D'] },
        { kind: 'LOOSE_SET', cardIds: ['4D', '7S'] },
      ],
    });
    expect(events.find((e) => e.type === 'SEEP')).toMatchObject({ points: 11, kind: 'FIRST' });
  });

  it('score the capture value on the last play as well', () => {
    const s = scenario({
      mode: 'TWO',
      rules: { ...THIRTY, ...CLASSIC },
      half: 2,
      hands: [['KC'], []],
      loose: ['6C', '7D'],
    });
    const { events } = play(s, 0, {
      type: 'CAPTURE',
      cardId: 'KC',
      targets: [{ kind: 'LOOSE_SET', cardIds: ['6C', '7D'] }],
    });
    expect(events.find((e) => e.type === 'SEEP')).toMatchObject({ points: 13, kind: 'LAST' });
  });
});

/** Every card except `used`, for a scenario that must deal the rest after the opening move. */
function fullRest(used: CardId[]): CardId[] {
  const out: CardId[] = [];
  for (const suit of ['S', 'H', 'D', 'C'] as const) {
    for (const rank of [
      'A',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
      'J',
      'Q',
      'K',
    ] as const) {
      const id: CardId = `${rank}${suit}`;
      if (!used.includes(id)) out.push(id);
    }
  }
  return out;
}

describe('THIRTY scoring', () => {
  it('awards 4 points to the side with more cards', () => {
    // Side 0 takes 10♦ (12) + 27 other cards → 28 cards vs 24: 12 + 4.
    const mine: CardId[] = [
      '10D',
      ...fullRest(['10D', '9S', '2S', 'AS', 'AH', 'AD', 'AC']).slice(0, 27),
    ];
    const score = scoreDeal(capturedDeal(mine));
    expect(score.moreCards).toEqual([4, 0]);
    expect(score.cardPoints).toEqual([16, 14]);
    expect(score.cardPoints.reduce((a, b) => a + b, 0)).toBe(30);
    expect(score.satthi).toBeNull();
  });

  it('splits the 4 points 2/2 on a 26–26 tie (or gives none when the split is turned off)', () => {
    const mine = fullRest(['10D', '9S', '2S', 'AS', 'AH', 'AD', 'AC']).slice(0, 26);
    expect(scoreDeal(capturedDeal(mine)).moreCards).toEqual([2, 2]);
    expect(scoreDeal(capturedDeal(mine, { thirtySplitCardsOnTie: false })).moreCards).toEqual([
      0, 0,
    ]);
  });

  it('scores a satthi (all 30 card points) as 60', () => {
    const mine: CardId[] = [
      '10D',
      '9S',
      '2S',
      'AS',
      'AH',
      'AD',
      'AC',
      ...fullRest(['10D', '9S', '2S', 'AS', 'AH', 'AD', 'AC']).slice(0, 20),
    ];
    const score = scoreDeal(capturedDeal(mine));
    expect(score.satthi).toBe(0);
    expect(score.cardPoints).toEqual([60, 0]);
  });

  it('has no minimum rule and is won at a 30-point lead', () => {
    const s = scenario({
      mode: 'TWO',
      rules: { ...THIRTY, minimumRule: true },
      hands: [[], []],
      lead: 20,
    });
    const low = settleDeal(s, { ...scoreDeal(s), totals: [3, 27], cardPoints: [3, 27] });
    expect(low.result.belowMinimum).toEqual([]);
    expect(low.result.baaziWinner).toBeNull();
    expect(low.lead).toBe(-4);
    const win = settleDeal(s, { ...scoreDeal(s), totals: [20, 10], cardPoints: [20, 10] });
    expect(win.result.baaziWinner).toBe(0);
    expect(win.winner).toBe(0);
  });
});

describe.each(['FOUR', 'TWO'] as const)('THIRTY %s random play-outs', (mode) => {
  it('keeps every invariant; card points total 30 per deal (or a 60 satthi); replay is exact', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 12 }), fc.integer(), (seed, moveSeed) => {
        let deals = 0;
        const { state, steps } = randomPlayout({
          mode,
          seed,
          moveSeed,
          deals: 2,
          rules: THIRTY,
          onMove: (_before, after) => {
            checkInvariants(after.state);
            for (const e of after.events) {
              // A seep scores the sweeping card's value, or nothing when it takes a pile instead (TWO).
              if (e.type === 'SEEP') {
                expect(e.points).toBe(after.state.config.rules.seepTakesPile ? 0 : value(e.cardId));
              }
            }
            if (after.state.phase === 'DEAL_SCORED' || after.state.phase === 'MATCH_OVER') {
              const r = after.state.history.at(-1);
              if (!r) throw new Error('no deal result');
              const pts = r.cardPoints.reduce((a, b) => a + b, 0);
              if (r.satthi === null) expect(pts).toBe(30);
              else
                expect(r.cardPoints).toEqual(
                  r.cardPoints.map((_, side) => (side === r.satthi ? 60 : 0)),
                );
              expect(r.moreCards.reduce((a, b) => a + b, 0)).toBe(4);
              expect(r.belowMinimum).toEqual([]);
              deals += 1;
            }
          },
        });
        expect(deals).toBeGreaterThan(0);
        const again = replay(createMatchConfig(mode, THIRTY), playersFor(mode), seed, steps);
        expect(again).toEqual(state);
      }),
      { numRuns: Math.ceil(RUNS / 3) },
    );
  });
});
