import { randomBytes, randomInt } from 'node:crypto';

/** Room code alphabet: no 0/O/1/I to avoid confusion when read aloud. Matches `roomCodeSchema`. */
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomRoomCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i += 1) code += ROOM_ALPHABET[randomInt(ROOM_ALPHABET.length)];
  return code;
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function randomId(prefix = ''): string {
  return `${prefix}${randomBytes(9).toString('base64url')}`;
}
