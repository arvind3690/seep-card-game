'use client';

import type { SeatView } from '@seep/shared';
import { motion } from 'framer-motion';
import { memo } from 'react';
import { Bot, WifiOff } from 'lucide-react';
import { PlayingCard } from '@/components/cards/playing-card';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { sideColor } from './seat-layout';
import { EmoteBubble, SeatTimerRing } from './turn-clock';

export interface PlayerSeatProps {
  seat: SeatView;
  handCount: number;
  reserveCount: number;
  isTurn: boolean;
  /** 0..1 of the turn timer left (null = no running timer). */
  isDealer: boolean;
  isBidder: boolean;
  bid: number | null;
  isMe: boolean;
  showTeams: boolean;
  compact?: boolean;
}

export const PlayerSeat = memo(function PlayerSeat({
  seat,
  handCount,
  reserveCount,
  isTurn,
  isDealer,
  isBidder,
  bid,
  isMe,
  showTeams,
  compact = false,
}: PlayerSeatProps) {
  const size = compact ? 44 : 56;
  const team = sideColor(seat.side);
  const away = seat.kind === 'HUMAN' && !seat.connected;
  return (
    <div
      className={cn('relative flex flex-col items-center gap-1', away && 'opacity-60')}
      data-testid={`seat-${seat.seat}`}
      data-turn={isTurn ? 'true' : undefined}
    >
      <div className="relative" style={{ width: size, height: size }}>
        <motion.div
          className="absolute inset-0 rounded-full"
          style={{ boxShadow: `0 0 0 3px ${showTeams ? team : 'rgba(212,175,55,0.5)'}` }}
          animate={
            isTurn
              ? {
                  boxShadow: [
                    `0 0 0 3px ${team}`,
                    `0 0 0 3px ${team}, 0 0 22px 6px rgba(245,214,123,0.6)`,
                  ],
                }
              : {}
          }
          transition={isTurn ? { repeat: Infinity, repeatType: 'reverse', duration: 0.9 } : {}}
        />
        <Avatar avatar={seat.avatar} size={size} className="relative" />
        {isTurn && <SeatTimerRing seat={seat.seat} size={size} />}
        {isDealer && (
          <span
            className="absolute -bottom-1 -left-1 flex size-5 items-center justify-center rounded-full border border-black bg-ivory text-[10px] font-bold text-black"
            title="Dealer"
          >
            D
          </span>
        )}
        {isBidder && bid !== null && (
          <span
            className="absolute -top-1 -right-2 rounded-full border border-gold bg-black px-1.5 text-[10px] font-bold text-gold"
            title={`Bid ${bid}`}
          >
            {bid}
          </span>
        )}
        {seat.botControlled && (
          <span
            className="absolute -right-1 -bottom-1 rounded-full bg-slate-700 p-0.5"
            title="A bot is playing this seat"
          >
            <Bot className="size-3.5 text-white" />
          </span>
        )}
        {away && !seat.botControlled && (
          <span
            className="absolute -right-1 -bottom-1 rounded-full bg-red-700 p-0.5"
            title="Disconnected"
          >
            <WifiOff className="size-3.5 text-white" />
          </span>
        )}
        <EmoteBubble userId={seat.userId} />
      </div>
      <div
        className={cn(
          'max-w-28 truncate rounded-full bg-black/60 px-2 py-0.5 text-center text-xs',
          isTurn && 'text-gold-light',
          isMe && 'font-semibold',
        )}
        title={seat.username ?? ''}
      >
        {seat.username ?? 'Empty'}
        {isMe ? ' (you)' : ''}
      </div>
      {!isMe && (
        <div
          className="flex items-center gap-1 text-[10px] text-foreground/70"
          aria-label={`${handCount} cards in hand`}
        >
          <div className="flex -space-x-3">
            {Array.from({ length: Math.min(handCount, 4) }, (_, i) => (
              <PlayingCard key={i} faceDown width={compact ? 14 : 18} />
            ))}
          </div>
          <span>{handCount}</span>
          {reserveCount > 0 && <span title="Reserve hand">+{reserveCount}R</span>}
        </div>
      )}
    </div>
  );
});
