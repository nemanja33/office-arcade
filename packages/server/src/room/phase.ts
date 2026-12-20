import type { RoomPhase } from '@office-arcade/shared';
import type { RoomState } from './room-state';

/** Thrown for an illegal phase change. Callers turn it into a `PHASE` error for the sender. */
export class InvalidTransitionError extends Error {
  constructor(
    readonly from: RoomPhase,
    readonly to: RoomPhase,
  ) {
    super(`Illegal room phase change ${from} -> ${to}`);
    this.name = 'InvalidTransitionError';
  }
}

const ALLOWED: Readonly<Record<RoomPhase, readonly RoomPhase[]>> = {
  lobby: ['playing'],
  playing: ['results'],
  results: ['lobby'],
};

export const canTransition = (from: RoomPhase, to: RoomPhase): boolean =>
  ALLOWED[from].includes(to);

/** Returns a new state in phase `to` with `seq` bumped; never mutates the input. */
export function transition(state: RoomState, to: RoomPhase): RoomState {
  if (!canTransition(state.phase, to)) throw new InvalidTransitionError(state.phase, to);
  return { ...state, phase: to, seq: state.seq + 1 };
}
