import { eraseGamePlugin } from '@office-arcade/shared';
import { placeholderPlugin } from '../../../../games/placeholder/server/index';
import { createGameRegistry, type GameRegistry } from './registry';

/**
 * The one place game plugins are listed; a new game adds one line here (its own ticket).
 * Relative import on purpose: it also works in runtimes without tsconfig path aliases.
 */
export function createDefaultRegistry(): GameRegistry {
  return createGameRegistry([eraseGamePlugin(placeholderPlugin)]);
}
