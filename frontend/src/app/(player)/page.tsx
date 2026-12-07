'use client';

import { BookOpen, Sparkles, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { HeroFan } from '@/components/hero-fan';
import { HeroTitle } from '@/components/table/hero-title';
import { Button } from '@/components/ui/button';
import { useOptionalSession } from '@/hooks/use-require-session';

export default function LandingPage() {
  const me = useOptionalSession();
  const router = useRouter();
  return (
    <section className="felt felt-noise flex flex-1 flex-col items-center justify-center gap-7 px-6 py-12 text-center">
      <HeroFan />
      <HeroTitle />
      <p className="max-w-md text-foreground/80">
        The classic North Indian card game, live with friends. Create a room, share the code, build
        your houses and sweep the floor.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {me ? (
          <Button size="lg" onClick={() => router.push('/lobby')}>
            <Sparkles className="size-4" /> Enter the lobby
          </Button>
        ) : (
          <>
            <Button size="lg" onClick={() => router.push('/auth?mode=guest')}>
              <Sparkles className="size-4" /> Play as Guest
            </Button>
            <Button size="lg" variant="outline" onClick={() => router.push('/auth?mode=login')}>
              <UserRound className="size-4" /> Sign in
            </Button>
          </>
        )}
        <Button size="lg" variant="ghost" onClick={() => router.push('/how-to-play')}>
          <BookOpen className="size-4" /> How to play
        </Button>
      </div>
      <p className="text-xs text-foreground/50">
        2, 3 or 4 players · bots fill empty seats · virtual chips only.{' '}
        <Link href="/leaderboard" className="underline hover:text-gold-light">
          Leaderboard
        </Link>
      </p>
    </section>
  );
}
