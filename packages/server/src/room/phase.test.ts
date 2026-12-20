import { describe, expect, it } from 'vitest';
import type { RoomPhase } from '@office-arcade/shared';
import { InvalidTransitionError, canTransition, transition } from './phase';
import { createInitialState } from './room-state';

const inPhase = (phase: RoomPhase) => ({ ...createInitialState('ABCD', 'tok'), phase });

describe('room phases', () => {
  it.each([
    ['lobby', 'playing'],
    ['playing', 'results'],
    ['results', 'lobby'],
  ] as const)('allows %s -> %s and bumps seq', (from, to) => {
    const before = inPhase(from);
    const after = transition(before, to);
    expect(after.phase).toBe(to);
    expect(after.seq).toBe(before.seq + 1);
    expect(canTransition(from, to)).toBe(true);
  });

  it.each([
    ['lobby', 'results'],
    ['lobby', 'lobby'],
    ['playing', 'lobby'],
    ['playing', 'playing'],
    ['results', 'playing'],
    ['results', 'results'],
  ] as const)('rejects %s -> %s', (from, to) => {
    expect(() => transition(inPhase(from), to)).toThrow(InvalidTransitionError);
    expect(canTransition(from, to)).toBe(false);
  });

  it('never mutates its input and reports the phases in the error', () => {
    const before = Object.freeze(inPhase('lobby'));
    const after = transition(before, 'playing');
    expect(before.phase).toBe('lobby');
    expect(after).not.toBe(before);
    try {
      transition(before, 'results');
      expect.unreachable();
    } catch (e) {
      expect(e).toMatchObject({ from: 'lobby', to: 'results' });
    }
  });

  it('walks the full cycle', () => {
    let s = inPhase('lobby');
    for (const to of ['playing', 'results', 'lobby'] as const) s = transition(s, to);
    expect(s.phase).toBe('lobby');
    expect(s.seq).toBe(3);
  });
});
