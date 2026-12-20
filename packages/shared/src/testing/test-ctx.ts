import { createSeededRng } from '../rng/seeded-rng';
import type { Ctx, CtxPlayer, ModerationResult } from '../plugin/types';

export interface TestCtxOptions {
  readonly seed?: number;
  readonly now?: number;
  readonly players?: readonly CtxPlayer[];
  /** Defaults to accepting everything unchanged. */
  readonly moderate?: (text: string) => ModerationResult;
}

/** A `Ctx` for tests; `now` moves only when the test calls `advance` or `setNow`. */
export interface TestCtx extends Ctx {
  advance(ms: number): void;
  setNow(now: number): void;
}

/** Deterministic context for game and room tests: seeded rng, manual time, counter ids. */
export function createTestCtx(options: TestCtxOptions = {}): TestCtx {
  let now = options.now ?? 0;
  let counter = 0;
  const moderate = options.moderate ?? ((text: string): ModerationResult => ({ ok: true, text }));
  return {
    get now() {
      return now;
    },
    rng: createSeededRng(options.seed ?? 1),
    id: () => `id${++counter}`,
    players: options.players ?? [],
    moderate,
    advance(ms: number) {
      now += ms;
    },
    setNow(value: number) {
      now = value;
    },
  };
}
