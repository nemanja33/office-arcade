import type { RoomPhase, RoomView, ServerMessage } from '@office-arcade/shared';
import { PROTOCOL_VERSION } from '@office-arcade/shared';
import { nextDueAt, type Timers } from './schedule';

/** Adapter-assigned id of one live socket. Never sent to any client. */
export type ConnectionId = string;

export type Identity = { readonly kind: 'host' } | { readonly kind: 'player'; readonly id: string };

/** A socket as the room sees it. The adapter keeps `identity` in the socket attachment. */
export interface Conn {
  readonly id: ConnectionId;
  readonly identity: Identity | null;
}

export interface PlayerRecord {
  readonly id: string;
  readonly name: string;
  /** Private reconnect token. Lives only in room state, never in a view, log or other client's message. */
  readonly token: string;
  readonly connected: boolean;
  readonly isBot: boolean;
  readonly score: number;
}

export interface BoundConnection {
  readonly id: ConnectionId;
  readonly identity: Identity;
}

/** The running game. `state` is the plugin's plain-JSON state; the room never looks inside it. */
export interface GameSlot {
  readonly id: string;
  readonly state: unknown;
  /** Seeded rng state, saved after every step so a hibernated room continues identically. */
  readonly rngState: number;
  /** Consecutive plugin failures; three end the game safely. */
  readonly failures: number;
}

/** Everything the room persists. Plain JSON: it must survive hibernation and storage round trips. */
export interface RoomState {
  readonly code: string;
  readonly phase: RoomPhase;
  readonly locked: boolean;
  readonly selectedGameId: string | null;
  readonly game: GameSlot | null;
  readonly hostToken: string;
  readonly hostConnected: boolean;
  readonly players: readonly PlayerRecord[];
  /** Bound live connections, so a pure reducer knows who to broadcast to. */
  readonly connections: readonly BoundConnection[];
  /** Pending timers: id -> due time in epoch ms. Survives hibernation with the rest of the state. */
  readonly timers: Timers;
  /** Incremented on every state change; sent with every `state` message. */
  readonly seq: number;
}

export interface Send {
  readonly to: ConnectionId;
  readonly msg: ServerMessage;
}

export interface Close {
  readonly conn: ConnectionId;
  readonly reason: string;
}

export interface RoomResult {
  readonly state: RoomState;
  readonly sends: readonly Send[];
  readonly close: readonly Close[];
  /** Earliest pending timer, or null. Adapters set or clear their single alarm from this. */
  readonly alarmAt: number | null;
  /** Tells the adapter to store this identity in the connection's attachment. */
  readonly bind?: { readonly conn: ConnectionId; readonly identity: Identity };
}

/** Builds a result and fills in `alarmAt` from the state's timers. */
export function makeResult(
  state: RoomState,
  sends: readonly Send[] = [],
  close: readonly Close[] = [],
  bind?: RoomResult['bind'],
): RoomResult {
  return {
    state,
    sends,
    close,
    alarmAt: nextDueAt(state.timers),
    ...(bind === undefined ? {} : { bind }),
  };
}

export function createInitialState(code: string, hostToken: string): RoomState {
  return {
    code,
    phase: 'lobby',
    locked: false,
    selectedGameId: null,
    game: null,
    hostToken,
    hostConnected: false,
    players: [],
    connections: [],
    timers: {},
    seq: 0,
  };
}

/** The public face of the room. Contains no tokens and no connection ids. */
export function buildRoomView(state: RoomState, maxPlayers: number): RoomView {
  return {
    code: state.code,
    phase: state.phase,
    locked: state.locked,
    hostConnected: state.hostConnected,
    selectedGameId: state.selectedGameId,
    maxPlayers,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      isBot: p.isBot,
      score: p.score,
    })),
  };
}

export const errorMessage = (
  code: Extract<ServerMessage, { t: 'error' }>['code'],
  inType?: string,
): ServerMessage => ({
  v: PROTOCOL_VERSION,
  t: 'error',
  code,
  ...(inType === undefined ? {} : { in: inType }),
});
