import type { Ctx } from '@office-arcade/shared';
import { CANNED_ANSWERS } from './prompts';

export const MAX_ANSWER_LENGTH = 80;
export const DEFAULT_WRITE_MS = 30_000;
export const DEFAULT_VOTE_MS = 20_000;

export type PlaceholderPhase = 'write' | 'vote' | 'results';

export interface Participant {
  readonly id: string;
  readonly name: string;
  readonly isBot: boolean;
}

/** An answer in the vote phase. Ids are assigned after shuffling, so they carry no submit order. */
export interface Answer {
  readonly id: string;
  readonly authorId: string;
  readonly text: string;
}

/** Plain JSON only: this is persisted and rebuilt after hibernation. */
export interface PlaceholderState {
  readonly phase: PlaceholderPhase;
  readonly round: number;
  readonly prompt: string;
  readonly participants: readonly Participant[];
  /** Participants who left the room; they no longer hold up an early advance. */
  readonly gone: readonly string[];
  readonly voteMs: number;
  /** Epoch ms when the current phase ends by timer; null once the game is over. */
  readonly deadlineAt: number | null;
  /** Write phase: playerId -> submitted text. Hidden until the vote phase builds `answers`. */
  readonly submitted: Readonly<Record<string, string>>;
  /** Vote and results phases, in a stable shuffled order. */
  readonly answers: readonly Answer[];
  /** voterId -> answerId. Hidden until the vote phase closes. */
  readonly votes: Readonly<Record<string, string>>;
  /** playerId -> points, set once at results. */
  readonly scores: Readonly<Record<string, number>>;
}

export const timerIdFor = (phase: 'write' | 'vote', round: number): string => `${phase}:${round}`;

/** Config override for tests: `writeMs` and `voteMs` must be positive numbers. */
export function readMs(
  ctx: { readonly config?: Readonly<Record<string, unknown>> },
  key: string,
  fallback: number,
): number {
  const value = ctx.config?.[key];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

export const activeParticipants = (state: PlaceholderState): Participant[] =>
  state.participants.filter((p) => !state.gone.includes(p.id));

export const isParticipant = (state: PlaceholderState, id: string): boolean =>
  state.participants.some((p) => p.id === id);

/** A canned answer not already used this game, falling back to any when all are taken. */
export function cannedAnswer(ctx: Ctx, taken: readonly string[]): string {
  const free = CANNED_ANSWERS.filter((text) => !taken.includes(text));
  return ctx.rng.pick(free.length > 0 ? free : CANNED_ANSWERS);
}
