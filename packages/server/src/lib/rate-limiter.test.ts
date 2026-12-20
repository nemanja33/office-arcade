import { describe, expect, it } from 'vitest';
import { assertJsonRoundTrip } from '@office-arcade/shared';
import {
  DEFAULT_ABUSE_CONFIG,
  DEFAULT_BUCKET_CONFIG,
  byteLengthOf,
  checkFrameSize,
  consume,
  countIntent,
  createAbuseTracker,
  createBucket,
  createIntentCounter,
  recordViolation,
  type BucketConfig,
} from './rate-limiter';

const config: BucketConfig = { ratePerSec: 10, burst: 5 };

describe('rate limiter', () => {
  it('token bucket burst and refill', () => {
    let bucket = createBucket(config, 0);
    const results: boolean[] = [];
    for (let i = 0; i < 7; i++) {
      const r = consume(bucket, 0, config);
      bucket = r.state;
      results.push(r.allowed);
    }
    expect(results).toEqual([true, true, true, true, true, false, false]);
    // 100 ms at 10/s refills exactly one token
    const later = consume(bucket, 100, config);
    expect(later.allowed).toBe(true);
    expect(consume(later.state, 100, config).allowed).toBe(false);
    // a long pause refills only up to the burst
    let full = consume(later.state, 60_000, config).state;
    let allowed = 1;
    for (; allowed < 20; allowed++) {
      const r = consume(full, 60_000, config);
      if (!r.allowed) break;
      full = r.state;
    }
    expect(allowed).toBe(5);
  });

  it('ignores a clock that goes backwards', () => {
    const b = createBucket(config, 1000);
    expect(consume(b, 500, config).allowed).toBe(true);
  });

  it('has the documented defaults', () => {
    expect(DEFAULT_BUCKET_CONFIG).toEqual({ ratePerSec: 20, burst: 40 });
    expect(DEFAULT_ABUSE_CONFIG).toEqual({ windowMs: 10_000, disconnectAfter: 10 });
  });

  it('limiter state round trips', () => {
    let bucket = createBucket(config, 0);
    bucket = consume(bucket, 10, config).state;
    let counter = countIntent(createIntentCounter(), 'p1', 'vote', { vote: 1 }).counter;
    let tracker = recordViolation(createAbuseTracker(), 5, DEFAULT_ABUSE_CONFIG).tracker;
    for (const state of [bucket, counter, tracker]) assertJsonRoundTrip(state);
    const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
    expect(consume(clone(bucket), 50, config)).toEqual(consume(bucket, 50, config));
    expect(countIntent(clone(counter), 'p1', 'vote', { vote: 1 })).toEqual(
      countIntent(counter, 'p1', 'vote', { vote: 1 }),
    );
    expect(recordViolation(clone(tracker), 9, DEFAULT_ABUSE_CONFIG)).toEqual(
      recordViolation(tracker, 9, DEFAULT_ABUSE_CONFIG),
    );
    counter = createIntentCounter();
    tracker = createAbuseTracker();
  });

  it('intent cap resets per phase', () => {
    const caps = { vote: 1 };
    let counter = createIntentCounter();
    const first = countIntent(counter, 'duel-1', 'vote', caps);
    expect(first.allowed).toBe(true);
    counter = first.counter;
    const second = countIntent(counter, 'duel-1', 'vote', caps);
    expect(second.allowed).toBe(false);
    counter = second.counter;
    const next = countIntent(counter, 'duel-2', 'vote', caps);
    expect(next.allowed).toBe(true);
  });

  it('intent cap leaves other types alone and survives hostile type names', () => {
    const caps = { vote: 1 };
    let counter = createIntentCounter('p');
    for (const type of ['answer', '__proto__', 'constructor', 'toString']) {
      const r = countIntent(counter, 'p', type, caps);
      expect(r.allowed).toBe(true);
      counter = r.counter;
    }
    expect(countIntent(counter, 'p', 'vote', caps).allowed).toBe(true);
    const capped = countIntent(createIntentCounter('p'), 'p', '__proto__', { ['__proto__']: 1 });
    expect(capped.allowed).toBe(true);
  });

  it('supports caps above one', () => {
    let counter = createIntentCounter();
    const out: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const r = countIntent(counter, 'p', 'tap', { tap: 3 });
      counter = r.counter;
      out.push(r.allowed);
    }
    expect(out).toEqual([true, true, true, false]);
  });

  it('frame size counts bytes', () => {
    const max = 10;
    expect(checkFrameSize(byteLengthOf('a'.repeat(10)), max)).toBe(true);
    expect(checkFrameSize(byteLengthOf('a'.repeat(11)), max)).toBe(false);
    // 5 two-byte characters are exactly 10 bytes, 6 are 12
    expect(byteLengthOf('é'.repeat(5))).toBe(10);
    expect(checkFrameSize(byteLengthOf('é'.repeat(5)), max)).toBe(true);
    expect(checkFrameSize(byteLengthOf('é'.repeat(6)), max)).toBe(false);
    expect(byteLengthOf('😀')).toBe(4);
  });

  it('abuse escalation', () => {
    let tracker = createAbuseTracker();
    const actions: string[] = [];
    for (let i = 0; i < 10; i++) {
      const r = recordViolation(tracker, i * 100, DEFAULT_ABUSE_CONFIG);
      tracker = r.tracker;
      actions.push(r.action);
    }
    expect(actions.slice(0, 9).every((a) => a === 'drop')).toBe(true);
    expect(actions[9]).toBe('disconnect');
  });

  it('abuse violations spaced out decay and never disconnect', () => {
    let tracker = createAbuseTracker();
    for (let i = 0; i < 100; i++) {
      const r = recordViolation(tracker, i * 2000, DEFAULT_ABUSE_CONFIG);
      tracker = r.tracker;
      expect(r.action).toBe('drop');
    }
    expect(tracker.violations.length).toBeLessThanOrEqual(5);
  });

  it('abuse tracker stays bounded under a flood', () => {
    let tracker = createAbuseTracker();
    for (let i = 0; i < 1000; i++)
      tracker = recordViolation(tracker, i, DEFAULT_ABUSE_CONFIG).tracker;
    expect(tracker.violations.length).toBeLessThanOrEqual(DEFAULT_ABUSE_CONFIG.disconnectAfter);
  });
});
