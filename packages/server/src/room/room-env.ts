import type { ClientMessage, GameManifest, Rng } from '@office-arcade/shared';
import type { GameRegistry } from '../games/registry';
import type { Clock } from '../lib/clock';
import type { TextFilter } from '../lib/text-filter';
import type { Conn, RoomResult, RoomState } from './room-state';

export interface LogEntry {
  readonly level: 'info' | 'warn' | 'error';
  readonly event: string;
  readonly roomCode?: string;
  readonly gameId?: string;
  readonly code?: string;
  readonly count?: number;
}

export interface RoomConfig {
  readonly maxPlayers: number;
  /** How long a disconnected player's seat is held (used by 0011). */
  readonly seatHoldMs: number;
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = { maxPlayers: 12, seatHoldMs: 60_000 };

/** Messages the lobby does not own go to the game runner; this hook overrides it (tests). */
export type GameMessageHandler = (
  state: RoomState,
  conn: Conn,
  msg: Extract<ClientMessage, { t: 'start_game' | 'end_game' | 'back_to_lobby' | 'game' }>,
  env: RoomEnv,
) => RoomResult;

/** A `game:*` timer came due; this hook overrides the game runner (tests). */
export type GameTimerHandler = (state: RoomState, timerId: string, env: RoomEnv) => RoomResult;

/** Everything the room needs from outside. Adapters and tests supply it. */
export interface RoomEnv {
  readonly clock: Clock;
  readonly rng: Rng;
  newId(): string;
  /** Crypto-strength; supplied by adapters. Never derived from `rng`. */
  newToken(): string;
  readonly filter: TextFilter;
  readonly config: RoomConfig;
  readonly manifests: readonly GameManifest[];
  /** Which plugin runs each game id. */
  readonly registry: GameRegistry;
  /** Structured log sink. Entries never contain user text or tokens. */
  readonly log?: (entry: LogEntry) => void;
  /** Checks game state round-trips through JSON after every step. */
  readonly debug?: boolean;
  readonly onGameMessage?: GameMessageHandler;
  /** Receives the part after `game:` of a due timer id. */
  readonly onGameTimer?: GameTimerHandler;
}
