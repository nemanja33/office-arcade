import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '@office-arcade/shared';
import type { RoomEnv } from './room-env';
import { cancelTimer, scheduleTimer, seatTimerId } from './schedule';
import {
  buildRoomView,
  errorMessage,
  makeResult,
  type BoundConnection,
  type Close,
  type Conn,
  type Identity,
  type PlayerRecord,
  type RoomResult,
  type RoomState,
  type Send,
} from './room-state';

type Msg<T extends ClientMessage['t']> = Extract<ClientMessage, { t: T }>;

/** Compares without stopping at the first difference. Tokens are random, so this is belt and braces. */
export function tokensEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Looks through every player so the time taken does not reveal which token matched. */
function findPlayerByToken(state: RoomState, token: string): PlayerRecord | undefined {
  let found: PlayerRecord | undefined;
  // Bots have no token (it is empty), so they and empty tokens can never be claimed.
  if (token.length === 0) return undefined;
  for (const p of state.players) if (!p.isBot && tokensEqual(p.token, token)) found = p;
  return found;
}

export const reject = (
  state: RoomState,
  conn: Conn,
  code: Parameters<typeof errorMessage>[0],
  inType: string,
): RoomResult => makeResult(state, [{ to: conn.id, msg: errorMessage(code, inType) }]);

/** One `state` message per bound connection, with the next seq. Returns the bumped state too. */
export function commit(
  state: RoomState,
  env: RoomEnv,
  extraSends: readonly Send[] = [],
): RoomResult {
  const next: RoomState = { ...state, seq: state.seq + 1 };
  const room = buildRoomView(next, env.config.maxPlayers);
  const sends: Send[] = [...extraSends];
  for (const c of next.connections) {
    sends.push({
      to: c.id,
      msg: { v: PROTOCOL_VERSION, t: 'state', seq: next.seq, room, game: null },
    });
  }
  return makeResult(next, sends);
}

const connectionsOf = (state: RoomState, identity: Identity): BoundConnection[] =>
  state.connections.filter(
    (c) =>
      c.identity.kind === identity.kind &&
      (identity.kind === 'host' || (c.identity.kind === 'player' && c.identity.id === identity.id)),
  );

function welcome(
  state: RoomState,
  env: RoomEnv,
  identity: Identity,
  token?: string,
): ServerMessage {
  return {
    v: PROTOCOL_VERSION,
    t: 'welcome',
    code: state.code,
    playerId: identity.kind === 'host' ? null : identity.id,
    role: identity.kind,
    ...(token === undefined ? {} : { token }),
    serverNow: env.clock.now(),
  };
}

/** Binds `conn` as `identity`, replacing any older connection for the same identity. */
function bindConnection(
  state: RoomState,
  conn: Conn,
  identity: Identity,
  env: RoomEnv,
  patch: Partial<RoomState>,
  token?: string,
): RoomResult {
  const replaced = connectionsOf(state, identity);
  const kept = state.connections.filter((c) => !replaced.some((r) => r.id === c.id));
  // A returning player keeps their seat: cancel any pending expiry.
  const timers =
    identity.kind === 'player' ? cancelTimer(state.timers, seatTimerId(identity.id)) : state.timers;
  const next: RoomState = {
    ...state,
    ...patch,
    timers,
    connections: [...kept, { id: conn.id, identity }],
  };
  const result = commit(next, env, [{ to: conn.id, msg: welcome(next, env, identity, token) }]);
  return {
    ...result,
    close: replaced.map((r) => ({ conn: r.id, reason: 'replaced' })),
    bind: { conn: conn.id, identity },
  };
}

export function handleJoin(
  state: RoomState,
  conn: Conn,
  msg: Msg<'join'>,
  env: RoomEnv,
): RoomResult {
  if (conn.identity !== null || state.connections.some((c) => c.id === conn.id)) {
    return reject(state, conn, 'INVALID', 'join');
  }

  if (msg.role === 'host') {
    if (msg.token === undefined || !tokensEqual(msg.token, state.hostToken))
      return reject(state, conn, 'FORBIDDEN', 'join');
    return bindConnection(state, conn, { kind: 'host' }, env, { hostConnected: true });
  }

  // Player with a token: reconnect, allowed in any phase and while locked.
  if (msg.token !== undefined) {
    const player = findPlayerByToken(state, msg.token);
    if (!player) return reject(state, conn, 'NOT_FOUND', 'join');
    const players = state.players.map((p) => (p.id === player.id ? { ...p, connected: true } : p));
    return bindConnection(
      state,
      conn,
      { kind: 'player', id: player.id },
      env,
      { players },
      player.token,
    );
  }

  // New player.
  if (state.phase !== 'lobby') return reject(state, conn, 'PHASE', 'join');
  if (state.locked) return reject(state, conn, 'FORBIDDEN', 'join');
  if (state.players.length >= env.config.maxPlayers) return reject(state, conn, 'FULL', 'join');
  if (msg.name === undefined) return reject(state, conn, 'INVALID', 'join');
  const checked = env.filter.checkName(msg.name);
  if (!checked.ok) return reject(state, conn, 'INVALID', 'join');
  const lower = checked.text.toLowerCase();
  if (state.players.some((p) => p.name.toLowerCase() === lower))
    return reject(state, conn, 'INVALID', 'join');

  const player: PlayerRecord = {
    id: env.newId(),
    name: checked.text,
    token: env.newToken(),
    connected: true,
    isBot: false,
    score: 0,
  };
  return bindConnection(
    state,
    conn,
    { kind: 'player', id: player.id },
    env,
    { players: [...state.players, player] },
    player.token,
  );
}

const isHost = (conn: Conn): boolean => conn.identity?.kind === 'host';

export function handleKick(
  state: RoomState,
  conn: Conn,
  msg: Msg<'kick'>,
  env: RoomEnv,
): RoomResult {
  if (!isHost(conn)) return reject(state, conn, 'FORBIDDEN', 'kick');
  const target = state.players.find((p) => p.id === msg.playerId);
  if (!target) return reject(state, conn, 'NOT_FOUND', 'kick');
  const targetConns = connectionsOf(state, { kind: 'player', id: target.id });
  const next: RoomState = {
    ...state,
    players: state.players.filter((p) => p.id !== target.id),
    connections: state.connections.filter((c) => !targetConns.some((t) => t.id === c.id)),
    timers: cancelTimer(state.timers, seatTimerId(target.id)),
  };
  const kickedSends: Send[] = targetConns.map((t) => ({
    to: t.id,
    msg: { v: PROTOCOL_VERSION, t: 'kicked' },
  }));
  const result = commit(next, env, kickedSends);
  const close: Close[] = targetConns.map((t) => ({ conn: t.id, reason: 'kicked' }));
  return { ...result, close };
}

export function handleLock(
  state: RoomState,
  conn: Conn,
  msg: Msg<'lock'>,
  env: RoomEnv,
): RoomResult {
  if (!isHost(conn)) return reject(state, conn, 'FORBIDDEN', 'lock');
  if (state.locked === msg.locked) return makeResult(state);
  return commit({ ...state, locked: msg.locked }, env);
}

export function handleSelectGame(
  state: RoomState,
  conn: Conn,
  msg: Msg<'select_game'>,
  env: RoomEnv,
): RoomResult {
  if (!isHost(conn)) return reject(state, conn, 'FORBIDDEN', 'select_game');
  if (state.phase !== 'lobby') return reject(state, conn, 'PHASE', 'select_game');
  if (!env.manifests.some((m) => m.id === msg.gameId))
    return reject(state, conn, 'INVALID', 'select_game');
  if (state.selectedGameId === msg.gameId) return makeResult(state);
  return commit({ ...state, selectedGameId: msg.gameId }, env);
}

/** Marks the connection gone. A stale connection (already replaced or kicked) changes nothing. */
export function handleLobbyDisconnect(state: RoomState, conn: Conn, env: RoomEnv): RoomResult {
  const bound = state.connections.find((c) => c.id === conn.id);
  if (!bound) return makeResult(state);
  const connections = state.connections.filter((c) => c.id !== conn.id);
  const identity = bound.identity;
  const stillConnected = connections.some(
    (c) =>
      c.identity.kind === identity.kind &&
      (identity.kind === 'host' || (c.identity.kind === 'player' && c.identity.id === identity.id)),
  );
  if (stillConnected) return makeResult({ ...state, connections });
  if (identity.kind === 'host') return commit({ ...state, connections, hostConnected: false }, env);
  const players = state.players.map((p) => (p.id === identity.id ? { ...p, connected: false } : p));
  // Hold the seat for a while; `handleAlarm` removes the player if they never come back.
  const timers = scheduleTimer(
    state.timers,
    seatTimerId(identity.id),
    env.clock.now() + env.config.seatHoldMs,
  );
  return commit({ ...state, connections, players, timers }, env);
}
