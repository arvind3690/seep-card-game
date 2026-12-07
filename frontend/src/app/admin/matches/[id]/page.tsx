'use client';

import type { MatchDetailResponse } from '@seep/shared';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Badge, errorText, fmtDate, PageTitle } from '@/components/admin/ui';
import { ReplayViewer } from '@/components/replay-viewer';
import { Button } from '@/components/ui/button';
import { adminApi } from '@/lib/admin-api';

function exportJson(match: MatchDetailResponse): void {
  const blob = new Blob([JSON.stringify(match, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `seep-match-${match.id}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AdminMatchPage() {
  const { id } = useParams<{ id: string }>();
  const [match, setMatch] = useState<MatchDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    adminApi
      .match(id)
      .then(setMatch)
      .catch((err: unknown) => setError(errorText(err)));
  }, [id]);

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!match) return <p className="text-sm text-foreground/60">Loading…</p>;
  return (
    <div className="space-y-4">
      <PageTitle title={`Match ${match.roomCode}`}>
        <Button size="sm" variant="outline" onClick={() => exportJson(match)}>
          <Download className="size-4" /> Export JSON
        </Button>
      </PageTitle>
      <div className="flex flex-wrap gap-3 text-xs text-foreground/70">
        <Badge
          tone={
            match.status === 'FINISHED' ? 'good' : match.status === 'ABANDONED' ? 'bad' : 'warn'
          }
        >
          {match.status}
        </Badge>
        <span>{match.config.mode}</span>
        <span>Started {fmtDate(match.startedAt)}</span>
        <span>Ended {fmtDate(match.endedAt)}</span>
        <span>{match.moves.length} moves</span>
        <span>
          Players:{' '}
          {match.players.map((p, i) => (
            <span key={p.seat}>
              {i > 0 ? ', ' : ''}
              {p.userId ? (
                <Link href={`/admin/users/${p.userId}`} className="text-gold underline">
                  {p.username}
                </Link>
              ) : /bot\)$/.test(p.username) ? (
                p.username
              ) : (
                `${p.username} (bot)`
              )}
            </span>
          ))}
        </span>
      </div>
      <ReplayViewer match={match} />
    </div>
  );
}
