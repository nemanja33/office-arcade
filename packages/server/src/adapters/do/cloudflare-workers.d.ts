// Minimal hand-written types for the parts of the Workers runtime this adapter uses, checked
// against https://developers.cloudflare.com/durable-objects/ (api/base, api/state, api/alarms,
// best-practices/websockets) and the rate limiting binding page, read 2026-12-20.
//
// Why not `wrangler types`: its runtime section declares globals (WebSocket, Response, ...) that
// clash with the Node typings the Node adapter and Vitest need, and `@cloudflare/workers-types`
// is not an approved dependency. Keep this file small; real behaviour is proven by `wrangler dev`.

/** A hibernatable server-side WebSocket (the `server` half of a WebSocketPair). */
interface HibernatableWebSocket {
  send(message: string): void;
  close(code?: number, reason?: string): void;
  /** Structured-clone value, at most 16,384 bytes serialized; survives hibernation. */
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
  readonly readyState: number;
}

declare class WebSocketRequestResponsePair {
  constructor(request: string, response: string);
}

declare class WebSocketPair {
  0: unknown;
  1: HibernatableWebSocket;
}

/** What the Worker needs from a Room stub (RPC methods plus `fetch`). */
interface RoomStub {
  create(code: string): Promise<{ readonly hostToken: string } | null>;
  fetch(request: Request): Promise<Response>;
}

interface DurableObjectStorageLike {
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(scheduledTimeMs: number): Promise<void>;
  getAlarm(): Promise<number | null>;
  deleteAlarm(): Promise<void>;
}

interface DurableObjectState {
  acceptWebSocket(ws: HibernatableWebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): HibernatableWebSocket[];
  setWebSocketAutoResponse(pair?: unknown): void;
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
  readonly storage: DurableObjectStorageLike;
}

/** The Workers Rate Limiting binding. */
interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

declare module 'cloudflare:workers' {
  export class DurableObject<Env = unknown> {
    constructor(ctx: DurableObjectState, env: Env);
    protected ctx: DurableObjectState;
    protected env: Env;
    fetch?(request: Request): Promise<Response>;
  }
}
