'use client';

import type { BotLevel, RoomView, SeatView } from '@seep/shared';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Link2,
  Play,
  Settings2,
  Share2,
  UserMinus,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { ReportButton } from '@/components/report-dialog';
import { cn } from '@/lib/utils';
import { act, useGame } from '@/stores/game-store';
import { sideColor } from './seat-layout';

const SEAT_POS_4 = [
  'bottom-0 left-1/2 -translate-x-1/2',
  'right-0 top-1/2 -translate-y-1/2',
  'top-0 left-1/2 -translate-x-1/2',
  'left-0 top-1/2 -translate-y-1/2',
];
const SEAT_POS_3 = ['bottom-0 left-1/2 -translate-x-1/2', 'top-6 right-4', 'top-6 left-4'];
const SEAT_POS_2 = ['bottom-0 left-1/2 -translate-x-1/2', 'top-0 left-1/2 -translate-x-1/2'];

function shareUrl(code: string): string {
  return typeof window === 'undefined' ? `/room/${code}` : `${window.location.origin}/room/${code}`;
}

function SeatCard({
  seat,
  room,
  myUserId,
  isHost,
}: {
  seat: SeatView;
  room: RoomView;
  myUserId: string;
  isHost: boolean;
}) {
  const send = useGame((s) => s.send);
  const [level, setLevel] = useState<BotLevel>('easy');
  const mine = seat.userId === myUserId;
  const amSeated = room.seats.some((s) => s.userId === myUserId);
  const team = room.mode === 'FOUR' ? sideColor(seat.side) : undefined;
  return (
    <div
      className={cn(
        'panel flex w-40 flex-col items-center gap-2 p-3 text-center',
        mine && 'ring-2 ring-gold',
      )}
      style={team ? { borderColor: team } : undefined}
      data-testid={`lobby-seat-${seat.seat}`}
    >
      {room.mode === 'FOUR' && (
        <span className="text-[10px] tracking-wider uppercase" style={{ color: team }}>
          Team {seat.side === 0 ? 'Gold' : 'Sky'}
        </span>
      )}
      {seat.kind === 'EMPTY' ? (
        <>
          <div className="flex size-12 items-center justify-center rounded-full border-2 border-dashed border-gold/40 text-gold/60">
            {seat.seat + 1}
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void act(send(amSeated ? 'seat:swap' : 'seat:take', { seat: seat.seat }))
            }
          >
            {amSeated ? 'Move here' : 'Sit here'}
          </Button>
          {isHost && (
            <div className="flex items-center gap-1">
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as BotLevel)}
                aria-label="Bot level"
                className="h-8 rounded border border-gold/30 bg-black/50 px-1 text-xs"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void act(send('room:addBot', { seat: seat.seat, level }))}
                data-testid={`add-bot-${seat.seat}`}
              >
                <Bot className="size-4" /> Bot
              </Button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="relative">
            <Avatar avatar={seat.avatar} size={48} />
            {seat.userId === room.hostId && (
              <Crown className="absolute -top-2 -right-2 size-4 text-gold" aria-label="Host" />
            )}
          </div>
          <span className="max-w-full truncate text-sm font-semibold">{seat.username}</span>
          <span
            className={cn(
              'flex items-center gap-1 text-xs',
              seat.ready || seat.userId === room.hostId ? 'text-emerald-400' : 'text-foreground/50',
            )}
          >
            {seat.kind === 'BOT' ? (
              `${seat.botLevel ?? ''} bot`
            ) : seat.userId === room.hostId ? (
              'Host'
            ) : seat.ready ? (
              <>
                <Check className="size-3" /> Ready
              </>
            ) : (
              'Not ready'
            )}
            {seat.kind === 'HUMAN' && !seat.connected && ' · away'}
          </span>
          {isHost && seat.kind === 'BOT' && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void act(send('room:removeBot', { seat: seat.seat }))}
            >
              <X className="size-4" /> Remove
            </Button>
          )}
          {isHost && seat.kind === 'HUMAN' && !mine && seat.userId && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void act(send('room:kick', { userId: seat.userId }))}
            >
              <UserMinus className="size-4" /> Kick
            </Button>
          )}
          {!mine && seat.kind === 'HUMAN' && amSeated && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void act(send('seat:swap', { seat: seat.seat }))}
            >
              Ask to swap
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function RulesEditor({
  room,
  open,
  onClose,
}: {
  room: RoomView;
  open: boolean;
  onClose: () => void;
}) {
  const send = useGame((s) => s.send);
  const [timer, setTimer] = useState(room.turnTimerSeconds);
  const [visibility, setVisibility] = useState(room.visibility);
  const [baazi, setBaazi] = useState(room.rules.baaziTarget);
  const [target, setTarget] = useState(room.rules.targetScore);
  const [minimumRule, setMinimumRule] = useState(room.rules.minimumRule);
  const [seepValue, setSeepValue] = useState(room.rules.seepValue);
  async function save(): Promise<void> {
    const rules =
      room.mode === 'THREE'
        ? { targetScore: target, seepValue }
        : { baaziTarget: baazi, minimumRule, seepValue };
    if (await act(send('room:updateConfig', { rules, visibility, turnTimerSeconds: timer })))
      onClose();
  }
  const select = 'h-10 w-full rounded-md border border-gold/30 bg-black/40 px-2 text-sm';
  return (
    <Modal open={open} onClose={onClose} title="Table rules">
      <div className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="r-timer">Turn timer</Label>
          <select
            id="r-timer"
            className={select}
            value={timer}
            onChange={(e) => setTimer(Number(e.target.value))}
          >
            {[15, 30, 45, 60, 90].map((s) => (
              <option key={s} value={s}>
                {s} seconds
              </option>
            ))}
          </select>
        </div>
        {room.mode === 'THREE' ? (
          <div className="space-y-1">
            <Label htmlFor="r-target">Play to</Label>
            <select
              id="r-target"
              className={select}
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
            >
              {[100, 200, 300].map((s) => (
                <option key={s} value={s}>
                  {s} points
                </option>
              ))}
            </select>
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <Label htmlFor="r-baazi">Baazi target</Label>
              <select
                id="r-baazi"
                className={select}
                value={baazi}
                onChange={(e) => setBaazi(Number(e.target.value))}
              >
                {[50, 100, 150, 200].map((s) => (
                  <option key={s} value={s}>
                    {s} points
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={minimumRule}
                onChange={(e) => setMinimumRule(e.target.checked)}
                className="accent-[#D4AF37]"
              />
              Minimum rule (9 points)
            </label>
          </>
        )}
        <div className="space-y-1">
          <Label htmlFor="r-seep">Seep value</Label>
          <select
            id="r-seep"
            className={select}
            value={seepValue}
            onChange={(e) => setSeepValue(Number(e.target.value))}
          >
            {[25, 50, 75, 100].map((s) => (
              <option key={s} value={s}>
                {s} points
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="r-vis">Visibility</Label>
          <select
            id="r-vis"
            className={select}
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'PRIVATE')}
          >
            <option value="PRIVATE">Private (code only)</option>
            <option value="PUBLIC">Public (listed, spectators allowed)</option>
          </select>
        </div>
        <Button className="w-full" onClick={() => void save()}>
          Save rules
        </Button>
      </div>
    </Modal>
  );
}

export function RoomLobby({ room, myUserId }: { room: RoomView; myUserId: string }) {
  const send = useGame((s) => s.send);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [editing, setEditing] = useState(false);
  const isHost = room.hostId === myUserId;
  const mySeat = room.seats.find((s) => s.userId === myUserId);
  const positions =
    room.mode === 'FOUR' ? SEAT_POS_4 : room.mode === 'THREE' ? SEAT_POS_3 : SEAT_POS_2;
  const allFilled = room.seats.every((s) => s.kind !== 'EMPTY');
  const allReady = room.seats.every(
    (s) => s.kind !== 'HUMAN' || s.ready || s.userId === room.hostId,
  );
  // Rotate the preview so I am at the bottom.
  const rotation = mySeat ? mySeat.seat : 0;
  const n = room.seats.length;

  async function copy(kind: 'code' | 'link'): Promise<void> {
    await navigator.clipboard
      .writeText(kind === 'code' ? room.code : shareUrl(room.code))
      .catch(() => undefined);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1500);
  }

  async function share(): Promise<void> {
    if (navigator.share) {
      await navigator
        .share({
          title: 'Join my Seep table',
          text: `Room code ${room.code}`,
          url: shareUrl(room.code),
        })
        .catch(() => undefined);
    } else await copy('link');
  }

  return (
    <div className="felt felt-noise flex flex-1 flex-col items-center gap-6 px-4 py-6">
      <div className="panel flex w-full max-w-3xl flex-wrap items-center gap-4 p-4">
        <div>
          <p className="text-xs tracking-wider text-foreground/60 uppercase">Room code</p>
          <p
            className="font-mono text-3xl tracking-[0.3em] text-gold-light"
            data-testid="room-code"
          >
            {room.code}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void copy('code')}>
            <Copy className="size-4" /> {copied === 'code' ? 'Copied!' : 'Copy code'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void copy('link')}>
            <Link2 className="size-4" /> {copied === 'link' ? 'Copied!' : 'Copy link'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void share()} className="sm:hidden">
            <Share2 className="size-4" /> Share
          </Button>
          <ReportButton room={room} myUserId={myUserId} />
        </div>
        <div className="ml-auto text-right text-xs text-foreground/60">
          <p>
            {room.mode === 'FOUR'
              ? '4 players · teams'
              : room.mode === 'THREE'
                ? '3 players'
                : '2 players'}{' '}
            · {room.visibility === 'PUBLIC' ? 'Public' : 'Private'}
          </p>
          <p>
            {room.mode === 'THREE'
              ? `Play to ${room.rules.targetScore}`
              : `Baazi ${room.rules.baaziTarget}`}{' '}
            · Seep {room.rules.seepValue} · {room.turnTimerSeconds}s turns
          </p>
        </div>
      </div>

      <div className="relative h-[26rem] w-full max-w-2xl">
        <div className="absolute inset-x-[16%] inset-y-[22%] rounded-[50%] border-[8px] border-[#3b2414] bg-[radial-gradient(ellipse_at_center,#13603c,#0b3d2e)] shadow-[0_0_0_3px_#d4af37]" />
        {room.mode === 'FOUR' && (
          <p className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center text-xs text-foreground/60">
            Partners sit opposite
            <br />
            <span style={{ color: sideColor(0) }}>Gold: seats 1 & 3</span> ·{' '}
            <span style={{ color: sideColor(1) }}>Sky: seats 2 & 4</span>
          </p>
        )}
        {room.seats.map((seat) => (
          <div
            key={seat.seat}
            className={cn('absolute', positions[(seat.seat - rotation + n) % n])}
          >
            <SeatCard seat={seat} room={room} myUserId={myUserId} isHost={isHost} />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        {mySeat && !isHost && (
          <Button
            size="lg"
            variant={mySeat.ready ? 'outline' : 'default'}
            onClick={() => void act(send('room:ready', { ready: !mySeat.ready }))}
            data-testid="ready"
          >
            <Check className="size-4" /> {mySeat.ready ? 'Not ready' : "I'm ready"}
          </Button>
        )}
        {isHost && (
          <>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Settings2 className="size-4" /> Rules
            </Button>
            <Button
              size="lg"
              disabled={!allFilled || !allReady}
              onClick={() => void act(send('game:start', {}))}
              data-testid="start-game"
            >
              <Play className="size-4" /> Start game
            </Button>
          </>
        )}
        {!mySeat && (
          <p className="text-sm text-foreground/70">You are watching. Pick a free seat to play.</p>
        )}
      </div>
      {isHost && (!allFilled || !allReady) && (
        <p className="text-xs text-foreground/60">
          {!allFilled
            ? 'Fill every seat with a friend or a bot to start.'
            : 'Waiting for everyone to be ready.'}
        </p>
      )}
      {!isHost && (
        <p className="text-xs text-foreground/60">
          The host starts the game when everyone is ready.
        </p>
      )}
      {isHost && (
        <RulesEditor
          key={JSON.stringify([room.rules, room.turnTimerSeconds, room.visibility])}
          room={room}
          open={editing}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}
