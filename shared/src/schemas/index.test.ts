import { describe, expect, it } from 'vitest';
import { roomCodeSchema, tableModeSchema } from './index';

describe('schemas placeholder', () => {
  it('normalises and validates room codes', () => {
    expect(roomCodeSchema.parse(' ab12cd ')).toBe('AB12CD');
    expect(roomCodeSchema.safeParse('short').success).toBe(false);
  });

  it('accepts only known table modes', () => {
    expect(tableModeSchema.safeParse('FOUR').success).toBe(true);
    expect(tableModeSchema.safeParse('FIVE').success).toBe(false);
  });
});
