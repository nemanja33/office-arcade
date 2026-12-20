import { PROTOCOL_VERSION as v } from './constants';
import type { RoomView } from './views';

/** One valid sample per message type; tests assert these cover every type in the unions. */
export const CLIENT_SAMPLES = {
  join: { v, t: 'join', role: 'player', name: 'Ana', token: 'tok' },
  kick: { v, t: 'kick', playerId: 'p1' },
  lock: { v, t: 'lock', locked: true },
  select_game: { v, t: 'select_game', gameId: 'placeholder' },
  start_game: { v, t: 'start_game' },
  end_game: { v, t: 'end_game' },
  back_to_lobby: { v, t: 'back_to_lobby' },
  game: { v, t: 'game', intent: { choice: 1 } },
} as const;

const room = {
  code: 'ABCD',
  phase: 'lobby',
  locked: false,
  hostConnected: true,
  selectedGameId: null,
  maxPlayers: 12,
  players: [{ id: 'p1', name: 'Ana', connected: true, isBot: false, score: 0 }],
} satisfies RoomView;

export const SERVER_SAMPLES = {
  welcome: {
    v,
    t: 'welcome',
    code: 'ABCD',
    playerId: 'p1',
    role: 'player',
    token: 'tok',
    serverNow: 1,
  },
  state: { v, t: 'state', seq: 0, room, game: null },
  error: { v, t: 'error', code: 'PHASE', in: 'start_game' },
  kicked: { v, t: 'kicked' },
} as const;
