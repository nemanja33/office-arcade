export const BACKOFF_BASE_MS = 500;
export const BACKOFF_CAP_MS = 10_000;

/**
 * Delay before reconnect attempt `attempt` (0 is the first retry): exponential from 500 ms, capped at
 * 10 s, with "equal jitter" (between half and all of the step) so a room of phones that lost
 * the network together do not all retry in the same instant. `random` is injected for tests.
 */
export function backoffDelay(attempt: number, random: () => number): number {
  const step = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, attempt));
  return Math.round(step / 2 + (step / 2) * random());
}
