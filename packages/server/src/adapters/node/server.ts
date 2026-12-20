import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import {
  CREATE_ROOM_PATH,
  GAME_MANIFESTS,
  MAX_FRAME_BYTES,
  PING_FRAME,
  PONG_FRAME,
  PROTOCOL_VERSION,
  RoomCodeSchema,
  encodeFrame,
  parseClientFrame,
  type CreateRoomResponse,
  type ServerMessage,
} from '@office-arcade/shared';
import { createDefaultRegistry } from '../../games/default-registry';
import { systemClock, type Clock } from '../../lib/clock';
import { generateRoomCode } from '../../lib/room-code';
import {
  DEFAULT_ABUSE_CONFIG,
  DEFAULT_BUCKET_CONFIG,
  checkFrameSize,
  consume,
  createAbuseTracker,
  createBucket,
  recordViolation,
  type AbuseTracker,
  type BucketConfig,
  type BucketState,
} from '../../lib/rate-limiter';
import { createSystemRng } from '../../lib/system-rng';
import { createTextFilter } from '../../lib/text-filter';
import {
  DEFAULT_ROOM_CONFIG,
  createRoom,
  handleAlarm,
  handleDisconnect,
  handleMessage,
  type LogEntry,
  type RoomConfig,
  type RoomEnv,
  type RoomResult,
  type RoomState,
} from '../../room';
import type { Identity } from '../../room/room-state';
import { createKeyedLimiter } from './ip-limiter';

export interface NodeServerOptions {
  readonly port?: number;
  readonly host?: string;
  readonly clock?: Clock;
  /** Structured log sink; defaults to JSON lines on stdout. Entries never contain user text. */
  readonly log?: (entry: LogEntry) => void;
  /** Believe the first `X-Forwarded-For` address. Only behind a proxy you control. */
  readonly trustProxy?: boolean;
  /** The one browser origin allowed to call the HTTP API (the dev web app). */
  readonly corsOrigin?: string;
  readonly roomConfig?: Partial<RoomConfig>;
  /** How long an empty room is kept before it is dropped. */
  readonly emptyRoomGraceMs?: number;
  /** A socket that has not joined within this time is closed. */
  readonly joinTimeoutMs?: number;
  /** Per-IP limit for creating rooms. */
  readonly createLimit?: BucketConfig;
  /** Per-IP limit for WebSocket attempts at unknown room codes (blunts scanning). */
  readonly scanLimit?: BucketConfig;
  readonly connectionLimit?: BucketConfig;
}

export interface NodeServer {
  /** Starts listening; resolves with the port actually bound. */
  listen(): Promise<number>;
  close(): Promise<void>;
  readonly roomCount: () => number;
}

interface Connection {
  readonly id: string;
  readonly socket: WebSocket;
  readonly ip: string;
  identity: Identity | null;
  bucket: BucketState;
  abuse: AbuseTracker;
  joinTimer: ReturnType<typeof setTimeout> | undefined;
}

interface RoomHandle {
  state: RoomState;
  readonly connections: Map<string, Connection>;
  alarm: ReturnType<typeof setTimeout> | undefined;
  emptyTimer: ReturnType<typeof setTimeout> | undefined;
}

const DEFAULT_CREATE_LIMIT: BucketConfig = { ratePerSec: 0.2, burst: 5 };
const DEFAULT_SCAN_LIMIT: BucketConfig = { ratePerSec: 1, burst: 10 };
const MAX_TIMER_DELAY_MS = 2_147_483_647;
/** ws closes the socket above this; our own cap (MAX_FRAME_BYTES) answers smaller oversized frames. */
const WS_MAX_PAYLOAD = MAX_FRAME_BYTES * 4;

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

const newToken = (): string => randomHex(24);
const newId = (): string => randomHex(6);

const defaultLog = (entry: LogEntry): void => {
  process.stdout.write(`${JSON.stringify(entry)}\n`);
};

export function createNodeServer(options: NodeServerOptions = {}): NodeServer {
  const clock = options.clock ?? systemClock;
  const log = options.log ?? defaultLog;
  const rooms = new Map<string, RoomHandle>();
  const createLimiter = createKeyedLimiter(options.createLimit ?? DEFAULT_CREATE_LIMIT);
  const scanLimiter = createKeyedLimiter(options.scanLimit ?? DEFAULT_SCAN_LIMIT);
  const connectionLimit = options.connectionLimit ?? DEFAULT_BUCKET_CONFIG;
  const emptyRoomGraceMs = options.emptyRoomGraceMs ?? 120_000;
  const joinTimeoutMs = options.joinTimeoutMs ?? 10_000;
  const rng = createSystemRng();
  const filter = createTextFilter();
  const registry = createDefaultRegistry();

  const env: RoomEnv = {
    clock,
    rng,
    newId,
    newToken,
    filter,
    config: { ...DEFAULT_ROOM_CONFIG, ...options.roomConfig },
    manifests: GAME_MANIFESTS,
    registry,
    log,
  };

  const wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_PAYLOAD });
  const http: Server = createServer((req, res) => {
    void handleHttp(req, res);
  });

  // ---- helpers ----

  const clientIp = (req: IncomingMessage): string => {
    if (options.trustProxy) {
      const forwarded = req.headers['x-forwarded-for'];
      const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
      if (first) return first;
    }
    return req.socket.remoteAddress ?? 'unknown';
  };

  const corsHeaders = (req: IncomingMessage): Record<string, string> => {
    const origin = req.headers.origin;
    if (options.corsOrigin !== undefined && origin === options.corsOrigin) {
      return {
        'access-control-allow-origin': origin,
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'content-type',
        vary: 'origin',
      };
    }
    return {};
  };

  const sendJson = (
    req: IncomingMessage,
    res: ServerResponse,
    status: number,
    body: unknown,
  ): void => {
    res.writeHead(status, { 'content-type': 'application/json', ...corsHeaders(req) });
    res.end(JSON.stringify(body));
  };

  const sendFrame = (conn: Connection, msg: ServerMessage): void => {
    if (conn.socket.readyState === conn.socket.OPEN) conn.socket.send(encodeFrame(msg));
  };

  const sendError = (conn: Connection, code: 'INVALID' | 'RATE_LIMITED', inType?: string): void => {
    sendFrame(conn, {
      v: PROTOCOL_VERSION,
      t: 'error',
      code,
      ...(inType === undefined ? {} : { in: inType }),
    });
  };

  // ---- room lifecycle ----

  const removeRoom = (code: string): void => {
    const room = rooms.get(code);
    if (!room) return;
    clearTimeout(room.alarm);
    clearTimeout(room.emptyTimer);
    rooms.delete(code);
    log({ level: 'info', event: 'room.removed', roomCode: code });
  };

  const scheduleAlarm = (room: RoomHandle, alarmAt: number | null): void => {
    clearTimeout(room.alarm);
    room.alarm = undefined;
    if (alarmAt === null) return;
    const delay = Math.min(Math.max(0, alarmAt - clock.now()), MAX_TIMER_DELAY_MS);
    room.alarm = setTimeout(() => {
      room.alarm = undefined;
      try {
        apply(room, handleAlarm(room.state, clock.now(), env));
      } catch {
        log({
          level: 'error',
          event: 'room.alarm_failed',
          roomCode: room.state.code,
          code: 'ROOM_ERROR',
        });
      }
    }, delay);
  };

  /** Applies a reducer result: new state, sends, binds, closes, and the single alarm. */
  const apply = (room: RoomHandle, result: RoomResult): void => {
    room.state = result.state;
    if (result.bind) {
      const conn = room.connections.get(result.bind.conn);
      if (conn) {
        conn.identity = result.bind.identity;
        clearTimeout(conn.joinTimer);
        conn.joinTimer = undefined;
      }
    }
    for (const send of result.sends) {
      const target = room.connections.get(send.to);
      if (target) sendFrame(target, send.msg);
    }
    for (const close of result.close) {
      const target = room.connections.get(close.conn);
      if (!target) continue;
      // Removed first: the reducer already dropped it from its own list, so the close event is a no-op.
      room.connections.delete(close.conn);
      clearTimeout(target.joinTimer);
      target.socket.close(1000, close.reason);
    }
    scheduleAlarm(room, result.alarmAt);
  };

  const onFrame = (room: RoomHandle, conn: Connection, data: RawData, isBinary: boolean): void => {
    const now = clock.now();
    const violation = (): void => {
      const r = recordViolation(conn.abuse, now, DEFAULT_ABUSE_CONFIG);
      conn.abuse = r.tracker;
      if (r.action === 'disconnect') {
        log({ level: 'warn', event: 'connection.abuse_closed', roomCode: room.state.code });
        conn.socket.close(1008, 'abuse');
      }
    };

    if (isBinary) {
      sendError(conn, 'INVALID');
      violation();
      return;
    }
    const byteLength = Array.isArray(data)
      ? data.reduce((n, b) => n + b.length, 0)
      : data instanceof ArrayBuffer
        ? data.byteLength
        : data.length;
    // 1. size, before anything is decoded or parsed
    if (!checkFrameSize(byteLength, MAX_FRAME_BYTES)) {
      sendError(conn, 'INVALID');
      violation();
      return;
    }
    const text = rawToString(data);
    if (text === PING_FRAME) {
      conn.socket.send(PONG_FRAME);
      return;
    }
    // 2. JSON, envelope, schema
    const parsed = parseClientFrame(text);
    if (!parsed.ok) {
      // A frame that is not even JSON is dropped without a reply; schema failures say INVALID.
      if (parsed.reason !== 'json') sendError(conn, 'INVALID');
      violation();
      return;
    }
    // 3. rate limit
    const limited = consume(conn.bucket, now, connectionLimit);
    conn.bucket = limited.state;
    if (!limited.allowed) {
      sendError(conn, 'RATE_LIMITED', parsed.message.t);
      violation();
      return;
    }
    // 4. the room
    try {
      apply(
        room,
        handleMessage(room.state, { id: conn.id, identity: conn.identity }, parsed.message, env),
      );
    } catch {
      log({
        level: 'error',
        event: 'room.message_failed',
        roomCode: room.state.code,
        code: 'ROOM_ERROR',
      });
    }
  };

  const onClose = (room: RoomHandle, conn: Connection): void => {
    clearTimeout(conn.joinTimer);
    room.connections.delete(conn.id);
    try {
      apply(room, handleDisconnect(room.state, { id: conn.id, identity: conn.identity }, env));
    } catch {
      log({
        level: 'error',
        event: 'room.disconnect_failed',
        roomCode: room.state.code,
        code: 'ROOM_ERROR',
      });
    }
    if (room.connections.size === 0 && rooms.get(room.state.code) === room) {
      clearTimeout(room.emptyTimer);
      room.emptyTimer = setTimeout(() => removeRoom(room.state.code), emptyRoomGraceMs);
    }
  };

  const attach = (room: RoomHandle, socket: WebSocket, ip: string): void => {
    clearTimeout(room.emptyTimer);
    room.emptyTimer = undefined;
    const now = clock.now();
    const conn: Connection = {
      id: randomHex(8),
      socket,
      ip,
      identity: null,
      bucket: createBucket(connectionLimit, now),
      abuse: createAbuseTracker(),
      joinTimer: undefined,
    };
    room.connections.set(conn.id, conn);
    // Nobody may hold a socket open without joining.
    conn.joinTimer = setTimeout(() => {
      if (conn.identity === null) socket.close(1008, 'join timeout');
    }, joinTimeoutMs);
    socket.on('message', (data, isBinary) => onFrame(room, conn, data, isBinary));
    socket.on('close', () => onClose(room, conn));
    socket.on('error', () => socket.terminate());
  };

  // ---- HTTP ----

  async function handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;
      if (path === CREATE_ROOM_PATH) {
        if (req.method === 'OPTIONS') {
          res.writeHead(204, corsHeaders(req));
          res.end();
          return;
        }
        if (req.method !== 'POST') {
          sendJson(req, res, 405, { error: 'INVALID' });
          return;
        }
        req.resume(); // the body is not used
        if (!createLimiter.take(clientIp(req), clock.now())) {
          sendJson(req, res, 429, { error: 'RATE_LIMITED' });
          return;
        }
        const code = generateRoomCode(
          rng,
          (c) => rooms.has(c),
          (c) => filter.isBlockedWord(c),
        );
        const created = createRoom(env, { code });
        const room: RoomHandle = {
          state: created.state,
          connections: new Map(),
          alarm: undefined,
          emptyTimer: undefined,
        };
        // Nobody has joined yet: drop the room if no one ever does.
        room.emptyTimer = setTimeout(() => removeRoom(code), emptyRoomGraceMs);
        rooms.set(code, room);
        log({ level: 'info', event: 'room.created', roomCode: code });
        const body: CreateRoomResponse = { code, hostToken: created.hostToken };
        sendJson(req, res, 201, body);
        return;
      }
      sendJson(req, res, 404, { error: 'NOT_FOUND' });
    } catch {
      log({ level: 'error', event: 'http.failed', code: 'HTTP_ERROR' });
      if (!res.headersSent) sendJson(req, res, 500, { error: 'INVALID' });
    }
  }

  const reject = (socket: Duplex, status: number, text: string): void => {
    socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  };

  http.on('upgrade', (req, socket, head) => {
    const ip = clientIp(req);
    const match = /^\/ws\/([^/?]+)/.exec(req.url ?? '');
    const code =
      match?.[1] === undefined ? null : RoomCodeSchema.safeParse(decodeURIComponent(match[1]));
    const room = code?.success ? rooms.get(code.data) : undefined;
    if (!room) {
      // Unknown or malformed code: never create it, and slow down anyone scanning.
      if (!scanLimiter.take(ip, clock.now())) reject(socket, 429, 'Too Many Requests');
      else reject(socket, 404, 'Not Found');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => attach(room, ws, ip));
  });

  return {
    listen: () =>
      new Promise((resolve, reject2) => {
        http.once('error', reject2);
        http.listen(options.port ?? 0, options.host ?? '127.0.0.1', () => {
          resolve((http.address() as AddressInfo).port);
        });
      }),
    close: () =>
      new Promise((resolve) => {
        for (const code of [...rooms.keys()]) removeRoom(code);
        for (const client of wss.clients) client.terminate();
        wss.close();
        http.closeAllConnections();
        http.close(() => resolve());
      }),
    roomCount: () => rooms.size,
  };
}

function rawToString(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return data.toString('utf8');
}
