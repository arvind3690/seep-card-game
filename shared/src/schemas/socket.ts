import { z } from 'zod';
import { roomVisibilitySchema, turnTimerSecondsSchema } from './api';
import { moveSchema, roomCodeSchema, ruleOverridesSchema } from './engine';

/** Socket.IO client → server payloads (see `ClientToServerEvents` in shared/src/types). */

/** Client-generated id for idempotent intents. Duplicates are ignored by the server. */
export const actionIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_\-:.]+$/);

const optionalActionId = { actionId: actionIdSchema.optional() };

export const BOT_LEVELS = ['easy', 'medium', 'hard'] as const;
export const botLevelSchema = z.enum(BOT_LEVELS);
export type BotLevelInput = z.infer<typeof botLevelSchema>;

export const seatIndexSchema = z.number().int().min(0).max(3);

export const roomJoinSchema = z.object({
  code: roomCodeSchema,
  /** Join as a spectator (public rooms only) even if a seat is free. */
  spectate: z.boolean().optional(),
});
export const roomLeaveSchema = z.object(optionalActionId).default({});
export const seatTakeSchema = z.object({ seat: seatIndexSchema, ...optionalActionId });
export const seatSwapSchema = z.object({ seat: seatIndexSchema, ...optionalActionId });
export const seatSwapRespondSchema = z.object({
  requestId: z.string().min(1).max(64),
  accept: z.boolean(),
});
export const roomReadySchema = z.object({ ready: z.boolean(), ...optionalActionId });
export const roomAddBotSchema = z.object({
  seat: seatIndexSchema,
  level: botLevelSchema.default('easy'),
  ...optionalActionId,
});
export const roomRemoveBotSchema = z.object({ seat: seatIndexSchema, ...optionalActionId });
export const roomKickSchema = z.object({ userId: z.string().min(1).max(64), ...optionalActionId });
export const roomUpdateConfigSchema = z
  .object({
    rules: ruleOverridesSchema.optional(),
    visibility: roomVisibilitySchema.optional(),
    turnTimerSeconds: turnTimerSecondsSchema.optional(),
    ...optionalActionId,
  })
  .refine(
    (b) => b.rules !== undefined || b.visibility !== undefined || b.turnTimerSeconds !== undefined,
    'Nothing to update',
  );
export const gameStartSchema = z.object(optionalActionId).default({});
export const gameBidSchema = z.object({
  value: z.number().int().min(9).max(13),
  actionId: actionIdSchema,
});
export const gameMoveSchema = z.object({ move: moveSchema, actionId: actionIdSchema });
export const gameRematchSchema = z.object(optionalActionId).default({});
/** Take the seat back from the bot that played it (after timeouts or a disconnect). */
export const gameResumeSchema = z.object(optionalActionId).default({});

export const CHAT_MAX_LENGTH = 200;
export const chatSendSchema = z.object({
  text: z
    .string()
    .max(CHAT_MAX_LENGTH * 4)
    // Control characters become spaces, then whitespace is collapsed and trimmed (the UI renders plain text).
    .transform((t) =>
      Array.from(t, (ch) => {
        const code = ch.codePointAt(0) ?? 0;
        return code < 0x20 || code === 0x7f ? ' ' : ch;
      })
        .join('')
        .replace(/\s{2,}/g, ' ')
        .trim(),
    )
    .pipe(z.string().min(1).max(CHAT_MAX_LENGTH)),
  ...optionalActionId,
});

export const EMOTES = ['wave', 'laugh', 'wow', 'clap', 'think', 'angry', 'gg', 'seep'] as const;
export const emoteSendSchema = z.object({ emote: z.enum(EMOTES), ...optionalActionId });
