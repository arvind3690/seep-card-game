'use client';

import { useEffect, useState } from 'react';

/** Milliseconds left until `endsAt` (epoch ms), updated ~10×/s. Null when there is no deadline. */
export function useCountdown(endsAt: number | null | undefined): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [endsAt]);
  if (!endsAt) return null;
  return Math.max(0, endsAt - now);
}
