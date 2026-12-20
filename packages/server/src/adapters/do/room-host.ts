import {
  MAX_FRAME_BYTES,
  PROTOCOL_VERSION,
  encodeFrame,
  parseClientFrame,
  type ServerMessage,
} from '@office-arcade/shared';
import type { Clock } from '../../lib/clock';
import {
  DEFAULT_ABUSE_CONFIG,
  DEFAULT_BUCKET_CONFIG,
  byteLengthOf,
  checkFrameSize,
  consume,
  createAbuseTracker,
  createBucket,
  recordViolation,
  type AbuseTracker,
  type BucketState,
} from '../../lib/rate-limiter';
import {
  createRoom,
  handleAlarm,
  handleDisconnect,
  handleMessage,
  type RoomEnv,
  type RoomResult,
  type RoomState,
} from '../../room';
import type { Identity } from '../../room/room-state';
import type { RoomStore } from './room-store';

/** Kept in the socket attachment (limit 16,384 bytes); it must stay tiny. */
interface Attachment {
  readonly connId: string;
  readonly identity: Identity | null;
  readonly bucket: BucketState;
  readonly abuse: AbuseTracker;
}

export interface RoomHostDeps {
  readonly ctx: DurableObjectState;
  readonly store: RoomStore;
  readonly env: RoomEnv;
  readonly clock: Clock;
  /** Builds the ping/pong pair; injected because `WebSocketRequestResponsePair` only exists in workerd. */
  readonly makeAutoResponse: (request: string, response: string) => unknown;
  readonly newConnId: () => string;
}

const FAILED_JOINS_PER_MINUTE = { ratePerSec: 0.2, burst: 10 };

/**
 * The room's Durable Object logic with no import from `cloudflare:workers`, so tests can drive it
 * with a faked `DurableObjectState`. The real class (`room-durable-object.ts`) only delegates here.
 * Timers use the single alarm; there is no `setTimeout`, so the object can hibernate.
 */
export class RoomHost {
  private state: RoomState | null = null;
  private failedJoins: BucketState;

  constructor(private readonly deps: RoomHostDeps) {
    deps.ctx.setWebSocketAutoResponse(deps.makeAutoResponse('ping', 'pong'));
    this.failedJoins = createBucket(FAILED_JOINS_PER_MINUTE, deps.clock.now());
  }

  /** Loads persisted state once, before any event is handled. */
  async init(): Promise<void> {
    await this.deps.ctx.blockConcurrencyWhile(async () => {
      this.state = await this.deps.store.load();
    });
  }

  get created(): boolean {
    return this.state !== null;
  }

  /** Creates the room for `code`. Returns null (and writes nothing) if it already exists. */
  async create(code: string): Promise<{ hostToken: string } | null> {
    if (this.state !== null) return null;
    const created = createRoom(this.deps.env, { code });
    this.state = created.state;
    await this.deps.store.save(created.state);
    return { hostToken: created.hostToken };
  }

  /** Accepts a hibernatable socket. The caller already checked `created`. */
  accept(server: HibernatableWebSocket): void {
    const attachment: Attachment = {
      connId: this.deps.newConnId(),
      identity: null,
      bucket: createBucket(DEFAULT_BUCKET_CONFIG, this.deps.clock.now()),
      abuse: createAbuseTracker(),
    };
    this.deps.ctx.acceptWebSocket(server);
    server.serializeAttachment(attachment);
  }

  async message(ws: HibernatableWebSocket, data: string | ArrayBuffer): Promise<void> {
    const state = this.state;
    const attachment = readAttachment(ws);
    if (state === null || attachment === null) return;
    const now = this.deps.clock.now();
    let abuse = attachment.abuse;
    let bucket = attachment.bucket;
    let closeAfter = false;

    const violation = (): void => {
      const r = recordViolation(abuse, now, DEFAULT_ABUSE_CONFIG);
      abuse = r.tracker;
      if (r.action === 'disconnect') {
        this.deps.env.log?.({
          level: 'warn',
          event: 'connection.abuse_closed',
          roomCode: state.code,
        });
        closeAfter = true;
      }
    };
    const reply = (code: 'INVALID' | 'RATE_LIMITED', inType?: string): void => {
      ws.send(
        encodeFrame({
          v: PROTOCOL_VERSION,
          t: 'error',
          code,
          ...(inType === undefined ? {} : { in: inType }),
        }),
      );
    };
    const finish = (identity: Identity | null): void => {
      if (closeAfter) {
        ws.close(1008, 'abuse');
        return;
      }
      ws.serializeAttachment({
        connId: attachment.connId,
        identity,
        bucket,
        abuse,
      } satisfies Attachment);
    };

    if (typeof data !== 'string') {
      reply('INVALID');
      violation();
      finish(attachment.identity);
      return;
    }
    if (!checkFrameSize(byteLengthOf(data), MAX_FRAME_BYTES)) {
      reply('INVALID');
      violation();
      finish(attachment.identity);
      return;
    }
    const parsed = parseClientFrame(data);
    if (!parsed.ok) {
      if (parsed.reason !== 'json') reply('INVALID');
      violation();
      finish(attachment.identity);
      return;
    }
    const limited = consume(bucket, now, DEFAULT_BUCKET_CONFIG);
    bucket = limited.state;
    if (!limited.allowed) {
      reply('RATE_LIMITED', parsed.message.t);
      violation();
      finish(attachment.identity);
      return;
    }

    let result: RoomResult;
    try {
      result = handleMessage(
        state,
        { id: attachment.connId, identity: attachment.identity },
        parsed.message,
        this.deps.env,
      );
    } catch {
      this.deps.env.log?.({
        level: 'error',
        event: 'room.message_failed',
        roomCode: state.code,
        code: 'ROOM_ERROR',
      });
      finish(attachment.identity);
      return;
    }

    // A failed join costs the whole room's allowance, so one room cannot be brute-forced by token guessing.
    const failedJoin =
      parsed.message.t === 'join' &&
      result.bind === undefined &&
      result.sends.some((s) => s.to === attachment.connId && s.msg.t === 'error');
    if (failedJoin) {
      const j = consume(this.failedJoins, now, FAILED_JOINS_PER_MINUTE);
      this.failedJoins = j.state;
      if (!j.allowed) closeAfter = true;
      violation();
    }

    finish(result.bind?.conn === attachment.connId ? result.bind.identity : attachment.identity);
    await this.apply(result);
  }

  async close(ws: HibernatableWebSocket): Promise<void> {
    const state = this.state;
    const attachment = readAttachment(ws);
    if (state === null || attachment === null) return;
    try {
      await this.apply(
        handleDisconnect(
          state,
          { id: attachment.connId, identity: attachment.identity },
          this.deps.env,
        ),
      );
    } catch {
      this.deps.env.log?.({
        level: 'error',
        event: 'room.disconnect_failed',
        roomCode: state.code,
        code: 'ROOM_ERROR',
      });
    }
  }

  async alarm(): Promise<void> {
    const state = this.state;
    if (state === null) return;
    try {
      await this.apply(handleAlarm(state, this.deps.clock.now(), this.deps.env));
    } catch {
      // Swallowed on purpose: a thrown alarm is retried with backoff, which would replay a failing step.
      this.deps.env.log?.({
        level: 'error',
        event: 'room.alarm_failed',
        roomCode: state.code,
        code: 'ROOM_ERROR',
      });
      await this.rearm(state);
    }
  }

  private async rearm(state: RoomState): Promise<void> {
    const next = this.deps.clock.now() + 5_000;
    if ((state.timers?.length ?? 0) > 0) await this.deps.ctx.storage.setAlarm(next);
  }

  /** Persists the new state, delivers sends, then sets or clears the single alarm. */
  private async apply(result: RoomResult): Promise<void> {
    this.state = result.state;
    await this.deps.store.save(result.state);

    const sockets = new Map<string, HibernatableWebSocket>();
    for (const ws of this.deps.ctx.getWebSockets()) {
      const a = readAttachment(ws);
      if (a !== null) sockets.set(a.connId, ws);
    }
    for (const send of result.sends)
      sockets.get(send.to)?.send(encodeFrame(send.msg satisfies ServerMessage));
    for (const close of result.close) sockets.get(close.conn)?.close(1000, close.reason);

    if (result.alarmAt === null) await this.deps.ctx.storage.deleteAlarm();
    else await this.deps.ctx.storage.setAlarm(result.alarmAt);
  }
}

function readAttachment(ws: HibernatableWebSocket): Attachment | null {
  const raw = ws.deserializeAttachment();
  if (typeof raw !== 'object' || raw === null || !('connId' in raw)) return null;
  return raw as Attachment;
}
