import { describe, expect, it } from 'vitest';
import { tokensEqual } from './lobby';
import { buildRoomView, createInitialState } from './room-state';

describe('lobby helpers', () => {
  it('tokensEqual compares whole strings', () => {
    expect(tokensEqual('abc', 'abc')).toBe(true);
    expect(tokensEqual('abc', 'abd')).toBe(false);
    expect(tokensEqual('abc', 'abcd')).toBe(false);
    expect(tokensEqual('', '')).toBe(true);
    expect(tokensEqual('', 'a')).toBe(false);
  });

  it('room view carries no tokens or connections', () => {
    const state = {
      ...createInitialState('ABCD', 'host-secret'),
      players: [
        { id: 'p1', name: 'Ana', token: 'player-secret', connected: true, isBot: false, score: 3 },
      ],
      connections: [{ id: 'conn-1', identity: { kind: 'player' as const, id: 'p1' } }],
    };
    const text = JSON.stringify(buildRoomView(state, 12));
    expect(text).not.toContain('secret');
    expect(text).not.toContain('conn-1');
    expect(text).toContain('"score":3');
  });
});
