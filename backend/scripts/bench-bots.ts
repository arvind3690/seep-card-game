/**
 * Bot benchmark: plays many full matches between two bot levels on the engine (no server) and reports win rates.
 *
 *   pnpm --filter @seep/backend bench:bots -- --a hard --b medium --matches 500 --mode TWO --workers 8
 *
 * Levels alternate seats/sides every match so neither side gets the first deal more often. Each bot only sees
 * `redactFor(state, itsPlayerId)` plus public memory — the same input it gets on the server.
 */
import { cpus } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import {
  applyMove,
  BOT_LEVELS,
  createMatch,
  createMatchConfig,
  hashSeed,
  nextUint32,
  redactFor,
  seatCount,
  sideCount,
  sideOf,
  startDealWithEvents,
  startSecondHalfWithEvents,
  type BotLevel,
  type MatchState,
  type TableMode,
} from '@seep/shared';
import { decideBotMove, emptyMemory, rememberEvents, type BotMemory } from '../src/bots';

interface Job {
  a: BotLevel;
  b: BotLevel;
  mode: TableMode;
  variant: 'HUNDRED' | 'THIRTY';
  from: number;
  to: number;
  seed: string;
  iterations: number | undefined;
  budgetMs: number | undefined;
}

interface MatchOutcome {
  aWon: boolean;
  deals: number;
  decisions: Record<BotLevel, { count: number; totalMs: number; maxMs: number }>;
}

function seededRandom(seed: string): () => number {
  let state = hashSeed(seed);
  return () => {
    const r = nextUint32(state);
    state = r.state;
    return r.value / 2 ** 32;
  };
}

async function playMatch(job: Job, index: number): Promise<MatchOutcome> {
  const mode = job.mode;
  const n = seatCount(mode);
  const players = Array.from({ length: n }, (_, i) => `p${i}`);
  // Side 0 plays level A on even matches, level B on odd ones.
  const aSide = index % 2;
  const levelOf = (seat: number): BotLevel => (sideOf(mode, seat) === aSide ? job.a : job.b);
  const random = seededRandom(`${job.seed}:${index}`);
  let s: MatchState = createMatch(
    createMatchConfig(mode, { variant: job.variant }),
    players,
    `${job.seed}-m${index}`,
  );
  let memory: BotMemory = emptyMemory(sideCount(mode));
  const decisions = Object.fromEntries(
    BOT_LEVELS.map((l) => [l, { count: 0, totalMs: 0, maxMs: 0 }]),
  ) as MatchOutcome['decisions'];

  for (let guard = 0; guard < 20_000; guard += 1) {
    if (s.phase === 'MATCH_OVER') break;
    if (s.phase === 'NOT_STARTED' || s.phase === 'DEAL_SCORED') {
      if (s.history.length >= 40) break; // pathological stalemate guard
      const r = startDealWithEvents(s);
      s = r.state;
      memory = rememberEvents(memory, r.events);
      continue;
    }
    if (s.phase === 'HALF_BREAK') {
      const r = startSecondHalfWithEvents(s);
      s = r.state;
      memory = rememberEvents(memory, r.events);
      continue;
    }
    const seat = s.turn;
    const pid = players[seat] ?? '';
    const level = levelOf(seat);
    const t0 = performance.now();
    const move = await decideBotMove({ view: redactFor(s, pid), memory }, level, {
      random,
      ...(job.iterations !== undefined ? { iterations: job.iterations } : {}),
      ...(job.budgetMs !== undefined ? { budgetMs: job.budgetMs } : {}),
    });
    const ms = performance.now() - t0;
    const d = decisions[level];
    d.count += 1;
    d.totalMs += ms;
    d.maxMs = Math.max(d.maxMs, ms);
    const r = applyMove(s, pid, move);
    s = r.state;
    memory = rememberEvents(memory, r.events);
  }
  return { aWon: s.winner === aSide, deals: s.history.length, decisions };
}

async function runJob(job: Job): Promise<MatchOutcome[]> {
  const out: MatchOutcome[] = [];
  for (let i = job.from; i < job.to; i += 1) {
    out.push(await playMatch(job, i));
    parentPort?.postMessage({ progress: 1 });
  }
  return out;
}

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? (process.argv[i + 1] as string) : fallback;
}

async function main(): Promise<void> {
  const a = arg('a', 'hard') as BotLevel;
  const b = arg('b', 'medium') as BotLevel;
  const mode = arg('mode', 'TWO') as TableMode;
  const variant = arg('variant', 'HUNDRED') === 'THIRTY' ? 'THIRTY' : 'HUNDRED';
  console.log(`variant ${variant}`);
  const matches = Number(arg('matches', '500'));
  const workers = Math.max(1, Math.min(Number(arg('workers', String(cpus().length))), matches));
  const iterationsArg = arg('iterations', '');
  const budgetArg = arg('budget', '');
  const seed = arg('seed', 'bench');
  const minRate = Number(arg('expect', '0'));
  if (!BOT_LEVELS.includes(a) || !BOT_LEVELS.includes(b))
    throw new Error('levels: easy | medium | hard');

  const started = performance.now();
  const per = Math.ceil(matches / workers);
  let done = 0;
  const results = await Promise.all(
    Array.from({ length: workers }, (_, w) => {
      const job: Job = {
        a,
        b,
        mode,
        variant,
        from: w * per,
        to: Math.min(matches, (w + 1) * per),
        seed,
        iterations: iterationsArg ? Number(iterationsArg) : undefined,
        budgetMs: budgetArg ? Number(budgetArg) : undefined,
      };
      return new Promise<MatchOutcome[]>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: job });
        worker.on('message', (msg: { progress?: number; result?: MatchOutcome[] }) => {
          if (msg.progress) {
            done += msg.progress;
            if (done % 25 === 0) process.stdout.write(`  ${done}/${matches} matches\n`);
          }
          if (msg.result) resolve(msg.result);
        });
        worker.on('error', reject);
      });
    }),
  );
  const all = results.flat();
  const wins = all.filter((r) => r.aWon).length;
  const rate = wins / all.length;
  const margin = 1.96 * Math.sqrt((rate * (1 - rate)) / all.length);
  const deals = all.reduce((n, r) => n + r.deals, 0) / all.length;
  console.log(
    `\n${a} vs ${b} · ${mode} · ${all.length} matches · ${((performance.now() - started) / 1000).toFixed(1)}s`,
  );
  console.log(
    `${a} won ${wins} (${(rate * 100).toFixed(1)}% ± ${(margin * 100).toFixed(1)}%) · ${deals.toFixed(1)} deals/match`,
  );
  for (const level of [...new Set([a, b])]) {
    const agg = all.reduce(
      (acc, r) => {
        const d = r.decisions[level];
        return {
          count: acc.count + d.count,
          total: acc.total + d.totalMs,
          max: Math.max(acc.max, d.maxMs),
        };
      },
      { count: 0, total: 0, max: 0 },
    );
    console.log(
      `  ${level}: ${agg.count} decisions, avg ${(agg.total / Math.max(1, agg.count)).toFixed(1)} ms, max ${agg.max.toFixed(0)} ms`,
    );
  }
  if (minRate > 0 && rate <= minRate) {
    console.error(`FAIL: expected ${a} to win more than ${(minRate * 100).toFixed(0)}%`);
    process.exitCode = 1;
  }
}

if (isMainThread) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
} else {
  runJob(workerData as Job)
    .then((result) => parentPort?.postMessage({ result }))
    .catch((error: unknown) => {
      throw error;
    });
}
