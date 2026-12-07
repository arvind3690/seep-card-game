import { HeroTitle } from '@/components/table/hero-title';
import { Button } from '@/components/ui/button';

export default function LandingPage() {
  return (
    <section className="felt flex flex-1 flex-col items-center justify-center gap-8 px-6 text-center">
      <HeroTitle />
      <p className="max-w-md text-foreground/80">
        The classic North Indian card game, live with friends. Create a room, share the code, and
        sweep the floor.
      </p>
      <div className="flex gap-3">
        <Button size="lg" disabled>
          Play as Guest
        </Button>
        <Button size="lg" variant="outline" disabled>
          Sign in
        </Button>
      </div>
      <p className="text-xs text-foreground/50">Lobby and game table coming soon.</p>
    </section>
  );
}
