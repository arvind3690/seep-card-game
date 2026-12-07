/** Bot players built on the shared engine (Phase 4). Bots only ever see a redacted view. */
export const BOT_LEVELS = ['easy', 'medium', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];
