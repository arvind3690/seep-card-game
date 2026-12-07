'use client';

import type { LeaderboardEntry } from '@seep/shared';
import { Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

export default function LeaderboardPage() {
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api
      .leaderboard(50)
      .then((r) => setEntries(r.entries))
      .catch(() => setError(true));
  }, []);
  return (
    <div className="felt flex-1">
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="gold-text mb-6 flex items-center gap-3 font-display text-4xl font-bold">
          <Trophy className="size-8 text-gold" /> Leaderboard
        </h1>
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gold/20 text-left text-xs text-foreground/60 uppercase">
                <th className="p-3">#</th>
                <th className="p-3">Player</th>
                <th className="p-3 text-right">Wins</th>
                <th className="p-3 text-right">Games</th>
                <th className="p-3 text-right">Seeps</th>
                <th className="p-3 text-right">Best deal</th>
              </tr>
            </thead>
            <tbody>
              {entries?.map((e) => (
                <tr key={e.id} className="border-b border-white/5">
                  <td className={cn('p-3 font-display', e.rank <= 3 && 'text-gold')}>{e.rank}</td>
                  <td className="p-3">
                    <span className="flex items-center gap-2">
                      <Avatar avatar={e.avatar} size={28} />
                      {e.username}
                      {e.isGuest && <span className="text-[10px] text-foreground/40">guest</span>}
                    </span>
                  </td>
                  <td className="p-3 text-right">{e.stats.gamesWon}</td>
                  <td className="p-3 text-right">{e.stats.gamesPlayed}</td>
                  <td className="p-3 text-right">{e.stats.seeps}</td>
                  <td className="p-3 text-right">{e.stats.bestDeal}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {entries?.length === 0 && (
            <p className="p-6 text-center text-foreground/60">
              No finished games yet — be the first!
            </p>
          )}
          {entries === null && !error && (
            <p className="p-6 text-center text-foreground/60">Loading…</p>
          )}
          {error && <p className="p-6 text-center text-red-300">Could not load the leaderboard.</p>}
        </div>
      </div>
    </div>
  );
}
