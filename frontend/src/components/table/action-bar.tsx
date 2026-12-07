'use client';

import type { CardId, House, PlayMove } from '@seep/shared';
import { motion } from 'framer-motion';
import { Hammer, Hand, Landmark, Lock, Sparkles } from 'lucide-react';
import { cardLabel, describeMove, moveKey, moveKind, type MoveKind } from '@/lib/moves';
import { cn } from '@/lib/utils';

const ICONS: Record<MoveKind, typeof Hand> = {
  Capture: Sparkles,
  Build: Landmark,
  Break: Hammer,
  Cement: Lock,
  Throw: Hand,
  Bid: Sparkles,
};

/**
 * Lists the legal plays for the selected card (from the server's legalMoves). If throwing isn't legal, a "Try to
 * throw" button still sends it so the server can explain why (MUST_CAPTURE, MUST_HOLD_HOUSE_CARD, …).
 */
export function ActionBar({
  card,
  options,
  houses,
  activeKey,
  onHover,
  onPlay,
  onTryThrow,
  busy,
}: {
  card: CardId;
  options: PlayMove[];
  houses: House[];
  activeKey: string | null;
  onHover: (key: string | null) => void;
  onPlay: (move: PlayMove) => void;
  onTryThrow: () => void;
  busy: boolean;
}) {
  const canThrow = options.some((o) => o.type === 'THROW');
  return (
    <motion.div
      initial={{ y: 16, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      className="panel mx-auto flex max-w-2xl flex-wrap items-center justify-center gap-2 p-2"
      role="toolbar"
      aria-label={`Moves for ${cardLabel(card)}`}
      data-testid="action-bar"
    >
      <span className="px-2 text-xs text-foreground/60">{cardLabel(card)}:</span>
      {options.map((move, i) => {
        const key = moveKey(move);
        const kind = moveKind(move);
        const Icon = ICONS[kind];
        return (
          <button
            key={key}
            type="button"
            disabled={busy}
            onMouseEnter={() => onHover(key)}
            onMouseLeave={() => onHover(null)}
            onFocus={() => onHover(key)}
            onBlur={() => onHover(null)}
            onClick={() => onPlay(move)}
            data-testid={`option-${i}`}
            className={cn(
              'flex items-center gap-1.5 rounded-md border border-gold/30 bg-black/50 px-3 py-1.5 text-left text-xs hover:border-gold hover:bg-gold/15',
              activeKey === key && 'border-gold bg-gold/20 text-gold-light',
            )}
          >
            <Icon className="size-3.5 shrink-0 text-gold" />
            <span>{describeMove(move, houses)}</span>
          </button>
        );
      })}
      {!canThrow && (
        <button
          type="button"
          disabled={busy}
          onClick={onTryThrow}
          className="rounded-md border border-white/10 px-3 py-1.5 text-xs text-foreground/50 hover:text-foreground/80"
        >
          Throw…
        </button>
      )}
    </motion.div>
  );
}

export function BidSelector({
  values,
  onBid,
  busy,
}: {
  values: number[];
  onBid: (value: number) => void;
  busy: boolean;
}) {
  return (
    <motion.div
      initial={{ scale: 0.9, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      className="panel mx-auto flex flex-col items-center gap-3 p-4"
      data-testid="bid-selector"
    >
      <p className="font-display text-gold">Your bid — choose a house value you hold</p>
      <div className="flex gap-2">
        {[9, 10, 11, 12, 13].map((v) => {
          const ok = values.includes(v);
          return (
            <motion.button
              key={v}
              type="button"
              disabled={!ok || busy}
              whileHover={ok ? { y: -4 } : undefined}
              whileTap={ok ? { scale: 0.92 } : undefined}
              onClick={() => onBid(v)}
              data-testid={`bid-${v}`}
              aria-label={`Bid ${v}`}
              className={cn(
                'flex size-14 items-center justify-center rounded-full border-4 border-dashed font-display text-lg font-bold shadow-lg',
                ok
                  ? 'border-white/80 bg-gradient-to-b from-gold-light to-gold text-black'
                  : 'border-white/10 bg-white/5 text-white/25',
              )}
            >
              {v}
            </motion.button>
          );
        })}
      </div>
      <p className="text-xs text-foreground/50">9 = 9, 10, J = 11, Q = 12, K = 13</p>
    </motion.div>
  );
}
