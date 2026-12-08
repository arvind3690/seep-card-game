/**
 * Match lifecycle: createMatch, startDeal, startSecondHalf, applyMove, replay (RULES.md §3, §6, §8, §10, §12).
 */
import { fullDeck, value } from './cards';
import { HAND_SIZE, MIN_HOUSE_VALUE, RESERVE_SIZE, type MatchConfig } from './config';
import { RuleError } from './errors';
import { hashSeed, nextInt, shuffle } from './rng';
import { scoreDeal, settleDeal } from './scoring';
import { nextSeat, seatCount, sideCount, sideOf } from './table';
import { checkMove } from './validate';
import type {
  ApplyResult,
  GameEvent,
  MatchState,
  Move,
  PlayMove,
  PlayerId,
  ReplayStep,
  SeepKind,
  Seat,
} from './types';
import type { PlayResolution } from './rules';

function invariantFailure(message: string): never {
  throw new Error(`Engine invariant violated: ${message}`);
}

/** Creates a match. The first dealer is picked with the seeded RNG (§3.1). Call `startDeal` next. */
export function createMatch(config: MatchConfig, players: PlayerId[], seed: string): MatchState {
  const n = seatCount(config.mode);
  if (players.length !== n) {
    throw new RuleError('INVALID_SETUP', `${config.mode} needs exactly ${n} players.`);
  }
  if (new Set(players).size !== n || players.some((p) => typeof p !== 'string' || p === '')) {
    throw new RuleError('INVALID_SETUP', 'Player ids must be unique non-empty strings.');
  }
  // THIRTY is a two-sided lead game (§9.3); it is not defined for THREE (see DECISIONS R-017).
  if (config.rules.variant === 'THIRTY' && config.mode === 'THREE') {
    throw new RuleError('VARIANT_NOT_SUPPORTED', 'The 30-point variant is for 2 or 4 players.');
  }
  const first = nextInt(hashSeed(seed), n);
  const sides = sideCount(config.mode);
  return {
    config: structuredClone(config),
    players: [...players],
    seed,
    rng: first.state,
    phase: 'NOT_STARTED',
    dealIndex: -1,
    dealer: first.value,
    bidder: nextSeat(config.mode, first.value),
    turn: nextSeat(config.mode, first.value),
    bid: null,
    half: 1,
    redeals: 0,
    hands: Array.from({ length: n }, () => []),
    stock: [],
    reserves: [],
    floorFaceDown: false,
    loose: [],
    houses: [],
    nextHouseNo: 1,
    captured: Array.from({ length: sides }, () => []),
    seeps: [],
    lastCapturer: null,
    plays: 0,
    lead: 0,
    totals: Array.from({ length: sides }, () => 0),
    baazisWon: Array.from({ length: sides }, () => 0),
    history: [],
    winner: null,
  };
}

/** Shuffles and deals 4 to the bidder + 4 face down to the floor, redealing void hands (§3.1–3.5). */
export function startDealWithEvents(state: MatchState): ApplyResult {
  if (state.phase !== 'NOT_STARTED' && state.phase !== 'DEAL_SCORED') {
    throw new RuleError('WRONG_PHASE', `Cannot start a deal during ${state.phase}.`);
  }
  const s = structuredClone(state);
  const mode = s.config.mode;
  const n = seatCount(mode);
  const events: GameEvent[] = [];
  s.dealIndex += 1;
  s.bidder = nextSeat(mode, s.dealer);
  s.redeals = 0;
  events.push({ type: 'DEAL_STARTED', dealIndex: s.dealIndex, dealer: s.dealer, bidder: s.bidder });

  for (;;) {
    const shuffled = shuffle(fullDeck(), s.rng);
    s.rng = shuffled.state;
    const deck = shuffled.value;
    const bidderHand = deck.slice(0, 4);
    const floor = deck.slice(4, 8);
    s.hands = Array.from({ length: n }, (_, seat) => (seat === s.bidder ? bidderHand : []));
    s.loose = floor;
    s.stock = deck.slice(8);
    events.push(
      { type: 'DEALT', seat: s.bidder, cardIds: [...bidderHand], count: 4 },
      { type: 'FLOOR_DEALT', cardIds: [...floor], count: 4, faceDown: true },
    );
    // §9.3 THIRTY: 10♦ or 9♠ among the floor cards → full redeal by the same dealer.
    if (s.config.rules.variant === 'THIRTY' && floor.some((c) => c === '10D' || c === '9S')) {
      events.push({
        type: 'REDEAL',
        dealer: s.dealer,
        bidder: s.bidder,
        shownHand: [],
        reason: 'FLOOR_POINT_CARD',
        shownFloor: [...floor],
        redeals: s.redeals,
        dealerChanged: false,
      });
      continue;
    }
    if (bidderHand.some((c) => value(c) >= MIN_HOUSE_VALUE)) break;

    // §3.5 void deal: the hand is shown and the same dealer redeals.
    s.redeals += 1;
    const max = s.config.rules.maxRedeals;
    const dealerChanged = max !== null && s.redeals > max;
    events.push({
      type: 'REDEAL',
      dealer: s.dealer,
      bidder: s.bidder,
      shownHand: [...bidderHand],
      reason: 'VOID_HAND',
      shownFloor: [],
      redeals: s.redeals,
      dealerChanged,
    });
    if (dealerChanged) {
      s.dealer = nextSeat(mode, s.dealer);
      s.bidder = nextSeat(mode, s.dealer);
      s.redeals = 0;
    }
  }

  s.phase = 'BIDDING';
  s.turn = s.bidder;
  s.bid = null;
  s.half = 1;
  s.reserves = [];
  s.floorFaceDown = true;
  s.houses = [];
  s.nextHouseNo = 1;
  s.captured = Array.from({ length: sideCount(mode) }, () => []);
  s.seeps = [];
  s.lastCapturer = null;
  s.plays = 0;
  events.push({ type: 'TURN', seat: s.turn });
  return { state: s, events };
}

export function startDeal(state: MatchState): MatchState {
  return startDealWithEvents(state).state;
}

/** TWO only: each player picks up a reserve hand; loose cards stay on the floor (§10). */
export function startSecondHalfWithEvents(state: MatchState): ApplyResult {
  if (state.phase !== 'HALF_BREAK') {
    throw new RuleError('WRONG_PHASE', `Cannot start the second half during ${state.phase}.`);
  }
  const s = structuredClone(state);
  const events: GameEvent[] = [];
  const order: Seat[] = [s.bidder, s.dealer];
  order.forEach((seat, i) => {
    const reserve = s.reserves[i] ?? [];
    s.hands[seat] = [...reserve];
    events.push({ type: 'RESERVE_PICKED', seat, cardIds: [...reserve], count: reserve.length });
  });
  s.reserves = [];
  s.half = 2;
  const hand = s.hands[s.turn] ?? [];
  if (s.config.rules.rebidSecondHalf && hand.some((c) => value(c) >= MIN_HOUSE_VALUE)) {
    s.phase = 'BIDDING';
    s.bid = null;
  } else {
    s.phase = 'PLAYING';
  }
  events.push({ type: 'TURN', seat: s.turn });
  return { state: s, events };
}

export function startSecondHalf(state: MatchState): MatchState {
  return startSecondHalfWithEvents(state).state;
}

/** Hand size in the DRAW deal style (§3.8). */
const DRAW_HAND_SIZE = 4;

/** §3.8 DRAW: one card from the draw pile to `seat`, if any are left. */
function drawOne(s: MatchState, seat: Seat, events: GameEvent[]): void {
  const cards = s.stock.splice(0, 1);
  if (cards.length === 0) return;
  s.hands[seat]?.push(...cards);
  events.push({ type: 'DEALT', seat, cardIds: cards, count: cards.length });
}

/**
 * §3.8 DRAW: after the opening move the bidder refills to 4, then every other player gets 4 counterclockwise.
 * The rest of the deck stays face down as the draw pile.
 */
function dealDrawHands(s: MatchState, events: GameEvent[]): void {
  const n = seatCount(s.config.mode);
  for (let i = 0; i < n; i += 1) {
    const seat = (s.bidder + i) % n;
    const give = Math.max(0, DRAW_HAND_SIZE - (s.hands[seat]?.length ?? 0));
    const cards = s.stock.splice(0, give);
    if (cards.length !== give) invariantFailure('deck ran out while dealing');
    s.hands[seat]?.push(...cards);
    events.push({ type: 'DEALT', seat, cardIds: cards, count: cards.length });
  }
}

/** §3.7: deal the rest of the deck in packets of 4 counterclockwise from the bidder. */
function dealRest(s: MatchState, events: GameEvent[]): void {
  const mode = s.config.mode;
  if (s.config.rules.dealStyle === 'DRAW') {
    dealDrawHands(s, events);
    return;
  }
  const n = seatCount(mode);
  const full = HAND_SIZE[mode];
  const need = s.hands.map((hand, seat) => (seat === s.bidder ? full - 1 : full) - hand.length);
  let seat = s.bidder;
  while (need.some((x) => x > 0)) {
    const give = Math.min(4, need[seat] ?? 0);
    if (give > 0) {
      const cards = s.stock.splice(0, give);
      if (cards.length !== give) invariantFailure('deck ran out while dealing');
      s.hands[seat]?.push(...cards);
      need[seat] = (need[seat] ?? 0) - give;
      events.push({ type: 'DEALT', seat, cardIds: cards, count: cards.length });
    }
    seat = (seat + 1) % n;
  }
  if (mode === 'TWO') {
    s.reserves = [s.stock.splice(0, RESERVE_SIZE), s.stock.splice(0, RESERVE_SIZE)];
    events.push({ type: 'RESERVES_DEALT', counts: s.reserves.map((r) => r.length) });
  }
  if (s.stock.length !== 0) invariantFailure('cards left in the deck after dealing');
}

function seepKind(s: MatchState, wasDealOpening: boolean, handsEmpty: boolean): SeepKind {
  if (wasDealOpening) return 'FIRST';
  if (handsEmpty) {
    const finalPlay = s.config.mode !== 'TWO' || s.half === 2;
    if (finalPlay || s.config.rules.firstHalfLastSeepIsLastPlay) return 'LAST';
  }
  return 'NORMAL';
}

/** §6 seepTakesPile: the sweeper takes the whole captured pile of the player who played just before them. */
function takePreviousPile(s: MatchState, seat: Seat, events: GameEvent[]): void {
  const mode = s.config.mode;
  const n = seatCount(mode);
  const fromSide = sideOf(mode, (seat + n - 1) % n);
  const toSide = sideOf(mode, seat);
  const pile = s.captured[fromSide] ?? [];
  if (fromSide === toSide || pile.length === 0) return;
  const cardIds = [...pile];
  s.captured[fromSide] = [];
  s.captured[toSide]?.push(...cardIds);
  events.push({ type: 'PILE_TAKEN', seat, fromSide, toSide, cardIds });
}

function applyPlay(
  s: MatchState,
  seat: Seat,
  move: PlayMove,
  res: PlayResolution,
  events: GameEvent[],
): void {
  const mode = s.config.mode;
  const rules = s.config.rules;
  const side = sideOf(mode, seat);
  const wasOpening = s.phase === 'OPENING';
  const wasDealOpening = wasOpening && s.half === 1;

  s.hands[seat] = (s.hands[seat] ?? []).filter((c) => c !== move.cardId);
  s.loose = [...res.loose];
  s.houses = structuredClone(res.houses);
  s.nextHouseNo = res.nextHouseNo;
  s.plays += 1;
  events.push(...structuredClone(res.events));

  if (res.isCapture) {
    const cardIds = [move.cardId, ...res.capturedFloorCards];
    s.captured[side]?.push(...cardIds);
    s.lastCapturer = side;
    events.push({
      type: 'CAPTURED',
      seat,
      side,
      cardId: move.cardId,
      looseCardIds: [...res.capturedLoose],
      houseIds: [...res.capturedHouseIds],
      cardIds,
    });
  }

  if (wasOpening) {
    if (wasDealOpening) dealRest(s, events);
    s.phase = 'PLAYING';
  } else if (rules.dealStyle === 'DRAW') {
    // §3.8: every play is followed by a draw, so hands stay at 4 until the draw pile runs out.
    drawOne(s, seat, events);
  }

  const handsEmpty = s.hands.every((h) => h.length === 0);
  if (res.isCapture && s.loose.length === 0 && s.houses.length === 0) {
    const kind = seepKind(s, wasDealOpening, handsEmpty);
    // THIRTY (§9.3): a seep scores the capture value of the sweeping card, on every play.
    // §6 seepTakesPile: no seep points; the sweeper takes the previous player's pile instead.
    const points = rules.seepTakesPile
      ? 0
      : rules.variant === 'THIRTY'
        ? value(move.cardId)
        : kind === 'FIRST'
          ? rules.seepFirstPlay
          : kind === 'LAST'
            ? rules.seepLastPlay
            : rules.seepValue;
    s.seeps.push({ seat, side, cardId: move.cardId, points, kind, play: s.plays, half: s.half });
    events.push({ type: 'SEEP', seat, side, cardId: move.cardId, points, kind });
    if (rules.seepTakesPile) takePreviousPile(s, seat, events);
  }

  s.turn = nextSeat(mode, seat);
  if (!handsEmpty) {
    events.push({ type: 'TURN', seat: s.turn });
    return;
  }

  if (s.houses.length > 0) invariantFailure('a house survived until every hand was empty');
  if (s.stock.length > 0) invariantFailure('hands ran out before the draw pile');
  if (mode === 'TWO' && s.half === 1 && rules.dealStyle !== 'DRAW') {
    s.phase = 'HALF_BREAK';
    events.push({ type: 'HALF_ENDED', looseCardIds: [...s.loose] });
    return;
  }
  endDeal(s, events);
}

/** §8: leftovers to the last capturer (or the dealer's side), then score and settle the deal. */
function endDeal(s: MatchState, events: GameEvent[]): void {
  const mode = s.config.mode;
  if (s.loose.length > 0) {
    const reason = s.lastCapturer === null ? 'DEALER' : 'LAST_CAPTURER';
    const side = s.lastCapturer ?? sideOf(mode, s.dealer);
    const cardIds = [...s.loose];
    s.captured[side]?.push(...cardIds);
    s.loose = [];
    events.push({ type: 'LEFTOVER_COLLECTED', side, cardIds, reason });
  }
  const settlement = settleDeal(s, scoreDeal(s));
  s.lead = settlement.lead;
  s.totals = settlement.totals;
  s.baazisWon = settlement.baazisWon;
  s.history.push(settlement.result);
  s.dealer = settlement.result.nextDealer;
  s.bidder = nextSeat(mode, s.dealer);
  events.push({ type: 'DEAL_ENDED', result: structuredClone(settlement.result) });
  if (settlement.result.baaziWinner !== null && settlement.result.baaziReason !== null) {
    events.push({
      type: 'BAAZI_WON',
      side: settlement.result.baaziWinner,
      reason: settlement.result.baaziReason,
      baazisWon: [...s.baazisWon],
    });
  }
  if (settlement.winner !== null) {
    s.winner = settlement.winner;
    s.phase = 'MATCH_OVER';
    events.push({ type: 'MATCH_ENDED', winner: settlement.winner });
  } else {
    s.phase = 'DEAL_SCORED';
  }
}

/** Applies a validated move. Throws `RuleError` if the move is illegal. Never mutates `state`. */
export function applyMove(state: MatchState, playerId: PlayerId, move: Move): ApplyResult {
  const checked = checkMove(state, playerId, move);
  if (!checked.ok) throw new RuleError(checked.code, checked.message);
  const { seat, resolution } = checked.value;
  const s = structuredClone(state);
  const events: GameEvent[] = [];
  if (move.type === 'BID') {
    s.bid = move.value;
    s.phase = 'OPENING';
    events.push({ type: 'BID_MADE', seat, value: move.value });
    if (s.floorFaceDown) {
      s.floorFaceDown = false;
      events.push({ type: 'FLOOR_REVEALED', cardIds: [...s.loose] });
    }
    events.push({ type: 'TURN', seat });
  } else if (resolution) {
    applyPlay(s, seat, move, resolution, events);
  }
  return { state: s, events };
}

/** Advances through automatic phase transitions (deal start, second half). */
export function advance(state: MatchState): MatchState {
  if (state.phase === 'NOT_STARTED' || state.phase === 'DEAL_SCORED') return startDeal(state);
  if (state.phase === 'HALF_BREAK') return startSecondHalf(state);
  return state;
}

/** Rebuilds a match from seed + moves (§12). Deal starts and half breaks are applied automatically. */
export function replay(
  config: MatchConfig,
  players: PlayerId[],
  seed: string,
  moves: readonly ReplayStep[],
): MatchState {
  let state = advance(createMatch(config, players, seed));
  for (const step of moves) {
    state = advance(state);
    state = applyMove(state, step.playerId, step.move).state;
  }
  return state;
}
