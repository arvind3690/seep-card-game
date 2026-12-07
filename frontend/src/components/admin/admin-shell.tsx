'use client';

import {
  Flag,
  Gamepad2,
  LayoutDashboard,
  LogOut,
  Megaphone,
  ScrollText,
  Settings,
  ShieldAlert,
  Swords,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session-store';

const NAV = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/rooms', label: 'Live rooms', icon: Gamepad2 },
  { href: '/admin/users', label: 'Users', icon: Users },
  { href: '/admin/matches', label: 'Matches', icon: Swords },
  { href: '/admin/reports', label: 'Reports', icon: Flag },
  { href: '/admin/settings', label: 'Game settings', icon: Settings },
  { href: '/admin/announcements', label: 'Announcements', icon: Megaphone },
  { href: '/admin/audit', label: 'Audit log', icon: ScrollText },
];

/**
 * Admin chrome + client-side role check (the proxy already gated the route; the backend enforces ADMIN on every
 * call). Non-admins are sent home.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const { me, status, load } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'unknown') void load().catch(() => undefined);
    if (status === 'signed-out')
      router.replace(`/auth?mode=login&next=${encodeURIComponent(pathname)}`);
    if (status === 'signed-in' && me?.role !== 'ADMIN') router.replace('/?denied=admin');
  }, [status, me, load, router, pathname]);

  if (me?.role !== 'ADMIN') {
    return (
      <div className="flex min-h-dvh items-center justify-center gap-2 text-sm text-foreground/60">
        <ShieldAlert className="size-4 text-gold" /> Checking admin access…
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh bg-[#0b0f0d]">
      <aside className="sticky top-0 hidden h-dvh w-52 shrink-0 flex-col border-r border-gold/15 bg-black/60 p-3 md:flex">
        <Link href="/admin" className="mb-4 px-2 font-display text-lg text-gold">
          Seep Admin
        </Link>
        <nav className="flex flex-col gap-0.5" aria-label="Admin">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = href === '/admin' ? pathname === '/admin' : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  'flex items-center gap-2 rounded px-2 py-1.5 text-sm text-foreground/70 hover:bg-white/5 hover:text-foreground',
                  active && 'bg-gold/10 text-gold-light',
                )}
              >
                <Icon className="size-4" /> {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-1 border-t border-white/10 pt-3 text-xs text-foreground/60">
          <p className="truncate px-2">{me.username}</p>
          <Link
            href="/lobby"
            className="flex items-center gap-2 rounded px-2 py-1 hover:bg-white/5"
          >
            <LogOut className="size-3.5" /> Back to the game
          </Link>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <nav
          className="flex gap-1 overflow-x-auto border-b border-white/10 p-2 md:hidden"
          aria-label="Admin mobile"
        >
          {NAV.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="shrink-0 rounded px-2 py-1 text-xs text-foreground/70"
            >
              {label}
            </Link>
          ))}
        </nav>
        <main className="p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
