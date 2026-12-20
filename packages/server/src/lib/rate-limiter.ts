// Pure limiter primitives. All state is plain JSON (it lives in socket attachments or room state
// and must survive hibernation) and time is always passed in, never read here.

// ---- Token bucket ----

export interface BucketConfig {
  /** Sustained messages per second. */
  readonly ratePerSec: number;
  /** Largest burst, and the bucket's capacity. */
  readonly burst: number;
}

export interface BucketState {
  readonly tokens: number;
  readonly updatedAt: number;
}

/**
 * Our own product limit, not a Cloudflare one: 20 messages/s is far above what a phone controller
 * needs (taps, votes) but low enough that a flooding client costs only itself. Burst 40 allows a
 * short flurry (for example a reconnect replaying a few intents) without dropping.
 */
export const DEFAULT_BUCKET_CONFIG: BucketConfig = { ratePerSec: 20, burst: 40 };

/** A full bucket. */
export function createBucket(config: BucketConfig, now: number): BucketState {
  return { tokens: config.burst, updatedAt: now };
}

/** Refills for the elapsed time, then takes one token if there is one. */
export function consume(
  bucket: BucketState,
  now: number,
  config: BucketConfig,
): { state: BucketState; allowed: boolean } {
  const elapsedSec = Math.max(0, now - bucket.updatedAt) / 1000;
  const tokens = Math.min(config.burst, bucket.tokens + elapsedSec * config.ratePerSec);
  if (tokens >= 1) return { state: { tokens: tokens - 1, updatedAt: now }, allowed: true };
  return { state: { tokens, updatedAt: now }, allowed: false };
}

// ---- Frame size ----

const encoder = new TextEncoder();

/** UTF-8 byte length (no Node Buffer, so it runs in Workers). */
export function byteLengthOf(text: string): number {
  return encoder.encode(text).byteLength;
}

/** True when a frame of this size may be parsed. Check before any JSON parsing. */
export function checkFrameSize(byteLength: number, max: number): boolean {
  return byteLength <= max;
}

// ---- Per-phase intent cap ----

export interface IntentCounter {
  readonly phaseKey: string;
  /** Counts keyed `k:<intentType>`; the prefix keeps client-chosen names from hitting `__proto__`. */
  readonly counts: { readonly [key: string]: number };
}

/** Max accepted intents per type per phase; types not listed are uncapped here. */
export type IntentCaps = { readonly [intentType: string]: number };

export function createIntentCounter(phaseKey = ''): IntentCounter {
  return { phaseKey, counts: {} };
}

/** Counts an intent for this phase; resets the counter when `phaseKey` changes. */
export function countIntent(
  counter: IntentCounter,
  phaseKey: string,
  intentType: string,
  caps: IntentCaps,
): { counter: IntentCounter; allowed: boolean } {
  const current = counter.phaseKey === phaseKey ? counter : createIntentCounter(phaseKey);
  const cap = Object.hasOwn(caps, intentType) ? caps[intentType] : undefined;
  if (cap === undefined) return { counter: current, allowed: true };
  const key = `k:${intentType}`;
  const used = Object.hasOwn(current.counts, key) ? (current.counts[key] ?? 0) : 0;
  if (used >= cap) return { counter: current, allowed: false };
  return { counter: { phaseKey, counts: { ...current.counts, [key]: used + 1 } }, allowed: true };
}

// ---- Repeated-abuse escalation ----

export interface AbuseConfig {
  /** Violations older than this no longer count. */
  readonly windowMs: number;
  /** Violations inside the window that trigger a disconnect. */
  readonly disconnectAfter: number;
}

export interface AbuseTracker {
  /** Timestamps of recent violations, oldest first. */
  readonly violations: readonly number[];
}

/** Disconnect after 10 violations in 10 s: a client that keeps sending garbage is hostile or broken. */
export const DEFAULT_ABUSE_CONFIG: AbuseConfig = { windowMs: 10_000, disconnectAfter: 10 };

export function createAbuseTracker(): AbuseTracker {
  return { violations: [] };
}

export type AbuseAction = 'ok' | 'drop' | 'disconnect';

/**
 * Records one violation (a rejected frame). The caller has already refused the message, so the
 * action is `drop` (keep the connection) or `disconnect` once violations pile up inside the window.
 * `ok` is part of the action type for callers that treat a clean message the same way; this
 * function itself returns only `drop` or `disconnect`.
 */
export function recordViolation(
  tracker: AbuseTracker,
  now: number,
  config: AbuseConfig,
): { tracker: AbuseTracker; action: AbuseAction } {
  const recent = tracker.violations.filter((t) => now - t < config.windowMs);
  const violations = [...recent, now].slice(-config.disconnectAfter);
  const action: AbuseAction = violations.length >= config.disconnectAfter ? 'disconnect' : 'drop';
  return { tracker: { violations }, action };
}
