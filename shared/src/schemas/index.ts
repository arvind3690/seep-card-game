import { z } from 'zod';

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
