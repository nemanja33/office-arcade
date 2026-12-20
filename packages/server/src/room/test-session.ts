import {
  GAME_MANIFESTS,
  PROTOCOL_VERSION,
  createSeededRng,
  type ClientMessage,
  type ServerMessage,
} from '@office-arcade/shared';
import { createDefaultRegistry } from '../games/default-registry';
import { createManualClock, type ManualClock } from '../lib/clock';
import { createTextFilter } from '../lib/text-filter';
import { DEFAULT_ROOM_CONFIG, type RoomEnv } from './room-env';
import { createRoom, handleAlarm, handleDisconnect, handleMessage } from './room';
import type { Close, ConnectionId, Identity, RoomResult, RoomState, Send } from './room-state';

const v = PROTOCOL_VERSION;

export const join = (name: string, token?: string): ClientMessage => ({
  v,
  t: 'join',
  role: 'player',
  name,
  ...(token === undefined ? {} : { token }),
});

/** Test helper standing in for an adapter: tracks identities, delivers results, records everything sent. */
export class TestSession {
  readonly env: RoomEnv;
  readonly clock: ManualClock = createManualClock(1000);
  state: RoomState;
  readonly hostToken: string;
  readonly identities = new Map<ConnectionId, Identity | null>();
  readonly sent: Send[] = [];
  readonly closed: Close[] = [];
  readonly inbox = new Map<ConnectionId, ServerMessage[]>();
  private tokenCounter = 0;
  private idCounter = 0;

  constructor(overrides: Partial<RoomEnv> = {}) {
    this.env = {
      clock: this.clock,
      rng: createSeededRng(1),
      newId: () => `p${++this.idCounter}`,
      newToken: () => `tok-${++this.tokenCounter}-secret`,
      filter: createTextFilter(),
      config: DEFAULT_ROOM_CONFIG,
      manifests: GAME_MANIFESTS,
      registry: createDefaultRegistry(),
      ...overrides,
    };
    const created = createRoom(this.env, { code: 'ABCD' });
    this.state = created.state;
    this.hostToken = created.hostToken;
  }

  open(id: ConnectionId): ConnectionId {
    this.identities.set(id, null);
    this.inbox.set(id, []);
    return id;
  }

  apply(result: RoomResult): RoomResult {
    this.state = result.state;
    for (const s of result.sends) {
      this.sent.push(s);
      this.inbox.get(s.to)?.push(s.msg);
    }
    for (const c of result.close) {
      this.closed.push(c);
      this.identities.delete(c.conn);
    }
    if (result.bind) this.identities.set(result.bind.conn, result.bind.identity);
    return result;
  }

  send(id: ConnectionId, msg: ClientMessage): RoomResult {
    const identity = this.identities.get(id) ?? null;
    return this.apply(handleMessage(this.state, { id, identity }, msg, this.env));
  }

  disconnect(id: ConnectionId): RoomResult {
    const identity = this.identities.get(id) ?? null;
    this.identities.delete(id);
    return this.apply(handleDisconnect(this.state, { id, identity }, this.env));
  }

  joinHost(id = 'host-conn'): ConnectionId {
    this.open(id);
    this.send(id, { v, t: 'join', role: 'host', token: this.hostToken });
    return id;
  }

  joinPlayer(
    id: ConnectionId,
    name: string,
  ): { id: ConnectionId; playerId: string; token: string } {
    this.open(id);
    this.send(id, join(name));
    const welcome = this.inbox.get(id)?.find((m) => m.t === 'welcome');
    if (welcome?.t !== 'welcome' || welcome.playerId === null || welcome.token === undefined) {
      throw new Error(`join failed for ${name}: ${JSON.stringify(this.inbox.get(id))}`);
    }
    return { id, playerId: welcome.playerId, token: welcome.token };
  }

  /** Moves the manual clock to `now` and fires everything due, like an adapter's alarm would. */
  alarm(now: number): RoomResult {
    this.clock.set(now);
    return this.apply(handleAlarm(this.state, now, this.env));
  }

  last(id: ConnectionId): ServerMessage | undefined {
    return this.inbox.get(id)?.at(-1);
  }

  errorCode(id: ConnectionId): string | undefined {
    const m = this.last(id);
    return m?.t === 'error' ? m.code : undefined;
  }
}
