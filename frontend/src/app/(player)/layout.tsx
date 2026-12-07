import type { ReactNode } from 'react';
import { MotionProvider } from '@/components/motion-provider';
import { SiteHeader } from '@/components/site-header';

export default function PlayerLayout({ children }: { children: ReactNode }) {
  return (
    <MotionProvider>
      <div className="flex min-h-dvh flex-col">
        <SiteHeader />
        <main className="flex flex-1 flex-col">{children}</main>
        <footer className="py-3 text-center text-xs text-foreground/60">
          For entertainment only — no real money
        </footer>
      </div>
    </MotionProvider>
  );
}
