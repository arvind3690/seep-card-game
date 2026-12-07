import { describe, expect, it } from 'vitest';
import { buildErrorEnvelope, parseDsn } from '../src/telemetry/sentry';

describe('Sentry-compatible envelopes', () => {
  it('parses DSNs (with and without a path prefix) and rejects bad ones', () => {
    expect(parseDsn('https://abc@o1.ingest.sentry.io/42')).toMatchObject({
      envelopeUrl: 'https://o1.ingest.sentry.io/api/42/envelope/',
      publicKey: 'abc',
    });
    expect(parseDsn('https://key@glitchtip.example.com/sub/7')?.envelopeUrl).toBe(
      'https://glitchtip.example.com/sub/api/7/envelope/',
    );
    expect(parseDsn('')).toBeNull();
    expect(parseDsn('not a url')).toBeNull();
    expect(parseDsn('https://host.example/5')).toBeNull();
  });

  it('builds an envelope with header, item header and event', () => {
    const dsn = parseDsn('https://abc@sentry.example/9');
    if (!dsn) throw new Error('dsn');
    const env = buildErrorEnvelope(dsn, {
      error: new TypeError('boom'),
      platformTag: 'backend',
      environment: 'test',
      tags: { route: '/rooms' },
      userId: 'u1',
      timestamp: 1_700_000_000,
      eventId: '0123456789abcdef0123456789abcdef',
    });
    expect(env.url).toBe('https://sentry.example/api/9/envelope/');
    expect(env.headers['x-sentry-auth']).toContain('sentry_key=abc');
    const [header, item, event] = env.body
      .split('\n')
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(header).toMatchObject({ event_id: '0123456789abcdef0123456789abcdef' });
    expect(item).toEqual({ type: 'event' });
    expect(event).toMatchObject({
      level: 'error',
      environment: 'test',
      tags: { app: 'backend', route: '/rooms' },
      user: { id: 'u1' },
      exception: { values: [{ type: 'TypeError', value: 'boom' }] },
    });
  });
});
