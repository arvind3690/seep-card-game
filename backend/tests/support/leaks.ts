import { isCardId, type GameEventsPayload, type PublicMatchView } from '@seep/shared';
import { SPECTATOR_CHANNEL, USER_CHANNEL } from '../../src/realtime/room-model';
import type { ObservedEmit } from './harness';

/** Keys of the authoritative MatchState that must never appear in any payload. */
const SECRET_KEYS = new Set([
  'stock',
  'reserves',
  'rng',
  'seed',
  'hands',
  'captured',
  'floorFaceDown',
]);

function collect(
  value: unknown,
  skipKeys: Set<string>,
  cards: Set<string>,
  keys: Set<string>,
): void {
  if (Array.isArray(value)) {
    for (const item of value) collect(item, skipKeys, cards, keys);
  } else if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      keys.add(k);
      if (!skipKeys.has(k)) collect(v, skipKeys, cards, keys);
    }
  } else if (isCardId(value)) {
    cards.add(value);
  }
}

/** Which seat (or spectators: null) an emit on this channel is addressed to; undefined for room-wide channels. */
function recipientSeat(emit: ObservedEmit): number | null | undefined {
  const room = emit.room;
  if (emit.channel === SPECTATOR_CHANNEL(room.code)) return null;
  const seat = room.seats.findIndex(
    (s) => s.userId && USER_CHANNEL(room.code, s.userId) === emit.channel,
  );
  return seat === -1 ? undefined : seat;
}

/** Card ids hidden from `seat` (null = spectator) in the state the emit was produced from. */
function hiddenCards(emit: ObservedEmit, seat: number | null): Set<string> {
  const state = emit.room.game?.state;
  const hidden = new Set<string>();
  if (!state) return hidden;
  state.hands.forEach((hand, s) => {
    if (s !== seat) hand.forEach((c) => hidden.add(c));
  });
  state.stock.forEach((c) => hidden.add(c));
  state.reserves.flat().forEach((c) => hidden.add(c));
  if (state.floorFaceDown) state.loose.forEach((c) => hidden.add(c));
  return hidden;
}

/**
 * Asserts that no emitted payload reveals hidden information: secret state keys never appear, room-wide channels
 * carry no game data, and per-viewer views/events contain no card that is hidden from that viewer.
 * Returns a list of violations (empty = clean).
 */
export function findLeaks(emits: readonly ObservedEmit[]): string[] {
  const problems: string[] = [];
  for (const emit of emits) {
    const keys = new Set<string>();
    const cards = new Set<string>();
    // Past deal results and REDEAL's shown hand are public by the rules; their card ids repeat across deals.
    // Likewise, everything before the last REDEAL in a batch belongs to a voided deal whose hand was shown to
    // all (RULES.md §3.5) and whose cards were reshuffled, so only events after it are checked for card ids.
    let payload = emit.payload;
    if (emit.event === 'game:events') {
      const batch = emit.payload as GameEventsPayload;
      const lastRedeal = batch.events.map((e) => e.type).lastIndexOf('REDEAL');
      collect(batch.events.slice(0, lastRedeal + 1), new Set(), new Set(), keys);
      payload = { ...batch, events: batch.events.slice(lastRedeal + 1) };
    }
    collect(payload, new Set(['history', 'result', 'shownHand', 'scoringCards']), cards, keys);
    for (const k of keys) {
      if (SECRET_KEYS.has(k))
        problems.push(`${emit.event} on ${emit.channel} has secret key "${k}"`);
    }
    if (emit.event !== 'game:view' && emit.event !== 'game:events') continue;
    const seat = recipientSeat(emit);
    if (seat === undefined) {
      problems.push(`${emit.event} sent to room-wide channel ${emit.channel}`);
      continue;
    }
    const hidden = hiddenCards(emit, seat);
    for (const card of cards) {
      if (hidden.has(card))
        problems.push(`${emit.event} to seat ${String(seat)} reveals hidden card ${card}`);
    }
    if (emit.event === 'game:view') {
      const view = emit.payload as PublicMatchView;
      const state = emit.room.game?.state;
      const expectedHand = seat === null ? [] : (state?.hands[seat] ?? []);
      if (JSON.stringify(view.hand) !== JSON.stringify(expectedHand)) {
        problems.push(`game:view to seat ${String(seat)} has the wrong hand`);
      }
      if (seat === null && view.legalMoves.length > 0)
        problems.push('spectator view has legal moves');
      if (seat !== null && state && state.turn !== seat && view.legalMoves.length > 0) {
        problems.push(`seat ${seat} got legal moves out of turn`);
      }
    } else {
      for (const event of (emit.payload as GameEventsPayload).events) {
        if (
          (event.type === 'DEALT' || event.type === 'RESERVE_PICKED') &&
          event.seat !== seat &&
          event.cardIds.length > 0
        ) {
          problems.push(`${event.type} for seat ${event.seat} visible to seat ${String(seat)}`);
        }
      }
    }
  }
  return problems;
}
