import { GAME_MANIFESTS } from '@office-arcade/shared';
import { createDefaultRegistry } from '../../games/default-registry';
import { systemClock } from '../../lib/clock';
import { createSystemRng } from '../../lib/system-rng';
import { createTextFilter } from '../../lib/text-filter';
import type { CostGuardVars } from './cost-guard';
import { DEFAULT_ROOM_CONFIG, type LogEntry, type RoomEnv } from '../../room';

/** Bindings declared in wrangler.jsonc. */
export interface WorkerEnv extends CostGuardVars {
  readonly ROOMS: { getByName(name: string): RoomStub };
  /** Optional: absent in plain `wrangler dev`, where limiting is simply off. */
  readonly IP_LIMITER?: RateLimit;
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

const log = (entry: LogEntry): void => {
  // Structured, no user text.
  console.log(JSON.stringify(entry));
};

export function createRoomEnv(overrides: Partial<RoomEnv> = {}): RoomEnv {
  return {
    clock: systemClock,
    rng: createSystemRng(),
    newId: () => randomHex(6),
    newToken: () => randomHex(24),
    filter: createTextFilter(),
    config: DEFAULT_ROOM_CONFIG,
    manifests: GAME_MANIFESTS,
    registry: createDefaultRegistry(),
    log,
    ...overrides,
  };
}
