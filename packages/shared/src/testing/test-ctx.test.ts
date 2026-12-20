import { describe, expect, it } from 'vitest';
import { assertJsonRoundTrip } from '../plugin/json';
import { createTestCtx } from './test-ctx';

describe('createTestCtx', () => {
  it('test ctx is deterministic', () => {
    const a = createTestCtx({ seed: 5 });
    const b = createTestCtx({ seed: 5 });
    expect([a.id(), a.id()]).toEqual(['id1', 'id2']);
    expect([b.id(), b.id()]).toEqual(['id1', 'id2']);
    expect(a.rng.next()).toBe(b.rng.next());
    expect(a.rng.shuffle([1, 2, 3, 4])).toEqual(b.rng.shuffle([1, 2, 3, 4]));
  });

  it('moves time only when told', () => {
    const ctx = createTestCtx({ now: 100 });
    expect(ctx.now).toBe(100);
    ctx.advance(50);
    expect(ctx.now).toBe(150);
    ctx.setNow(7);
    expect(ctx.now).toBe(7);
  });

  it('accepts all text by default and can be told otherwise', () => {
    expect(createTestCtx().moderate('hello')).toEqual({ ok: true, text: 'hello' });
    const strict = createTestCtx({ moderate: () => ({ ok: false }) });
    expect(strict.moderate('hello')).toEqual({ ok: false });
  });

  it('persisted rng state is a plain number', () => {
    const ctx = createTestCtx({ seed: 9 });
    ctx.rng.next();
    assertJsonRoundTrip({ rng: ctx.rng.state() });
    expect(typeof ctx.rng.state()).toBe('number');
  });

  it('carries the players it is given', () => {
    const players = [{ id: 'p1', name: 'Ana', isBot: false }];
    expect(createTestCtx({ players }).players).toEqual(players);
  });
});
