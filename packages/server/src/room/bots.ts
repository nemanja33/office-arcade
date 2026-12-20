import type { RoomEnv } from './room-env';
import type { PlayerRecord, RoomState } from './room-state';

/** Fixed names for bot seats. They pass the normal name filter like any player name. */
export const BOT_NAMES: readonly string[] = [
  'Bot Barry',
  'Bot Bella',
  'Bot Benny',
  'Bot Bonnie',
  'Bot Bruno',
  'Bot Betty',
  'Bot Buddy',
  'Bot Bianca',
  'Bot Boris',
  'Bot Bridget',
  'Bot Basil',
  'Bot Blair',
];

export const humanCount = (state: RoomState): number =>
  state.players.filter((p) => !p.isBot).length;

/** How many bots a game with this player range needs: fill to the minimum, never past the maximum. */
export function botsNeeded(humans: number, min: number, max: number): number {
  return Math.max(0, Math.min(min, max) - humans);
}

/**
 * Adds `count` bot players. Bots have no connection and no token (the empty token can never match:
 * clients cannot send an empty one), are always `connected`, and are disclosed in the player list.
 */
export function addBots(state: RoomState, env: RoomEnv, count: number): RoomState {
  const taken = new Set(state.players.map((p) => p.name.toLowerCase()));
  const added: PlayerRecord[] = [];
  for (const name of BOT_NAMES) {
    if (added.length >= count) break;
    if (taken.has(name.toLowerCase())) continue;
    const checked = env.filter.checkName(name);
    if (!checked.ok) continue;
    added.push({
      id: env.newId(),
      name: checked.text,
      token: '',
      connected: true,
      isBot: true,
      score: 0,
    });
  }
  return added.length === 0 ? state : { ...state, players: [...state.players, ...added] };
}

export function removeBots(state: RoomState): RoomState {
  return state.players.some((p) => p.isBot)
    ? { ...state, players: state.players.filter((p) => !p.isBot) }
    : state;
}
