// Types only, so games/placeholder/web can `import type` them without pulling in server code.

export type PlaceholderViewPhase = 'write' | 'vote' | 'results';

export interface PlaceholderViewAnswer {
  readonly id: string;
  readonly text: string;
  /** Null until results. */
  readonly author: { readonly id: string; readonly name: string } | null;
  /** Null until results. */
  readonly votes: number | null;
}

export interface PlaceholderViewScore {
  readonly id: string;
  readonly name: string;
  readonly points: number;
}

/**
 * Every viewer gets exactly these keys in every phase; only the values change. Before results the
 * view holds no player id or name, only counts and the viewer's own facts.
 */
export interface PlaceholderView {
  readonly phase: PlaceholderViewPhase;
  readonly prompt: string;
  readonly deadlineAt: number | null;
  readonly participantCount: number;
  /** How many answers are in (write) . */
  readonly submittedCount: number;
  /** How many votes are in (vote). */
  readonly votedCount: number;
  /** The viewer's own facts. False/null for the host and the audience. */
  readonly mySubmitted: boolean;
  readonly myAnswerId: string | null;
  readonly myVote: string | null;
  /** Empty during write. */
  readonly answers: readonly PlaceholderViewAnswer[];
  /** Empty before results. */
  readonly scores: readonly PlaceholderViewScore[];
}

export type PlaceholderIntent =
  | { readonly kind: 'answer'; readonly text: string }
  | { readonly kind: 'vote'; readonly answerId: string };
