import { WifiOff } from 'lucide-react';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Offline — Seep' };

export default function OfflinePage() {
  return (
    <main className="felt flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <WifiOff className="size-10 text-gold" aria-hidden />
      <h1 className="font-display text-3xl text-gold">You are offline</h1>
      <p className="max-w-sm text-foreground/75">
        Seep is a live multiplayer game, so it needs a connection. Your seat is kept for a while if
        you were in a game — reconnect and you will be back at the table.
      </p>
      <a href="/lobby" className="rounded-md bg-gold px-5 py-2 font-semibold text-black">
        Try again
      </a>
      <p className="text-xs text-foreground/50">For entertainment only — no real money</p>
    </main>
  );
}
