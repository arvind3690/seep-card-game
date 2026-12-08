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

describe('move and rule-config schemas', () => {
  it('accepts well-formed moves and rejects bad ones', async () => {
    const { moveSchema, ruleConfigSchema, ruleOverridesSchema } = await import('./index');
    const { defaultRuleConfig } = await import('../engine');
    expect(moveSchema.safeParse({ type: 'BID', value: 11 }).success).toBe(true);
    expect(moveSchema.safeParse({ type: 'BID', value: 8 }).success).toBe(false);
    expect(
      moveSchema.safeParse({
        type: 'CAPTURE',
        cardId: 'JH',
        targets: [
          { kind: 'HOUSE', houseId: 'h1' },
          { kind: 'LOOSE_SET', cardIds: ['5H', '6C'] },
        ],
      }).success,
    ).toBe(true);
    expect(moveSchema.safeParse({ type: 'THROW', cardId: '1S' }).success).toBe(false);
    expect(
      moveSchema.safeParse({ type: 'BUILD', cardId: '5S', looseCardIds: [], value: 9 }).success,
    ).toBe(false);
    expect(
      moveSchema.safeParse({ type: 'BREAK', cardId: 'AH', houseId: 'h1', newValue: 10 }).success,
    ).toBe(true);
    expect(moveSchema.safeParse({ type: 'CEMENT', cardId: '9H', houseId: 'h1' }).success).toBe(
      true,
    );
    expect(moveSchema.safeParse({ type: 'FOLD' }).success).toBe(false);
    expect(ruleConfigSchema.safeParse(defaultRuleConfig('FOUR')).success).toBe(true);
    expect(ruleOverridesSchema.safeParse({ baaziTarget: 0 }).success).toBe(false);
    expect(ruleOverridesSchema.safeParse({ targetScore: 150 }).success).toBe(true);
    // The house limit and forced seep are fixed table rules: overrides cannot switch them off.
    const fixed = ruleOverridesSchema.parse({
      maxHouses: null,
      ownerMustSeep: false,
      dealStyle: 'PACKETS',
      seepTakesPile: false,
      throwMustJoinOwnHouse: false,
      targetScore: 150,
    });
    expect(fixed).toEqual({ targetScore: 150 });
  });
});
