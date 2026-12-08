import { expect } from 'vitest';
import {
  SeededRng,
  advance,
  allCards,
  applyMove,
  createMatch,
  createMatchConfig,
  getLegalMoves,
  seatCount,
  sideCount,
  validateMove,
  value,
  type ApplyResult,
  type CardId,
  type MatchState,
  type Move,
  type Phase,
  type ReplayStep,
  type RuleConfig,
  type RuleErrorCode,
  type TableMode,
} from '../../src/engine';

/** The original 2/3-player rules (full hands, reserves, seep points), still used by configs stored before R-020. */
export const CLASSIC: Partial<RuleConfig> = { dealStyle: 'PACKETS', seepTakesPile: false };

export const PLAYER_IDS = ['p0', 'p1', 'p2', 'p3'] as const;

export function playersFor(mode: TableMode): string[] {
  return PLAYER_IDS.slice(0, seatCount(mode));
}

export interface HouseSpec {
  id?: string;
  cards: CardId[];
  value: number;
  /** Owner seats. */
  owners: number[];
  cemented?: boolean;
}

export interface ScenarioOptions {
  mode?: TableMode;
  rules?: Partial<RuleConfig>;
  hands: CardId[][];
  loose?: CardId[];
  houses?: HouseSpec[];
  turn?: number;
  dealer?: number;
  phase?: Phase;
  bid?: number | null;
  half?: 1 | 2;
  plays?: number;
  captured?: CardId[][];
  lastCapturer?: number | null;
  reserves?: CardId[][];
  lead?: number;
  totals?: number[];
}

/** Builds a mid-deal position by hand. Card conservation is not enforced for scenarios. */
export function scenario(o: ScenarioOptions): MatchState {
  const mode = o.mode ?? 'FOUR';
  const n = seatCount(mode);
  const players = playersFor(mode);
  const base = createMatch(createMatchConfig(mode, o.rules), players, 'scenario');
  const turn = o.turn ?? 0;
  const dealer = o.dealer ?? (turn + n - 1) % n;
  const houses = (o.houses ?? []).map((h, i) => ({
    id: h.id ?? `h${i + 1}`,
    cardIds: h.cards,
    value: h.value,
    owners: h.owners.map((s) => players[s] as string),
    cemented: h.cemented ?? false,
  }));
  return {
    ...base,
    phase: o.phase ?? 'PLAYING',
    dealIndex: 0,
    dealer,
    bidder: (dealer + 1) % n,
    turn,
    bid: o.bid ?? null,
    half: o.half ?? 1,
    hands: o.hands.map((h) => [...h]),
    stock: [],
    reserves: o.reserves ?? [],
    floorFaceDown: false,
    loose: o.loose ?? [],
    houses,
    nextHouseNo: houses.length + 1,
    captured: o.captured ?? Array.from({ length: sideCount(mode) }, () => []),
    seeps: [],
    lastCapturer: o.lastCapturer ?? null,
    plays: o.plays ?? 10,
    lead: o.lead ?? 0,
    totals: o.totals ?? base.totals,
  };
}

export function play(state: MatchState, seat: number, move: Move): ApplyResult {
  return applyMove(state, state.players[seat] as string, move);
}

export function legal(state: MatchState, seat: number = state.turn): Move[] {
  return getLegalMoves(state, state.players[seat] as string);
}

export function expectRejected(
  state: MatchState,
  seat: number,
  move: Move,
  code: RuleErrorCode,
): void {
  const result = validateMove(state, state.players[seat] as string, move);
  expect(result).toMatchObject({ ok: false, code });
  expect(() => play(state, seat, move)).toThrowError(expect.objectContaining({ code }));
}

export function expectAccepted(state: MatchState, seat: number, move: Move): void {
  expect(validateMove(state, state.players[seat] as string, move)).toEqual({ ok: true });
}

/** Sorted card ids, for order-insensitive comparisons. */
export function sorted(ids: readonly string[]): string[] {
  return [...ids].sort();
}

export function checkInvariants(state: MatchState): void {
  const cards = allCards(state);
  expect(cards).toHaveLength(52);
  expect(new Set(cards).size).toBe(52);
  const values = state.houses.map((h) => h.value);
  expect(new Set(values).size).toBe(values.length);
  const maxHouses = state.config.rules.maxHouses ?? null;
  if (maxHouses !== null) expect(state.houses.length).toBeLessThanOrEqual(maxHouses);
  for (const house of state.houses) {
    expect(house.value).toBeGreaterThanOrEqual(9);
    expect(house.value).toBeLessThanOrEqual(13);
    expect(house.cardIds.length).toBeGreaterThanOrEqual(2);
    expect(house.owners.length).toBeGreaterThan(0);
    expect(state.loose.some((c) => value(c) === house.value)).toBe(false);
    for (const owner of house.owners) {
      const hand = state.hands[state.players.indexOf(owner)] ?? [];
      expect(hand.some((c) => value(c) === house.value)).toBe(true);
    }
  }
}

export interface PlayoutOptions {
  mode: TableMode;
  seed: string;
  moveSeed: number;
  rules?: Partial<RuleConfig>;
  /** Stop after this many completed deals (default: play the whole match). */
  deals?: number;
  onMove?: (before: MatchState, after: ApplyResult, move: Move) => void;
}

export interface PlayoutResult {
  state: MatchState;
  steps: ReplayStep[];
  deals: number;
}

/** Plays random legal moves. */
export function randomPlayout(o: PlayoutOptions): PlayoutResult {
  const config = createMatchConfig(o.mode, o.rules);
  const players = playersFor(o.mode);
  const rng = new SeededRng(o.moveSeed);
  let state = createMatch(config, players, o.seed);
  const steps: ReplayStep[] = [];
  let deals = 0;
  for (;;) {
    state = advance(state);
    const playerId = state.players[state.turn] as string;
    const moves = getLegalMoves(state, playerId);
    if (moves.length === 0) throw new Error(`No legal moves in phase ${state.phase}`);
    const move = rng.pick(moves);
    const result = applyMove(state, playerId, move);
    o.onMove?.(state, result, move);
    steps.push({ playerId, move });
    state = result.state;
    if (state.phase === 'DEAL_SCORED' || state.phase === 'MATCH_OVER') {
      deals += 1;
      if (state.phase === 'MATCH_OVER' || (o.deals !== undefined && deals >= o.deals)) break;
    }
  }
  return { state, steps, deals };
}
