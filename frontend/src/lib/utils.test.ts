import { fullDeck } from '@seep/shared';
import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('frontend scaffold', () => {
  it('merges tailwind classes', () => {
    expect(cn('px-2', 'px-4', undefined, null)).toBe('px-4');
  });

  it('can import @seep/shared', () => {
    expect(fullDeck()).toHaveLength(52);
  });
});
