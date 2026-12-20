import { GAME_MANIFESTS, type AnyGamePlugin, type GameManifest } from '@office-arcade/shared';

export interface GameRegistry {
  /** The plugin for a game id, or `undefined` for an unknown id. */
  get(id: string): AnyGamePlugin | undefined;
  /** Manifests of the registered games, in `GAME_MANIFESTS` order. */
  list(): readonly GameManifest[];
}

const sameManifest = (a: GameManifest, b: GameManifest): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Validates and indexes plugins. Throws at creation (server start), never at play time, when ids
 * repeat, a plugin has no manifest in `GAME_MANIFESTS`, or its manifest differs from the shared one.
 * The `Map` lives inside the registry object only; it is rebuilt at start and never persisted.
 */
export function createGameRegistry(
  plugins: readonly AnyGamePlugin[],
  manifests: readonly GameManifest[] = GAME_MANIFESTS,
): GameRegistry {
  const byId = new Map<string, AnyGamePlugin>();
  for (const plugin of plugins) {
    const id = plugin.manifest.id;
    if (byId.has(id)) throw new Error(`Game registry: duplicate game id "${id}"`);
    const shared = manifests.find((m) => m.id === id);
    if (!shared) throw new Error(`Game registry: plugin "${id}" has no entry in GAME_MANIFESTS`);
    if (!sameManifest(plugin.manifest, shared)) {
      throw new Error(
        `Game registry: manifest of plugin "${id}" differs from its entry in GAME_MANIFESTS`,
      );
    }
    byId.set(id, plugin);
  }
  const registered = manifests.filter((m) => byId.has(m.id));
  return {
    get: (id) => byId.get(id),
    list: () => registered,
  };
}
