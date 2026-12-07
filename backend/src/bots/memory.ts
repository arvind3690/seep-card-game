import type { CardId, GameEvent } from '@seep/shared';
import type { BotMemory } from './types';

export function emptyMemory(sides: number): BotMemory {
  return { capturedBySide: Array.from({ length: sides }, () => []) };
}

/** Folds public events into the memory. A new deal clears it. */
export function rememberEvents(memory: BotMemory, events: readonly GameEvent[]): BotMemory {
  let captured = memory.capturedBySide.map((pile) => [...pile]);
  const add = (side: number, cards: readonly CardId[]): void => {
    while (captured.length <= side) captured.push([]);
    captured[side]?.push(...cards);
  };
  for (const e of events) {
    if (e.type === 'DEAL_STARTED') captured = captured.map(() => []);
    else if (e.type === 'CAPTURED') add(e.side, e.cardIds);
    else if (e.type === 'LEFTOVER_COLLECTED') add(e.side, e.cardIds);
  }
  return { capturedBySide: captured };
}
