import { describe, expect, it } from 'vitest';
import { GAME_MANIFESTS, getManifest, type GameId } from './index';

describe('manifests', () => {
  it('contains exactly the placeholder manifest', () => {
    expect(GAME_MANIFESTS.map((m) => m.id)).toEqual(['placeholder']);
    expect(GAME_MANIFESTS[0]).toMatchObject({
      title: 'Placeholder game',
      players: { min: 2, max: 8 },
      tick: false,
      needsText: true,
    });
  });

  it('has unique ids and complete themes', () => {
    const ids = GAME_MANIFESTS.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of GAME_MANIFESTS) {
      expect(Object.keys(m.theme).sort()).toEqual(
        ['accent', 'accent2', 'bg', 'fontDisplay', 'ink', 'surface'].sort(),
      );
    }
  });

  it('looks manifests up by id', () => {
    expect(getManifest('placeholder')?.id).toBe('placeholder');
    expect(getManifest('nope')).toBeUndefined();
  });

  it('derives GameId from the list', () => {
    const id: GameId = 'placeholder';
    expect(id).toBe('placeholder');
    // @ts-expect-error 'other' is not a registered game id
    const bad: GameId = 'other';
    expect(bad).toBe('other');
  });
});
