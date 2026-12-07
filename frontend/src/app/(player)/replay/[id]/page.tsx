'use client';

import type { MatchDetailResponse } from '@seep/shared';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ReplayViewer } from '@/components/replay-viewer';
import { api, ApiError } from '@/lib/api';

export default function ReplayPage() {
  const { id } = useParams<{ id: string }>();
  const [match, setMatch] = useState<MatchDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .match(id)
      .then(setMatch)
      .catch((err: unknown) =>
        setError(err instanceof ApiError ? err.message : 'Could not load the match.'),
      );
  }, [id]);

  if (error) return <p className="p-10 text-center text-red-300">{error}</p>;
  if (!match) return <p className="p-10 text-center text-foreground/60">Loading…</p>;
  return (
    <div className="felt flex-1">
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <h1 className="font-display text-3xl text-gold">Replay</h1>
        <ReplayViewer match={match} />
      </div>
    </div>
  );
}
