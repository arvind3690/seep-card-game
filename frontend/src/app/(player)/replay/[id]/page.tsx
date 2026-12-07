'use client';

import type { MatchDetailResponse, SeatView } from '@seep/shared';
import { ChevronLeft, ChevronRight, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { PlayingCard } from '@/components/cards/playing-card';
import { Floor } from '@/components/table/floor';
import { sideColor } from '@/components/table/seat-layout';
import { Button } from '@/components/ui/button';
import { api, ApiError } from '@/lib/api';
import { describeMove, sortHand } from '@/lib/moves';
import { buildFrames } from '@/lib/replay';

const EMPTY = new Set<string>();

export default function ReplayPage() {
  const { id } = useParams<{ id: string }>();
  const [match, setMatch] = useState<MatchDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    api
      .match(id)
      .then(setMatch)
      .catch((err: unknown) =>
        setError(err instanceof ApiError ? err.message : 'Could not load the match.'),
      );
  }, [id]);

  const frames = useMemo(() => {
    if (!match) return [];
    try {
      return buildFrames(match);
    } catch {
      return [];
    }
  }, [match]);

  // Auto-play stops by itself at the last frame.
  const isPlaying = playing && step < frames.length - 1;
  useEffect(() => {
    if (!isPlaying) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, frames.length - 1)), 900);
    return () => clearInterval(t);
  }, [isPlaying, frames.length]);

  if (error) return <p className="p-10 text-center text-red-300">{error}</p>;
  if (!match) return <p className="p-10 text-center text-foreground/60">Loading…</p>;
  if (!match.seed || frames.length === 0) {
    return (
      <p className="p-10 text-center text-foreground/60">
        The replay is available once the match is over.
      </p>
    );
  }

  const frame = frames[Math.min(step, frames.length - 1)];
  if (!frame) return null;
  const s = frame.state;
  const seats: SeatView[] = match.players.map((p) => ({
    seat: p.seat,
    side: p.side,
    kind: p.isBot ? 'BOT' : 'HUMAN',
    userId: p.userId,
    playerId: p.playerId,
    username: p.username,
    avatar: p.isBot ? 'bot' : 'default',
    botLevel: null,
    ready: true,
    connected: true,
    botControlled: false,
  }));
  const actor = frame.playerId ? match.players.find((p) => p.playerId === frame.playerId) : null;

  return (
    <div className="felt flex-1">
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="font-display text-3xl text-gold">Replay</h1>
          <span className="text-sm text-foreground/60">
            Room {match.roomCode} · {match.players.map((p) => p.username).join(', ')}
          </span>
        </div>
        <div className="panel space-y-3 p-4">
          <p className="text-sm" data-testid="replay-move">
            <span className="text-foreground/60">
              Deal {s.dealIndex + 1} · step {step}/{frames.length - 1}:{' '}
            </span>
            {frame.move ? (
              <>
                <strong>{actor?.username}</strong> —{' '}
                {describeMove(frame.move, frames[step - 1]?.state.houses ?? [])}
              </>
            ) : (
              'Cards are dealt'
            )}
          </p>
          <input
            type="range"
            min={0}
            max={frames.length - 1}
            value={step}
            onChange={(e) => setStep(Number(e.target.value))}
            className="w-full accent-[#D4AF37]"
            aria-label="Replay position"
          />
          <div className="flex justify-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setStep(0)} aria-label="Start">
              <SkipBack className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setStep((x) => Math.max(0, x - 1))}
              aria-label="Previous move"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              size="sm"
              onClick={() => setPlaying(!isPlaying)}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setStep((x) => Math.min(frames.length - 1, x + 1))}
              aria-label="Next move"
            >
              <ChevronRight className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setStep(frames.length - 1)}
              aria-label="End"
            >
              <SkipForward className="size-4" />
            </Button>
          </div>
        </div>
        <div className="felt-noise flex min-h-56 overflow-hidden items-center justify-center rounded-[40%] border-[8px] border-[#3b2414] bg-[radial-gradient(ellipse_at_center,#13603c,#0b3d2e)] p-8 shadow-[0_0_0_3px_#d4af37]">
          <Floor
            loose={s.loose}
            faceDownCount={0}
            houses={s.houses}
            seats={seats}
            glowCards={EMPTY}
            glowHouses={EMPTY}
            targetCards={EMPTY}
            targetHouses={EMPTY}
            onCardClick={() => undefined}
            onHouseClick={() => undefined}
            sweepTo={null}
            enterFrom={null}
            cardWidth={56}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {match.players.map((p) => (
            <div key={p.seat} className="panel p-3" style={{ borderColor: sideColor(p.side) }}>
              <p className="mb-2 text-sm">
                <span style={{ color: sideColor(p.side) }}>{p.username}</span>
                {s.turn === p.seat && <span className="ml-2 text-xs text-gold-light">to play</span>}
                {s.dealer === p.seat && (
                  <span className="ml-2 text-xs text-foreground/50">dealer</span>
                )}
              </p>
              <div className="flex flex-wrap gap-1">
                {sortHand(s.hands[p.seat] ?? [], 'suit').map((c) => (
                  <PlayingCard key={c} id={c} width={36} />
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="text-center text-xs text-foreground/50">
          {match.config.mode === 'THREE'
            ? `Totals: ${s.totals.join(' · ')}`
            : `Lead ${Math.abs(s.lead)} to ${s.lead >= 0 ? 'side 1' : 'side 2'} · baazis ${s.baazisWon.join(' – ')}`}
        </p>
      </div>
    </div>
  );
}
