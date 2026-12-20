import { describe, expect, it } from 'vitest';
import { createManualClock, systemClock } from './clock';

describe('clock', () => {
  it('manual clock advances only when told', () => {
    const clock = createManualClock(1000);
    expect(clock.now()).toBe(1000);
    expect(clock.now()).toBe(1000);
    clock.advance(250);
    expect(clock.now()).toBe(1250);
    clock.set(5);
    expect(clock.now()).toBe(5);
  });

  it('manual clock starts at 0 by default', () => {
    expect(createManualClock().now()).toBe(0);
  });

  it('system clock is near the wall clock', () => {
    expect(Math.abs(systemClock.now() - new Date().getTime())).toBeLessThan(1000);
  });
});
