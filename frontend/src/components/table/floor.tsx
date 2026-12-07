'use client';

import { memo } from 'react';
import type { CardId, House, SeatView } from '@seep/shared';
import { AnimatePresence, motion } from 'framer-motion';
import { PlayingCard } from '@/components/cards/playing-card';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

export interface FloorProps {
  loose: CardId[];
  faceDownCount: number;
  houses: House[];
  seats: SeatView[];
  /** Highlighted (legal target for the selected card / option). */
  glowCards: Set<string>;
  glowHouses: Set<string>;
  /** Clickable targets (they appear in at least one option for the selected card). */
  targetCards: Set<string>;
  targetHouses: Set<string>;
  onCardClick: (id: CardId) => void;
  onHouseClick: (id: string) => void;
  /** Direction (unit vector) towards the capturing seat for the sweep animation. */
  sweepTo: { x: number; y: number } | null;
  /** Direction new cards fly in from. */
  enterFrom: { x: number; y: number } | null;
  cardWidth: number;
}

function HousePile({
  house,
  seats,
  glow,
  target,
  onClick,
  cardWidth,
}: {
  house: House;
  seats: SeatView[];
  glow: boolean;
  target: boolean;
  onClick: () => void;
  cardWidth: number;
}) {
  const owners = house.owners
    .map((id) => seats.find((s) => s.playerId === id))
    .filter((s): s is SeatView => s !== undefined);
  const shown = house.cardIds.slice(-4);
  const offset = Math.max(8, cardWidth * 0.16);
  return (
    <motion.button
      type="button"
      layout
      initial={{ scale: 1.25, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 500, damping: 26 }}
      onClick={onClick}
      disabled={!target}
      data-testid={`house-${house.id}`}
      className={cn(
        'relative rounded-lg p-1 outline-none focus-visible:ring-2 focus-visible:ring-gold-light',
        target && 'cursor-pointer',
        glow && 'shadow-[0_0_22px_8px_rgba(212,175,55,0.55)] ring-[3px] ring-gold',
      )}
      style={{ width: cardWidth + offset * (shown.length - 1) + 8, height: cardWidth * 1.4 + 8 }}
    >
      {/* The button is named by this text; the visual parts below are decorative for screen readers. */}
      <span className="sr-only">
        {`House of ${house.value}${house.cemented ? ', pakka' : ''}, ${house.cardIds.length} cards, owned by ${owners
          .map((o) => o.username)
          .join(' and ')}`}
      </span>
      {shown.map((id, i) => (
        <div key={id} className="absolute top-1" style={{ left: 4 + i * offset }} aria-hidden>
          <PlayingCard id={id} width={cardWidth} layoutId={`card-${id}`} />
        </div>
      ))}
      <span
        aria-hidden
        className="absolute -top-3 left-1/2 z-10 flex size-8 -translate-x-1/2 items-center justify-center rounded-full border-2 border-black bg-gradient-to-b from-gold-light to-gold font-display text-sm font-bold text-black shadow-lg"
      >
        {house.value}
      </span>
      {house.cemented && (
        <span
          aria-hidden
          className="absolute right-0 bottom-3 z-10 -rotate-12 rounded border-2 border-red-800 bg-red-700/90 px-1.5 font-display text-[10px] font-bold tracking-wider text-white shadow"
        >
          PAKKA
        </span>
      )}
      <span
        aria-hidden
        className="absolute -bottom-3 left-1/2 z-10 flex -translate-x-1/2 -space-x-2"
      >
        {owners.map((o) => (
          <span key={o.seat} title={o.username ?? ''} className="rounded-full ring-2 ring-black">
            <Avatar avatar={o.avatar} size={20} />
          </span>
        ))}
      </span>
    </motion.button>
  );
}

export const Floor = memo(function Floor({
  loose,
  faceDownCount,
  houses,
  seats,
  glowCards,
  glowHouses,
  targetCards,
  targetHouses,
  onCardClick,
  onHouseClick,
  sweepTo,
  enterFrom,
  cardWidth,
}: FloorProps) {
  return (
    <div
      className="flex max-w-full flex-wrap content-center items-center justify-center gap-x-2 gap-y-5 px-2"
      data-testid="floor"
      aria-label="Floor"
    >
      {Array.from({ length: faceDownCount }, (_, i) => (
        <PlayingCard key={`down-${i}`} faceDown width={cardWidth} />
      ))}
      <AnimatePresence mode="popLayout">
        {houses.map((house) => (
          <HousePile
            key={house.id}
            house={house}
            seats={seats}
            glow={glowHouses.has(house.id)}
            target={targetHouses.has(house.id)}
            onClick={() => onHouseClick(house.id)}
            cardWidth={cardWidth}
          />
        ))}
        {loose.map((id) => (
          <motion.div
            key={id}
            layout
            initial={
              enterFrom
                ? { x: enterFrom.x * 260, y: enterFrom.y * 200, opacity: 0 }
                : { opacity: 0, scale: 0.8 }
            }
            animate={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            exit={
              sweepTo
                ? {
                    x: sweepTo.x * 320,
                    y: sweepTo.y * 260,
                    opacity: 0,
                    scale: 0.5,
                    transition: { duration: 0.45 },
                  }
                : { opacity: 0, scale: 0.6 }
            }
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
          >
            <PlayingCard
              id={id}
              width={cardWidth}
              glow={glowCards.has(id)}
              onClick={targetCards.has(id) ? () => onCardClick(id) : undefined}
              testId={`floor-${id}`}
            />
          </motion.div>
        ))}
      </AnimatePresence>
      {loose.length === 0 && houses.length === 0 && faceDownCount === 0 && (
        <p className="text-sm text-foreground/40 italic">The floor is clear</p>
      )}
    </div>
  );
});
