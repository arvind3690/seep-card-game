'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/error-reporter';

/** Error boundary for every route: friendly message + optional error report. */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportError(error, error.digest ? { digest: error.digest } : undefined);
  }, [error]);
  return (
    <main className="felt flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-display text-3xl text-gold">Something went wrong</h1>
      <p className="max-w-sm text-foreground/75">
        The table wobbled. Try again — your seat in a game is kept for a while.
      </p>
      <button
        type="button"
        onClick={reset}
        className="rounded-md bg-gold px-5 py-2 font-semibold text-black"
      >
        Try again
      </button>
    </main>
  );
}
