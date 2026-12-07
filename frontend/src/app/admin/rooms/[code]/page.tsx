'use client';

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import { GameTable } from '@/components/table/game-table';
import { NoticeToast } from '@/components/table/overlays';
import { Avatar } from '@/components/ui/avatar';
import { useSession } from '@/stores/session-store';
import { useGame } from '@/stores/game-store';

/** Read-only spectator view of any room (admins may watch private rooms too). */
export default function AdminWatchRoomPage() {
  const { code } = useParams<{ code: string }>();
  const me = useSession((s) => s.me);
  const { room, view, fatal, notice, connect, disconnect } = useGame();

  useEffect(() => {
    if (me) connect(code.toUpperCase(), me.id, true);
  }, [me, code, connect]);
  useEffect(() => () => disconnect(), [disconnect]);

  if (fatal) {
    return (
      <p className="text-sm text-foreground/70">
        {fatal.message}{' '}
        <Link href="/admin/rooms" className="text-gold underline">
          Back to rooms
        </Link>
      </p>
    );
  }
  if (!room) {
    return (
      <p className="flex items-center gap-2 text-sm text-foreground/60">
        <Loader2 className="size-4 animate-spin" /> Connecting to {code}…
      </p>
    );
  }
  if (view && (room.status === 'PLAYING' || room.status === 'FINISHED')) {
    return (
      <>
        <GameTable view={view} room={room} exitTo="/admin/rooms" />
        <NoticeToast notice={notice} />
      </>
    );
  }
  return (
    <div className="space-y-3">
      <h1 className="font-display text-2xl text-gold">Room {room.code}</h1>
      <p className="text-sm text-foreground/70">
        {room.status} · {room.mode} · {room.visibility.toLowerCase()} — the table appears here once
        a game starts.
      </p>
      <ul className="space-y-1">
        {room.seats.map((s) => (
          <li key={s.seat} className="flex items-center gap-2 text-sm">
            <Avatar avatar={s.avatar} size={24} /> Seat {s.seat + 1}: {s.username ?? 'empty'}
            {s.kind === 'BOT' ? ' (bot)' : ''}
          </li>
        ))}
      </ul>
      <Link href="/admin/rooms" className="text-sm text-gold underline">
        Back to rooms
      </Link>
    </div>
  );
}
