import type { ReactNode } from 'react';

export default function PlayerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <main className="flex flex-1 flex-col">{children}</main>
      <footer className="py-3 text-center text-xs text-foreground/60">
        For entertainment only — no real money
      </footer>
    </div>
  );
}
