import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Seep Admin',
  robots: { index: false, follow: false },
};

/** Admin panel layout. Role guard (middleware + backend checks) is added in Phase 5. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <aside className="w-56 border-r border-gold/20 bg-black p-4">
        <p className="font-display text-lg text-gold">Seep Admin</p>
      </aside>
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
