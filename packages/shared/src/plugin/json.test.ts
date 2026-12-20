import { describe, expect, it } from 'vitest';
import { assertJsonRoundTrip } from './json';

class Thing {
  x = 1;
}

describe('assertJsonRoundTrip', () => {
  it('accepts plain JSON', () => {
    expect(() =>
      assertJsonRoundTrip({ a: [1, 'b', null, true, { c: 0.5 }], d: {}, e: Object.create(null) }),
    ).not.toThrow();
    expect(() => assertJsonRoundTrip(null)).not.toThrow();
    expect(() => assertJsonRoundTrip([])).not.toThrow();
    expect(() => assertJsonRoundTrip('x')).not.toThrow();
  });

  it('accepts the same object referenced twice (a DAG is not a cycle)', () => {
    const shared = { n: 1 };
    expect(() => assertJsonRoundTrip({ a: shared, b: shared })).not.toThrow();
  });

  const cyc: Record<string, unknown> = {};
  cyc['self'] = cyc;
  const cases: [string, unknown][] = [
    ['Map', { m: new Map() }],
    ['Set', { s: new Set() }],
    ['Date', { d: new Date(0) }],
    ['class instance', { t: new Thing() }],
    ['function', { f: () => 1 }],
    ['undefined property', { u: undefined }],
    ['undefined array item', [undefined]],
    ['NaN', { n: Number.NaN }],
    ['Infinity', { n: Number.POSITIVE_INFINITY }],
    ['cycle', cyc],
    ['bigint', { b: 1n }],
    ['symbol', { s: Symbol('x') }],
    ['top-level undefined', undefined],
  ];
  it.each(cases)('throws for %s', (_name, value) => {
    expect(() => assertJsonRoundTrip(value)).toThrow(/Not JSON-safe/);
  });

  it('reports the path of the offending value', () => {
    expect(() => assertJsonRoundTrip({ a: [{ b: new Map() }] })).toThrow('$.a[0].b');
  });
});
