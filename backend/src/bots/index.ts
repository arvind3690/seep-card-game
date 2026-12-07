/**
 * Bot players built on the shared engine. A bot only receives a `BotInput`: the redacted `PublicMatchView` for its
 * seat plus public memory (cards captured face up). Hidden state is not part of the signature, so bots cannot cheat.
 *
 * - easy: random legal move with a slight preference for captures
 * - medium: greedy one-ply heuristic (points, seep chances, seep risk, exposure, holdable houses)
 * - hard: Monte-Carlo determinization with medium-policy rollouts, within a time budget
 */
import {
  BOT_LEVELS,
  cardPoints,
  type BotLevel,
  type CardId,
  type Move,
  type PublicMatchView,
} from '@seep/shared';
import { chooseHard } from './hard';
import { chooseMedium } from './medium';
import type { BotInput, BotOptions, RandomFn } from './types';

export { BOT_LEVELS };
export type { BotLevel, BotInput, BotOptions, RandomFn };
export { emptyMemory, rememberEvents } from './memory';
export type { BotMemory } from './types';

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

/** Easy: a random legal move, preferring captures a little more than half the time. */
export function chooseEasy(view: PublicMatchView, random: RandomFn): Move {
  const moves = view.legalMoves;
  if (moves.length === 0) throw new Error('chooseEasy called without legal moves');
  const captures = moves.filter((m) => m.type === 'CAPTURE');
  const pool = captures.length > 0 && random() < 0.6 ? captures : moves;
  return pool[Math.floor(random() * pool.length)] ?? safeMove(view);
}

/** Picks a move for a bot at the given level. Hard is asynchronous (it yields while it thinks). */
export async function decideBotMove(
  input: BotInput,
  level: BotLevel,
  options: BotOptions,
): Promise<Move> {
  switch (level) {
    case 'easy':
      return chooseEasy(input.view, options.random);
    case 'medium':
      return chooseMedium(input, options.random);
    case 'hard':
      return chooseHard(input, options);
  }
}

const BOT_NAMES = ['Arjun', 'Meera', 'Kabir', 'Isha', 'Rohan', 'Tara', 'Vikram', 'Zoya'];

export function botName(n: number, level: BotLevel): string {
  const name = BOT_NAMES[n % BOT_NAMES.length] ?? 'Bot';
  return `${name} (${level} bot)`;
}
