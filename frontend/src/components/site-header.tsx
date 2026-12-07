'use client';

import { Coins, LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { SettingsButton } from '@/components/settings-dialog';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { useOptionalSession } from '@/hooks/use-require-session';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session-store';

const LINKS = [
  { href: '/lobby', label: 'Lobby' },
  { href: '/leaderboard', label: 'Leaderboard' },
  { href: '/how-to-play', label: 'How to play' },
];

export function SiteHeader() {
  const me = useOptionalSession();
  const logout = useSession((s) => s.logout);
  const pathname = usePathname();
  const router = useRouter();
  return (
    <header className="sticky top-0 z-30 border-b border-gold/15 bg-black/70 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Link href="/" className="font-display text-2xl font-bold tracking-widest text-gold">
          Seep
        </Link>
        <nav className="hidden gap-1 sm:flex" aria-label="Main">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                'rounded px-3 py-1.5 text-sm text-foreground/75 hover:text-gold-light',
                pathname.startsWith(l.href) && 'text-gold',
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <SettingsButton />
          {me ? (
            <>
              <span
                className="flex items-center gap-1 rounded-full border border-gold/30 px-2.5 py-1 text-xs text-gold-light"
                title="Virtual chips — for entertainment only"
                data-testid="chip-balance"
              >
                <Coins className="size-3.5" /> {me.chips.toLocaleString()}
              </span>
              <Link
                href="/profile"
                className="flex items-center gap-2 rounded-full pr-2 hover:bg-white/5"
              >
                <Avatar avatar={me.avatar} size={30} />
                <span className="hidden max-w-28 truncate text-sm md:inline">{me.username}</span>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                aria-label="Sign out"
                onClick={() => void logout().then(() => router.push('/'))}
              >
                <LogOut className="size-4" />
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => router.push('/auth')}>
              Sign in
            </Button>
          )}
        </div>
      </div>
      <nav className="flex justify-center gap-1 pb-2 sm:hidden" aria-label="Main mobile">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="rounded px-2 py-1 text-xs text-foreground/75">
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
