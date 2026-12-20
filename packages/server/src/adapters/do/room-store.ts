import type { RoomState } from '../../room';

/** What is persisted for a room: its state plus the two times the cost guard needs. */
export interface StoredRoom {
  readonly state: RoomState;
  readonly createdAt: number;
  /** Time of the last persisted state change (not of every message). */
  readonly lastActiveAt: number;
}

/** Where a room lives between invocations. */
export interface RoomStore {
  load(): Promise<StoredRoom | null>;
  /** One write. */
  save(room: StoredRoom): Promise<void>;
  /** Removes everything, so the object ceases to exist. */
  destroy(): Promise<void>;
}

const ROOM_KEY = 'room';

/**
 * Durable Object storage. The whole room is one JSON-compatible value under one key: a room is
 * far below the 8 MB key+value limit, one `put` is atomic, and it costs one row write per change.
 * Docs: https://developers.cloudflare.com/durable-objects/api/storage-api/ (checked 2026-12-20).
 */
export function createStorageStore(storage: DurableObjectStorageLike): RoomStore {
  return {
    async load() {
      const value = await storage.get(ROOM_KEY);
      return value === undefined ? null : (value as StoredRoom);
    },
    async save(room) {
      // Awaited for back-pressure; the default output gate holds outgoing messages until flushed.
      await storage.put(ROOM_KEY, room);
    },
    async destroy() {
      await storage.deleteAlarm();
      await storage.deleteAll();
    },
  };
}

/** In-memory store for tests: values pass through JSON, so nothing unserialisable sneaks in. */
export function createMemoryStore(initial: StoredRoom | null = null): RoomStore & {
  readonly writes: number;
  readonly destroyed: number;
} {
  let saved: string | null = initial === null ? null : JSON.stringify(initial);
  let writes = 0;
  let destroyed = 0;
  return {
    load: () => Promise.resolve(saved === null ? null : (JSON.parse(saved) as StoredRoom)),
    save: (room) => {
      saved = JSON.stringify(room);
      writes++;
      return Promise.resolve();
    },
    destroy: () => {
      saved = null;
      destroyed++;
      return Promise.resolve();
    },
    get writes() {
      return writes;
    },
    get destroyed() {
      return destroyed;
    },
  };
}
