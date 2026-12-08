/**
 * Medium bot: a greedy one-ply heuristic. Each legal move is scored by points captured, seep chances, the risk of
 * leaving a sweepable floor for the next opponent, exposure of point cards, and the value of houses it can hold.
 */
import {
  cardPoints,
  HAND_SIZE,
  nextSeat,
  sideOf,
  value,
  type CardId,
  type House,
  type Move,
  type PlayerId,
  type PublicMatchView,
  type Variant,
} from '@seep/shared';
import {
  chanceHolds,
  floorAfter,
  seepValues,
  unseenByValue,
  unseenCards,
  type Floor,
} from './knowledge';
import type { BotInput, RandomFn } from './types';

export interface EvalContext {
  me: PlayerId;
  floor: Floor;
  variant: Variant;
  /** Seep points a sweep on this play would score (first / normal / last play). */
  seepNow: number;
  /** Seep points the next opponent would score if they sweep after us. */
  seepNext: number;
  /** THIRTY: a seep is worth the capture value of the sweeping card (§9.3). */
  thirty: boolean;
  /** Chance the next opponent can play a card of capture value `v`. */
  oppHolds: (v: number) => number;
}

const pointsOf = (ids: readonly CardId[], variant: Variant): number =>
  ids.reduce((n, c) => n + cardPoints(c, variant), 0);

/** Extra worth of a pile-taking seep beyond its card points (more cards, tempo). */
const PILE_SEEP_BONUS = 6;

/**
 * §6 seepTakesPile (2/3 players, where side = seat): a seep is worth the pile of the player before us, and
 * leaving a sweepable floor risks our own pile going to the next player (a double swing).
 */
export function pileSeepValues(
  captured: readonly (readonly CardId[])[],
  seat: number,
  variant: Variant,
): { now: number; next: number } {
  const n = captured.length;
  const before = (seat + n - 1) % n;
  const mine = pointsOf(captured[seat] ?? [], variant);
  return {
    now: pointsOf(captured[before] ?? [], variant) + PILE_SEEP_BONUS,
    next: 2 * mine + PILE_SEEP_BONUS,
  };
}

const houseCards = (houses: readonly House[], id: string): CardId[] =>
  houses.find((h) => h.id === id)?.cardIds ?? [];

/** Heuristic value of a move (higher is better). Pure and cheap: also used inside the hard bot's rollouts. */
export function scoreMove(move: Move, ctx: EvalContext): number {
  if (move.type === 'BID') return 0;
  const { floor, variant } = ctx;
  let score = 0;
  switch (move.type) {
    case 'CAPTURE': {
      const taken: CardId[] = [move.cardId];
      for (const t of move.targets) {
        if (t.kind === 'LOOSE_SET') taken.push(...t.cardIds);
        else taken.push(...houseCards(floor.houses, t.houseId));
      }
      score += pointsOf(taken, variant) + 0.3 * taken.length + 2;
      break;
    }
    case 'THROW':
      score -= 0.5;
      break;
    case 'BUILD': {
      const pts = pointsOf([move.cardId, ...move.looseCardIds], variant);
      score += 0.55 * pts * (1 - ctx.oppHolds(move.value)) + 1;
      break;
    }
    case 'BREAK': {
      const pts = pointsOf(
        [...houseCards(floor.houses, move.houseId), move.cardId, ...(move.looseCardIds ?? [])],
        variant,
      );
      score += 0.55 * pts * (1 - ctx.oppHolds(move.newValue)) + 1.5;
      break;
    }
    case 'CEMENT': {
      const house = floor.houses.find((h) => h.id === move.houseId);
      const pts = pointsOf(
        [...(house?.cardIds ?? []), move.cardId, ...(move.looseCardIds ?? [])],
        variant,
      );
      score += 0.65 * pts * (1 - ctx.oppHolds(house?.value ?? 0)) + 1.5;
      break;
    }
  }

  const after = floorAfter(move, floor, ctx.me);
  if (after.loose.length === 0 && after.houses.length === 0) {
    // We swept it (or the floor was already empty after our capture).
    if (move.type === 'CAPTURE') score += ctx.thirty ? value(move.cardId) : ctx.seepNow;
    return score;
  }
  // Risk: the next opponent sweeps what we leave.
  let risk = 0;
  for (const v of seepValues(after.loose, after.houses)) {
    risk = Math.max(risk, ctx.oppHolds(v) * (ctx.thirty ? v : ctx.seepNext));
  }
  score -= risk * 0.9;
  // Exposure: point cards left loose can be picked up.
  for (const c of after.loose) {
    const p = cardPoints(c, variant);
    if (p > 0) score -= p * ctx.oppHolds(value(c)) * 0.35;
  }
  // Opponents' houses we leave alone keep their points away from us.
  for (const h of after.houses) {
    if (!h.owners.includes(ctx.me)) score -= pointsOf(h.cardIds, variant) * 0.1;
  }
  return score;
}

/** Builds the evaluation context from what the bot can see. */
export function viewContext(input: BotInput): EvalContext {
  const { view, memory } = input;
  const unseen = unseenCards(view, memory);
  const byValue = unseenByValue(unseen);
  const mode = view.config.mode;
  const mySeat = view.viewerSeat ?? 0;
  const mySide = sideOf(mode, mySeat);
  // Next opponent to act after us.
  let opp = nextSeat(mode, mySeat);
  while (sideOf(mode, opp) === mySide && opp !== mySeat) opp = nextSeat(mode, opp);
  const oppPlayer = view.players[opp];
  const oppHand = oppPlayer?.handCount
    ? oppPlayer.handCount
    : view.stockCount > 0
      ? HAND_SIZE[mode]
      : 0;
  const rules = view.config.rules;
  const othersEmpty = view.players.every((p) => p.seat === mySeat || p.handCount === 0);
  const lastPlay =
    view.hand.length === 1 &&
    othersEmpty &&
    view.stockCount === 0 &&
    view.players.every((p) => p.reserveCount === 0);
  const opening = view.phase === 'OPENING' && view.half === 1;
  const me = view.players[mySeat]?.playerId ?? '';
  return {
    me,
    floor: { loose: view.floor.loose, houses: view.floor.houses },
    variant: rules.variant,
    ...(rules.seepTakesPile
      ? (() => {
          const pile = pileSeepValues(memory.capturedBySide, mySeat, rules.variant);
          return { seepNow: pile.now, seepNext: pile.next, thirty: false };
        })()
      : {
          seepNow: opening ? rules.seepFirstPlay : lastPlay ? rules.seepLastPlay : rules.seepValue,
          seepNext: rules.seepValue,
          thirty: rules.variant === 'THIRTY',
        }),
    oppHolds: (v) => chanceHolds(byValue[v] ?? 0, oppHand, unseen.length),
  };
}

/** Bid the house value we hold most cards of (ties: the higher value). */
export function chooseBid(view: PublicMatchView): Move | undefined {
  const bids = view.legalMoves.filter((m): m is Extract<Move, { type: 'BID' }> => m.type === 'BID');
  if (bids.length === 0) return undefined;
  const held = (v: number): number => view.hand.filter((c) => value(c) === v).length;
  return bids.reduce((best, m) =>
    held(m.value) > held(best.value) || (held(m.value) === held(best.value) && m.value > best.value)
      ? m
      : best,
  );
}

export function rankMoves(
  moves: readonly Move[],
  ctx: EvalContext,
): { move: Move; score: number }[] {
  return moves
    .map((move) => ({ move, score: scoreMove(move, ctx) }))
    .sort((a, b) => b.score - a.score);
}

export function chooseMedium(input: BotInput, random: RandomFn): Move {
  const { view } = input;
  const bid = chooseBid(view);
  if (bid) return bid;
  const ranked = rankMoves(view.legalMoves, viewContext(input));
  const best = ranked[0];
  if (!best) throw new Error('chooseMedium called without legal moves');
  // Break near-ties randomly so the bot is not perfectly predictable.
  const close = ranked.filter((r) => best.score - r.score < 0.01);
  return close[Math.floor(random() * close.length)]?.move ?? best.move;
}
