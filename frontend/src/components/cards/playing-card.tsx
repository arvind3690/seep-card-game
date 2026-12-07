'use client';

import type { CardId } from '@seep/shared';
import { motion } from 'framer-motion';
import type { KeyboardEvent } from 'react';
import { cardName } from '@/lib/moves';
import { cn } from '@/lib/utils';
import { useSettings } from '@/stores/settings-store';
import { CardBackArt, CardFace } from './card-art';

export interface PlayingCardProps {
  /** Omit (or set faceDown) for a hidden card. */
  id?: CardId | undefined;
  faceDown?: boolean;
  /** Width in px; height follows the 5:7 card ratio. */
  width?: number;
  /** Shared-layout id so the card animates between hand, floor and piles. */
  layoutId?: string | undefined;
  selected?: boolean;
  playable?: boolean;
  /** Gold glow: a legal target for the selected card. */
  glow?: boolean;
  dim?: boolean;
  onClick?: () => void;
  className?: string;
  testId?: string;
  label?: string;
}

export function PlayingCard({
  id,
  faceDown = false,
  width = 72,
  layoutId,
  selected = false,
  playable = false,
  glow = false,
  dim = false,
  onClick,
  className,
  testId,
  label,
}: PlayingCardProps) {
  const fourColor = useSettings((s) => s.fourColor);
  const back = useSettings((s) => s.cardBack);
  const hidden = faceDown || !id;
  const interactive = Boolean(onClick);
  const name = label ?? (hidden ? 'Face-down card' : cardName(id));
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (onClick && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onClick();
    }
  };
  return (
    <motion.div
      layout
      layoutId={layoutId}
      initial={false}
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
      whileHover={interactive && playable ? { y: -10 } : undefined}
      onClick={onClick}
      onKeyDown={interactive ? onKeyDown : undefined}
      role={interactive ? 'button' : 'img'}
      tabIndex={interactive ? 0 : undefined}
      aria-pressed={interactive ? selected : undefined}
      // Buttons take their name from the hidden text below (avoids a label/visible-text mismatch); images use aria-label.
      aria-label={interactive ? undefined : name}
      data-testid={testId}
      data-card={hidden ? undefined : id}
      data-playable={playable ? 'true' : undefined}
      style={{ width, height: Math.round(width * 1.4) }}
      className={cn(
        'relative shrink-0 select-none rounded-[7%] shadow-[0_4px_10px_rgba(0,0,0,0.45)] outline-none',
        interactive && 'cursor-pointer focus-visible:ring-2 focus-visible:ring-gold-light',
        selected && '-translate-y-4 ring-2 ring-gold-light',
        glow && 'ring-[3px] ring-gold shadow-[0_0_18px_6px_rgba(212,175,55,0.65)]',
        dim && 'opacity-55 saturate-50',
        className,
      )}
    >
      {interactive && <span className="sr-only">{name}</span>}
      {hidden ? <CardBackArt style={back} /> : <CardFace id={id} fourColor={fourColor} />}
    </motion.div>
  );
}
