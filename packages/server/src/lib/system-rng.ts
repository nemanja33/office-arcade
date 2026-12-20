import { createSeededRng, type Rng } from '@office-arcade/shared';

/**
 * A seeded Rng whose seed comes from Web Crypto (available in Workers and Node, no node: import).
 * The generator itself is not cryptographic; use it for game variety, never for tokens.
 */
export function createSystemRng(): Rng {
  const seed = new Uint32Array(1);
  globalThis.crypto.getRandomValues(seed);
  return createSeededRng(seed[0] ?? 0);
}
