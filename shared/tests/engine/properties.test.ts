/**
 * Property-based tests (fast-check): random legal play-outs in all modes.
 * Invariants after every move: 52 cards, no duplicates, ownership, house rules. Per deal: card points = 100,
 * no house left. Per match: replay(seed, moves) reproduces the identical state.
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  cardPoints,
  createMatchConfig,
  getLegalMoves,
  replay,
  validateMove,
  type Move,
  type TableMode,
} from '../../src/engine';
import { checkInvariants, playersFor, randomPlayout } from './helpers';

const MODES: TableMode[] = ['FOUR', 'THREE', 'TWO'];
/** Deals per mode in the per-move invariant property (×3 modes, ×2 absorb configs ≈ 1,800 deals). */
const RUNS = Number(process.env.SEEP_PROPERTY_RUNS ?? 300);

describe.each(MODES)('%s random play-outs', (mode) => {
  it.each(['PLAYER_CHOICE', 'MAXIMAL'] as const)(
    'keeps every invariant after every move (%s absorption)',
    (absorbLooseSums) => {
      fc.assert(
        fc.property(fc.string({ maxLength: 12 }), fc.integer(), (seed, moveSeed) => {
          let lastDealPoints: number | null = null;
          randomPlayout({
            mode,
            seed,
            moveSeed,
            deals: 1,
            rules: { absorbLooseSums },
            onMove: (before, after, move) => {
              checkInvariants(after.state);
              expect(validateMove(before, before.players[before.turn] as string, move)).toEqual({
                ok: true,
              });
              if (after.state.phase === 'DEAL_SCORED' || after.state.phase === 'MATCH_OVER') {
                const result = after.state.history.at(-1);
                const pts = result?.cardPoints.reduce((a, b) => a + b, 0) ?? 0;
                const seeps = result?.seepPoints.reduce((a, b) => a + b, 0) ?? 0;
                const totals = result?.totals.reduce((a, b) => a + b, 0) ?? 0;
                expect(pts).toBe(100);
                expect(totals).toBe(100 + seeps);
                expect(after.state.houses).toEqual([]);
                expect(after.state.loose).toEqual([]);
                const captured = after.state.captured.flat();
                expect(captured).toHaveLength(52);
                expect(captured.reduce((a, c) => a + cardPoints(c), 0)).toBe(100);
                lastDealPoints = pts;
              }
            },
          });
          expect(lastDealPoints).toBe(100);
        }),
        { numRuns: Math.ceil(RUNS / 2) },
      );
    },
  );

  it('legal-move list agrees with validateMove for every throw and every listed move', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 8 }), fc.integer(), (seed, moveSeed) => {
        randomPlayout({
          mode,
          seed,
          moveSeed,
          deals: 1,
          onMove: (before) => {
            const pid = before.players[before.turn] as string;
            const moves = getLegalMoves(before, pid);
            for (const m of moves) expect(validateMove(before, pid, m).ok).toBe(true);
            if (before.phase === 'BIDDING') return;
            const key = (m: Move): string => JSON.stringify(m);
            const listed = new Set(moves.map(key));
            for (const cardId of before.hands[before.turn] ?? []) {
              const thr: Move = { type: 'THROW', cardId };
              expect(validateMove(before, pid, thr).ok).toBe(listed.has(key(thr)));
            }
            const other = before.players[(before.turn + 1) % before.players.length] as string;
            expect(getLegalMoves(before, other)).toEqual([]);
          },
        });
      }),
      { numRuns: 25 },
    );
  });

  it('replay(seed, moves) reproduces the identical match state', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 12 }), fc.integer(), (seed, moveSeed) => {
        const { state, steps } = randomPlayout({ mode, seed, moveSeed });
        expect(state.phase).toBe('MATCH_OVER');
        const replayed = replay(createMatchConfig(mode), playersFor(mode), seed, steps);
        expect(replayed).toEqual(state);
      }),
      { numRuns: 15 },
    );
  });
});
