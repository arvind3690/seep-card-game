import { applyMove, getLegalMoves } from '@seep/shared';
import { describe, expect, it } from 'vitest';
import { LESSONS, lessonState, YOU } from './tutorial';

describe('tutorial lessons', () => {
  it.each(LESSONS.map((l) => [l.id, l] as const))(
    '%s: the goal is reachable with a legal move',
    (_id, lesson) => {
      const state = lessonState(lesson);
      const all = [
        ...state.hands.flat(),
        ...state.loose,
        ...state.houses.flatMap((h) => h.cardIds),
        ...state.captured.flat(),
      ];
      expect(new Set(all).size).toBe(52);
      const winning = getLegalMoves(state, YOU).filter((m) =>
        lesson.goal(m, applyMove(state, YOU, m).state),
      );
      expect(winning.length).toBeGreaterThan(0);
    },
  );
});
