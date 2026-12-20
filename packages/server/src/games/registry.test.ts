import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  GAME_MANIFESTS,
  defineGamePlugin,
  eraseGamePlugin,
  type AnyGamePlugin,
  type GameManifest,
} from '@office-arcade/shared';
import { createGameRegistry } from './registry';

const manifest = (id: string, extra: Partial<GameManifest> = {}): GameManifest => ({
  ...GAME_MANIFESTS[0],
  id,
  ...extra,
});

// Tiny fake plugins of different state/intent/view types, erased into one registry type.
const fake = (m: GameManifest): AnyGamePlugin =>
  eraseGamePlugin(
    defineGamePlugin<{ n: number }, string, number>({
      manifest: m,
      intentSchema: z.string(),
      init: () => ({ state: { n: 0 }, effects: [] }),
      onIntent: (state) => ({ state, effects: [] }),
      onTimer: (state) => ({ state, effects: [] }),
      viewFor: (state) => state.n,
    }),
  );

const fakeOther = (m: GameManifest): AnyGamePlugin =>
  eraseGamePlugin(
    defineGamePlugin<string[], { pick: number }, { items: string[] }>({
      manifest: m,
      intentSchema: z.object({ pick: z.number() }),
      init: () => ({ state: [], effects: [] }),
      onIntent: (state) => ({ state, effects: [] }),
      onTimer: (state) => ({ state, effects: [] }),
      viewFor: (state) => ({ items: [...state] }),
    }),
  );

const placeholder = GAME_MANIFESTS[0];

describe('game registry', () => {
  it('finds registered plugins and returns undefined for unknown ids', () => {
    const plugin = fake(placeholder);
    const registry = createGameRegistry([plugin]);
    expect(registry.get('placeholder')).toBe(plugin);
    expect(registry.get('missing')).toBeUndefined();
    expect(registry.get('__proto__')).toBeUndefined();
    expect(registry.get('')).toBeUndefined();
  });

  it('throws on duplicate ids', () => {
    expect(() => createGameRegistry([fake(placeholder), fake(placeholder)])).toThrow(
      /duplicate game id "placeholder"/,
    );
  });

  it('throws when a plugin has no manifest entry', () => {
    expect(() => createGameRegistry([fake(manifest('ghost'))])).toThrow(
      /"ghost" has no entry in GAME_MANIFESTS/,
    );
  });

  it('throws when the manifest does not match the shared one', () => {
    expect(() =>
      createGameRegistry([fake(manifest('placeholder', { title: 'Other title' }))]),
    ).toThrow(/manifest of plugin "placeholder" differs/);
    expect(() =>
      createGameRegistry([fake(manifest('placeholder', { players: { min: 1, max: 99 } }))]),
    ).toThrow(/differs/);
  });

  it('accepts plugins of different state, intent and view types', () => {
    const second = manifest('second');
    const registry = createGameRegistry(
      [fake(placeholder), fakeOther(second)],
      [placeholder, second],
    );
    expect(registry.get('second')?.manifest.id).toBe('second');
    expect(registry.get('second')?.intentSchema.safeParse({ pick: 1 }).success).toBe(true);
    expect(registry.get('placeholder')?.intentSchema.safeParse({ pick: 1 }).success).toBe(false);
  });

  it('list order', () => {
    const a = manifest('a');
    const b = manifest('b');
    const c = manifest('c');
    const registry = createGameRegistry([fake(c), fake(a)], [a, b, c]);
    expect(registry.list().map((m) => m.id)).toEqual(['a', 'c']);
    expect(createGameRegistry([]).list()).toEqual([]);
  });

  it('registries are independent', () => {
    const one = createGameRegistry([fake(placeholder)]);
    const two = createGameRegistry([]);
    expect(one.get('placeholder')).toBeDefined();
    expect(two.get('placeholder')).toBeUndefined();
  });
});
