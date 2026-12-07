import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/admin-shell';
import { MotionProvider } from '@/components/motion-provider';

export const metadata: Metadata = {
  title: 'Seep Admin',
  robots: { index: false, follow: false },
};

/** Admin panel: gated by src/proxy.ts and AdminShell; every admin API route re-checks ADMIN on the server. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <MotionProvider>
      <AdminShell>{children}</AdminShell>
    </MotionProvider>
  );
}
