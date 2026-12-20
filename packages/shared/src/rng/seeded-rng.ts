import type { Rng } from '../plugin/types';

/**
 * mulberry32: a tiny, well-known 32-bit generator. Its whole state is one unsigned 32-bit integer,
 * which makes it trivial to persist across Durable Object hibernation. Not for security.
 */
export function createSeededRng(seed: number | { readonly state: number }): Rng {
  let a = (typeof seed === 'number' ? seed : seed.state) >>> 0;

  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (maxExclusive: number): number => {
    if (!Number.isInteger(maxExclusive) || maxExclusive < 1) {
      throw new RangeError(`int() needs a positive integer, got ${String(maxExclusive)}`);
    }
    return Math.floor(next() * maxExclusive);
  };

  return {
    next,
    int,
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new RangeError('pick() needs a non-empty array');
      return items[int(items.length)] as T;
    },
    shuffle<T>(items: readonly T[]): T[] {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j] as T, out[i] as T];
      }
      return out;
    },
    state: () => a,
  };
}
