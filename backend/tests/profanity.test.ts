import { describe, expect, it } from 'vitest';
import { isProfane, maskProfanity } from '../src/modules/chat/profanity';

describe('chat profanity filter', () => {
  it('masks listed words including leetspeak and stretched spellings', () => {
    expect(maskProfanity('what the fuck')).toBe('what the f***');
    expect(maskProfanity('FUUUCKING hell')).toBe('F******** hell');
    expect(maskProfanity('sh1t move')).toBe('s*** move');
    expect(maskProfanity('tu chutiya hai')).toBe('tu c****** hai');
  });

  it('leaves normal chat alone', () => {
    for (const text of [
      'good game',
      'nice seep!',
      'Scunthorpe and Dickens',
      'pass the 10♦',
      'well played 👏',
    ]) {
      expect(maskProfanity(text)).toBe(text);
    }
    expect(isProfane('house')).toBe(false);
  });
});
