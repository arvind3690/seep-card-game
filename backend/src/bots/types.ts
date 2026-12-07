import type { BotLevel, CardId, PublicMatchView } from '@seep/shared';

export type RandomFn = () => number;

/**
 * Public memory of the current deal: every card captured face up so far, per side. Built only from events every
 * player sees (CAPTURED, LEFTOVER_COLLECTED), so it is information a careful human at the table would have too.
 */
export interface BotMemory {
  capturedBySide: CardId[][];
}

/** Everything a bot may look at. Hidden state (other hands, deck order, reserves) is not reachable from here. */
export interface BotInput {
  view: PublicMatchView;
  memory: BotMemory;
}

export interface BotOptions {
  random: RandomFn;
  /** Hard bot: wall-clock budget in ms (default 900). */
  budgetMs?: number;
  /** Hard bot: stop after this many determinized playouts (benchmarks use this for reproducibility). */
  iterations?: number;
}

export type { BotLevel };
