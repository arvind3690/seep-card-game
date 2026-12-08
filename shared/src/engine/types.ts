/**
 * Engine data model: houses, moves, match state, events and error codes (RULES.md §4, §5, §12).
 */
import type { CardId } from './cards';
import type { MatchConfig } from './config';

export type PlayerId = string;
/** Seat index 0..n-1. Play order is counterclockwise: next(seat) = (seat + 1) % n. */
export type Seat = number;
/** A team in FOUR (0 = seats 0 & 2, 1 = seats 1 & 3); a single player (side = seat) in TWO and THREE. */
export type Side = number;

export const PHASES = [
  'NOT_STARTED',
  'BIDDING',
  'OPENING',
  'PLAYING',
  'HALF_BREAK',
  'DEAL_SCORED',
  'MATCH_OVER',
] as const;
export type Phase = (typeof PHASES)[number];

export interface House {
  id: string;
  cardIds: CardId[];
  /** 9..13 */
  value: number;
  /** Player ids that must keep a card of `value` in hand. Never empty. */
  owners: PlayerId[];
  /** Pakka. Cemented houses can't be broken. */
  cemented: boolean;
}

export type CaptureTarget =
  { kind: 'LOOSE_SET'; cardIds: CardId[] } | { kind: 'HOUSE'; houseId: string };

export interface ThrowMove {
  type: 'THROW';
  cardId: CardId;
}
export interface CaptureMove {
  type: 'CAPTURE';
  cardId: CardId;
  targets: CaptureTarget[];
}
export interface BuildMove {
  type: 'BUILD';
  cardId: CardId;
  /** Every loose card that goes into the new house (the cards summing with the hand card, plus absorbed sets). */
  looseCardIds: CardId[];
  value: number;
}
export interface BreakMove {
  type: 'BREAK';
  cardId: CardId;
  houseId: string;
  newValue: number;
  looseCardIds?: CardId[];
}
export interface CementMove {
  type: 'CEMENT';
  cardId: CardId;
  houseId: string;
  looseCardIds?: CardId[];
}
export interface BidMove {
  type: 'BID';
  value: number;
}

export type PlayMove = ThrowMove | CaptureMove | BuildMove | BreakMove | CementMove;
export type Move = PlayMove | BidMove;
export type MoveType = Move['type'];

export type SeepKind = 'FIRST' | 'NORMAL' | 'LAST';

export interface SeepRecord {
  seat: Seat;
  side: Side;
  cardId: CardId;
  points: number;
  kind: SeepKind;
  /** 1-based index of the card play within the deal. */
  play: number;
  half: 1 | 2;
}

/** Points of one deal per side (RULES.md §9). */
export interface DealScore {
  dealIndex: number;
  dealer: Seat;
  bidder: Seat;
  bid: number | null;
  cardPoints: number[];
  seepPoints: number[];
  seepCounts: number[];
  /** cardPoints + seepPoints */
  totals: number[];
  capturedCounts: number[];
  /** Captured cards worth points, per side (for the end-of-deal summary). */
  scoringCards: CardId[][];
  /** THIRTY: the 4 "more cards" points per side (included in cardPoints). Zeros in HUNDRED. */
  moreCards: number[];
  /** THIRTY: side that took all 30 card points (scored as 60), else null. */
  satthi: Side | null;
}

export type BaaziReason = 'TARGET' | 'MINIMUM_RULE';

/** A scored deal plus its effect on the match. */
export interface DealResult extends DealScore {
  /** FOUR/TWO: signed lead before/after this deal (positive = side 0 ahead). 0 in THREE. */
  leadBefore: number;
  leadAfter: number;
  /** THREE: cumulative totals after this deal. FOUR/TWO: copy of baazis won. */
  matchTotalsAfter: number[];
  belowMinimum: Side[];
  baaziWinner: Side | null;
  baaziReason: BaaziReason | null;
  nextDealer: Seat;
}

/** Full authoritative state. Contains hidden information — only send `redactFor(...)` views to clients. */
export interface MatchState {
  config: MatchConfig;
  players: PlayerId[];
  seed: string;
  /** Current RNG state (uint32). */
  rng: number;
  phase: Phase;
  /** 0-based index of the current deal; -1 before the first deal. */
  dealIndex: number;
  dealer: Seat;
  bidder: Seat;
  turn: Seat;
  bid: number | null;
  half: 1 | 2;
  /** Void redeals so far in the current deal. */
  redeals: number;
  hands: CardId[][];
  /** Undealt cards in deck order (secret). */
  stock: CardId[];
  /** TWO only: [bidder's reserve, dealer's reserve] during the first half (secret). */
  reserves: CardId[][];
  /** True while the 4 floor cards are face down (bidding). */
  floorFaceDown: boolean;
  loose: CardId[];
  houses: House[];
  nextHouseNo: number;
  /** Captured piles per side. */
  captured: CardId[][];
  seeps: SeepRecord[];
  lastCapturer: Side | null;
  /** Card plays made in the current deal. */
  plays: number;
  /** FOUR/TWO: signed running lead (positive = side 0 ahead). */
  lead: number;
  /** THREE: cumulative score per side. */
  totals: number[];
  baazisWon: number[];
  history: DealResult[];
  winner: Side | null;
}

export type RuleErrorCode =
  | 'WRONG_PHASE'
  | 'UNKNOWN_PLAYER'
  | 'NOT_YOUR_TURN'
  | 'INVALID_MOVE'
  | 'CARD_NOT_IN_HAND'
  | 'CARD_NOT_ON_FLOOR'
  | 'HOUSE_NOT_FOUND'
  | 'BID_OUT_OF_RANGE'
  | 'BID_CARD_NOT_HELD'
  | 'OPENING_MUST_USE_BID'
  | 'MUST_CAPTURE'
  | 'CAPTURE_NOT_MAXIMAL'
  | 'EMPTY_CAPTURE'
  | 'HOUSE_VALUE_OUT_OF_RANGE'
  | 'MUST_HOLD_HOUSE_CARD'
  | 'CANNOT_BREAK_OWN_HOUSE'
  | 'CANNOT_BREAK_CEMENTED'
  | 'CANNOT_BREAK_PARTNER_HOUSE'
  | 'BREAK_NEEDS_HAND_CARD'
  | 'BUILD_NEEDS_LOOSE_CARDS'
  | 'SUM_MISMATCH'
  | 'OVERLAPPING_SETS'
  | 'MUST_ABSORB_LOOSE'
  | 'ABSORB_NOT_MAXIMAL'
  | 'HOUSE_LIMIT'
  | 'MUST_SEEP'
  | 'MUST_JOIN_HOUSE'
  | 'VARIANT_NOT_SUPPORTED'
  | 'INVALID_SETUP';

export type ValidationResult = { ok: true } | { ok: false; code: RuleErrorCode; message: string };

/** Events emitted by the engine, in order, for UI animation and logs. Use `redactEventsFor` before sending. */
export type GameEvent =
  | { type: 'DEAL_STARTED'; dealIndex: number; dealer: Seat; bidder: Seat }
  /** `cardIds` is empty when redacted for other viewers; `count` is always set. */
  | { type: 'DEALT'; seat: Seat; cardIds: CardId[]; count: number }
  | { type: 'FLOOR_DEALT'; cardIds: CardId[]; count: number; faceDown: boolean }
  | { type: 'RESERVES_DEALT'; counts: number[] }
  | {
      type: 'REDEAL';
      dealer: Seat;
      bidder: Seat;
      shownHand: CardId[];
      /** Why the deal was redone: a hand with no 9–13 card, or (THIRTY) 10♦ / 9♠ on the floor. */
      reason: 'VOID_HAND' | 'FLOOR_POINT_CARD';
      /** The 4 floor cards, shown when they caused the redeal. */
      shownFloor: CardId[];
      redeals: number;
      /** True when `maxRedeals` was exceeded and the deal passed to the next dealer. */
      dealerChanged: boolean;
    }
  | { type: 'BID_MADE'; seat: Seat; value: number }
  | { type: 'FLOOR_REVEALED'; cardIds: CardId[] }
  | { type: 'CARD_THROWN'; seat: Seat; cardId: CardId }
  | {
      type: 'HOUSE_BUILT';
      seat: Seat;
      houseId: string;
      cardId: CardId;
      looseCardIds: CardId[];
      value: number;
      cemented: boolean;
    }
  | {
      type: 'HOUSE_BROKEN';
      seat: Seat;
      houseId: string;
      cardId: CardId;
      looseCardIds: CardId[];
      fromValue: number;
      toValue: number;
      previousOwners: PlayerId[];
      cemented: boolean;
    }
  | {
      type: 'HOUSE_CEMENTED';
      seat: Seat;
      houseId: string;
      cardId: CardId;
      looseCardIds: CardId[];
      value: number;
      owners: PlayerId[];
    }
  | {
      type: 'HOUSES_MERGED';
      /** Surviving house. */
      houseId: string;
      /** House merged into it (null when a fresh build merged into an existing house). */
      mergedHouseId: string | null;
      value: number;
      owners: PlayerId[];
    }
  | {
      type: 'CAPTURED';
      seat: Seat;
      side: Side;
      cardId: CardId;
      looseCardIds: CardId[];
      houseIds: string[];
      /** Every card that went to the side's pile, including the played card. */
      cardIds: CardId[];
    }
  | { type: 'SEEP'; seat: Seat; side: Side; cardId: CardId; points: number; kind: SeepKind }
  /** `seepTakesPile` (TWO/THREE): the sweeper takes the whole captured pile of the player who played before them. */
  | { type: 'PILE_TAKEN'; seat: Seat; fromSide: Side; toSide: Side; cardIds: CardId[] }
  | { type: 'TURN'; seat: Seat }
  | { type: 'HALF_ENDED'; looseCardIds: CardId[] }
  | { type: 'RESERVE_PICKED'; seat: Seat; cardIds: CardId[]; count: number }
  | {
      type: 'LEFTOVER_COLLECTED';
      side: Side;
      cardIds: CardId[];
      reason: 'LAST_CAPTURER' | 'DEALER';
    }
  | { type: 'DEAL_ENDED'; result: DealResult }
  | { type: 'BAAZI_WON'; side: Side; reason: BaaziReason; baazisWon: number[] }
  | { type: 'MATCH_ENDED'; winner: Side };

export type GameEventType = GameEvent['type'];

export interface ApplyResult {
  state: MatchState;
  events: GameEvent[];
}

/** One step of a replayable move list. */
export interface ReplayStep {
  playerId: PlayerId;
  move: Move;
}
