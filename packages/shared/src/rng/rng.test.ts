import { describe, expect, it } from 'vitest';
import { createSeededRng } from './seeded-rng';

const draws = (n: number, rng: ReturnType<typeof createSeededRng>) =>
  Array.from({ length: n }, () => rng.next());

describe('seeded rng', () => {
  it('gives the same sequence for the same seed over 1000 draws', () => {
    expect(draws(1000, createSeededRng(42))).toEqual(draws(1000, createSeededRng(42)));
    expect(draws(10, createSeededRng(42))).not.toEqual(draws(10, createSeededRng(43)));
  });

  it('stays in [0, 1)', () => {
    for (const x of draws(5000, createSeededRng(7))) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('restores from state() and continues identically', () => {
    const a = createSeededRng(99);
    draws(123, a);
    const saved = a.state();
    expect(Number.isInteger(saved)).toBe(true);
    const b = createSeededRng({ state: saved });
    expect(draws(500, b)).toEqual(draws(500, a));
    // state survives a JSON round trip
    const c = createSeededRng(
      JSON.parse(JSON.stringify({ state: createSeededRng(5).state() })) as { state: number },
    );
    expect(c.next()).toBe(createSeededRng(5).next());
  });

  it('int stays in range and rejects bad bounds', () => {
    const rng = createSeededRng(1);
    for (let i = 0; i < 2000; i++) {
      const v = rng.int(7);
      expect(Number.isInteger(v) && v >= 0 && v < 7).toBe(true);
    }
    expect(rng.int(1)).toBe(0);
    for (const bad of [0, -1, 1.5, Number.NaN]) expect(() => rng.int(bad)).toThrow(RangeError);
  });

  it('int(6) is roughly uniform over 10k draws', () => {
    const rng = createSeededRng(2024);
    const counts = new Array<number>(6).fill(0);
    for (let i = 0; i < 10_000; i++) {
      const v = rng.int(6);
      counts[v] = (counts[v] ?? 0) + 1;
    }
    const mean = 10_000 / 6;
    for (const c of counts) expect(Math.abs(c - mean)).toBeLessThan(mean * 0.15);
  });

  it('pick returns members and rejects empty input', () => {
    const rng = createSeededRng(3);
    const items = ['a', 'b', 'c'];
    for (let i = 0; i < 100; i++) expect(items).toContain(rng.pick(items));
    expect(() => rng.pick([])).toThrow(RangeError);
  });

  it('shuffle returns a permutation and does not mutate the input', () => {
    const rng = createSeededRng(11);
    const input = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]);
    const out = rng.shuffle(input);
    expect([...out].sort((x, y) => x - y)).toEqual([...input]);
    expect(out).not.toBe(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(rng.shuffle([])).toEqual([]);
    expect(rng.shuffle([9])).toEqual([9]);
  });
});
