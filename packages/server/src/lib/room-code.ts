import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, type Rng } from '@office-arcade/shared';

export const MAX_ROOM_CODE_ATTEMPTS = 50;

/** No free, allowed room code was found within the bounded number of attempts. */
export class RoomCodeExhaustedError extends Error {
  constructor(readonly attempts: number) {
    super(`No usable room code after ${attempts} attempts`);
    this.name = 'RoomCodeExhaustedError';
  }
}

/**
 * Picks a random 4-letter code. `isTaken` is the adapter's existing-room check; `isBlocked` rejects
 * codes that spell blocked words (adapters pass the text filter). Retries a bounded number of times.
 */
export function generateRoomCode(
  rng: Rng,
  isTaken: (code: string) => boolean,
  isBlocked: (code: string) => boolean = () => false,
  maxAttempts: number = MAX_ROOM_CODE_ATTEMPTS,
): string {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++)
      code += ROOM_CODE_ALPHABET.charAt(rng.int(ROOM_CODE_ALPHABET.length));
    if (!isTaken(code) && !isBlocked(code)) return code;
  }
  throw new RoomCodeExhaustedError(maxAttempts);
}
