import { z } from 'zod';
import { NAME_MAX_LENGTH, NAME_MIN_LENGTH, TEXT_MAX_LENGTH } from './constants';

// C0/C1 controls (after whitespace has been turned into spaces) and zero-width/format characters.
const CONTROL_AND_INVISIBLE =
  /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\uFEFF]/gu;

/** Trim, collapse whitespace, normalize to NFC, strip control and zero-width characters. */
export function normalizeText(input: string): string {
  return input
    .normalize('NFC')
    .replace(/\s+/gu, ' ')
    .replace(CONTROL_AND_INVISIBLE, '')
    .replace(/ {2,}/gu, ' ')
    .trim();
}

const codePointLength = (s: string): number => [...s].length;

function boundedText(min: number, max: number) {
  return z
    .string()
    .transform(normalizeText)
    .refine((s) => codePointLength(s) >= min, { message: 'too short' })
    .refine((s) => codePointLength(s) <= max, { message: 'too long' });
}

/** A player name: normalized, 1-16 characters. Profanity filtering is a separate step (0009). */
export const NameSchema = boundedText(NAME_MIN_LENGTH, NAME_MAX_LENGTH);

/** Free text such as answers: normalized, 1-200 characters. */
export const TextSchema = boundedText(1, TEXT_MAX_LENGTH);

/** Builds a free-text schema with a game-specific smaller maximum. */
export const textSchemaWithMax = (max: number) => boundedText(1, Math.min(max, TEXT_MAX_LENGTH));
