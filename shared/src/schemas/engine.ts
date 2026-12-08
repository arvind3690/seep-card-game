import { z } from 'zod';
import {
  MAX_HOUSE_VALUE,
  MIN_HOUSE_VALUE,
  isCardId,
  type CardId,
  type Move,
  type RuleConfig,
} from '../engine';

/** Zod schemas are the source of truth for REST bodies and socket payloads. */

export const tableModeSchema = z.enum(['FOUR', 'THREE', 'TWO']);
export type TableModeInput = z.infer<typeof tableModeSchema>;

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{6}$/, 'Room code must be 6 letters or digits');

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  time: z.string(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

// ---------------------------------------------------------------------------------------------------------------
// Engine moves and rule config (RULES.md §4, §12). Shapes mirror `Move` / `RuleConfig` in src/engine; the engine
// still validates the rules themselves.
// ---------------------------------------------------------------------------------------------------------------

export const cardIdSchema = z
  .string()
  .refine((id): id is CardId => isCardId(id), 'Unknown card id') as unknown as z.ZodType<CardId>;

const looseIdsSchema = z.array(cardIdSchema).max(52);

export const captureTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('LOOSE_SET'), cardIds: z.array(cardIdSchema).min(1).max(13) }),
  z.object({ kind: z.literal('HOUSE'), houseId: z.string().min(1).max(16) }),
]);

const houseValueSchema = z.number().int().min(MIN_HOUSE_VALUE).max(MAX_HOUSE_VALUE);

export const moveSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('BID'), value: houseValueSchema }),
  z.object({ type: z.literal('THROW'), cardId: cardIdSchema }),
  z.object({
    type: z.literal('CAPTURE'),
    cardId: cardIdSchema,
    targets: z.array(captureTargetSchema).min(1).max(27),
  }),
  z.object({
    type: z.literal('BUILD'),
    cardId: cardIdSchema,
    looseCardIds: looseIdsSchema.min(1),
    value: houseValueSchema,
  }),
  z.object({
    type: z.literal('BREAK'),
    cardId: cardIdSchema,
    houseId: z.string().min(1).max(16),
    newValue: houseValueSchema,
    looseCardIds: looseIdsSchema.optional(),
  }),
  z.object({
    type: z.literal('CEMENT'),
    cardId: cardIdSchema,
    houseId: z.string().min(1).max(16),
    looseCardIds: looseIdsSchema.optional(),
  }),
]) satisfies z.ZodType<Move>;

export const ruleConfigSchema = z.object({
  variant: z.enum(['HUNDRED', 'THIRTY']),
  maxRedeals: z.number().int().min(0).max(100).nullable(),
  absorbLooseSums: z.enum(['PLAYER_CHOICE', 'MAXIMAL']),
  seepValue: z.number().int().min(0).max(1000),
  seepFirstPlay: z.number().int().min(0).max(1000),
  seepLastPlay: z.number().int().min(0).max(1000),
  firstHalfLastSeepIsLastPlay: z.boolean(),
  minimumRule: z.boolean(),
  minimumPoints: z.number().int().min(0).max(100),
  baaziTarget: z.number().int().min(1).max(10000),
  baazisToWin: z.number().int().min(1).max(100),
  targetScore: z.number().int().min(1).max(10000),
  rebidSecondHalf: z.boolean(),
  allowBreakPartnerHouse: z.boolean(),
  thirtySplitCardsOnTie: z.boolean(),
  thirtyLeadTarget: z.number().int().min(1).max(1000),
  maxHouses: z.number().int().min(1).max(5).nullable().optional(),
  ownerMustSeep: z.boolean().optional(),
  dealStyle: z.enum(['PACKETS', 'DRAW']).optional(),
  seepTakesPile: z.boolean().optional(),
  throwMustJoinOwnHouse: z.boolean().optional(),
}) satisfies z.ZodType<RuleConfig>;

/**
 * Partial overrides (e.g. from a room-creation form or admin defaults) merged onto `defaultRuleConfig(mode)`.
 * The house limit, forced seep, draw pile and pile-taking seep are fixed table rules, so they are not overridable
 * (unknown keys are stripped).
 */
export const ruleOverridesSchema = ruleConfigSchema
  .omit({
    maxHouses: true,
    ownerMustSeep: true,
    dealStyle: true,
    seepTakesPile: true,
    throwMustJoinOwnHouse: true,
  })
  .partial();
