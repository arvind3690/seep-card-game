/**
 * Sanity-check CLI: plays full random matches with the engine and prints the move log and scores.
 *
 *   pnpm --filter @seep/shared play                       # one match in each mode
 *   pnpm --filter @seep/shared play -- --mode FOUR --seed abc --quiet --matches 20
 */
import {
  SeededRng,
  TABLE_MODES,
  advance,
  allCards,
  applyMove,
  cardLabel,
  createMatch,
  createMatchConfig,
  getLegalMoves,
  seatCount,
  type MatchState,
  type Move,
  type TableMode,
} from '../engine';

interface Options {
  modes: TableMode[];
  seed: string;
  quiet: boolean;
  matches: number;
}

function parseArgs(argv: readonly string[]): Options {
  const get = (flag: string): string | undefined => {
    const i = argv.indexOf(flag);
    return i === -1 ? undefined : argv[i + 1];
  };
  const mode = get('--mode')?.toUpperCase();
  const modes: TableMode[] =
    mode && (TABLE_MODES as readonly string[]).includes(mode)
      ? [mode as TableMode]
      : [...TABLE_MODES];
  return {
    modes,
    seed: get('--seed') ?? `cli-${Date.now()}`,
    quiet: argv.includes('--quiet'),
    matches: Math.max(1, Number(get('--matches') ?? '1') || 1),
  };
}

function describe(move: Move): string {
  switch (move.type) {
    case 'BID':
      return `bids ${move.value}`;
    case 'THROW':
      return `throws ${cardLabel(move.cardId)}`;
    case 'CAPTURE':
      return `captures with ${cardLabel(move.cardId)}: ${move.targets
        .map((t) =>
          t.kind === 'HOUSE' ? `house ${t.houseId}` : `[${t.cardIds.map(cardLabel).join(' ')}]`,
        )
        .join(' + ')}`;
    case 'BUILD':
      return `builds ${move.value} with ${cardLabel(move.cardId)} + ${move.looseCardIds.map(cardLabel).join(' ')}`;
    case 'BREAK':
      return `breaks ${move.houseId} to ${move.newValue} with ${cardLabel(move.cardId)}${
        move.looseCardIds?.length ? ` + ${move.looseCardIds.map(cardLabel).join(' ')}` : ''
      }`;
    case 'CEMENT':
      return `cements ${move.houseId} with ${cardLabel(move.cardId)}${
        move.looseCardIds?.length ? ` + ${move.looseCardIds.map(cardLabel).join(' ')}` : ''
      }`;
  }
}

function checkConservation(state: MatchState): void {
  const cards = allCards(state);
  if (cards.length !== 52 || new Set(cards).size !== 52) {
    throw new Error(
      `Card conservation broken: ${cards.length} cards, ${new Set(cards).size} unique`,
    );
  }
}

function playMatch(mode: TableMode, seed: string, quiet: boolean): MatchState {
  const log = (line: string): void => {
    if (!quiet) console.log(line);
  };
  const players = Array.from({ length: seatCount(mode) }, (_, i) => `P${i}`);
  const rng = new SeededRng(`${seed}:moves`);
  let state = createMatch(createMatchConfig(mode), players, seed);
  log(`\n=== ${mode} match, seed "${seed}" ===`);
  let guard = 0;
  while (state.phase !== 'MATCH_OVER') {
    if (++guard > 20000) throw new Error('Match did not finish');
    const before = state.phase;
    state = advance(state);
    if (before !== state.phase && state.phase === 'BIDDING' && state.half === 1) {
      log(
        `\n--- Deal ${state.dealIndex + 1}: dealer P${state.dealer}, bidder P${state.bidder} ---`,
      );
    }
    if (before === 'HALF_BREAK') log('  (half time — reserve hands picked up)');
    const player = players[state.turn] as string;
    const move = rng.pick(getLegalMoves(state, player));
    const result = applyMove(state, player, move);
    state = result.state;
    checkConservation(state);
    log(`  ${player} ${describe(move)}`);
    for (const event of result.events) {
      if (event.type === 'SEEP')
        log(`    *** SEEP! side ${event.side} +${event.points} (${event.kind}) ***`);
      if (event.type === 'DEAL_ENDED') {
        const r = event.result;
        log(
          `  Deal ${r.dealIndex + 1} scores: ${r.totals.map((t, i) => `side ${i}: ${t} (${r.cardPoints[i]} cards + ${r.seepPoints[i]} seep)`).join(', ')}`,
        );
        log(
          mode === 'THREE'
            ? `  Totals: ${r.matchTotalsAfter.join(' / ')}`
            : `  Lead: ${r.leadAfter}${r.baaziWinner !== null ? ` — side ${r.baaziWinner} wins the baazi (${r.baaziReason})` : ''}`,
        );
      }
    }
  }
  return state;
}

function main(): void {
  const opts = parseArgs(process.argv.slice(2));
  for (const mode of opts.modes) {
    for (let m = 0; m < opts.matches; m++) {
      const seed = opts.matches > 1 ? `${opts.seed}-${m}` : opts.seed;
      const final = playMatch(mode, seed, opts.quiet);
      console.log(
        `${mode} match "${seed}": side ${final.winner} wins after ${final.history.length} deal(s).`,
      );
    }
  }
}

main();
