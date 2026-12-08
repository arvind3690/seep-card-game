import {
  applyMove,
  createMatch,
  createMatchConfig,
  fullDeck,
  getLegalMoves,
  hashSeed,
  nextUint32,
  redactFor,
  sideCount,
  startDealWithEvents,
  startSecondHalfWithEvents,
  validateMove,
  value,
  type CardId,
  type House,
  type MatchState,
  type TableMode,
} from '@seep/shared';
import { describe, expect, it } from 'vitest';
import { decideBotMove, emptyMemory, rememberEvents, type BotMemory } from '../src/bots';
import { determinize } from '../src/bots/hard';
import { canPartition, chanceHolds, knowledgeConsistent, seepValues } from '../src/bots/knowledge';
import { chooseMedium } from '../src/bots/medium';

function rng(seed: string): () => number {
  let state = hashSeed(seed);
  return () => {
    const r = nextUint32(state);
    state = r.state;
    return r.value / 2 ** 32;
  };
}

type Position = { state: MatchState; memory: BotMemory };

/** Plays random legal moves and yields every decision point with the public memory at that time. */
function* positions(
  mode: TableMode,
  seed: string,
  maxDeals = 2,
): Generator<{ state: MatchState; memory: BotMemory }> {
  const n = mode === 'FOUR' ? 4 : mode === 'THREE' ? 3 : 2;
  const players = Array.from({ length: n }, (_, i) => `p${i}`);
  const random = rng(seed);
  let s = createMatch(createMatchConfig(mode), players, seed);
  let memory = emptyMemory(sideCount(mode));
  while (s.phase !== 'MATCH_OVER' && s.history.length < maxDeals) {
    if (s.phase === 'NOT_STARTED' || s.phase === 'DEAL_SCORED') {
      const r = startDealWithEvents(s);
      s = r.state;
      memory = rememberEvents(memory, r.events);
      continue;
    }
    if (s.phase === 'HALF_BREAK') {
      const r = startSecondHalfWithEvents(s);
      s = r.state;
      memory = rememberEvents(memory, r.events);
      continue;
    }
    yield { state: s, memory };
    const pid = players[s.turn] ?? '';
    const moves = getLegalMoves(s, pid);
    const r = applyMove(s, pid, moves[Math.floor(random() * moves.length)] ?? (moves[0] as never));
    s = r.state;
    memory = rememberEvents(memory, r.events);
  }
}

/** A hand-built TWO position (p0 to play, mid-deal); every other card counts as captured by side 1. */
function position(input: { hand: CardId[]; opp: CardId[]; loose: CardId[]; houses?: House[] }): {
  state: MatchState;
  memory: BotMemory;
} {
  const base = createMatch(createMatchConfig('TWO'), ['p0', 'p1'], 'pos');
  const houses = input.houses ?? [];
  const used = new Set([
    ...input.hand,
    ...input.opp,
    ...input.loose,
    ...houses.flatMap((h) => h.cardIds),
  ]);
  const rest = fullDeck().filter((c) => !used.has(c));
  const state: MatchState = {
    ...base,
    phase: 'PLAYING',
    dealIndex: 0,
    dealer: 1,
    bidder: 0,
    turn: 0,
    bid: 9,
    half: 2,
    hands: [input.hand, input.opp],
    stock: [],
    reserves: [],
    floorFaceDown: false,
    loose: input.loose,
    houses,
    nextHouseNo: 5,
    plays: 10,
    captured: [[], rest],
  };
  return { state, memory: { capturedBySide: [[], rest] } };
}

const view = (p: { state: MatchState; memory: BotMemory }, pid = 'p0') => ({
  view: redactFor(p.state, pid),
  memory: p.memory,
});

describe('bot knowledge helpers', () => {
  it('partitions floors into equal sums', () => {
    expect(canPartition([4, 5, 9], 9)).toBe(true);
    expect(canPartition([3, 3, 3, 3], 6)).toBe(true);
    expect(canPartition([10, 7], 17)).toBe(true);
    expect(canPartition([10, 7], 10)).toBe(false);
    expect(seepValues(['4C', '5D'], [])).toEqual([9]);
    expect(seepValues(['10H', '7D'], [])).toEqual([]);
    const house: House = {
      id: 'h1',
      cardIds: ['6S', '5S'],
      value: 11,
      owners: ['p1'],
      cemented: false,
    };
    expect(seepValues(['AH', 'KD'], [house])).toEqual([]);
    expect(seepValues(['8H', '3D'], [house])).toEqual([11]);
  });

  it('computes holding odds', () => {
    expect(chanceHolds(0, 5, 20)).toBe(0);
    expect(chanceHolds(4, 0, 20)).toBe(0);
    expect(chanceHolds(1, 20, 20)).toBe(1);
    expect(chanceHolds(1, 1, 4)).toBeCloseTo(0.25);
  });
});

describe('bots on random positions', () => {
  for (const mode of ['TWO', 'THREE', 'FOUR'] as const) {
    it(`${mode}: memory stays consistent and every level plays legal moves`, async () => {
      let checked = 0;
      for (const p of positions(mode, `legal-${mode}`)) {
        const pid = p.state.players[p.state.turn] ?? '';
        const input = view(p, pid);
        expect(knowledgeConsistent(input.view, input.memory)).toBe(true);
        if (checked % 7 === 0) {
          for (const level of ['easy', 'medium', 'hard'] as const) {
            const move = await decideBotMove(input, level, {
              random: rng(`${checked}`),
              iterations: 3,
            });
            expect(validateMove(p.state, pid, move)).toEqual({ ok: true });
          }
        }
        checked += 1;
      }
      expect(checked).toBeGreaterThan(40);
    }, 60_000);
  }

  it('determinized worlds look exactly like the real game from the bot’s seat', () => {
    let worlds = 0;
    for (const p of positions('FOUR', 'determinize', 1)) {
      if (p.state.phase === 'BIDDING') continue;
      const pid = p.state.players[p.state.turn] ?? '';
      const input = view(p, pid);
      const world = determinize(input, rng(`w${worlds}`));
      expect(world).not.toBeNull();
      if (!world) continue;
      const again = redactFor(world, pid);
      expect(again.hand).toEqual(input.view.hand);
      expect(again.floor).toEqual(input.view.floor);
      expect(again.players).toEqual(input.view.players);
      expect(again.stockCount).toBe(input.view.stockCount);
      expect(again.legalMoves).toEqual(input.view.legalMoves);
      const all = [
        ...world.hands.flat(),
        ...world.stock,
        ...world.reserves.flat(),
        ...world.loose,
        ...world.houses.flatMap((h) => h.cardIds),
        ...world.captured.flat(),
      ];
      expect(new Set(all).size).toBe(52);
      for (const house of world.houses) {
        for (const owner of house.owners) {
          const seat = world.players.indexOf(owner);
          expect(world.hands[seat]?.some((c) => value(c) === house.value)).toBe(true);
        }
      }
      worlds += 1;
    }
    expect(worlds).toBeGreaterThan(20);
  });

  it('never depends on hidden cards: reshuffled opponent hands → same move', async () => {
    const gen = positions('FOUR', 'hidden', 1);
    let p: Position | undefined = gen.next().value ?? undefined;
    while (
      p &&
      (p.state.phase !== 'PLAYING' || p.state.hands.filter((h) => h.length > 2).length < 4)
    ) {
      p = gen.next().value ?? undefined;
    }
    if (!p) throw new Error('no position');
    const me = p.state.turn;
    const pid = p.state.players[me] ?? '';
    // Deal the other three hands' cards out again (same counts): only hidden information changes.
    const others = p.state.hands.flatMap((h, seat) => (seat === me ? [] : h)).reverse();
    const shuffled = structuredClone(p.state);
    shuffled.hands = shuffled.hands.map((h, seat) =>
      seat === me ? h : others.splice(0, h.length),
    );
    expect(shuffled.hands).not.toEqual(p.state.hands);
    const a = { view: redactFor(p.state, pid), memory: p.memory };
    const b = { view: redactFor(shuffled, pid), memory: p.memory };
    expect(b.view).toEqual(a.view);
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const ma = await decideBotMove(a, level, { random: rng('same'), iterations: 10 });
      const mb = await decideBotMove(b, level, { random: rng('same'), iterations: 10 });
      expect(mb).toEqual(ma);
    }
  });
});

describe('medium tactics', () => {
  it('takes a seep when it can', () => {
    const p = position({ hand: ['9H', '2C', 'KD'], opp: ['3H', '6C', 'JD'], loose: ['4C', '5D'] });
    const move = chooseMedium(view(p), rng('a'));
    expect(move).toMatchObject({ type: 'CAPTURE', cardId: '9H' });
  });

  it('does not leave a floor the next player can sweep', () => {
    // Throwing 2♣ onto 10♥ leaves 12 (any queen sweeps it); throwing 7♦ leaves 10 + 7, which no single card sweeps.
    const p = position({ hand: ['2C', '7D', '8C'], opp: ['QD', '3H', 'JC'], loose: ['10H'] });
    const move = chooseMedium(view(p), rng('b'));
    expect(move.type).toBe('THROW');
    expect(move.type === 'THROW' && move.cardId).not.toBe('2C');
  });

  it('prefers capturing the 10♦ over a pointless card', () => {
    const p = position({
      hand: ['10C', '3S', '4H'],
      opp: ['QD', '6H', 'JC'],
      loose: ['10D', 'AS', '8D', '7H'],
    });
    const move = chooseMedium(view(p), rng('c'));
    expect(move).toMatchObject({ type: 'CAPTURE', cardId: '10C' });
  });
});

describe('hard bot', () => {
  it('finds the seep and answers within its time budget', async () => {
    const p = position({
      hand: ['9H', '2C', 'KD', '6S', '3C'],
      opp: ['3H', '6C', 'JD', '8H', 'AC'],
      loose: ['4C', '5D'],
    });
    const t0 = performance.now();
    const move = await decideBotMove(view(p), 'hard', { random: rng('h'), budgetMs: 300 });
    expect(performance.now() - t0).toBeLessThan(1500);
    expect(move).toMatchObject({ type: 'CAPTURE', cardId: '9H' });
  });

  it('stays under 1.5 s with the default budget on an early, wide-open position', async () => {
    const start = positions('FOUR', 'budget', 1);
    let p: Position | undefined = start.next().value ?? undefined;
    while (
      p &&
      (p.state.phase === 'BIDDING' ||
        getLegalMoves(p.state, p.state.players[p.state.turn] ?? '').length < 3)
    ) {
      p = start.next().value ?? undefined;
    }
    if (!p) throw new Error('no position');
    const t0 = performance.now();
    await decideBotMove(view(p, p.state.players[p.state.turn]), 'hard', { random: rng('b') });
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});

describe('bot memory with pile-taking seeps (2/3 players)', () => {
  it('moves the swept player’s pile to the sweeper', () => {
    let memory = emptyMemory(2);
    memory = rememberEvents(memory, [
      {
        type: 'CAPTURED',
        seat: 1,
        side: 1,
        cardId: 'KS',
        looseCardIds: [],
        houseIds: [],
        cardIds: ['KS', 'KD'],
      },
      {
        type: 'CAPTURED',
        seat: 0,
        side: 0,
        cardId: '5S',
        looseCardIds: [],
        houseIds: [],
        cardIds: ['5S', '5D'],
      },
      { type: 'PILE_TAKEN', seat: 0, fromSide: 1, toSide: 0, cardIds: ['KS', 'KD'] },
    ]);
    expect(memory.capturedBySide[1]).toEqual([]);
    expect(memory.capturedBySide[0]).toEqual(['5S', '5D', 'KS', 'KD']);
  });
});
