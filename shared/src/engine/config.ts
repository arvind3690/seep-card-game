/**
 * Match and rule configuration. Every [config] item from RULES.md is a field here with its stated default.
 */

export const TABLE_MODES = ['FOUR', 'THREE', 'TWO'] as const;
export type TableMode = (typeof TABLE_MODES)[number];

export const PLAYERS_PER_MODE: Record<TableMode, number> = {
  FOUR: 4,
  THREE: 3,
  TWO: 2,
};

/** Cards each player ends up with after the deal (RULES.md §2). */
export const HAND_SIZE: Record<TableMode, number> = {
  FOUR: 12,
  THREE: 16,
  TWO: 12,
};

/** Size of each TWO-player reserve hand (RULES.md §10). */
export const RESERVE_SIZE = 12;

export const MIN_HOUSE_VALUE = 9;
export const MAX_HOUSE_VALUE = 13;

export type Variant = 'HUNDRED' | 'THIRTY';
export type AbsorbMode = 'PLAYER_CHOICE' | 'MAXIMAL';

export interface RuleConfig {
  /** Scoring variant (§9). THIRTY is stubbed until Phase 6. */
  variant: Variant;
  /** §3.5: maximum consecutive void redeals before the deal passes on. `null` = unlimited (default). */
  maxRedeals: number | null;
  /** §5: how loose sets summing to a house value are absorbed. Default PLAYER_CHOICE. */
  absorbLooseSums: AbsorbMode;
  /** §6: seep bonus in normal play. Default 50. */
  seepValue: number;
  /** §6: seep on the opening move of the deal. Default 25. */
  seepFirstPlay: number;
  /** §6: seep on the final play of the whole deal. Default 0. */
  seepLastPlay: number;
  /** §10: in TWO, a seep on the last play of the first half scores `seepLastPlay` instead of `seepValue`. Default false (normal 50). */
  firstHalfLastSeepIsLastPlay: boolean;
  /** §9.1: the minimum ("9-point") rule. Default ON for FOUR and TWO, OFF for THREE. */
  minimumRule: boolean;
  /** §9.1: points needed per deal under the minimum rule. Default 9. */
  minimumPoints: number;
  /** §9.1: lead needed to win a baazi (FOUR / TWO). Default 100. */
  baaziTarget: number;
  /** §9.1: baazis needed to win the match (FOUR / TWO). Default 1. */
  baazisToWin: number;
  /** §9.1: cumulative score that wins a THREE-player match. Default 200. */
  targetScore: number;
  /** §10: in TWO, the first player of the second half opens with a bid. Default false. */
  rebidSecondHalf: boolean;
  /**
   * §5.2: in FOUR, whether a player may BREAK a house owned by their partner. RULES.md only forbids breaking
   * houses the mover owns, so the default is true (see DECISIONS R-005).
   */
  allowBreakPartnerHouse: boolean;
  /** §9.3 (THIRTY, Phase 6): split the 4 "more cards" points 2/2 on a tie. Default true. */
  thirtySplitCardsOnTie: boolean;
  /** §9.3 (THIRTY, Phase 6): lead that wins the match. Default 30. */
  thirtyLeadTarget: number;
  /**
   * §5 house limit: at most this many houses on the floor at once; a BUILD that would add another is illegal.
   * Default 2. Missing (configs created before this rule) or null = unlimited. Not a room option (DECISIONS R-018).
   */
  maxHouses?: number | null;
  /**
   * §6 forced seep: an owner of a house who can capture it together with everything else on the floor must do so.
   * Default true. Missing (configs created before this rule) = off. Not a room option (DECISIONS R-019).
   */
  ownerMustSeep?: boolean;
}

export interface MatchConfig {
  mode: TableMode;
  rules: RuleConfig;
}

export function defaultRuleConfig(mode: TableMode): RuleConfig {
  return {
    variant: 'HUNDRED',
    maxRedeals: null,
    absorbLooseSums: 'PLAYER_CHOICE',
    seepValue: 50,
    seepFirstPlay: 25,
    seepLastPlay: 0,
    firstHalfLastSeepIsLastPlay: false,
    minimumRule: mode !== 'THREE',
    minimumPoints: 9,
    baaziTarget: 100,
    baazisToWin: 1,
    targetScore: 200,
    rebidSecondHalf: false,
    allowBreakPartnerHouse: true,
    thirtySplitCardsOnTie: true,
    thirtyLeadTarget: 30,
    maxHouses: 2,
    ownerMustSeep: true,
  };
}

/** Builds a full MatchConfig for a mode, applying rule overrides on top of the mode defaults. */
export function createMatchConfig(
  mode: TableMode,
  overrides: Partial<RuleConfig> = {},
): MatchConfig {
  return { mode, rules: { ...defaultRuleConfig(mode), ...overrides } };
}
