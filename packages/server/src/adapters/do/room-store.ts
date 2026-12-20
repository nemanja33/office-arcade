import type { RoomState } from '../../room';

/**
 * Where a room's state lives between invocations. 0017 ships only the in-memory store; 0018 adds
 * the storage-backed one. Never deploy a Durable Object that uses the in-memory store.
 */
export interface RoomStore {
  load(): Promise<RoomState | null>;
  save(state: RoomState): Promise<void>;
}

/** State is stored as a JSON round trip, so tests catch anything that would not survive storage. */
export function createMemoryStore(
  initial: RoomState | null = null,
): RoomStore & { readonly writes: number } {
  let saved: string | null = initial === null ? null : JSON.stringify(initial);
  let writes = 0;
  return {
    load: () => Promise.resolve(saved === null ? null : (JSON.parse(saved) as RoomState)),
    save: (state) => {
      saved = JSON.stringify(state);
      writes++;
      return Promise.resolve();
    },
    get writes() {
      return writes;
    },
  };
}
