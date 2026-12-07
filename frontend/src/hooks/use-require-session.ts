'use client';

import type { MeResponse } from '@seep/shared';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useSession } from '@/stores/session-store';

/** Loads the session; sends signed-out visitors to /auth and back here afterwards. */
export function useRequireSession(): MeResponse | null {
  const { me, status, load } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (status === 'unknown') void load().catch(() => undefined);
    if (status === 'signed-out') router.replace(`/auth?next=${encodeURIComponent(pathname)}`);
  }, [status, load, router, pathname]);
  return me;
}

/** Loads the session once without redirecting. */
export function useOptionalSession(): MeResponse | null {
  const { me, status, load } = useSession();
  useEffect(() => {
    if (status === 'unknown') void load().catch(() => undefined);
  }, [status, load]);
  return me;
}
