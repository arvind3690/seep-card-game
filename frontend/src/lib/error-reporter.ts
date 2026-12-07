import { buildErrorEnvelope, parseDsn } from '@seep/shared';

/** Optional browser error tracking (Sentry/GlitchTip-compatible) via NEXT_PUBLIC_SENTRY_DSN. Off when unset. */
const dsn = parseDsn(process.env.NEXT_PUBLIC_SENTRY_DSN);

function eventId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`
        .padEnd(32, '0')
        .slice(0, 32);
}

export function reportError(error: unknown, extra?: Record<string, unknown>): void {
  if (!dsn || typeof window === 'undefined') return;
  const envelope = buildErrorEnvelope(dsn, {
    error,
    platformTag: 'frontend',
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    ...(process.env.NEXT_PUBLIC_RELEASE ? { release: process.env.NEXT_PUBLIC_RELEASE } : {}),
    ...(extra ? { extra } : {}),
    url: window.location.href,
    timestamp: Date.now() / 1000,
    eventId: eventId(),
  });
  void fetch(envelope.url, {
    method: 'POST',
    headers: envelope.headers,
    body: envelope.body,
    keepalive: true,
  }).catch(() => undefined);
}

export function installGlobalErrorHandlers(): () => void {
  const onError = (e: ErrorEvent): void => reportError(e.error ?? e.message);
  const onRejection = (e: PromiseRejectionEvent): void => reportError(e.reason);
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
  };
}
