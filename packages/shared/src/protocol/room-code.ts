import { z } from 'zod';

/** A-Z without I and O, which are easy to confuse with 1 and 0. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 4;

export const RoomCodeSchema = z
  .string()
  .transform((s) => s.toUpperCase())
  .refine(
    (s) => s.length === ROOM_CODE_LENGTH && [...s].every((c) => ROOM_CODE_ALPHABET.includes(c)),
    {
      message: 'invalid room code',
    },
  );

export type RoomCode = z.infer<typeof RoomCodeSchema>;
