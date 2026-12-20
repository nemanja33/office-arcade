import { describe, expect, it } from 'vitest';
import { createSeededRng } from '@office-arcade/shared';
import { createSystemRng } from './system-rng';

describe('system rng', () => {
  it('produces values in range and a restorable state', () => {
    const rng = createSystemRng();
    const x = rng.next();
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThan(1);
    const restored = createSeededRng({ state: rng.state() });
    expect(restored.next()).toBe(rng.next());
  });

  it('is seeded differently each time', () => {
    const states = new Set(Array.from({ length: 5 }, () => createSystemRng().state()));
    expect(states.size).toBeGreaterThan(1);
  });
});
