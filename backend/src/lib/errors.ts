import type { ServerErrorCode } from '@seep/shared';
import { z } from 'zod';

export type HttpErrorCode =
  | ServerErrorCode
  | 'NOT_FOUND'
  | 'EMAIL_TAKEN'
  | 'INVALID_CREDENTIALS'
  | 'ALREADY_CLAIMED'
  | 'FORBIDDEN';

/** An expected error with a stable code; REST maps it to `{ error: { code, message } }`. */
export class AppError extends Error {
  readonly code: HttpErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: HttpErrorCode, message: string, status = 400, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** Parses input with a Zod schema, throwing `AppError('INVALID_PAYLOAD')` on failure. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new AppError(
      'INVALID_PAYLOAD',
      result.error.issues[0]?.message ?? 'Invalid payload',
      400,
      z.flattenError(result.error),
    );
  }
  return result.data;
}
