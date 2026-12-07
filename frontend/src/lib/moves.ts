/**
 * Pure helpers that turn the server's `legalMoves` into UI choices. The client never decides legality: it only
 * describes and groups the moves the server listed.
 */
import {
  getCard,
  RULE_ERROR_MESSAGES,
  SUITS,
  type CardId,
  type House,
  type Move,
  type PlayMove,
  type RuleErrorCode,
  type Suit,
} from '@seep/shared';

export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_NAME: Record<Suit, string> = {
  S: 'spades',
  H: 'hearts',
  D: 'diamonds',
  C: 'clubs',
};

const RANK_NAME: Record<string, string> = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };

export function cardLabel(id: CardId): string {
  const card = getCard(id);
  return `${card.rank}${SUIT_SYMBOL[card.suit]}`;
}

/** "Queen of hearts" — for ARIA labels. */
export function cardName(id: CardId): string {
  const card = getCard(id);
  return `${RANK_NAME[card.rank] ?? card.rank} of ${SUIT_NAME[card.suit]}`;
}

export type SortMode = 'suit' | 'value';

export function sortHand(hand: readonly CardId[], mode: SortMode): CardId[] {
  const suitIndex = (id: CardId): number => SUITS.indexOf(getCard(id).suit);
  return [...hand].sort((a, b) => {
    const ca = getCard(a);
    const cb = getCard(b);
    if (mode === 'suit') return suitIndex(a) - suitIndex(b) || ca.value - cb.value;
    return ca.value - cb.value || suitIndex(a) - suitIndex(b);
  });
}

export function isPlayMove(move: Move): move is PlayMove {
  return move.type !== 'BID';
}

export function legalBids(moves: readonly Move[]): number[] {
  return moves.flatMap((m) => (m.type === 'BID' ? [m.value] : [])).sort((a, b) => a - b);
}

/** Every legal play that uses this hand card. */
export function movesForCard(moves: readonly Move[], cardId: CardId): PlayMove[] {
  return moves.filter((m): m is PlayMove => isPlayMove(m) && m.cardId === cardId);
}

/** Hand cards that have at least one legal play. */
export function playableCards(moves: readonly Move[]): Set<CardId> {
  return new Set(moves.filter(isPlayMove).map((m) => m.cardId));
}

export interface MoveTargets {
  cardIds: CardId[];
  houseIds: string[];
}

/** Floor cards and houses a move touches (for the gold target glow). */
export function moveTargets(move: Move): MoveTargets {
  switch (move.type) {
    case 'CAPTURE':
      return {
        cardIds: move.targets.flatMap((t) => (t.kind === 'LOOSE_SET' ? t.cardIds : [])),
        houseIds: move.targets.flatMap((t) => (t.kind === 'HOUSE' ? [t.houseId] : [])),
      };
    case 'BUILD':
      return { cardIds: [...move.looseCardIds], houseIds: [] };
    case 'BREAK':
      return { cardIds: [...(move.looseCardIds ?? [])], houseIds: [move.houseId] };
    case 'CEMENT':
      return { cardIds: [...(move.looseCardIds ?? [])], houseIds: [move.houseId] };
    default:
      return { cardIds: [], houseIds: [] };
  }
}

export function touches(move: Move, target: { cardId?: CardId; houseId?: string }): boolean {
  const t = moveTargets(move);
  return (
    (target.cardId !== undefined && t.cardIds.includes(target.cardId)) ||
    (target.houseId !== undefined && t.houseIds.includes(target.houseId))
  );
}

function list(ids: readonly CardId[]): string {
  return ids.map(cardLabel).join(' + ');
}

function houseName(houseId: string, houses: readonly House[]): string {
  const house = houses.find((h) => h.id === houseId);
  return house ? `house of ${house.value}${house.cemented ? ' (pakka)' : ''}` : 'house';
}

export type MoveKind = 'Capture' | 'Build' | 'Break' | 'Cement' | 'Throw' | 'Bid';

export function moveKind(move: Move): MoveKind {
  const kinds: Record<Move['type'], MoveKind> = {
    CAPTURE: 'Capture',
    BUILD: 'Build',
    BREAK: 'Break',
    CEMENT: 'Cement',
    THROW: 'Throw',
    BID: 'Bid',
  };
  return kinds[move.type];
}

/** A short human description of a move, e.g. "Capture 4♠ + 5♦ and the house of 9". */
export function describeMove(move: Move, houses: readonly House[] = []): string {
  switch (move.type) {
    case 'BID':
      return `Bid ${move.value}`;
    case 'THROW':
      return `Throw ${cardLabel(move.cardId)} to the floor`;
    case 'CAPTURE': {
      const parts = move.targets.map((t) =>
        t.kind === 'LOOSE_SET' ? list(t.cardIds) : `the ${houseName(t.houseId, houses)}`,
      );
      return `Capture ${parts.join(', ')}`;
    }
    case 'BUILD':
      return `Build a house of ${move.value} with ${list(move.looseCardIds)}`;
    case 'BREAK': {
      const extra = move.looseCardIds?.length ? ` with ${list(move.looseCardIds)}` : '';
      return `Raise the ${houseName(move.houseId, houses)} to ${move.newValue}${extra}`;
    }
    case 'CEMENT': {
      const extra = move.looseCardIds?.length ? ` with ${list(move.looseCardIds)}` : '';
      return `Cement the ${houseName(move.houseId, houses)}${extra}`;
    }
  }
}

/** Stable key for a move (React keys, selection). */
export function moveKey(move: Move): string {
  return JSON.stringify(move);
}

const ROOM_ERROR_MESSAGES: Record<string, string> = {
  UNAUTHORIZED: 'Please sign in again.',
  BANNED: 'This account is banned.',
  INVALID_PAYLOAD: 'That request was not valid.',
  RATE_LIMITED: 'Slow down a little.',
  ROOM_NOT_FOUND: 'That room does not exist (or has closed).',
  ROOM_CLOSED: 'This room is closed.',
  ROOM_FULL: 'The room is full.',
  ROOM_PRIVATE: 'This room is private.',
  NOT_IN_ROOM: 'Join the room first.',
  NOT_HOST: 'Only the host can do that.',
  NOT_SEATED: 'Take a seat first.',
  INVALID_SEAT: 'That seat is not available.',
  SEAT_TAKEN: 'That seat is taken.',
  KICKED: 'The host removed you from this room.',
  GAME_IN_PROGRESS: 'A game is already running.',
  NO_GAME: 'No game is running.',
  SEATS_NOT_FILLED: 'Fill every seat with a player or a bot first.',
  PLAYERS_NOT_READY: 'Everyone must be ready.',
  SWAP_NOT_FOUND: 'That swap request has expired.',
  MAINTENANCE: 'New rooms are paused for maintenance.',
  NETWORK: 'Cannot reach the game server.',
  INTERNAL: 'Something went wrong. Please try again.',
};

/** Maps a server/engine error code to a friendly message. */
export function friendlyError(code: string, fallback?: string): string {
  if (code in RULE_ERROR_MESSAGES) return RULE_ERROR_MESSAGES[code as RuleErrorCode];
  return ROOM_ERROR_MESSAGES[code] ?? fallback ?? 'Something went wrong.';
}
