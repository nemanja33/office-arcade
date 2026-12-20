import {
  PROTOCOL_VERSION,
  createSeededRng,
  parseServerFrame,
  type ClientMessage,
  type ServerMessage,
} from '@office-arcade/shared';
import type { CostGuardConfig } from './cost-guard';
import { createRoomEnv } from './env';
import { RoomHost } from './room-host';
import { createMemoryStore, type RoomStore } from './room-store';

const v = PROTOCOL_VERSION;

export class FakeSocket implements HibernatableWebSocket {
  readonly sent: string[] = [];
  closed: { code?: number; reason?: string } | null = null;
  readyState = 1;
  private attachment: unknown = null;
  send(message: string): void {
    this.sent.push(message);
  }
  close(code?: number, reason?: string): void {
    this.closed = {
      ...(code === undefined ? {} : { code }),
      ...(reason === undefined ? {} : { reason }),
    };
    this.readyState = 3;
  }
  serializeAttachment(value: unknown): void {
    const text = JSON.stringify(value);
    // The real limit is 16,384 bytes serialized.
    if (text.length > 16_384) throw new Error('attachment too large');
    this.attachment = structuredClone(value);
  }
  deserializeAttachment(): unknown {
    return this.attachment === null ? null : structuredClone(this.attachment);
  }
  get messages(): ServerMessage[] {
    return this.sent.flatMap((f) => {
      const p = parseServerFrame(f);
      return p.ok ? [p.message] : [];
    });
  }
  get lastState(): Extract<ServerMessage, { t: 'state' }> | undefined {
    return [...this.messages]
      .reverse()
      .find((m): m is Extract<ServerMessage, { t: 'state' }> => m.t === 'state');
  }
}

export class FakeCtx {
  readonly sockets: FakeSocket[] = [];
  alarm: number | null = null;
  alarmWrites = 0;
  autoResponse: unknown = null;
  acceptedViaHibernation = 0;
  readonly kv = new Map<string, unknown>();
  puts = 0;
  deleteAlls = 0;
  readonly storage = {
    get: (key: string) =>
      Promise.resolve(this.kv.has(key) ? structuredClone(this.kv.get(key)) : undefined),
    put: (key: string, value: unknown) => {
      this.puts++;
      this.kv.set(key, structuredClone(value));
      return Promise.resolve();
    },
    deleteAll: () => {
      this.deleteAlls++;
      this.kv.clear();
      this.alarm = null;
      return Promise.resolve();
    },
    setAlarm: (t: number) => {
      this.alarm = t;
      this.alarmWrites++;
      return Promise.resolve();
    },
    getAlarm: () => Promise.resolve(this.alarm),
    deleteAlarm: () => {
      this.alarm = null;
      return Promise.resolve();
    },
  };
  acceptWebSocket(ws: HibernatableWebSocket): void {
    this.acceptedViaHibernation++;
    this.sockets.push(ws as FakeSocket);
  }
  getWebSockets(): HibernatableWebSocket[] {
    return this.sockets.filter((s) => s.readyState === 1);
  }
  setWebSocketAutoResponse(pair?: unknown): void {
    this.autoResponse = pair;
  }
  blockConcurrencyWhile<T>(cb: () => Promise<T>): Promise<T> {
    return cb();
  }
}

export class Harness {
  now = 1_000_000;
  readonly ctx = new FakeCtx();
  readonly logs: unknown[] = [];
  host: RoomHost;
  private n = 0;
  constructor(
    readonly store: RoomStore = createMemoryStore(),
    readonly guard?: CostGuardConfig,
  ) {
    this.host = this.makeHost();
  }
  private makeHost(): RoomHost {
    let ids = 0;
    return new RoomHost({
      ctx: this.ctx as unknown as DurableObjectState,
      store: this.store,
      ...(this.guard ? { guard: this.guard } : {}),
      env: createRoomEnv({
        clock: { now: () => this.now },
        rng: createSeededRng(7),
        newId: () => `id${++ids}`,
        newToken: () => `tok-${'x'.repeat(10)}-${++this.n}`,
        log: (e) => this.logs.push(e),
      }),
      clock: { now: () => this.now },
      makeAutoResponse: (request, response) => ({ request, response }),
      newConnId: () => `conn${++this.n}`,
    });
  }
  createdAt(): number {
    return this.created;
  }
  private created = 1_000_000;
  /** What happens when the runtime evicts the object and builds a new one over the same sockets. */
  async rebuild(): Promise<void> {
    this.host = this.makeHost();
    await this.host.init();
  }
  async start(code = 'ABCD'): Promise<string> {
    await this.host.init();
    const created = await this.host.create(code);
    if (!created) throw new Error('not created');
    return created.hostToken;
  }
  connect(): FakeSocket {
    const ws = new FakeSocket();
    this.host.accept(ws);
    return ws;
  }
  async send(ws: FakeSocket, msg: ClientMessage | string): Promise<void> {
    await this.host.message(ws, typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  async joinHost(token: string): Promise<FakeSocket> {
    const ws = this.connect();
    await this.send(ws, { v, t: 'join', role: 'host', token });
    return ws;
  }
  async joinPlayer(name: string): Promise<{ ws: FakeSocket; token: string; id: string }> {
    const ws = this.connect();
    await this.send(ws, { v, t: 'join', role: 'player', name });
    const welcome = ws.messages.find(
      (m): m is Extract<ServerMessage, { t: 'welcome' }> => m.t === 'welcome',
    );
    if (welcome?.token === undefined || welcome.playerId === null) throw new Error('join failed');
    return { ws, token: welcome.token, id: welcome.playerId };
  }
}
