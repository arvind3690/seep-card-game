import { randomUUID } from 'node:crypto';
import { buildErrorEnvelope, parseDsn, type ParsedDsn } from '@seep/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { Env } from '../env';

/**
 * Optional error tracking (Sentry/GlitchTip-compatible) via `SENTRY_DSN`. Without a DSN it only logs. Sending is
 * fire-and-forget with a short timeout so it can never slow a request down.
 */
export class ErrorReporter {
  private readonly dsn: ParsedDsn | null;

  constructor(
    private readonly env: Env,
    private readonly log: FastifyBaseLogger,
  ) {
    this.dsn = parseDsn(env.SENTRY_DSN);
  }

  get enabled(): boolean {
    return this.dsn !== null;
  }

  capture(
    error: unknown,
    context: {
      tags?: Record<string, string>;
      extra?: Record<string, unknown>;
      userId?: string;
    } = {},
  ): void {
    if (!this.dsn) return;
    const envelope = buildErrorEnvelope(this.dsn, {
      error,
      platformTag: 'backend',
      environment: this.env.SENTRY_ENVIRONMENT ?? this.env.NODE_ENV,
      ...(this.env.RELEASE ? { release: this.env.RELEASE } : {}),
      ...context,
      timestamp: Date.now() / 1000,
      eventId: randomUUID().replace(/-/g, ''),
    });
    fetch(envelope.url, {
      method: 'POST',
      headers: envelope.headers,
      body: envelope.body,
      signal: AbortSignal.timeout(3000),
    }).catch((err: unknown) => this.log.warn({ err }, 'error report failed'));
  }
}
