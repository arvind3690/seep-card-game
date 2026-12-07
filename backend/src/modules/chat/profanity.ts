/**
 * Small chat profanity mask (English + common Hindi/Hinglish insults). Words are normalised (case, leetspeak,
 * repeated letters) and a word is masked when it contains a listed root, e.g. "f*cking" → "f******".
 * Toggled by the admin setting `profanityFilter`.
 */
const ROOTS = [
  'fuck',
  'motherfuck',
  'shit',
  'bitch',
  'bastard',
  'asshole',
  'cunt',
  'dick',
  'slut',
  'whore',
  'chutiya',
  'chutia',
  'madarchod',
  'behenchod',
  'bhenchod',
  'benchod',
  'bhosdi',
  'gandu',
  'harami',
  'randi',
  'lund',
  'lauda',
  'loda',
  'kutta',
  'kutti',
];

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
  '*': '',
};

function normalise(word: string): string {
  const mapped = [...word.toLowerCase()].map((c) => LEET[c] ?? c).join('');
  // Collapse runs of the same letter ("fuuuck" → "fuck") and drop separators inside the word.
  return mapped.replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
}

const NORMALISED_ROOTS = ROOTS.map(normalise);
/** Whole-word match with common endings only, so "Scunthorpe" or "Dickens" are left alone. */
const SUFFIXES = [
  '',
  's',
  'es',
  'ed',
  'er',
  'ers',
  'ing',
  'in',
  'y',
  'ie',
  'ies',
  'head',
  'face',
  'a',
  'e',
  'i',
];

export function isProfane(word: string): boolean {
  const n = normalise(word);
  return (
    n.length > 0 &&
    NORMALISED_ROOTS.some((root) => n.startsWith(root) && SUFFIXES.includes(n.slice(root.length)))
  );
}

/** Masks profane words, keeping the first letter: "what the fuck" → "what the f***". */
export function maskProfanity(text: string): string {
  return text.replace(/[\p{L}\p{N}@$!*]+/gu, (word) =>
    isProfane(word) ? word[0] + '*'.repeat(Math.max(3, word.length - 1)) : word,
  );
}
