'use client';

import { ROOM_CODE_LENGTH, type RoomListItem, type TableMode } from '@seep/shared';
import { Coins, Eye, Gift, Globe2, Lock, RefreshCw, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { useRequireSession } from '@/hooks/use-require-session';
import { api, ApiError } from '@/lib/api';
import { friendlyError } from '@/lib/moves';
import { playSound } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { useSession } from '@/stores/session-store';

const MODES: { mode: TableMode; title: string; blurb: string; seats: number }[] = [
  { mode: 'FOUR', title: '4 players', blurb: 'Two teams — partners sit opposite', seats: 4 },
  { mode: 'THREE', title: '3 players', blurb: 'Everyone for themselves, first to 200', seats: 3 },
  { mode: 'TWO', title: '2 players', blurb: 'Head to head with reserve hands', seats: 2 },
];

function SeatDots({ seats, active }: { seats: number; active?: boolean }) {
  return (
    <span className="flex gap-1" aria-hidden>
      {Array.from({ length: seats }, (_, i) => (
        <span key={i} className={cn('size-2.5 rounded-full', active ? 'bg-gold' : 'bg-gold/40')} />
      ))}
    </span>
  );
}

function CreateRoom() {
  const router = useRouter();
  const [mode, setMode] = useState<TableMode>('FOUR');
  const [visibility, setVisibility] = useState<'PRIVATE' | 'PUBLIC'>('PRIVATE');
  const [timer, setTimer] = useState(30);
  const [baaziTarget, setBaaziTarget] = useState(100);
  const [targetScore, setTargetScore] = useState(200);
  const [minimumRule, setMinimumRule] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const rules =
        mode === 'THREE' ? { targetScore, minimumRule: false } : { baaziTarget, minimumRule };
      const { room } = await api.createRoom({ mode, visibility, turnTimerSeconds: timer, rules });
      router.push(`/room/${room.code}`);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? friendlyError(err.code, err.message)
          : 'Could not create the room.',
      );
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void create(e)} className="panel space-y-5 p-5" aria-label="Create room">
      <h2 className="font-display text-xl text-gold">Create a room</h2>
      <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Table size">
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            role="radio"
            aria-checked={mode === m.mode}
            data-testid={`mode-${m.mode}`}
            onClick={() => setMode(m.mode)}
            className={cn(
              'flex flex-col items-start gap-2 rounded-lg border p-3 text-left transition',
              mode === m.mode
                ? 'border-gold bg-gold/10 shadow-[0_0_16px_rgba(212,175,55,0.25)]'
                : 'border-gold/20 hover:border-gold/50',
            )}
          >
            <SeatDots seats={m.seats} active={mode === m.mode} />
            <span className="font-semibold">{m.title}</span>
            <span className="text-xs text-foreground/60">{m.blurb}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="variant">Variant</Label>
          <select
            id="variant"
            className="h-11 w-full rounded-md border border-gold/30 bg-black/40 px-3 text-sm"
            defaultValue="HUNDRED"
          >
            <option value="HUNDRED">100 points (classic)</option>
            <option value="THIRTY" disabled>
              30 points (Punjab) — coming soon
            </option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="timer">Turn timer</Label>
          <select
            id="timer"
            value={timer}
            onChange={(e) => setTimer(Number(e.target.value))}
            className="h-11 w-full rounded-md border border-gold/30 bg-black/40 px-3 text-sm"
          >
            {[15, 30, 45, 60, 90].map((s) => (
              <option key={s} value={s}>
                {s} seconds
              </option>
            ))}
          </select>
        </div>
        {mode === 'THREE' ? (
          <div className="space-y-1.5">
            <Label htmlFor="target">Play to</Label>
            <select
              id="target"
              value={targetScore}
              onChange={(e) => setTargetScore(Number(e.target.value))}
              className="h-11 w-full rounded-md border border-gold/30 bg-black/40 px-3 text-sm"
            >
              {[100, 200, 300].map((s) => (
                <option key={s} value={s}>
                  {s} points
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="baazi">Baazi (lead to win)</Label>
            <select
              id="baazi"
              value={baaziTarget}
              onChange={(e) => setBaaziTarget(Number(e.target.value))}
              className="h-11 w-full rounded-md border border-gold/30 bg-black/40 px-3 text-sm"
            >
              {[50, 100, 150, 200].map((s) => (
                <option key={s} value={s}>
                  {s} points
                </option>
              ))}
            </select>
          </div>
        )}
        {mode !== 'THREE' && (
          <label className="flex items-center gap-3 self-end pb-3 text-sm">
            <input
              type="checkbox"
              checked={minimumRule}
              onChange={(e) => setMinimumRule(e.target.checked)}
              className="size-4 accent-[#D4AF37]"
            />
            Minimum rule (under 9 points loses the baazi)
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg bg-black/40 p-1" role="radiogroup" aria-label="Visibility">
          {(['PRIVATE', 'PUBLIC'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={visibility === v}
              onClick={() => setVisibility(v)}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm',
                visibility === v ? 'bg-gold text-black' : 'text-foreground/70',
              )}
            >
              {v === 'PRIVATE' ? <Lock className="size-3.5" /> : <Globe2 className="size-3.5" />}
              {v === 'PRIVATE' ? 'Private' : 'Public'}
            </button>
          ))}
        </div>
        <Button
          type="submit"
          size="lg"
          className="ml-auto"
          disabled={busy}
          data-testid="create-room"
        >
          {busy ? 'Creating…' : 'Create room'}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
    </form>
  );
}

function JoinByCode() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  async function join(e: FormEvent): Promise<void> {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    try {
      await api.room(clean);
      router.push(`/room/${clean}`);
    } catch (err) {
      setError(err instanceof ApiError ? friendlyError(err.code, err.message) : 'Room not found.');
    }
  }
  return (
    <form onSubmit={(e) => void join(e)} className="panel space-y-3 p-5" aria-label="Join by code">
      <h2 className="font-display text-xl text-gold">Join with a code</h2>
      <div className="flex gap-2">
        <Input
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
            setError(null);
          }}
          placeholder="ABC123"
          maxLength={ROOM_CODE_LENGTH}
          aria-label="Room code"
          data-testid="join-code"
          className="font-mono text-lg tracking-[0.4em] uppercase"
        />
        <Button type="submit" disabled={code.length !== ROOM_CODE_LENGTH} data-testid="join-submit">
          Join
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
    </form>
  );
}

function DailyChips() {
  const me = useSession((s) => s.me);
  const load = useSession((s) => s.load);
  const [message, setMessage] = useState<string | null>(null);
  if (!me) return null;
  async function claim(): Promise<void> {
    try {
      const res = await api.claimDaily();
      playSound('seep');
      setMessage(`+${res.amount} virtual chips!`);
      await load();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Could not claim chips.');
    }
  }
  return (
    <div className="panel flex items-center gap-4 p-5">
      <Coins className="size-8 shrink-0 text-gold" />
      <div className="flex-1">
        <p className="text-sm text-foreground/70">Your virtual chips</p>
        <p className="font-display text-2xl text-gold-light">{me.chips.toLocaleString()}</p>
        {message && <p className="text-xs text-gold-light/80">{message}</p>}
      </div>
      <Button variant="outline" onClick={() => void claim()} disabled={!me.canClaimDaily}>
        <Gift className="size-4" /> {me.canClaimDaily ? 'Daily chips' : 'Claimed today'}
      </Button>
    </div>
  );
}

function PublicRooms() {
  const router = useRouter();
  const [rooms, setRooms] = useState<RoomListItem[] | null>(null);
  const refresh = useCallback(() => {
    api
      .rooms()
      .then((r) => setRooms(r.rooms))
      .catch(() => setRooms([]));
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);
  return (
    <section className="panel p-5" aria-label="Public rooms">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-xl text-gold">Public rooms</h2>
        <Button variant="ghost" size="sm" onClick={refresh} aria-label="Refresh rooms">
          <RefreshCw className="size-4" />
        </Button>
      </div>
      {rooms === null ? (
        <p className="text-sm text-foreground/50">Loading…</p>
      ) : rooms.length === 0 ? (
        <p className="text-sm text-foreground/50">No public rooms right now. Create one!</p>
      ) : (
        <ul className="divide-y divide-gold/10">
          {rooms.map((r) => {
            const full = r.seatsTaken >= r.seatsTotal || r.status !== 'LOBBY';
            return (
              <li key={r.code} className="flex items-center gap-3 py-2.5">
                <span className="font-mono text-gold-light">{r.code}</span>
                <span className="text-sm">{r.hostName}</span>
                <span className="text-xs text-foreground/50">
                  {r.mode === 'FOUR' ? '4p teams' : r.mode === 'THREE' ? '3p' : '2p'}
                </span>
                <span className="ml-auto flex items-center gap-1 text-xs text-foreground/70">
                  <Users className="size-3.5" /> {r.seatsTaken}/{r.seatsTotal}
                  {r.spectatorCount > 0 && (
                    <>
                      <Eye className="ml-2 size-3.5" /> {r.spectatorCount}
                    </>
                  )}
                </span>
                <Button
                  size="sm"
                  variant={full ? 'ghost' : 'outline'}
                  onClick={() => router.push(`/room/${r.code}${full ? '?watch=1' : ''}`)}
                >
                  {full ? 'Watch' : 'Join'}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function LobbyPage() {
  const me = useRequireSession();
  if (!me) return <p className="p-10 text-center text-foreground/60">Loading…</p>;
  return (
    <div className="felt felt-noise flex-1">
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <CreateRoom />
          <PublicRooms />
        </div>
        <div className="space-y-5">
          <JoinByCode />
          <DailyChips />
        </div>
      </div>
    </div>
  );
}
