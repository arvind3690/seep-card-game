'use client';

import {
  applyMove,
  getLegalMoves,
  RuleError,
  type CardId,
  type MatchState,
  type PlayMove,
  type SeatView,
} from '@seep/shared';
import { CheckCircle2, Lightbulb, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { PlayingCard } from '@/components/cards/playing-card';
import { ActionBar } from '@/components/table/action-bar';
import { Floor } from '@/components/table/floor';
import { Button } from '@/components/ui/button';
import { friendlyError, movesForCard, moveTargets, touches } from '@/lib/moves';
import { playSound } from '@/lib/sound';
import { LESSONS, lessonState, RIVAL, YOU } from '@/lib/tutorial';
import { cn } from '@/lib/utils';

const TUTORIAL_SEATS: SeatView[] = [
  {
    seat: 0,
    side: 0,
    kind: 'HUMAN',
    userId: YOU,
    playerId: YOU,
    username: 'You',
    avatar: 'default',
    botLevel: null,
    ready: true,
    connected: true,
    botControlled: false,
  },
  {
    seat: 1,
    side: 1,
    kind: 'BOT',
    userId: null,
    playerId: RIVAL,
    username: 'Rival',
    avatar: 'bot',
    botLevel: 'easy',
    ready: true,
    connected: true,
    botControlled: false,
  },
];

function Tutorial() {
  const [index, setIndex] = useState(0);
  const lesson = LESSONS[index] ?? LESSONS[0];
  const [state, setState] = useState<MatchState>(() =>
    lessonState(LESSONS[0] ?? (undefined as never)),
  );
  const [selected, setSelected] = useState<CardId | null>(null);
  const [focus, setFocus] = useState<{ cardId?: CardId; houseId?: string } | null>(null);
  const [result, setResult] = useState<'won' | 'retry' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);

  const legal = useMemo(() => (result ? [] : getLegalMoves(state, YOU)), [state, result]);
  const options = selected ? movesForCard(legal, selected) : [];
  const filtered = focus ? options.filter((o) => touches(o, focus)) : options;
  const targets = { cards: new Set<string>(), houses: new Set<string>() };
  for (const o of filtered) {
    const t = moveTargets(o);
    t.cardIds.forEach((c) => targets.cards.add(c));
    t.houseIds.forEach((h) => targets.houses.add(h));
  }

  function load(i: number): void {
    const l = LESSONS[i];
    if (!l) return;
    setIndex(i);
    setState(lessonState(l));
    setSelected(null);
    setFocus(null);
    setResult(null);
    setMessage(null);
    setShowHint(false);
  }

  function play(move: PlayMove): void {
    if (!lesson) return;
    try {
      const { state: after, events } = applyMove(state, YOU, move);
      setState(after);
      setSelected(null);
      setFocus(null);
      if (lesson.goal(move, after)) {
        setResult('won');
        setMessage(lesson.success);
        playSound(events.some((e) => e.type === 'SEEP') ? 'seep' : 'capture');
      } else {
        setResult('retry');
        setMessage('That works in a real game, but it is not what this lesson asks. Try again!');
        playSound('place');
      }
    } catch (error) {
      setMessage(
        error instanceof RuleError ? friendlyError(error.code) : 'That move is not allowed.',
      );
      playSound('error');
    }
  }

  if (!lesson) return null;
  return (
    <section className="panel space-y-4 p-4" aria-label="Interactive tutorial">
      <div className="flex flex-wrap gap-1">
        {LESSONS.map((l, i) => (
          <button
            key={l.id}
            type="button"
            onClick={() => load(i)}
            className={cn(
              'rounded-full px-3 py-1 text-xs',
              i === index ? 'bg-gold text-black' : 'bg-white/5 hover:bg-white/10',
            )}
          >
            {l.title}
          </button>
        ))}
      </div>
      <div>
        <h3 className="font-display text-lg text-gold">{lesson.title}</h3>
        <p className="text-sm text-foreground/80">{lesson.teach}</p>
      </div>
      <div className="felt felt-noise flex min-h-48 overflow-hidden items-center justify-center rounded-[40%] border-[6px] border-[#3b2414] p-6 shadow-[0_0_0_2px_#d4af37]">
        <Floor
          loose={state.loose}
          faceDownCount={0}
          houses={state.houses}
          seats={TUTORIAL_SEATS}
          glowCards={targets.cards}
          glowHouses={targets.houses}
          targetCards={targets.cards}
          targetHouses={targets.houses}
          onCardClick={(cardId) => {
            const n = options.filter((o) => touches(o, { cardId }));
            if (n.length === 1 && n[0]) play(n[0]);
            else setFocus({ cardId });
          }}
          onHouseClick={(houseId) => {
            const n = options.filter((o) => touches(o, { houseId }));
            if (n.length === 1 && n[0]) play(n[0]);
            else setFocus({ houseId });
          }}
          sweepTo={{ x: 0, y: 1 }}
          enterFrom={null}
          cardWidth={60}
        />
      </div>
      {selected && !result && (
        <ActionBar
          card={selected}
          options={filtered}
          houses={state.houses}
          activeKey={null}
          onHover={() => undefined}
          onPlay={play}
          onTryThrow={() => play({ type: 'THROW', cardId: selected })}
          busy={false}
        />
      )}
      <div className="flex justify-center gap-2">
        {(state.hands[0] ?? []).map((id) => (
          <PlayingCard
            key={id}
            id={id}
            width={72}
            selected={selected === id}
            playable={!result}
            onClick={result ? undefined : () => setSelected((c) => (c === id ? null : id))}
          />
        ))}
      </div>
      {message && (
        <p
          role="status"
          className={cn(
            'text-center text-sm',
            result === 'won' ? 'text-emerald-300' : 'text-amber-200',
          )}
        >
          {result === 'won' && <CheckCircle2 className="mr-1 inline size-4" />}
          {message}
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => setShowHint((h) => !h)}>
          <Lightbulb className="size-4" /> Hint
        </Button>
        <Button variant="ghost" size="sm" onClick={() => load(index)}>
          <RotateCcw className="size-4" /> Reset
        </Button>
        {result === 'won' && index < LESSONS.length - 1 && (
          <Button onClick={() => load(index + 1)}>Next lesson</Button>
        )}
        {result === 'won' && index === LESSONS.length - 1 && (
          <Link href="/lobby">
            <Button>Play a real game</Button>
          </Link>
        )}
      </div>
      {showHint && <p className="text-center text-xs text-gold-light/80">{lesson.hint}</p>}
    </section>
  );
}

const RULES: { title: string; body: string }[] = [
  {
    title: 'The goal',
    body: 'Capture point cards and sweep the floor. Each deal is worth 100 card points: every spade scores its value (A=1 … K=13), the other three aces score 1 each, and the 10♦ scores 6.',
  },
  {
    title: '2 or 3 players: the draw pile',
    body: 'Everyone holds only 4 cards. After the 4 floor cards and 4 cards each are dealt, the rest of the deck stays face down as a draw pile. Every time you play a card you draw one, so you are always back to 4 until the deck runs out; then the last cards are played out.',
  },
  {
    title: 'Bidding',
    body: 'The bidder looks at 4 cards and bids a house value from 9 to 13 they hold. The bidder’s opening move must use that value: capture with it, build a house of it, or — only if neither is possible — throw a card of that value.',
  },
  {
    title: 'Your turn',
    body: 'Play one card: capture loose cards or houses that match its value, build or raise a house, cement your house (pakka), or throw it loose onto the floor (not allowed if that card could capture something).',
  },
  {
    title: 'Houses',
    body: 'Houses are worth 9–13. Whoever owns a house must keep a card of its value in hand. Cemented (pakka) houses cannot be raised. Only 2 houses can be on the floor at once. If a card in your hand can go into your own house with cards on the floor, you can’t throw it loose: add it to your house (or use it to build another). Every house is captured before the deal ends.',
  },
  {
    title: 'Seep',
    body: 'Clearing the whole floor in one capture is a Seep. With 2 or 3 players there are no seep points: the sweeper takes every card the player just before them has captured. With 4 players a Seep is worth 50 points (25 on the bidder’s opening move, 0 on the very last play). If you own the house and can sweep the floor with it, you must.',
  },
  {
    title: 'Winning',
    body: 'Every deal is worth 100 card points, and you need at least 20 in a deal. 4 players: two teams (partners opposite); under 20 loses the baazi, and the first team 100 points ahead wins. 2 players: the same, one-on-one. 3 players: a deal under 20 scores nothing, and the first player to 100 wins.',
  },
  {
    title: '30-point variant (Punjab)',
    body: 'For 2 or 4 players. Only a few cards score: 10♦ = 12, 9♠ = 9, 2♠ = 1, each ace = 1, plus 4 for capturing more cards (2 each on a tie). A seep scores the value of the card that made it. If 10♦ or 9♠ lands on the opening floor, the cards are dealt again. Taking all 30 points in a deal (satthi) scores 60. First side 30 points ahead wins.',
  },
];

export default function HowToPlayPage() {
  return (
    <div className="felt flex-1">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <h1 className="gold-text font-display text-4xl font-bold">How to play Seep</h1>
        <div className="grid gap-3 sm:grid-cols-2">
          {RULES.map((r) => (
            <div key={r.title} className="panel p-4">
              <h2 className="mb-1 font-display text-gold">{r.title}</h2>
              <p className="text-sm text-foreground/80">{r.body}</p>
            </div>
          ))}
        </div>
        <h2 className="font-display text-2xl text-gold">Try it</h2>
        <Tutorial />
      </div>
    </div>
  );
}
