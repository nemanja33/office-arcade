import type { Type } from '@angular/core';

/** The lazy loaders for one game's two views. Games register here; this stub starts empty. */
export interface GameViews {
  readonly host: () => Promise<Type<unknown>>;
  readonly phone: () => Promise<Type<unknown>>;
}

/** gameId -> lazy views. Filled by 0025 and each game's own ticket. */
export const gameRegistry: Readonly<Record<string, GameViews>> = {};
