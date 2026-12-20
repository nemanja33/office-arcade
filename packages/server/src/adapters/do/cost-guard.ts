/**
 * Per-room cost limits. These are product limits chosen to cap what one public room can cost,
 * not Cloudflare numbers. Every value can be overridden by a non-secret `vars` entry in
 * wrangler.jsonc (see `resolveCostGuard`).
 */
export interface CostGuardConfig {
  /** After this long since creation the room ends and its sockets are closed. */
  readonly maxRoomLifetimeMs: number;
  /** A room with no connected sockets is deleted after this long without a state change. */
  readonly idleTtlMs: number;
  /** Players per room (feeds `RoomEnv.config.maxPlayers`). */
  readonly maxPlayers: number;
  /** Per-connection message rate (messages per second; the burst is twice this). */
  readonly maxMessagesPerSecond: number;
}

export const DEFAULT_COST_GUARD: CostGuardConfig = {
  maxRoomLifetimeMs: 2 * 60 * 60 * 1000,
  idleTtlMs: 15 * 60 * 1000,
  maxPlayers: 12,
  maxMessagesPerSecond: 20,
};

export interface CostGuardVars {
  readonly MAX_ROOM_LIFETIME_MS?: string;
  readonly IDLE_TTL_MS?: string;
  readonly MAX_PLAYERS?: string;
  readonly MAX_MESSAGES_PER_SECOND?: string;
}

function positiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/** Reads overrides from `vars`; anything missing or not a positive integer keeps its default. */
export function resolveCostGuard(
  vars: CostGuardVars = {},
  base: CostGuardConfig = DEFAULT_COST_GUARD,
): CostGuardConfig {
  return {
    maxRoomLifetimeMs: positiveInt(vars.MAX_ROOM_LIFETIME_MS, base.maxRoomLifetimeMs),
    idleTtlMs: positiveInt(vars.IDLE_TTL_MS, base.idleTtlMs),
    maxPlayers: positiveInt(vars.MAX_PLAYERS, base.maxPlayers),
    maxMessagesPerSecond: positiveInt(vars.MAX_MESSAGES_PER_SECOND, base.maxMessagesPerSecond),
  };
}

export type AlarmReason = 'room' | 'idle' | 'lifetime';

export interface AlarmInputs {
  /** Next room or game timer (`RoomResult.alarmAt`), or null. */
  readonly roomAlarmAt: number | null;
  readonly createdAt: number;
  /** Time of the last persisted state change. */
  readonly lastActiveAt: number;
  readonly connectedSockets: number;
  readonly config: CostGuardConfig;
}

/** The single alarm is the earliest of the room's timers, the idle deadline and the lifetime cap. */
export function planAlarm(input: AlarmInputs): { at: number; reason: AlarmReason } {
  let best = {
    at: input.createdAt + input.config.maxRoomLifetimeMs,
    reason: 'lifetime' as AlarmReason,
  };
  if (input.connectedSockets === 0) {
    const idleAt = input.lastActiveAt + input.config.idleTtlMs;
    if (idleAt < best.at) best = { at: idleAt, reason: 'idle' };
  }
  if (input.roomAlarmAt !== null && input.roomAlarmAt < best.at)
    best = { at: input.roomAlarmAt, reason: 'room' };
  return best;
}

/** What a fired alarm must do, given the current time. Pure so it can be unit tested. */
export function dueAction(
  input: AlarmInputs,
  now: number,
): 'expire' | 'idle-delete' | 'room-timers' {
  if (now >= input.createdAt + input.config.maxRoomLifetimeMs) return 'expire';
  if (input.connectedSockets === 0 && now >= input.lastActiveAt + input.config.idleTtlMs)
    return 'idle-delete';
  return 'room-timers';
}
