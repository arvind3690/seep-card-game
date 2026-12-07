'use client';

import type { CardId, PlayMove, RoomView } from '@seep/shared';
import { LayoutGroup } from 'framer-motion';
import { ArrowDownUp, Bot, Eye, LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReportButton } from '@/components/report-dialog';
import { SettingsButton } from '@/components/settings-dialog';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { useCountdown } from '@/hooks/use-countdown';
import { useWindowSize } from '@/hooks/use-window-size';
import {
  legalBids,
  moveKey,
  movesForCard,
  moveTargets,
  playableCards,
  sortHand,
  touches,
} from '@/lib/moves';
import { playSound } from '@/lib/sound';
import { cn } from '@/lib/utils';
import { act, useGame, type MatchView } from '@/stores/game-store';
import { useSettings } from '@/stores/settings-store';
import { ActionBar, BidSelector } from './action-bar';
import { Floor } from './floor';
import { MyHand } from './my-hand';
import { DealSummary, MatchEndModal, RotateHint, SeepCelebration } from './overlays';
import { PlayerSeat } from './player-seat';
import { ScorePanel } from './score-panel';
import { seatSpot, spotVector, type SeatSpot } from './seat-layout';

const SPOT_CLASS: Record<SeatSpot, string> = {
  bottom: 'bottom-1 left-3',
  top: 'top-2 left-1/2 -translate-x-1/2',
  left: 'left-2 top-1/2 -translate-y-1/2',
  right: 'right-2 top-1/2 -translate-y-1/2',
  'top-left': 'top-4 left-[10%]',
  'top-right': 'top-4 right-[10%]',
};

const PHASE_TEXT: Record<string, string> = {
  BIDDING: 'is bidding',
  OPENING: 'opens with the bid',
  PLAYING: 'to play',
};

/** Local deadline for the running timer (corrects for clock skew using the server's duration). */
function localDeadline(
  timer: { endsAt: number | null; durationMs: number; receivedAt: number } | null,
): number | null {
  if (!timer?.endsAt) return null;
  const remaining = timer.endsAt - timer.receivedAt;
  const plausible = remaining >= 0 && remaining <= timer.durationMs + 2000;
  return timer.receivedAt + (plausible ? Math.min(remaining, timer.durationMs) : timer.durationMs);
}

interface Pick {
  token: string;
  card: CardId | null;
  focus: { cardId?: CardId; houseId?: string } | null;
  activeKey: string | null;
}

const NO_PICK: Pick = { token: '', card: null, focus: null, activeKey: null };

/** Next index when cycling forward/backward through n items; -1 means "nothing selected yet". */
function cycle(i: number, n: number, forward: boolean): number {
  if (i === -1) return forward ? 0 : n - 1;
  return (i + (forward ? 1 : n - 1)) % n;
}

function useRecentEmotes(): Record<string, string> {
  const chat = useGame((s) => s.chat);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const out: Record<string, string> = {};
  for (const m of chat) {
    if (m.kind === 'emote' && m.userId && now - m.at < 2500) out[m.userId] = m.text;
  }
  return out;
}

export function GameTable({
  view,
  room,
  exitTo = '/lobby',
}: {
  view: MatchView;
  room: RoomView;
  /** Where "leave" goes (admins watching return to the admin panel). */
  exitTo?: string;
}) {
  const router = useRouter();
  const game = useGame();
  const settings = useSettings();
  const { width, height } = useWindowSize();
  const [pickState, setPickState] = useState<Pick>(NO_PICK);
  const [busy, setBusy] = useState(false);
  const [shakeId, setShakeId] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [votedMatch, setVotedMatch] = useState<string | null>(null);
  const emotes = useRecentEmotes();

  const mySeat = view.viewerSeat;
  const me = mySeat === null ? null : room.seats[mySeat];
  const myTurn = mySeat !== null && view.turn === mySeat && view.legalMoves.length > 0;
  const bidding = myTurn && view.phase === 'BIDDING';
  const playable = useMemo(() => playableCards(view.legalMoves), [view.legalMoves]);
  const sortedHand = useMemo(
    () => sortHand(view.hand, settings.sortMode),
    [view.hand, settings.sortMode],
  );

  // Card sizes follow the viewport (landscape phones are height-bound).
  const handWidth = Math.round(Math.max(40, Math.min(84, width / 13, height / 7.6)));
  const floorWidth = Math.round(handWidth * 0.82);

  // The selection belongs to one position: any new hand / turn makes it stale (derived, no reset effect).
  const token = `${view.matchId}:${view.dealIndex}:${view.turn}:${myTurn ? 1 : 0}:${view.hand.join(',')}`;
  const pick = pickState.token === token ? pickState : NO_PICK;
  const selected = pick.card;
  const focus = pick.focus;
  const activeKey = pick.activeKey;
  const updatePick = useCallback(
    (patch: Partial<Omit<Pick, 'token'>>) =>
      setPickState((p) => ({ ...(p.token === token ? p : NO_PICK), ...patch, token })),
    [token],
  );
  const setActiveKey = useCallback(
    (key: string | null) => updatePick({ activeKey: key }),
    [updatePick],
  );
  const voted = votedMatch !== null && votedMatch === game.matchEnded?.matchId;

  const options: PlayMove[] = useMemo(
    () => (selected && myTurn ? movesForCard(view.legalMoves, selected) : []),
    [selected, myTurn, view.legalMoves],
  );
  const filtered = useMemo(
    () => (focus ? options.filter((o) => touches(o, focus)) : options),
    [options, focus],
  );

  const { glowCards, glowHouses, targetCards, targetHouses } = useMemo(() => {
    const active = filtered.find((o) => moveKey(o) === activeKey);
    const glowSource = active ? [active] : filtered;
    const g = { cards: new Set<string>(), houses: new Set<string>() };
    for (const o of glowSource) {
      const t = moveTargets(o);
      t.cardIds.forEach((c) => g.cards.add(c));
      t.houseIds.forEach((h) => g.houses.add(h));
    }
    const all = { cards: new Set<string>(), houses: new Set<string>() };
    for (const o of options) {
      const t = moveTargets(o);
      t.cardIds.forEach((c) => all.cards.add(c));
      t.houseIds.forEach((h) => all.houses.add(h));
    }
    return {
      glowCards: g.cards,
      glowHouses: g.houses,
      targetCards: all.cards,
      targetHouses: all.houses,
    };
  }, [filtered, options, activeKey]);

  const shake = useCallback((id: string | null) => {
    setShakeId(id);
    setTimeout(() => setShakeId(null), 500);
  }, []);

  const play = useCallback(
    async (move: PlayMove) => {
      setBusy(true);
      const ok = await act(game.move(move));
      setBusy(false);
      if (ok) updatePick({ card: null, focus: null, activeKey: null });
      else shake(move.cardId);
    },
    [game, shake, updatePick],
  );

  const tryThrow = useCallback(async () => {
    if (!selected) return;
    setBusy(true);
    const ok = await act(game.move({ type: 'THROW', cardId: selected }));
    setBusy(false);
    if (!ok) shake(selected);
  }, [game, selected, shake]);

  const onSelectCard = (id: CardId): void => {
    if (!myTurn || bidding) {
      shake(id);
      game.notify(mySeat === null ? 'NOT_SEATED' : 'NOT_YOUR_TURN');
      playSound('error');
      return;
    }
    updatePick({ card: selected === id ? null : id, focus: null, activeKey: null });
  };

  const onTarget = (target: { cardId?: CardId; houseId?: string }): void => {
    const narrowed = options.filter((o) => touches(o, target));
    const only = narrowed[0];
    if (narrowed.length === 1 && only) void play(only);
    else updatePick({ focus: target });
  };

  // Keyboard play: ←/→ pick a card, ↑/↓ pick an option, Enter plays, Esc clears.
  const keyState = useRef({
    sortedHand,
    filtered,
    activeKey,
    selected,
    myTurn,
    bidding,
    updatePick,
  });
  useEffect(() => {
    keyState.current = { sortedHand, filtered, activeKey, selected, myTurn, bidding, updatePick };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const s = keyState.current;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (!s.myTurn || s.bidding || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT')
        return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const i = s.selected ? s.sortedHand.indexOf(s.selected) : -1;
        const n = s.sortedHand.length;
        const next = s.sortedHand[cycle(i, n, e.key === 'ArrowRight')];
        if (next) s.updatePick({ card: next, focus: null, activeKey: null });
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const keys = s.filtered.map(moveKey);
        if (keys.length === 0) return;
        const i = s.activeKey ? keys.indexOf(s.activeKey) : -1;
        const next = keys[cycle(i, keys.length, e.key === 'ArrowDown')];
        s.updatePick({ activeKey: next ?? null });
      } else if (e.key === 'Enter' && s.selected) {
        const move =
          s.filtered.find((o) => moveKey(o) === s.activeKey) ??
          (s.filtered.length === 1 ? s.filtered[0] : undefined);
        if (move) {
          e.preventDefault();
          void play(move);
        }
      } else if (e.key === 'Escape') {
        s.updatePick({ card: null, focus: null, activeKey: null });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [play]);

  // Timer + last-5-seconds tick on my turn.
  const deadline = localDeadline(game.timer);
  const remaining = useCountdown(deadline);
  const timerFraction =
    remaining !== null && game.timer && game.timer.durationMs > 0
      ? remaining / game.timer.durationMs
      : null;
  const secondsLeft = remaining === null ? null : Math.ceil(remaining / 1000);
  useEffect(() => {
    if (myTurn && secondsLeft !== null && secondsLeft > 0 && secondsLeft <= 5) playSound('tick');
  }, [myTurn, secondsLeft]);

  // Animation directions.
  const sweepTo = game.capture
    ? spotVector(seatSpot(view.config.mode, game.capture.seat, mySeat))
    : null;
  const actor = game.lastEvents.find(
    (e) =>
      e.type === 'CARD_THROWN' ||
      e.type === 'HOUSE_BUILT' ||
      e.type === 'HOUSE_BROKEN' ||
      e.type === 'HOUSE_CEMENTED',
  );
  const enterFrom =
    actor && 'seat' in actor && actor.seat !== mySeat
      ? spotVector(seatSpot(view.config.mode, actor.seat, mySeat))
      : null;

  const turnSeat = room.seats[view.turn];
  const statusText =
    view.phase === 'BIDDING' || view.phase === 'OPENING' || view.phase === 'PLAYING'
      ? myTurn
        ? view.phase === 'BIDDING'
          ? 'Your bid'
          : view.phase === 'OPENING'
            ? `Your opening move — use your bid of ${view.bid ?? ''}`
            : 'Your turn'
        : `${turnSeat?.username ?? 'Player'} ${PHASE_TEXT[view.phase] ?? ''}`
      : view.phase === 'HALF_BREAK'
        ? 'Half time — picking up reserve hands'
        : view.phase === 'DEAL_SCORED'
          ? 'Deal scored — next deal coming up'
          : view.phase === 'MATCH_OVER'
            ? 'Match over'
            : '';

  async function leave(): Promise<void> {
    await game.send('room:leave', {});
    game.disconnect();
    router.push(exitTo);
  }

  return (
    <div
      className="felt felt-noise fixed inset-0 z-40 flex flex-col overflow-hidden"
      data-testid="game-table"
      data-my-turn={myTurn ? (bidding ? 'bid' : 'play') : undefined}
      data-phase={view.phase}
    >
      <LayoutGroup>
        {/* Top bar */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-2 [&>*]:pointer-events-auto">
          <ScorePanel view={view} room={room} compact={height < 560} />
          <div className="flex items-center gap-1 rounded-full bg-black/40">
            {mySeat === null && (
              <span className="flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-xs">
                <Eye className="size-3.5" /> Watching
              </span>
            )}
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Sort hand by ${settings.sortMode === 'suit' ? 'value' : 'suit'}`}
              onClick={() =>
                settings.set({ sortMode: settings.sortMode === 'suit' ? 'value' : 'suit' })
              }
            >
              <ArrowDownUp className="size-4" />
            </Button>
            {game.myUserId && <ReportButton room={room} myUserId={game.myUserId} />}
            <SettingsButton />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmLeave(true)}
              aria-label="Leave table"
            >
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>

        {/* Table */}
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-x-[4%] inset-y-[6%] rounded-[50%] border-[10px] border-[#3b2414] bg-[radial-gradient(ellipse_at_center,#13603c_0%,#0f5132_45%,#0b3d2e_100%)] shadow-[inset_0_0_60px_rgba(0,0,0,0.6),0_0_0_3px_#d4af37,0_20px_50px_rgba(0,0,0,0.6)]" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_10%,rgba(255,240,200,0.10),transparent_60%)]" />
          {room.seats.map((s) => {
            if (s.seat === mySeat) return null;
            const spot = seatSpot(view.config.mode, s.seat, mySeat);
            const p = view.players[s.seat];
            return (
              <div key={s.seat} className={cn('absolute z-10', SPOT_CLASS[spot])}>
                <PlayerSeat
                  seat={s}
                  handCount={p?.handCount ?? 0}
                  reserveCount={p?.reserveCount ?? 0}
                  isTurn={
                    view.turn === s.seat &&
                    view.phase !== 'DEAL_SCORED' &&
                    view.phase !== 'MATCH_OVER'
                  }
                  timeLeft={game.timer?.seat === s.seat ? timerFraction : null}
                  isDealer={view.dealer === s.seat}
                  isBidder={view.bidder === s.seat}
                  bid={view.bid}
                  isMe={false}
                  showTeams={view.config.mode === 'FOUR'}
                  emote={s.userId ? (emotes[s.userId] ?? null) : null}
                  compact={height < 500}
                />
              </div>
            );
          })}
          <div className="absolute inset-x-[14%] inset-y-[18%] flex items-center justify-center">
            <Floor
              loose={view.floor.loose}
              faceDownCount={view.floor.faceDownCount}
              houses={view.floor.houses}
              seats={room.seats}
              glowCards={glowCards}
              glowHouses={glowHouses}
              targetCards={targetCards}
              targetHouses={targetHouses}
              onCardClick={(cardId) => onTarget({ cardId })}
              onHouseClick={(houseId) => onTarget({ houseId })}
              sweepTo={sweepTo}
              enterFrom={enterFrom}
              cardWidth={floorWidth}
            />
          </div>
          {me && (
            <div className={cn('absolute z-10', SPOT_CLASS.bottom)}>
              <PlayerSeat
                seat={me}
                handCount={view.hand.length}
                reserveCount={0}
                isTurn={myTurn}
                timeLeft={game.timer?.seat === mySeat ? timerFraction : null}
                isDealer={view.dealer === mySeat}
                isBidder={view.bidder === mySeat}
                bid={view.bid}
                isMe
                showTeams={view.config.mode === 'FOUR'}
                emote={me.userId ? (emotes[me.userId] ?? null) : null}
                compact={height < 500}
              />
            </div>
          )}
        </div>

        {/* Status, actions and hand */}
        <div className="z-20 space-y-2 px-2 pb-5">
          <p
            className={cn(
              'text-center text-sm',
              myTurn ? 'font-semibold text-gold-light' : 'text-foreground/70',
            )}
            data-testid="status"
            aria-live="polite"
          >
            {statusText}
            {myTurn && secondsLeft !== null ? ` · ${secondsLeft}s` : ''}
          </p>
          {me?.botControlled && (
            <div className="panel mx-auto flex max-w-md items-center gap-3 p-2 text-sm">
              <Bot className="size-4 text-gold" />
              <span className="flex-1">A bot is playing for you.</span>
              <Button
                size="sm"
                onClick={() => void act(game.send('game:resume', {}))}
                data-testid="resume"
              >
                Take back my seat
              </Button>
            </div>
          )}
          {bidding && (
            <BidSelector
              values={legalBids(view.legalMoves)}
              onBid={(v) => void act(game.bid(v))}
              busy={busy}
            />
          )}
          {selected && myTurn && !bidding && (
            <ActionBar
              card={selected}
              options={filtered}
              houses={view.floor.houses}
              activeKey={activeKey}
              onHover={setActiveKey}
              onPlay={(m) => void play(m)}
              onTryThrow={() => void tryThrow()}
              busy={busy}
            />
          )}
          {mySeat !== null && (
            <MyHand
              hand={view.hand}
              playable={playable}
              selected={selected}
              myTurn={myTurn && !bidding}
              onSelect={onSelectCard}
              cardWidth={handWidth}
              shakeId={shakeId}
            />
          )}
        </div>
      </LayoutGroup>

      <SeepCelebration seep={game.seep} room={room} />
      <DealSummary
        result={game.matchEnded ? null : game.dealResult}
        room={room}
        onClose={game.dismissDeal}
      />
      <MatchEndModal
        ended={game.matchEnded}
        room={room}
        mySide={me ? me.side : null}
        voted={voted}
        onRematch={() => {
          setVotedMatch(game.matchEnded?.matchId ?? null);
          void act(game.send('game:rematch', {}));
        }}
        onLeave={() => void leave()}
      />
      <Modal open={confirmLeave} onClose={() => setConfirmLeave(false)} title="Leave the table?">
        <p className="mb-4 text-sm text-foreground/75">
          {mySeat !== null && room.status === 'PLAYING'
            ? 'A bot will play your seat until you come back. Your partner will not be left alone.'
            : 'You can come back with the room code.'}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setConfirmLeave(false)}>
            Stay
          </Button>
          <Button className="flex-1" onClick={() => void leave()}>
            Leave
          </Button>
        </div>
      </Modal>
      <RotateHint />
    </div>
  );
}
