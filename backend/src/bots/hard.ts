/**
 * Hard bot: Monte-Carlo determinization. It samples hidden hands consistent with everything public (hand counts,
 * captured cards, house owners must hold the house value), plays each candidate move out with the medium policy
 * in every sampled world, and picks the move with the best average result.
 */
import {
  applyMove,
  getLegalMoves,
  nextSeat,
  scoreDeal,
  sideOf,
  value,
  type CardId,
  type MatchState,
  type Move,
  type PlayerId,
} from '@seep/shared';
import { knowledgeConsistent, unseenCards } from './knowledge';
import {
  chooseBid,
  chooseMedium,
  pileSeepValues,
  rankMoves,
  scoreMove,
  viewContext,
  type EvalContext,
} from './medium';
import type { BotInput, BotOptions, RandomFn } from './types';

const MAX_CANDIDATES = 6;
const DEFAULT_BUDGET_MS = 900;
const DEFAULT_MAX_ITERATIONS = 400;

function shuffle<T>(items: T[], random: RandomFn): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = items[i] as T;
    items[i] = items[j] as T;
    items[j] = a;
  }
  return items;
}

/**
 * Samples one full game state consistent with the bot's view. Returns null if the public facts cannot be met
 * (which should not happen; the caller then falls back to the medium policy).
 */
export function determinize(input: BotInput, random: RandomFn): MatchState | null {
  const { view, memory } = input;
  const mySeat = view.viewerSeat;
  if (mySeat === null) return null;
  const pool = shuffle(unseenCards(view, memory), random);
  const take = (pred: (c: CardId) => boolean): CardId | undefined => {
    const i = pool.findIndex(pred);
    return i === -1 ? undefined : pool.splice(i, 1)[0];
  };
  const n = view.players.length;
  const hands: CardId[][] = Array.from({ length: n }, (_, s) =>
    s === mySeat ? [...view.hand] : [],
  );

  // House owners (other than us) must hold a card of the house value.
  for (const house of view.floor.houses) {
    for (const owner of house.owners) {
      const seat = view.players.findIndex((p) => p.playerId === owner);
      const hand = hands[seat];
      if (seat === -1 || seat === mySeat || !hand) continue;
      if (hand.some((c) => value(c) === house.value)) continue;
      if (hand.length >= (view.players[seat]?.handCount ?? 0)) return null;
      const card = take((c) => value(c) === house.value);
      if (!card) return null;
      hand.push(card);
    }
  }
  for (let s = 0; s < n; s += 1) {
    if (s === mySeat) continue;
    const need = (view.players[s]?.handCount ?? 0) - (hands[s]?.length ?? 0);
    if (need < 0 || need > pool.length) return null;
    hands[s]?.push(...pool.splice(0, need));
  }
  // TWO first half: reserves are [bidder's, dealer's].
  const reserveOwners = view.players.some((p) => p.reserveCount > 0)
    ? [view.bidder, view.dealer]
    : [];
  const reserves = reserveOwners.map((seat) =>
    pool.splice(0, view.players[seat]?.reserveCount ?? 0),
  );
  if (pool.length !== view.stockCount) return null;

  const houseNumbers = view.floor.houses.map((h) => Number(h.id.replace(/^h/, '')) || 0);
  return {
    config: structuredClone(view.config),
    players: view.players.map((p) => p.playerId),
    seed: 'determinized',
    rng: 1,
    phase: view.phase,
    dealIndex: view.dealIndex,
    dealer: view.dealer,
    bidder: view.bidder,
    turn: view.turn,
    bid: view.bid,
    half: view.half,
    redeals: 0,
    hands,
    stock: pool,
    reserves,
    floorFaceDown: false,
    loose: [...view.floor.loose],
    houses: structuredClone(view.floor.houses),
    nextHouseNo: Math.max(0, ...houseNumbers) + 1,
    captured: memory.capturedBySide.map((pile) => [...pile]),
    seeps: structuredClone(view.seeps),
    lastCapturer: view.lastCapturer,
    plays: view.phase === 'OPENING' ? 0 : 1,
    lead: view.lead,
    totals: [...view.totals],
    baazisWon: [...view.baazisWon],
    history: [],
    winner: null,
  };
}

/** Points banked by each side so far this deal (the engine's own live score: cards, seeps, THIRTY bonuses). */
function sidePoints(s: MatchState): number[] {
  return scoreDeal(s).totals;
}

/** Full-information medium context for a player inside a sampled world (rollout policy). */
function worldContext(s: MatchState, seat: number): EvalContext {
  const mode = s.config.mode;
  const mySide = sideOf(mode, seat);
  let opp = nextSeat(mode, seat);
  while (sideOf(mode, opp) === mySide && opp !== seat) opp = nextSeat(mode, opp);
  const oppValues = new Set((s.hands[opp] ?? []).map(value));
  const rules = s.config.rules;
  const lastPlay =
    s.hands.every((h, i) => (i === seat ? h.length === 1 : h.length === 0)) &&
    s.reserves.length === 0 &&
    s.stock.length === 0;
  return {
    me: s.players[seat] ?? '',
    floor: { loose: s.loose, houses: s.houses },
    variant: rules.variant,
    ...(rules.seepTakesPile
      ? (() => {
          const pile = pileSeepValues(s.captured, seat, rules.variant);
          return { seepNow: pile.now, seepNext: pile.next, thirty: false };
        })()
      : {
          seepNow:
            s.phase === 'OPENING' && s.half === 1
              ? rules.seepFirstPlay
              : lastPlay
                ? rules.seepLastPlay
                : rules.seepValue,
          seepNext: rules.seepValue,
          thirty: rules.variant === 'THIRTY',
        }),
    oppHolds: (v) => (oppValues.has(v) ? 0.85 : 0.05),
  };
}

function rolloutPick(s: MatchState, moves: readonly Move[]): Move {
  const ctx = worldContext(s, s.turn);
  let best = moves[0] as Move;
  let bestScore = -Infinity;
  for (const m of moves) {
    const sc = scoreMove(m, ctx);
    if (sc > bestScore) {
      bestScore = sc;
      best = m;
    }
  }
  return best;
}

/** Plays `move` in a sampled world, then the medium policy for everyone until the deal (or half) ends. */
function rollout(world: MatchState, me: PlayerId, move: Move, mySide: number): number {
  const before = sidePoints(world);
  let s = applyMove(world, me, move).state;
  while (s.phase === 'OPENING' || s.phase === 'PLAYING') {
    const pid = s.players[s.turn] ?? '';
    const moves = getLegalMoves(s, pid);
    if (moves.length === 0) break;
    s = applyMove(s, pid, rolloutPick(s, moves)).state;
  }
  const after = sidePoints(s);
  const gains = after.map((p, side) => p - (before[side] ?? 0));
  const mine = gains[mySide] ?? 0;
  const others = gains.filter((_, side) => side !== mySide);
  return mine - Math.max(...others);
}

const yieldToLoop = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

export async function chooseHard(input: BotInput, options: BotOptions): Promise<Move> {
  const { view } = input;
  const legal = view.legalMoves;
  const random = options.random;
  const only = legal[0];
  if (!only) throw new Error('chooseHard called without legal moves');
  if (legal.length === 1) return only;
  const bid = chooseBid(view);
  if (bid) return bid;
  if (view.viewerSeat === null || !knowledgeConsistent(view, input.memory))
    return chooseMedium(input, random);

  const ranked = rankMoves(legal, viewContext(input)).slice(0, MAX_CANDIDATES);
  const candidates = ranked.map((r) => r.move);
  if (candidates.length === 1 && candidates[0]) return candidates[0];
  const me = view.players[view.viewerSeat]?.playerId ?? '';
  const mySide = sideOf(view.config.mode, view.viewerSeat);
  const totals = candidates.map(() => 0);
  let runs = 0;
  const maxIterations = options.iterations ?? DEFAULT_MAX_ITERATIONS;
  const deadline =
    options.iterations === undefined
      ? performance.now() + (options.budgetMs ?? DEFAULT_BUDGET_MS)
      : Infinity;
  let sliceStart = performance.now();
  let failures = 0;

  while (runs < maxIterations && performance.now() < deadline) {
    const world = determinize(input, random);
    if (!world) {
      failures += 1;
      if (failures > 20) break;
      continue;
    }
    // Common random numbers: every candidate is tried in the same sampled world.
    candidates.forEach((move, i) => {
      totals[i] = (totals[i] ?? 0) + rollout(world, me, move, mySide);
    });
    runs += 1;
    if (performance.now() - sliceStart > 10) {
      await yieldToLoop();
      sliceStart = performance.now();
    }
  }
  if (runs === 0) return chooseMedium(input, random);
  let best = 0;
  for (let i = 1; i < candidates.length; i += 1) {
    const a = (totals[i] ?? 0) / runs + (ranked[i]?.score ?? 0) * 0.01;
    const b = (totals[best] ?? 0) / runs + (ranked[best]?.score ?? 0) * 0.01;
    if (a > b) best = i;
  }
  return candidates[best] ?? only;
}
