import { consume, createBucket, type BucketConfig, type BucketState } from '../../lib/rate-limiter';

/** A per-key token bucket map (keys are client IPs). Local-dev scale; pruned when it grows. */
export interface KeyedLimiter {
  /** Takes one token for `key`; false when the key is over its limit. */
  take(key: string, now: number): boolean;
  readonly size: number;
}

const MAX_KEYS = 10_000;

export function createKeyedLimiter(config: BucketConfig): KeyedLimiter {
  const buckets = new Map<string, BucketState>();

  const prune = (now: number): void => {
    for (const [key, bucket] of buckets) {
      // A bucket that has refilled completely carries no information, so drop it.
      if (consume(bucket, now, config).state.tokens >= config.burst - 1) buckets.delete(key);
    }
  };

  return {
    take(key, now) {
      const current = buckets.get(key) ?? createBucket(config, now);
      const result = consume(current, now, config);
      buckets.set(key, result.state);
      if (buckets.size > MAX_KEYS) prune(now);
      return result.allowed;
    },
    get size() {
      return buckets.size;
    },
  };
}
