import { DurableObject } from 'cloudflare:workers';
import { resolveCostGuard } from './cost-guard';
import { DEFAULT_ROOM_CONFIG } from '../../room';
import { createRoomEnv, type WorkerEnv } from './env';
import { RoomHost } from './room-host';
import { createStorageStore } from './room-store';

/**
 * The Room Durable Object (SQLite-backed, hibernating). It only forwards to `RoomHost`.
 * State lives in Durable Object storage, so the object survives hibernation and eviction.
 */
export class Room extends DurableObject<WorkerEnv> {
  private readonly host: RoomHost;
  private readonly ready: Promise<void>;

  constructor(ctx: DurableObjectState, env: WorkerEnv) {
    super(ctx, env);
    const guard = resolveCostGuard(env);
    this.host = new RoomHost({
      ctx,
      store: createStorageStore(ctx.storage),
      guard,
      env: createRoomEnv({ config: { ...DEFAULT_ROOM_CONFIG, maxPlayers: guard.maxPlayers } }),
      clock: { now: () => Date.now() },
      makeAutoResponse: (request, response) => new WebSocketRequestResponsePair(request, response),
      newConnId: () => crypto.randomUUID(),
    });
    this.ready = this.host.init();
  }

  async create(code: string): Promise<{ hostToken: string } | null> {
    await this.ready;
    return this.host.create(code);
  }

  override async fetch(request: Request): Promise<Response> {
    await this.ready;
    if (request.headers.get('Upgrade') !== 'websocket')
      return new Response('Expected a WebSocket', { status: 426 });
    if (!this.host.created) return new Response(null, { status: 404 });
    const pair = new WebSocketPair();
    this.host.accept(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
  }

  async webSocketMessage(ws: HibernatableWebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.ready;
    await this.host.message(ws, message);
  }

  async webSocketClose(ws: HibernatableWebSocket): Promise<void> {
    await this.ready;
    await this.host.close(ws);
  }

  async webSocketError(ws: HibernatableWebSocket): Promise<void> {
    // The runtime follows an error with a close event, which does the disconnect work.
    ws.close(1011, 'error');
    await Promise.resolve();
  }

  async alarm(): Promise<void> {
    await this.ready;
    await this.host.alarm();
  }
}
