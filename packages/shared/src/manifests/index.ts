import type { GameManifest } from '../plugin/types';
import { placeholderManifest } from './placeholder';

/** Add a game with one line here (its own ticket). */
export const GAME_MANIFESTS = [placeholderManifest] as const satisfies readonly GameManifest[];

export type GameId = (typeof GAME_MANIFESTS)[number]['id'];

export function getManifest(id: string): GameManifest | undefined {
  return GAME_MANIFESTS.find((m) => m.id === id);
}
