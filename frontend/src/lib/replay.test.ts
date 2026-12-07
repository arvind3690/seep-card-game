import {
  advance,
  applyMove,
  createMatch,
  createMatchConfig,
  getLegalMoves,
  type MatchDetailResponse,
  type ReplayMove,
} from '@seep/shared';
import { describe, expect, it } from 'vitest';
import { buildFrames } from './replay';

describe('replay frames', () => {
  it('rebuilds every position of a finished match from seed + moves', () => {
    const config = createMatchConfig('TWO', { baaziTarget: 20 });
    const players = ['a', 'b'];
    let state = createMatch(config, players, 'replay-test');
    const moves: ReplayMove[] = [];
    while (state.phase !== 'MATCH_OVER') {
      state = advance(state);
      const playerId = players[state.turn] ?? '';
      const move = getLegalMoves(state, playerId)[0];
      if (!move) throw new Error('no legal move');
      moves.push({
        dealIndex: state.dealIndex,
        seq: moves.length,
        playerId,
        move,
        source: 'PLAYER',
        at: '',
      });
      state = applyMove(state, playerId, move).state;
    }
    const detail = {
      config,
      playerIds: players,
      seed: 'replay-test',
      moves,
    } as unknown as MatchDetailResponse;
    const frames = buildFrames(detail);
    expect(frames).toHaveLength(moves.length + 1);
    expect(frames.at(-1)?.state).toEqual(state);
    expect(buildFrames({ ...detail, seed: null })).toEqual([]);
  });
});
