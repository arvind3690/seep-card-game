'use client';

/**
 * Small live-updating pieces of the table (turn timer ring, seconds left + tick sound, emote bubbles). They
 * subscribe to their own store slices and tick on their own, so the rest of the table does not re-render
 * every 100 ms.
 */
import type { Seat } from '@seep/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useCountdown } from '@/hooks/use-countdown';
import { playSound } from '@/lib/sound';
import { useGame } from '@/stores/game-store';

type Timer = { endsAt: number | null; durationMs: number; receivedAt: number; seat: Seat };

/** Local deadline for the running timer (corrects for clock skew using the server's duration). */
export function localDeadline(timer: Timer | null): number | null {
  if (!timer?.endsAt) return null;
  const remaining = timer.endsAt - timer.receivedAt;
  const plausible = remaining >= 0 && remaining <= timer.durationMs + 2000;
  return timer.receivedAt + (plausible ? Math.min(remaining, timer.durationMs) : timer.durationMs);
}

function useSeatCountdown(seat: Seat | null): { remaining: number | null; durationMs: number } {
  const timer = useGame((s) => (seat !== null && s.timer?.seat === seat ? s.timer : null));
  const remaining = useCountdown(localDeadline(timer));
  return { remaining, durationMs: timer?.durationMs ?? 0 };
}

export function SeatTimerRing({ seat, size }: { seat: Seat; size: number }) {
  const { remaining, durationMs } = useSeatCountdown(seat);
  if (remaining === null || durationMs <= 0) return null;
  const fraction = remaining / durationMs;
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  const color = fraction > 0.5 ? '#F5D67B' : fraction > 0.2 ? '#F59E0B' : '#EF4444';
  return (
    <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden>
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="rgba(0,0,0,0.5)"
        strokeWidth={4}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={4}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - fraction)}
        style={{ transition: 'stroke-dashoffset 0.1s linear' }}
      />
    </svg>
  );
}

/** " · 12s" after the status line on your turn, plus a tick sound in the last 5 seconds. */
export function TurnSeconds({ seat }: { seat: Seat }) {
  const { remaining } = useSeatCountdown(seat);
  const seconds = remaining === null ? null : Math.ceil(remaining / 1000);
  useEffect(() => {
    if (seconds !== null && seconds > 0 && seconds <= 5) playSound('tick');
  }, [seconds]);
  return seconds === null ? null : <span> · {seconds}s</span>;
}

const EMOTE_GLYPH: Record<string, string> = {
  wave: '👋',
  laugh: '😂',
  wow: '😮',
  clap: '👏',
  think: '🤔',
  angry: '😠',
  gg: 'GG',
  seep: '🧹',
};

/** The latest emote a player sent, floating over their avatar for 2.5 s. */
export function EmoteBubble({ userId }: { userId: string | null }) {
  const latest = useGame((s) => {
    if (!userId) return null;
    for (let i = s.chat.length - 1; i >= 0; i -= 1) {
      const m = s.chat[i];
      if (m && m.kind === 'emote' && m.userId === userId) return m;
    }
    return null;
  });
  const [hiddenId, setHiddenId] = useState<string | null>(null);
  useEffect(() => {
    if (!latest) return;
    const wait = Math.max(0, 2500 - (Date.now() - latest.at));
    const t = setTimeout(() => setHiddenId(latest.id), wait);
    return () => clearTimeout(t);
  }, [latest]);
  const show = latest && latest.id !== hiddenId ? latest : null;
  return (
    <AnimatePresence>
      {show && (
        <motion.span
          key={show.id}
          initial={{ scale: 0, y: 0, opacity: 0 }}
          animate={{ scale: 1, y: -34, opacity: 1 }}
          exit={{ opacity: 0, y: -50 }}
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 rounded-full bg-black/80 px-2 py-0.5 text-lg"
          role="status"
          aria-label={`Emote: ${show.text}`}
        >
          {EMOTE_GLYPH[show.text] ?? show.text}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
