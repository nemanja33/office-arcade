import type { ClientMessage } from '@office-arcade/shared';
import {
  handleJoin,
  handleKick,
  handleLobbyDisconnect,
  handleLock,
  handleSelectGame,
  reject,
} from './lobby';
import type { RoomEnv } from './room-env';
import { createInitialState, type Conn, type RoomResult, type RoomState } from './room-state';

/** A new room in the lobby phase and the host's private token (returned to the creator only). */
export function createRoom(
  env: RoomEnv,
  options: { readonly code: string },
): { state: RoomState; hostToken: string } {
  const hostToken = env.newToken();
  return { state: createInitialState(options.code, hostToken), hostToken };
}

/**
 * Applies one validated client message. `conn.identity` is whatever the adapter stored after an
 * earlier `bind`; the reducer never trusts a player id from the message itself.
 */
export function handleMessage(
  state: RoomState,
  conn: Conn,
  msg: ClientMessage,
  env: RoomEnv,
): RoomResult {
  if (msg.t === 'join') return handleJoin(state, conn, msg, env);
  if (conn.identity === null) return reject(state, conn, 'FORBIDDEN', msg.t);
  switch (msg.t) {
    case 'kick':
      return handleKick(state, conn, msg, env);
    case 'lock':
      return handleLock(state, conn, msg, env);
    case 'select_game':
      return handleSelectGame(state, conn, msg, env);
    case 'start_game':
    case 'end_game':
    case 'back_to_lobby':
    case 'game':
      return env.onGameMessage
        ? env.onGameMessage(state, conn, msg, env)
        : reject(state, conn, 'PHASE', msg.t);
  }
}

/** The socket closed (or errored). Never throws; a stale connection id is a no-op. */
export function handleDisconnect(state: RoomState, conn: Conn, env: RoomEnv): RoomResult {
  return handleLobbyDisconnect(state, conn, env);
}
