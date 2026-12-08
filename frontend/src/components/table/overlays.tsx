'use client';

import type { DealResult, MatchEndedPayload, RoomView } from '@seep/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, RotateCw, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PlayingCard } from '@/components/cards/playing-card';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import type { Notice, SeepFlash } from '@/stores/game-store';
import { sideColor, sideName } from './seat-layout';

/** Gold particle burst + "SEEP!" banner + brief screen glow. */
export function SeepCelebration({ seep, room }: { seep: SeepFlash | null; room: RoomView | null }) {
  const [doneId, setDoneId] = useState<number | null>(null);
  const shown = seep && seep.id !== doneId ? seep : null;
  useEffect(() => {
    if (!seep) return;
    const t = setTimeout(() => setDoneId(seep.id), 2400);
    return () => clearTimeout(t);
  }, [seep]);
  const particles = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => {
        const angle = (i / 36) * Math.PI * 2;
        const dist = 140 + ((i * 53) % 120);
        return {
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist,
          size: 6 + ((i * 7) % 8),
          delay: (i % 6) * 0.03,
        };
      }),
    [],
  );
  const who = shown && room ? (room.seats[shown.seat]?.username ?? '') : '';
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown.id}
          className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          data-testid="seep-banner"
        >
          <motion.div
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.6, 0] }}
            transition={{ duration: 1.2 }}
            style={{
              background: 'radial-gradient(circle, rgba(245,214,123,0.55) 0%, transparent 65%)',
            }}
          />
          {particles.map((p, i) => (
            <motion.span
              key={i}
              className="absolute rounded-full bg-gradient-to-b from-gold-light to-gold"
              style={{ width: p.size, height: p.size }}
              initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
              animate={{ x: p.x, y: p.y + 60, opacity: 0, scale: 0.4 }}
              transition={{ duration: 1.4, delay: p.delay, ease: 'easeOut' }}
            />
          ))}
          <motion.div
            initial={{ scale: 0.3, rotate: -8, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 320, damping: 14 }}
            className="text-center"
          >
            <p className="gold-text font-display text-7xl font-bold tracking-widest drop-shadow-[0_0_30px_rgba(212,175,55,0.8)] sm:text-8xl">
              SEEP!
            </p>
            <p className="mt-2 text-lg text-gold-light">
              {who} sweeps the floor
              {shown.taken
                ? ` · takes ${room?.seats[shown.taken.fromSide]?.username ?? 'their'}'s ${shown.taken.count} cards`
                : shown.points > 0
                  ? ` · +${shown.points}`
                  : ''}
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** End-of-deal summary: card points, seeps, totals and the captured scoring cards per side. */
export function DealSummary({
  result,
  room,
  onClose,
}: {
  result: DealResult | null;
  room: RoomView | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(onClose, 9000);
    return () => clearTimeout(t);
  }, [result, onClose]);
  return (
    <Modal
      open={result !== null}
      onClose={onClose}
      title={result ? `Deal ${result.dealIndex + 1} scored` : ''}
      className="max-w-lg"
    >
      {result && room && (
        <div className="space-y-4" data-testid="deal-summary">
          {result.totals.map((total, side) => (
            <div key={side} className="rounded-lg border border-white/10 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold" style={{ color: sideColor(side) }}>
                  {sideName(room, side)}
                </span>
                <span className="font-display text-xl text-gold-light">{total}</span>
              </div>
              <p className="mb-2 text-xs text-foreground/60">
                Cards {result.cardPoints[side] ?? 0} · Seeps {result.seepCounts[side] ?? 0} (+
                {result.seepPoints[side] ?? 0}) · {result.capturedCounts[side] ?? 0} cards captured
                {result.belowMinimum.includes(side) ? ' · below minimum' : ''}
                {(result.moreCards?.[side] ?? 0) > 0
                  ? ` · more cards +${result.moreCards[side] ?? 0}`
                  : ''}
              </p>
              {result.satthi === side && (
                <p className="mb-2 font-display text-sm text-gold-light">
                  Satthi! All 30 card points — scored as 60.
                </p>
              )}
              <div className="flex flex-wrap gap-1">
                {(result.scoringCards[side] ?? []).map((id) => (
                  <PlayingCard key={id} id={id} width={30} />
                ))}
              </div>
            </div>
          ))}
          {result.baaziWinner !== null && (
            <p className="text-center font-display text-gold">
              {sideName(room, result.baaziWinner)} wins the baazi
              {result.baaziReason === 'MINIMUM_RULE' ? ' (minimum rule)' : ''}!
            </p>
          )}
          <Button className="w-full" onClick={onClose}>
            Continue
          </Button>
        </div>
      )}
    </Modal>
  );
}

export function MatchEndModal({
  ended,
  room,
  mySide,
  onRematch,
  onLeave,
  voted,
}: {
  ended: MatchEndedPayload | null;
  room: RoomView | null;
  mySide: number | null;
  onRematch: () => void;
  onLeave: () => void;
  voted: boolean;
}) {
  const won = ended && mySide !== null ? ended.winnerSide === mySide : null;
  const humans = room?.seats.filter((s) => s.kind === 'HUMAN').length ?? 0;
  return (
    <Modal open={ended !== null} onClose={() => undefined} title="Match over" dismissible={false}>
      {ended && room && (
        <div className="space-y-4 text-center" data-testid="match-ended">
          <Trophy className="mx-auto size-14 text-gold" />
          <p className="font-display text-2xl text-gold-light">
            {won === null
              ? `${sideName(room, ended.winnerSide)} wins!`
              : won
                ? 'You win!'
                : 'You lose'}
          </p>
          <p className="text-sm text-foreground/70">
            {ended.result.deals} deals ·{' '}
            {room.mode === 'THREE'
              ? ended.result.totals.map((t, side) => `${sideName(room, side)} ${t}`).join(' · ')
              : `Baazis ${ended.result.baazisWon.join(' – ')}`}
          </p>
          {mySide !== null && (
            <Button className="w-full" onClick={onRematch} disabled={voted} data-testid="rematch">
              {voted ? `Waiting for others (${room.rematchVotes.length}/${humans})` : 'Rematch'}
            </Button>
          )}
          <Button variant="outline" className="w-full" onClick={onLeave}>
            Back to lobby
          </Button>
        </div>
      )}
    </Modal>
  );
}

export function ReconnectingOverlay({ show }: { show: boolean }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          role="status"
        >
          <div className="panel flex items-center gap-3 px-6 py-4">
            <Loader2 className="size-5 animate-spin text-gold" />
            <span>Reconnecting… your seat is kept for you.</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function NoticeToast({ notice }: { notice: Notice | null }) {
  const [doneId, setDoneId] = useState<number | null>(null);
  const shown = notice && notice.id !== doneId ? notice : null;
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setDoneId(notice.id), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown.id}
          role="alert"
          data-testid="notice"
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -20, opacity: 0 }}
          className="fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-red-400/50 bg-[#2a0d0d]/95 px-4 py-2 text-sm text-red-100 shadow-xl"
        >
          {shown.message}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Portrait phones: suggest landscape (the table still works in portrait). */
export function RotateHint() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div className="fixed inset-x-3 bottom-3 z-50 flex items-center gap-3 rounded-lg border border-gold/30 bg-black/85 px-3 py-2 text-xs portrait:flex landscape:hidden sm:hidden">
      <RotateCw className="size-4 shrink-0 text-gold" />
      <span className="flex-1">Rotate your phone for the full table.</span>
      <button type="button" className="text-gold" onClick={() => setDismissed(true)}>
        OK
      </button>
    </div>
  );
}
