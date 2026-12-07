'use client';

import { memo } from 'react';
import type { CardId } from '@seep/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { PlayingCard } from '@/components/cards/playing-card';
import { sortHand } from '@/lib/moves';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings-store';

export const MyHand = memo(function MyHand({
  hand,
  playable,
  selected,
  myTurn,
  onSelect,
  cardWidth,
  shakeId,
}: {
  hand: CardId[];
  playable: Set<CardId>;
  selected: CardId | null;
  myTurn: boolean;
  onSelect: (id: CardId) => void;
  cardWidth: number;
  /** Card that just had an illegal attempt (gentle shake). */
  shakeId: string | null;
}) {
  const sortMode = useSettings((s) => s.sortMode);
  const sorted = sortHand(hand, sortMode);
  const n = sorted.length;
  const overlap = n > 8 ? cardWidth * 0.5 : n > 5 ? cardWidth * 0.35 : cardWidth * 0.15;
  return (
    <div
      className="flex items-end justify-center"
      // Transforms (fan drop + rotation) don't take layout space: pad for the overhang.
      style={{ minHeight: cardWidth * 1.4 + 8, paddingBottom: Math.round(cardWidth * 0.28) }}
      data-testid="my-hand"
      aria-label="Your hand"
    >
      <AnimatePresence initial={false}>
        {sorted.map((id, i) => {
          const offset = i - (n - 1) / 2;
          const canPlay = myTurn && playable.has(id);
          return (
            <motion.div
              key={id}
              initial={{ y: -220, opacity: 0, rotate: 0 }}
              animate={{ y: Math.abs(offset) * 3, opacity: 1, rotate: offset * 2.5 }}
              exit={{ opacity: 0 }}
              transition={{ type: 'spring', stiffness: 300, damping: 28, delay: 0.02 * i }}
              style={{ marginLeft: i === 0 ? 0 : -overlap, zIndex: i }}
              className={cn('origin-bottom', shakeId === id && 'shake')}
            >
              <PlayingCard
                id={id}
                width={cardWidth}
                layoutId={`card-${id}`}
                selected={selected === id}
                playable={canPlay}
                dim={myTurn && !canPlay}
                onClick={() => onSelect(id)}
                testId={`hand-${id}`}
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
});
