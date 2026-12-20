/** Time source injected into the room so tests and games never read the wall clock themselves. */
export interface Clock {
  now(): number;
}

/** The only place in the code base allowed to read the wall clock. */
export const systemClock: Clock = {
  now: () => Date.now(),
};

export interface ManualClock extends Clock {
  advance(ms: number): void;
  set(now: number): void;
}

/** A clock that moves only when told to; for tests. */
export function createManualClock(start = 0): ManualClock {
  let current = start;
  return {
    now: () => current,
    advance(ms) {
      current += ms;
    },
    set(now) {
      current = now;
    },
  };
}
