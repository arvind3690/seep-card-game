'use client';

import type { UserStatsResponse } from '@seep/shared';
import { History, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { Avatar, AVATAR_KEYS } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { useRequireSession } from '@/hooks/use-require-session';
import { api, ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session-store';

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="panel p-4 text-center">
      <p className="font-display text-3xl text-gold-light">{value}</p>
      <p className="text-xs text-foreground/60 uppercase">{label}</p>
    </div>
  );
}

function EditProfile({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useSession((s) => s.me);
  const update = useSession((s) => s.update);
  const [username, setUsername] = useState(me?.username ?? '');
  const [avatar, setAvatar] = useState(me?.avatar ?? 'default');
  const [error, setError] = useState<string | null>(null);
  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    try {
      await update({ username, avatar });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save.');
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Edit profile">
      <form onSubmit={(e) => void save(e)} className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor="name">Display name</Label>
          <Input
            id="name"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            minLength={3}
            maxLength={20}
            required
          />
        </div>
        <div>
          <Label>Avatar</Label>
          <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Avatar">
            {AVATAR_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={avatar === key}
                aria-label={key}
                onClick={() => setAvatar(key)}
                className={cn('rounded-full p-0.5', avatar === key && 'ring-2 ring-gold')}
              >
                <Avatar avatar={key} size={40} />
              </button>
            ))}
          </div>
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <Button type="submit" className="w-full">
          Save
        </Button>
      </form>
    </Modal>
  );
}

export default function ProfilePage() {
  const me = useRequireSession();
  const [stats, setStats] = useState<UserStatsResponse | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (me)
      void api
        .stats(me.id)
        .then(setStats)
        .catch(() => undefined);
  }, [me]);
  if (!me) return <p className="p-10 text-center text-foreground/60">Loading…</p>;
  const winRate =
    me.stats.gamesPlayed > 0 ? Math.round((me.stats.gamesWon / me.stats.gamesPlayed) * 100) : 0;
  return (
    <div className="felt flex-1">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar avatar={me.avatar} size={72} />
          <div>
            <h1 className="font-display text-3xl text-gold">{me.username}</h1>
            <p className="text-sm text-foreground/60">
              {me.isGuest ? 'Guest account' : me.email} · {me.chips.toLocaleString()} virtual chips
            </p>
          </div>
          <div className="ml-auto flex gap-2">
            {me.isGuest && (
              <Link href="/auth?mode=register&next=/profile">
                <Button variant="outline">Save my progress</Button>
              </Link>
            )}
            <Button variant="ghost" onClick={() => setEditing(true)}>
              <Pencil className="size-4" /> Edit
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Stat label="Games" value={me.stats.gamesPlayed} />
          <Stat label="Wins" value={me.stats.gamesWon} />
          <Stat label="Win rate" value={`${winRate}%`} />
          <Stat label="Seeps" value={me.stats.seeps} />
          <Stat label="Best deal" value={me.stats.bestDeal} />
        </div>
        <section className="panel p-4">
          <h2 className="mb-3 flex items-center gap-2 font-display text-xl text-gold">
            <History className="size-5" /> Match history
          </h2>
          {stats === null ? (
            <p className="text-sm text-foreground/60">Loading…</p>
          ) : stats.recentMatches.length === 0 ? (
            <p className="text-sm text-foreground/60">No matches yet.</p>
          ) : (
            <ul className="divide-y divide-white/5">
              {stats.recentMatches.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span
                    className={cn(
                      'w-14 font-semibold',
                      m.won === true
                        ? 'text-emerald-400'
                        : m.won === false
                          ? 'text-red-400'
                          : 'text-foreground/50',
                    )}
                  >
                    {m.won === true
                      ? 'Won'
                      : m.won === false
                        ? 'Lost'
                        : m.status === 'IN_PROGRESS'
                          ? 'Live'
                          : '—'}
                  </span>
                  <span>
                    {m.mode === 'FOUR'
                      ? '4 players'
                      : m.mode === 'THREE'
                        ? '3 players'
                        : '2 players'}
                  </span>
                  <span className="font-mono text-xs text-foreground/50">{m.roomCode}</span>
                  <span className="text-xs text-foreground/50">
                    {new Date(m.startedAt).toLocaleString()}
                  </span>
                  {m.status !== 'IN_PROGRESS' && (
                    <Link href={`/replay/${m.id}`} className="ml-auto text-gold hover:underline">
                      Replay
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <EditProfile key={String(editing)} open={editing} onClose={() => setEditing(false)} />
    </div>
  );
}
