'use client';

import { Loader2 } from 'lucide-react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { ChatPanel } from '@/components/table/chat-panel';
import { GameTable } from '@/components/table/game-table';
import { NoticeToast, ReconnectingOverlay } from '@/components/table/overlays';
import { RoomLobby } from '@/components/table/room-lobby';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { useRequireSession } from '@/hooks/use-require-session';
import { act, useGame } from '@/stores/game-store';

function SwapPrompt() {
  const requests = useGame((s) => s.swapRequests);
  const send = useGame((s) => s.send);
  const dismiss = useGame((s) => s.dismissSwap);
  const req = requests[0];
  const answer = (accept: boolean): void => {
    if (!req) return;
    dismiss(req.requestId);
    void act(send('seat:swapRespond', { requestId: req.requestId, accept }));
  };
  return (
    <Modal open={req !== undefined} onClose={() => answer(false)} title="Seat swap">
      {req && (
        <div className="space-y-4">
          <p className="text-sm">
            <strong>{req.fromUsername}</strong> wants to swap seats with you (seat{' '}
            {req.fromSeat + 1} ↔ seat {req.toSeat + 1}).
          </p>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => answer(false)}>
              No thanks
            </Button>
            <Button className="flex-1" onClick={() => answer(true)}>
              Swap
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function RoomScreen() {
  const me = useRequireSession();
  const params = useParams<{ code: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const code = (params.code ?? '').toUpperCase();
  const watch = search.get('watch') === '1';
  const { room, view, connection, fatal, notice, connect, disconnect } = useGame();

  useEffect(() => {
    if (!me) return;
    connect(code, me.id, watch);
  }, [me, code, watch, connect]);

  useEffect(() => () => disconnect(), [disconnect]);

  if (!me) return <p className="p-10 text-center text-foreground/60">Loading…</p>;

  if (fatal) {
    return (
      <div className="felt flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="font-display text-2xl text-gold">Room {code}</p>
        <p data-testid="room-fatal">{fatal.message}</p>
        <Button onClick={() => router.push('/lobby')}>Back to lobby</Button>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="felt flex flex-1 items-center justify-center gap-3 text-foreground/70">
        <Loader2 className="size-5 animate-spin text-gold" /> Joining room {code}…
      </div>
    );
  }

  const inGame = view !== null && (room.status === 'PLAYING' || room.status === 'FINISHED');
  return (
    <>
      {inGame ? <GameTable view={view} room={room} /> : <RoomLobby room={room} myUserId={me.id} />}
      <ChatPanel />
      <SwapPrompt />
      <NoticeToast notice={notice} />
      <ReconnectingOverlay show={connection === 'reconnecting'} />
    </>
  );
}

export default function RoomPage() {
  return (
    <Suspense>
      <RoomScreen />
    </Suspense>
  );
}
