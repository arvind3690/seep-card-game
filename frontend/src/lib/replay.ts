import {
  advance,
  applyMove,
  createMatch,
  createMatchConfig,
  type MatchDetailResponse,
  type MatchState,
  type Move,
  type PlayerId,
} from '@seep/shared';

export interface ReplayFrame {
  state: MatchState;
  /** The move that led to this frame (null for the start). */
  move: Move | null;
  playerId: PlayerId | null;
}

/** Rebuilds every position of a finished match from its seed and move log (same steps as the engine's replay). */
export function buildFrames(match: MatchDetailResponse): ReplayFrame[] {
  if (!match.seed) return [];
  let state = advance(
    createMatch(
      createMatchConfig(match.config.mode, match.config.rules),
      match.playerIds,
      match.seed,
    ),
  );
  const frames: ReplayFrame[] = [{ state, move: null, playerId: null }];
  for (const step of match.moves) {
    state = advance(state);
    state = applyMove(state, step.playerId, step.move).state;
    frames.push({ state, move: step.move, playerId: step.playerId });
  }
  return frames;
}
