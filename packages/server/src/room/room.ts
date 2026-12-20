import type { ClientMessage } from '@office-arcade/shared';
import {
  applyPlayerStatusHooks,
  attachGameViews,
  handleGameMessage,
  handleGameTimer,
} from './game-runner';
import {
  commit,
  handleJoin,
  handleKick,
  handleLobbyDisconnect,
  handleLock,
  handleSelectGame,
  reject,
} from './lobby';
import type { RoomEnv } from './room-env';
import { cancelTimer, dueTimerIds, GAME_TIMER_PREFIX, SEAT_TIMER_PREFIX } from './schedule';
import {
  createInitialState,
  makeResult,
  type Close,
  type Conn,
  type RoomResult,
  type RoomState,
  type Send,
} from './room-state';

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
  return finalize(state, dispatch(state, conn, msg, env), env);
}

function dispatch(state: RoomState, conn: Conn, msg: ClientMessage, env: RoomEnv): RoomResult {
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
      return (env.onGameMessage ?? handleGameMessage)(state, conn, msg, env);
  }
}

/** The socket closed (or errored). Never throws; a stale connection id is a no-op. */
export function handleDisconnect(state: RoomState, conn: Conn, env: RoomEnv): RoomResult {
  return finalize(state, handleLobbyDisconnect(state, conn, env), env);
}

/** After every operation: tell the running game about player changes, then attach game views. */
function finalize(before: RoomState, result: RoomResult, env: RoomEnv): RoomResult {
  return attachGameViews(applyPlayerStatusHooks(before, result, env), env);
}

/**
 * Fires every timer due at `now`, earliest first, then reports the next `alarmAt`. Idempotent: a
 * spurious or late call with nothing due returns the state unchanged.
 */
export function handleAlarm(state: RoomState, now: number, env: RoomEnv): RoomResult {
  return finalize(state, fireDueTimers(state, now, env), env);
}

function fireDueTimers(state: RoomState, now: number, env: RoomEnv): RoomResult {
  const due = dueTimerIds(state.timers, now);
  if (due.length === 0) return makeResult(state);

  let current = state;
  let changed = false;
  const sends: Send[] = [];
  const close: Close[] = [];
  for (const id of due) {
    // Remove first, so a timer can never fire twice even if its handler fails.
    current = { ...current, timers: cancelTimer(current.timers, id) };
    if (id.startsWith(SEAT_TIMER_PREFIX)) {
      const playerId = id.slice(SEAT_TIMER_PREFIX.length);
      const player = current.players.find((p) => p.id === playerId);
      if (player && !player.connected) {
        current = { ...current, players: current.players.filter((p) => p.id !== playerId) };
        changed = true;
      }
    } else if (id.startsWith(GAME_TIMER_PREFIX)) {
      const result = (env.onGameTimer ?? handleGameTimer)(
        current,
        id.slice(GAME_TIMER_PREFIX.length),
        env,
      );
      current = result.state;
      sends.push(...result.sends);
      close.push(...result.close);
    }
  }
  const result = changed ? commit(current, env, sends) : makeResult(current, sends);
  return { ...result, close: [...result.close, ...close] };
}
