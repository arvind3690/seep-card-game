/**
 * Bot players built on the shared engine. Bots only ever see a redacted `PublicMatchView` — the type signature
 * makes it impossible to read hidden cards. Phase 2 ships one baseline policy for every level; Phase 4 adds the
 * medium (greedy) and hard (Monte-Carlo) strategies.
 */
import {
  BOT_LEVELS,
  cardPoints,
  type BotLevel,
  type CardId,
  type Move,
  type PublicMatchView,
} from '@seep/shared';

export { BOT_LEVELS };
export type { BotLevel };

export type RandomFn = () => number;

function capturedCount(move: Move): number {
  if (move.type !== 'CAPTURE') return 0;
  return move.targets.reduce((n, t) => n + (t.kind === 'LOOSE_SET' ? t.cardIds.length : 4), 1);
}

/** Deterministic "safe" move used when a human's turn timer runs out. */
export function safeMove(view: PublicMatchView): Move {
  const moves = view.legalMoves;
  const first = moves[0];
  if (!first) throw new Error('safeMove called without legal moves');
  const bids = moves.filter((m) => m.type === 'BID');
  if (bids.length > 0) {
    return bids.reduce((best, m) =>
      m.type === 'BID' && best.type === 'BID' && m.value > best.value ? m : best,
    );
  }
  const captures = moves.filter((m) => m.type === 'CAPTURE');
  if (captures.length > 0) {
    return captures.reduce((best, m) => (capturedCount(m) > capturedCount(best) ? m : best));
  }
  const throws = moves.filter((m): m is Extract<Move, { type: 'THROW' }> => m.type === 'THROW');
  if (throws.length > 0) {
    const points = (id: CardId): number => cardPoints(id, view.config.rules.variant);
    return throws.reduce((best, m) => (points(m.cardId) < points(best.cardId) ? m : best));
  }
  return first;
}

/** Picks a bot move from the redacted view: random legal move with a preference for captures. */
export function chooseBotMove(
  view: PublicMatchView,
  _level: BotLevel,
  random: RandomFn = Math.random,
): Move {
  const moves = view.legalMoves;
  if (moves.length === 0) throw new Error('chooseBotMove called without legal moves');
  const captures = moves.filter((m) => m.type === 'CAPTURE');
  const pool = captures.length > 0 && random() < 0.75 ? captures : moves;
  return pool[Math.floor(random() * pool.length)] ?? safeMove(view);
}

const BOT_NAMES = ['Arjun', 'Meera', 'Kabir', 'Isha', 'Rohan', 'Tara', 'Vikram', 'Zoya'];

export function botName(n: number, level: BotLevel): string {
  const name = BOT_NAMES[n % BOT_NAMES.length] ?? 'Bot';
  return `${name} (${level} bot)`;
}
