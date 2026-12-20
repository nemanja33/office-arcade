// Timers are plain JSON in room state: { timerId: dueAtMs }. The room never owns a clock or a JS
// timer; adapters set their single alarm from `alarmAt` and call `handleAlarm` when it fires.

export type Timers = Readonly<Record<string, number>>;

export const SEAT_TIMER_PREFIX = 'room:seat:';
export const GAME_TIMER_PREFIX = 'game:';

export const seatTimerId = (playerId: string): string => `${SEAT_TIMER_PREFIX}${playerId}`;
export const gameTimerId = (timerId: string): string => `${GAME_TIMER_PREFIX}${timerId}`;

/** Adds or moves a timer. Returns a new object. */
export function scheduleTimer(timers: Timers, timerId: string, dueAtMs: number): Timers {
  return { ...timers, [timerId]: dueAtMs };
}

/** Removes a timer if present. Returns the same object when there is nothing to remove. */
export function cancelTimer(timers: Timers, timerId: string): Timers {
  if (!Object.hasOwn(timers, timerId)) return timers;
  return Object.fromEntries(Object.entries(timers).filter(([id]) => id !== timerId));
}

/** The earliest due time, or null with no timers. */
export function nextDueAt(timers: Timers): number | null {
  let earliest: number | null = null;
  for (const due of Object.values(timers)) if (earliest === null || due < earliest) earliest = due;
  return earliest;
}

/** Ids of timers due at or before `now`, earliest first (ties broken by id so order is stable). */
export function dueTimerIds(timers: Timers, now: number): string[] {
  return Object.entries(timers)
    .filter(([, due]) => due <= now)
    .sort(([idA, a], [idB, b]) => a - b || (idA < idB ? -1 : idA > idB ? 1 : 0))
    .map(([id]) => id);
}
