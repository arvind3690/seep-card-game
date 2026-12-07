'use client';

import { MotionConfig } from 'framer-motion';
import type { ReactNode } from 'react';
import { useSettings } from '@/stores/settings-store';

/** Applies the reduced-motion preference to every Framer Motion animation. */
export function MotionProvider({ children }: { children: ReactNode }) {
  const pref = useSettings((s) => s.reducedMotion);
  const reducedMotion = pref === 'system' ? 'user' : pref === 'on' ? 'always' : 'never';
  return <MotionConfig reducedMotion={reducedMotion}>{children}</MotionConfig>;
}
