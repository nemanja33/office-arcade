import { describe, expect, it } from 'vitest';
import { RoomCodeSchema, ROOM_CODE_ALPHABET, createSeededRng } from '@office-arcade/shared';
import { RoomCodeExhaustedError, generateRoomCode } from './room-code';

describe('room code', () => {
  it('returns 4 characters from the alphabet, never I, O, digits or lowercase', () => {
    const rng = createSeededRng(1);
    for (let i = 0; i < 5000; i++) {
      const code = generateRoomCode(rng, () => false);
      expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
      expect([...code].every((c) => ROOM_CODE_ALPHABET.includes(c))).toBe(true);
      expect(RoomCodeSchema.safeParse(code).success).toBe(true);
    }
  });

  it('keeps trying while codes are taken', () => {
    const rng = createSeededRng(2);
    let calls = 0;
    const code = generateRoomCode(rng, () => ++calls <= 5);
    expect(calls).toBe(6);
    expect(code).toHaveLength(4);
  });

  it('skips blocked codes', () => {
    const rng = createSeededRng(3);
    const code = generateRoomCode(
      rng,
      () => false,
      (c) => c < 'M',
    );
    expect(code >= 'M').toBe(true);
  });

  it('throws a typed error after bounded retries', () => {
    const rng = createSeededRng(4);
    let calls = 0;
    const attempt = () =>
      generateRoomCode(
        rng,
        () => false,
        () => {
          calls++;
          return true;
        },
      );
    expect(attempt).toThrow(RoomCodeExhaustedError);
    expect(calls).toBe(50);
    expect(() =>
      generateRoomCode(
        rng,
        () => true,
        () => false,
        3,
      ),
    ).toThrow('3 attempts');
  });

  it('is deterministic for a seed', () => {
    const a = generateRoomCode(createSeededRng(9), () => false);
    const b = generateRoomCode(createSeededRng(9), () => false);
    expect(a).toBe(b);
  });
});
