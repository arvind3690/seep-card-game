'use client';

import { memo } from 'react';
import type { RoomView } from '@seep/shared';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MatchView } from '@/stores/game-store';
import { sideColor, sideName } from './seat-layout';

/** Running match score: lead bar towards the baazi (FOUR/TWO) or totals towards the target (THREE). */
export const ScorePanel = memo(function ScorePanel({
  view,
  room,
  compact = false,
}: {
  view: MatchView;
  room: RoomView;
  /** Short screens: deal line + bar only. */
  compact?: boolean;
}) {
  const rules = view.config.rules;
  const sides = view.config.mode === 'FOUR' || view.config.mode === 'TWO' ? 2 : 3;
  const seepCounts = Array.from(
    { length: sides },
    (_, side) => view.seeps.filter((s) => s.side === side).length,
  );
  return (
    <div
      className={cn('panel w-full space-y-2 text-xs', compact ? 'max-w-56 p-2' : 'max-w-xs p-3')}
      data-testid="score-panel"
      aria-label="Score"
    >
      <div className="flex items-center justify-between">
        <span className="font-display text-sm text-gold">Deal {view.dealIndex + 1}</span>
        {view.config.mode === 'TWO' && <span className="text-foreground/60">Half {view.half}</span>}
        {view.bid !== null && <span className="text-foreground/70">Bid {view.bid}</span>}
      </div>
      {view.config.mode === 'THREE' ? (
        <div className="space-y-1.5">
          {view.totals.map((total, side) => (
            <div key={side}>
              <div className="flex justify-between">
                <span className="truncate" style={{ color: sideColor(side) }}>
                  {sideName(room, side)}
                </span>
                <span>
                  {total} / {rules.targetScore}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded bg-white/10">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.min(100, (total / rules.targetScore) * 100)}%`,
                    background: sideColor(side),
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <LeadBar
          lead={view.lead}
          target={rules.variant === 'THIRTY' ? rules.thirtyLeadTarget : rules.baaziTarget}
          room={room}
          baazis={view.baazisWon}
        />
      )}
      <div
        className={cn(
          'flex flex-wrap gap-x-3 gap-y-1 border-t border-white/10 pt-2 text-foreground/70',
          compact && 'hidden',
        )}
      >
        {Array.from({ length: sides }, (_, side) => (
          <span key={side} className="flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ background: sideColor(side) }} />
            {view.capturedCounts[side] ?? 0} cards
            {(seepCounts[side] ?? 0) > 0 && (
              <span className="flex items-center gap-0.5 text-gold-light">
                <Sparkles className="size-3" /> {seepCounts[side]} seep
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
});

function LeadBar({
  lead,
  target,
  room,
  baazis,
}: {
  lead: number;
  target: number;
  room: RoomView;
  baazis: number[];
}) {
  // lead > 0 means side 0 ahead. Bar centre = even.
  const pct = Math.max(-1, Math.min(1, lead / target));
  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-2">
        <span className="truncate" style={{ color: sideColor(0) }}>
          {sideName(room, 0)}
        </span>
        <span className="truncate text-right" style={{ color: sideColor(1) }}>
          {sideName(room, 1)}
        </span>
      </div>
      <div
        className="relative h-2.5 overflow-hidden rounded bg-white/10"
        role="img"
        aria-label={lead === 0 ? 'Scores are even' : `Lead of ${Math.abs(lead)} out of ${target}`}
      >
        <div className="absolute top-0 left-1/2 h-full w-px bg-white/40" />
        <div
          className="absolute top-0 h-full"
          style={
            pct >= 0
              ? { left: `${50 - pct * 50}%`, width: `${pct * 50}%`, background: sideColor(0) }
              : { left: '50%', width: `${-pct * 50}%`, background: sideColor(1) }
          }
        />
      </div>
      <div className="flex justify-between text-foreground/60">
        <span>Baazi {baazis[0] ?? 0}</span>
        <span>
          {lead === 0 ? `Even · first to +${target}` : `Lead ${Math.abs(lead)} / ${target}`}
        </span>
        <span>Baazi {baazis[1] ?? 0}</span>
      </div>
    </div>
  );
}
