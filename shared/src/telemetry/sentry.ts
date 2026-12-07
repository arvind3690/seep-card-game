/**
 * Minimal Sentry-compatible error envelopes (works with Sentry and GlitchTip). Pure: building the request only;
 * each app does the HTTP POST. No SDK dependency; reporting is off unless a DSN is configured.
 */
export interface ParsedDsn {
  /** e.g. https://o1.ingest.sentry.io/api/123/envelope/ */
  envelopeUrl: string;
  publicKey: string;
  dsn: string;
}

/** Parses `https://<key>@<host>[/<path>]/<projectId>`. Returns null for an invalid DSN. */
export function parseDsn(dsn: string | undefined | null): ParsedDsn | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.split('/').filter(Boolean).pop();
    if (!url.username || !projectId) return null;
    const prefix = url.pathname.slice(0, url.pathname.lastIndexOf(`/${projectId}`));
    return {
      envelopeUrl: `${url.protocol}//${url.host}${prefix}/api/${projectId}/envelope/`,
      publicKey: url.username,
      dsn,
    };
  } catch {
    return null;
  }
}

export interface ErrorEventInput {
  error: unknown;
  /** 'backend' | 'frontend' | … */
  platformTag: string;
  environment: string;
  release?: string;
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
  userId?: string;
  url?: string;
  /** Epoch seconds; defaults are supplied by the caller (keeps this module pure). */
  timestamp: number;
  eventId: string;
}

export interface Envelope {
  url: string;
  headers: Record<string, string>;
  body: string;
}

function describe(error: unknown): { type: string; value: string; stack?: string } {
  if (error instanceof Error) {
    return {
      type: error.name,
      value: error.message,
      ...(error.stack ? { stack: error.stack } : {}),
    };
  }
  return { type: 'Error', value: typeof error === 'string' ? error : JSON.stringify(error) };
}

/** Builds the envelope request for one error event. */
export function buildErrorEnvelope(dsn: ParsedDsn, input: ErrorEventInput): Envelope {
  const err = describe(input.error);
  const event = {
    event_id: input.eventId,
    timestamp: input.timestamp,
    platform: 'javascript',
    level: 'error',
    environment: input.environment,
    ...(input.release ? { release: input.release } : {}),
    tags: { app: input.platformTag, ...input.tags },
    ...(input.extra || err.stack
      ? { extra: { ...input.extra, ...(err.stack ? { stack: err.stack } : {}) } }
      : {}),
    ...(input.userId ? { user: { id: input.userId } } : {}),
    ...(input.url ? { request: { url: input.url } } : {}),
    exception: {
      values: [
        {
          type: err.type,
          value: err.value,
          mechanism: { type: 'generic', handled: false },
        },
      ],
    },
  };
  const header = {
    event_id: input.eventId,
    dsn: dsn.dsn,
    sent_at: new Date(input.timestamp * 1000).toISOString(),
  };
  const body = [
    JSON.stringify(header),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(event),
  ].join('\n');
  return {
    url: dsn.envelopeUrl,
    headers: {
      'content-type': 'application/x-sentry-envelope',
      'x-sentry-auth': `Sentry sentry_version=7, sentry_key=${dsn.publicKey}, sentry_client=seep/1.0`,
    },
    body,
  };
}
