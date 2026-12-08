import type { RuleErrorCode } from './types';

/** Default friendly message per error code. The UI may map codes to its own copy. */
export const RULE_ERROR_MESSAGES: Record<RuleErrorCode, string> = {
  WRONG_PHASE: 'That action is not possible right now.',
  UNKNOWN_PLAYER: 'You are not seated in this match.',
  NOT_YOUR_TURN: 'It is not your turn.',
  INVALID_MOVE: 'That move is not well formed.',
  CARD_NOT_IN_HAND: 'You do not hold that card.',
  CARD_NOT_ON_FLOOR: 'That card is not a loose card on the floor.',
  HOUSE_NOT_FOUND: 'That house is not on the floor.',
  BID_OUT_OF_RANGE: 'Bids must be between 9 and 13.',
  BID_CARD_NOT_HELD: 'You must hold a card of the value you bid.',
  OPENING_MUST_USE_BID: 'Your opening move must use your bid value.',
  MUST_CAPTURE: 'That card can capture, so it cannot be thrown.',
  CAPTURE_NOT_MAXIMAL: 'You must capture everything that card can take.',
  EMPTY_CAPTURE: 'A capture must take at least one set or house.',
  HOUSE_VALUE_OUT_OF_RANGE: 'Houses must be worth 9 to 13.',
  MUST_HOLD_HOUSE_CARD: 'You must keep a card of the value of every house you own.',
  CANNOT_BREAK_OWN_HOUSE: 'You cannot break your own house.',
  CANNOT_BREAK_CEMENTED: 'A cemented (pakka) house cannot be broken.',
  CANNOT_BREAK_PARTNER_HOUSE: "You cannot break your partner's house.",
  BREAK_NEEDS_HAND_CARD: 'A house can only be broken with a card from your hand.',
  BUILD_NEEDS_LOOSE_CARDS: 'A house needs at least one loose card from the floor.',
  SUM_MISMATCH: 'Those cards do not add up to the right value.',
  OVERLAPPING_SETS: 'A card can only be used once.',
  MUST_ABSORB_LOOSE: 'Loose cards of the house value must go into the house.',
  ABSORB_NOT_MAXIMAL: 'All loose sets of the house value must go into the house.',
  HOUSE_LIMIT:
    'There are already 2 houses on the floor. Add to one of them, capture, or throw instead.',
  MUST_SEEP: 'You own a house and can sweep the whole floor with it, so you must take the seep.',
  MUST_JOIN_HOUSE:
    'That card can go into your house with cards on the floor, so it cannot be thrown loose. Add it to your house or use it to build another.',
  VARIANT_NOT_SUPPORTED: 'That rule variant is not available yet.',
  INVALID_SETUP: 'The match setup is invalid.',
};

/** Thrown by `applyMove` (and setup functions) for illegal input. */
export class RuleError extends Error {
  readonly code: RuleErrorCode;

  constructor(code: RuleErrorCode, message: string = RULE_ERROR_MESSAGES[code]) {
    super(message);
    this.name = 'RuleError';
    this.code = code;
  }
}
