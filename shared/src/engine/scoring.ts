/**
 * Scoring (RULES.md §9): deal points, baazi lead, minimum rule, THREE-player totals and dealer rotation.
 */
import { cardPoints, type CardId } from './cards';
import { nextSeat, partnerOf, sideCount, sideOf } from './table';
import type { BaaziReason, DealResult, DealScore, MatchState, Seat, Side } from './types';

/** Card points + seep bonuses per side for the current deal (§9.1). Works mid-deal as a live score too. */
export function scoreDeal(state: MatchState): DealScore {
  const { mode, rules } = state.config;
  const n = sideCount(mode);
  const cardPts = Array.from({ length: n }, () => 0);
  const seepPts = Array.from({ length: n }, () => 0);
  const seepCounts = Array.from({ length: n }, () => 0);
  const scoringCards: CardId[][] = Array.from({ length: n }, () => []);
  state.captured.forEach((pile, side) => {
    for (const card of pile) {
      const pts = cardPoints(card, rules.variant);
      if (pts > 0) {
        cardPts[side] = (cardPts[side] ?? 0) + pts;
        scoringCards[side]?.push(card);
      }
    }
  });
  for (const seep of state.seeps) {
    seepPts[seep.side] = (seepPts[seep.side] ?? 0) + seep.points;
    seepCounts[seep.side] = (seepCounts[seep.side] ?? 0) + 1;
  }
  return {
    dealIndex: state.dealIndex,
    dealer: state.dealer,
    bidder: state.bidder,
    bid: state.bid,
    cardPoints: cardPts,
    seepPoints: seepPts,
    seepCounts,
    totals: cardPts.map((p, i) => p + (seepPts[i] ?? 0)),
    capturedCounts: state.captured.map((pile) => pile.length),
    scoringCards,
  };
}

export interface Settlement {
  result: DealResult;
  lead: number;
  totals: number[];
  baazisWon: number[];
  winner: Side | null;
}

/** Applies a deal score to the match (§9.1, §9.2). Pure: returns the new match-level numbers. */
export function settleDeal(state: MatchState, score: DealScore): Settlement {
  const { mode, rules } = state.config;
  const dealer = state.dealer;
  const belowMinimum = rules.minimumRule
    ? score.totals.flatMap((t, side) => (t < rules.minimumPoints ? [side] : []))
    : [];

  if (mode === 'THREE') {
    const totals = state.totals.map(
      (t, side) => t + (belowMinimum.includes(side) ? 0 : (score.totals[side] ?? 0)),
    );
    const best = Math.max(...totals);
    const leaders = totals.flatMap((t, side) => (t === best ? [side] : []));
    const winner = best >= rules.targetScore && leaders.length === 1 ? (leaders[0] as Side) : null;
    const nextDealer = nextSeat(mode, dealer);
    return {
      result: {
        ...score,
        leadBefore: 0,
        leadAfter: 0,
        matchTotalsAfter: totals,
        belowMinimum,
        baaziWinner: null,
        baaziReason: null,
        nextDealer,
      },
      lead: 0,
      totals,
      baazisWon: [...state.baazisWon],
      winner,
    };
  }

  // FOUR and TWO: difference-based lead between side 0 and side 1.
  const leadBefore = state.lead;
  let lead = leadBefore;
  let baaziWinner: Side | null = null;
  let baaziReason: BaaziReason | null = null;
  if (belowMinimum.length === 1) {
    baaziWinner = belowMinimum[0] === 0 ? 1 : 0;
    baaziReason = 'MINIMUM_RULE';
  } else if (belowMinimum.length === 0) {
    lead += (score.totals[0] ?? 0) - (score.totals[1] ?? 0);
    if (lead >= rules.baaziTarget) baaziWinner = 0;
    else if (lead <= -rules.baaziTarget) baaziWinner = 1;
    if (baaziWinner !== null) baaziReason = 'TARGET';
  }

  // §9.2 dealer rotation: a dealer whose side is behind or level deals again; if ahead, the deal passes on.
  const dealerSide = sideOf(mode, dealer);
  const aheadSide: Side | null = baaziWinner ?? (lead > 0 ? 0 : lead < 0 ? 1 : null);
  const wouldDeal: Seat = aheadSide === dealerSide ? nextSeat(mode, dealer) : dealer;
  const baazisWon = [...state.baazisWon];
  let nextDealer = wouldDeal;
  let winner: Side | null = null;
  const leadAfterDeal = lead;
  if (baaziWinner !== null) {
    baazisWon[baaziWinner] = (baazisWon[baaziWinner] ?? 0) + 1;
    lead = 0;
    nextDealer =
      mode === 'FOUR' ? (partnerOf(mode, wouldDeal) ?? wouldDeal) : nextSeat(mode, dealer);
    if ((baazisWon[baaziWinner] ?? 0) >= rules.baazisToWin) winner = baaziWinner;
  }
  return {
    result: {
      ...score,
      leadBefore,
      leadAfter: baaziWinner === null ? leadAfterDeal : 0,
      matchTotalsAfter: [...baazisWon],
      belowMinimum,
      baaziWinner,
      baaziReason,
      nextDealer,
    },
    lead,
    totals: [...state.totals],
    baazisWon,
    winner,
  };
}
