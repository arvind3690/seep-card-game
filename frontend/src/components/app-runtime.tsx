'use client';

import { useEffect } from 'react';
import { installGlobalErrorHandlers } from '@/lib/error-reporter';
import { ServiceWorkerRegistration } from './service-worker';

/** Client-only app services: error reporting hooks and the PWA service worker. */
export function AppRuntime() {
  useEffect(() => installGlobalErrorHandlers(), []);
  return <ServiceWorkerRegistration />;
}
