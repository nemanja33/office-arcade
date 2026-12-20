/** A per-key allowance check. The key is a client IP, optionally prefixed with what is limited. */
export interface IpLimiter {
  /** True while the key is within its limit. Each call counts as one use. */
  allow(key: string): Promise<boolean>;
}

/**
 * Wraps the Workers Rate Limiting binding. With no binding (plain `wrangler dev`, tests) every
 * request is allowed. The binding's counts are per Cloudflare location and eventually consistent,
 * so this blunts scanning; it is not an exact global limit.
 */
export function createBindingLimiter(binding: RateLimit | undefined): IpLimiter {
  if (binding === undefined) return { allow: () => Promise.resolve(true) };
  return {
    async allow(key) {
      try {
        return (await binding.limit({ key })).success;
      } catch {
        // If the limiter itself fails, do not take the whole service down with it.
        return true;
      }
    },
  };
}
