import { z } from 'zod';
import { ruleOverridesSchema, tableModeSchema } from './engine';

/** REST request bodies and query strings (docs/API.md). */

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Display names: letters, digits, space, underscore, dot and dash. Not unique. */
export const usernameSchema = z
  .string()
  .trim()
  .min(USERNAME_MIN)
  .max(USERNAME_MAX)
  .regex(/^[\p{L}\p{N}_.\- ]+$/u, 'Use letters, digits, spaces, _ . or -');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email())
  .pipe(z.string().max(254));
export const passwordSchema = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);

/** Avatar is a preset key (e.g. "tiger") — no uploads. */
export const avatarSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{1,32}$/, 'Unknown avatar');

export const guestBodySchema = z.object({ nickname: usernameSchema });
export type GuestBody = z.infer<typeof guestBodySchema>;

export const registerBodySchema = z.object({
  username: usernameSchema,
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterBody = z.infer<typeof registerBodySchema>;

export const loginBodySchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX),
});
export type LoginBody = z.infer<typeof loginBodySchema>;

export const patchMeBodySchema = z
  .object({ username: usernameSchema.optional(), avatar: avatarSchema.optional() })
  .refine((b) => b.username !== undefined || b.avatar !== undefined, 'Nothing to update');
export type PatchMeBody = z.infer<typeof patchMeBodySchema>;

export const ROOM_VISIBILITIES = ['PUBLIC', 'PRIVATE'] as const;
export const roomVisibilitySchema = z.enum(ROOM_VISIBILITIES);

/** Turn timer per room, in seconds. */
export const TURN_TIMER_MIN = 10;
export const TURN_TIMER_MAX = 120;
export const turnTimerSecondsSchema = z.number().int().min(TURN_TIMER_MIN).max(TURN_TIMER_MAX);

export const createRoomBodySchema = z.object({
  mode: tableModeSchema,
  rules: ruleOverridesSchema.default({}),
  visibility: roomVisibilitySchema.default('PRIVATE'),
  turnTimerSeconds: turnTimerSecondsSchema.optional(),
});
export type CreateRoomBody = z.input<typeof createRoomBodySchema>;

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const idParamSchema = z.object({ id: z.string().min(1).max(64) });

export const REPORT_REASONS = ['CHAT_ABUSE', 'CHEATING', 'NAME', 'OTHER'] as const;
export const createReportBodySchema = z.object({
  targetUserId: z.string().min(1).max(64),
  reason: z.enum(REPORT_REASONS),
  details: z.string().trim().max(1000).default(''),
  roomCode: z.string().trim().max(6).optional(),
});
export type CreateReportBody = z.input<typeof createReportBodySchema>;
