import { describe, expect, it } from 'vitest';
import { seatSpot, sideName } from './seat-layout';

describe('seat layout', () => {
  it('rotates so the viewer is at the bottom', () => {
    expect([0, 1, 2, 3].map((s) => seatSpot('FOUR', s, 2))).toEqual([
      'top',
      'left',
      'bottom',
      'right',
    ]);
    expect([0, 1, 2].map((s) => seatSpot('THREE', s, 0))).toEqual([
      'bottom',
      'top-right',
      'top-left',
    ]);
    expect([0, 1].map((s) => seatSpot('TWO', s, 1))).toEqual(['top', 'bottom']);
    expect(seatSpot('FOUR', 0, null)).toBe('bottom');
  });

  it('names teams in FOUR and players in solo modes', () => {
    const seats = [
      { side: 0, username: 'A' },
      { side: 1, username: 'B' },
      { side: 0, username: 'C' },
      { side: 1, username: null },
    ];
    expect(sideName({ mode: 'FOUR', seats } as never, 0)).toBe('Team Gold (A & C)');
    expect(sideName({ mode: 'TWO', seats } as never, 1)).toBe('B');
  });
});
