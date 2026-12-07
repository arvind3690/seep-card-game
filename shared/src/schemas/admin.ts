import { z } from 'zod';
import { turnTimerSecondsSchema } from './api';
import { ruleOverridesSchema } from './engine';

/** Admin REST bodies and queries (docs/API.md, "Admin"). Every route is ADMIN-only on the server. */

const limitOffset = {
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
};

export const adminUsersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(['USER', 'ADMIN']).optional(),
  banned: z.enum(['true', 'false']).optional(),
  guest: z.enum(['true', 'false']).optional(),
  ...limitOffset,
});

const reasonSchema = z.string().trim().min(3, 'Give a reason (3+ characters)').max(300);

export const adminChipsBodySchema = z.object({
  amount: z
    .number()
    .int()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((n) => n !== 0, 'Amount cannot be zero'),
  reason: reasonSchema,
});

export const adminBanBodySchema = z.object({
  /** Ban length in hours; null = permanent. */
  hours: z
    .number()
    .int()
    .min(1)
    .max(24 * 365 * 10)
    .nullable(),
  reason: reasonSchema,
});

export const adminUnbanBodySchema = z.object({ reason: reasonSchema.optional() });

export const adminResetBodySchema = z
  .object({ username: z.boolean().optional(), avatar: z.boolean().optional() })
  .refine((b) => b.username === true || b.avatar === true, 'Choose what to reset');

export const adminRoleBodySchema = z.object({
  role: z.enum(['USER', 'ADMIN']),
  reason: reasonSchema,
});

export const adminMatchesQuerySchema = z.object({
  userId: z.string().trim().max(64).optional(),
  roomCode: z.string().trim().toUpperCase().max(6).optional(),
  status: z.enum(['IN_PROGRESS', 'FINISHED', 'ABANDONED']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  ...limitOffset,
});

export const adminReportsQuerySchema = z.object({
  status: z.enum(['OPEN', 'RESOLVED', 'DISMISSED']).optional(),
  ...limitOffset,
});

export const adminResolveReportBodySchema = z.object({
  status: z.enum(['RESOLVED', 'DISMISSED']),
  resolution: z.string().trim().max(500).default(''),
});

export const adminSettingsBodySchema = z
  .object({
    turnTimerSeconds: turnTimerSecondsSchema,
    reconnectGraceSeconds: z.number().int().min(15).max(600),
    dailyChipAmount: z.number().int().min(0).max(100_000),
    maintenanceMode: z.boolean(),
    profanityFilter: z.boolean(),
    defaultRules: z.object({
      FOUR: ruleOverridesSchema,
      THREE: ruleOverridesSchema,
      TWO: ruleOverridesSchema,
    }),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to update');

export const announcementBodySchema = z.object({
  message: z.string().trim().min(1).max(280),
  active: z.boolean().default(true),
  endsAt: z.coerce.date().nullable().optional(),
});

export const announcementPatchSchema = z
  .object({
    message: z.string().trim().min(1).max(280),
    active: z.boolean(),
    endsAt: z.coerce.date().nullable(),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to update');

export const adminAuditQuerySchema = z.object({
  action: z.string().trim().max(64).optional(),
  ...limitOffset,
});
