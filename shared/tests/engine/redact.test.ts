/**
 * §13.18 / CLAUDE.md rule 2: no player view contains another player's hand, the deck order or face-down cards.
 */
import { describe, expect, it } from 'vitest';
import {
  SPECTATOR,
  applyMove,
  createMatch,
  createMatchConfig,
  getLegalMoves,
  redactEventsFor,
  redactFor,
  startDealWithEvents,
  type CardId,
  type GameEvent,
  type MatchState,
  type TableMode,
} from '../../src/engine';
import { playersFor, randomPlayout, CLASSIC } from './helpers';

function hiddenFrom(state: MatchState, seat: number | null): Set<CardId> {
  const hidden = new Set<CardId>([...state.stock, ...state.reserves.flat()]);
  state.hands.forEach((hand, s) => {
    if (s !== seat) hand.forEach((c) => hidden.add(c));
  });
  if (state.floorFaceDown) state.loose.forEach((c) => hidden.add(c));
  return hidden;
}

function assertNoLeak(state: MatchState, viewerSeat: number | null): void {
  const viewer = viewerSeat === null ? SPECTATOR : (state.players[viewerSeat] as string);
  const view = redactFor(state, viewer);
  // History holds earlier deals' public score sheets, whose card ids may be in this deal's hands.
  const { history, ...current } = view;
  expect(history).toHaveLength(state.history.length);
  const json = JSON.stringify(current);
  for (const card of hiddenFrom(state, viewerSeat)) {
    expect(json.includes(`"${card}"`), `${String(viewer)} sees ${card}`).toBe(false);
  }
  expect(json).not.toContain('"stock"');
  expect(json).not.toContain('"reserves"');
  expect(json).not.toContain('"rng"');
  expect(json).not.toContain('"seed"');
  if (viewerSeat === null) {
    expect(view.hand).toEqual([]);
    expect(view.viewerSeat).toBeNull();
    expect(view.legalMoves).toEqual([]);
  } else {
    expect(view.hand).toEqual(state.hands[viewerSeat]);
    if (viewerSeat !== state.turn) expect(view.legalMoves).toEqual([]);
    else expect(view.legalMoves).toEqual(getLegalMoves(state, viewer));
  }
  expect(view.players.map((p) => p.handCount)).toEqual(state.hands.map((h) => h.length));
}

function assertEventsNoLeak(state: MatchState, events: GameEvent[], seat: number | null): void {
  const viewer = seat === null ? SPECTATOR : (state.players[seat] as string);
  for (const e of redactEventsFor(state, events, viewer)) {
    if ((e.type === 'DEALT' || e.type === 'RESERVE_PICKED') && e.seat !== seat) {
      expect(e.cardIds).toEqual([]);
      expect(e.count).toBeGreaterThan(0);
    }
    if (e.type === 'FLOOR_DEALT' && e.faceDown) expect(e.cardIds).toEqual([]);
  }
}

describe.each(['FOUR', 'THREE', 'TWO'] as TableMode[])('%s redaction', (mode) => {
  it('hides the floor while bidding and other hands always', () => {
    const { state, events } = startDealWithEvents(
      createMatch(createMatchConfig(mode), playersFor(mode), `redact-${mode}`),
    );
    const view = redactFor(state, state.players[state.bidder] as string);
    expect(view.floor.loose).toEqual([]);
    expect(view.floor.faceDownCount).toBe(4);
    expect(view.hand).toHaveLength(4);
    expect(view.legalMoves.every((m) => m.type === 'BID')).toBe(true);
    expect(view.stockCount).toBe(44);
    for (let seat = 0; seat < state.players.length; seat++) {
      assertNoLeak(state, seat);
      assertEventsNoLeak(state, events, seat);
    }
    assertNoLeak(state, null);
    assertEventsNoLeak(state, events, null);
    const own = redactEventsFor(state, events, state.players[state.bidder] as string);
    expect(own.find((e) => e.type === 'DEALT')).toMatchObject({ seat: state.bidder });
    expect((own.find((e) => e.type === 'DEALT') as { cardIds: CardId[] }).cardIds).toHaveLength(4);
  });

  it('never leaks across a full random match', () => {
    let checked = 0;
    randomPlayout({
      mode,
      seed: `leak-${mode}`,
      moveSeed: 7,
      deals: 2,
      onMove: (before, after) => {
        for (const s of [before, after.state]) {
          for (let seat = 0; seat < s.players.length; seat++) assertNoLeak(s, seat);
          assertNoLeak(s, null);
        }
        for (let seat = 0; seat < before.players.length; seat++) {
          assertEventsNoLeak(before, after.events, seat);
        }
        checked += 1;
      },
    });
    expect(checked).toBeGreaterThan(40);
  });
});

describe('reserve hands', () => {
  it('reports reserve counts per player, not cards', () => {
    let s = startDealWithEvents(
      createMatch(createMatchConfig('TWO', CLASSIC), playersFor('TWO'), 'res'),
    ).state;
    for (let i = 0; i < 2; i++) {
      const pid = s.players[s.turn] as string;
      s = applyMove(s, pid, getLegalMoves(s, pid)[0] as never).state;
    }
    const view = redactFor(s, 'p0');
    expect(view.players.map((p) => p.reserveCount)).toEqual([12, 12]);
    expect(redactFor(s, 'nobody').viewerSeat).toBeNull();
  });
});
