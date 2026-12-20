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
  byteLengthOf,
  checkFrameSize,
  consume,
  createAbuseTracker,
  createBucket,
  recordViolation,
  type AbuseTracker,
  type BucketConfig,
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
import { DEFAULT_COST_GUARD, dueAction, planAlarm, type CostGuardConfig } from './cost-guard';
import type { RoomStore, StoredRoom } from './room-store';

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
  readonly guard?: CostGuardConfig;
}

const FAILED_JOINS_PER_MINUTE = { ratePerSec: 0.2, burst: 10 };

/**
 * The room's Durable Object logic with no import from `cloudflare:workers`, so tests can drive it
 * with a faked `DurableObjectState`. The real class (`room-durable-object.ts`) only delegates here.
 * Timers use the single alarm; there is no `setTimeout`, so the object can hibernate.
 */
export class RoomHost {
  private state: RoomState | null = null;
  private createdAt = 0;
  private lastActiveAt = 0;
  private readonly guard: CostGuardConfig;
  private readonly bucketConfig: BucketConfig;
  private failedJoins: BucketState;

  constructor(private readonly deps: RoomHostDeps) {
    this.guard = deps.guard ?? DEFAULT_COST_GUARD;
    this.bucketConfig = {
      ratePerSec: this.guard.maxMessagesPerSecond,
      burst: this.guard.maxMessagesPerSecond * 2,
    };
    deps.ctx.setWebSocketAutoResponse(deps.makeAutoResponse('ping', 'pong'));
    this.failedJoins = createBucket(FAILED_JOINS_PER_MINUTE, deps.clock.now());
  }

  /** Loads persisted state once, before any event is handled. */
  async init(): Promise<void> {
    await this.deps.ctx.blockConcurrencyWhile(async () => {
      const stored = await this.deps.store.load();
      this.state = stored?.state ?? null;
      this.createdAt = stored?.createdAt ?? 0;
      this.lastActiveAt = stored?.lastActiveAt ?? 0;
    });
  }

  get created(): boolean {
    return this.state !== null;
  }

  /** Creates the room for `code`. Returns null (and writes nothing) if it already exists. */
  async create(code: string): Promise<{ hostToken: string } | null> {
    if (this.state !== null) return null;
    const created = createRoom(this.deps.env, { code });
    // Claimed synchronously, before the first await, so a concurrent create sees a collision.
    this.state = created.state;
    this.createdAt = this.lastActiveAt = this.deps.clock.now();
    try {
      await this.deps.store.save(this.stored(created.state));
      await this.setAlarmFor(null);
    } catch (error) {
      this.state = null;
      throw error;
    }
    return { hostToken: created.hostToken };
  }

  /** Accepts a hibernatable socket. The caller already checked `created`. */
  accept(server: HibernatableWebSocket): void {
    const attachment: Attachment = {
      connId: this.deps.newConnId(),
      identity: null,
      bucket: createBucket(this.bucketConfig, this.deps.clock.now()),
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
    const limited = consume(bucket, now, this.bucketConfig);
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
    const now = this.deps.clock.now();
    const action = dueAction(this.planInputs(null), now);
    try {
      if (action === 'expire') {
        // No "room ended" message exists in the protocol, so clients get `kicked` and a close reason.
        for (const ws of this.deps.ctx.getWebSockets()) {
          ws.send(encodeFrame({ v: PROTOCOL_VERSION, t: 'kicked' }));
          ws.close(1000, 'room expired');
        }
        await this.destroy('room.expired');
        return;
      }
      if (action === 'idle-delete') {
        await this.destroy('room.idle_deleted');
        return;
      }
      await this.apply(handleAlarm(state, now, this.deps.env));
    } catch {
      // Swallowed on purpose: a thrown alarm is retried with backoff, which would replay a failing step.
      this.deps.env.log?.({
        level: 'error',
        event: 'room.alarm_failed',
        roomCode: state.code,
        code: 'ROOM_ERROR',
      });
      await this.deps.ctx.storage.setAlarm(now + 5_000);
    }
  }

  private async destroy(event: string): Promise<void> {
    const code = this.state?.code;
    this.state = null;
    await this.deps.store.destroy();
    if (code !== undefined) this.deps.env.log?.({ level: 'info', event, roomCode: code });
  }

  private stored(state: RoomState): StoredRoom {
    return { state, createdAt: this.createdAt, lastActiveAt: this.lastActiveAt };
  }

  private planInputs(roomAlarmAt: number | null) {
    return {
      roomAlarmAt,
      createdAt: this.createdAt,
      lastActiveAt: this.lastActiveAt,
      connectedSockets: this.deps.ctx.getWebSockets().length,
      config: this.guard,
    };
  }

  private async setAlarmFor(roomAlarmAt: number | null): Promise<void> {
    await this.deps.ctx.storage.setAlarm(planAlarm(this.planInputs(roomAlarmAt)).at);
  }

  /** Persists the new state, delivers sends, then sets or clears the single alarm. */
  private async apply(result: RoomResult): Promise<void> {
    const changed = result.state !== this.state;
    this.state = result.state;
    if (changed) {
      this.lastActiveAt = this.deps.clock.now();
      await this.deps.store.save(this.stored(result.state));
    }

    const sockets = new Map<string, HibernatableWebSocket>();
    for (const ws of this.deps.ctx.getWebSockets()) {
      const a = readAttachment(ws);
      if (a !== null) sockets.set(a.connId, ws);
    }
    for (const send of result.sends)
      sockets.get(send.to)?.send(encodeFrame(send.msg satisfies ServerMessage));
    for (const close of result.close) sockets.get(close.conn)?.close(1000, close.reason);

    // One alarm serves room timers, the idle deadline and the lifetime cap.
    await this.setAlarmFor(result.alarmAt);
  }
}

function readAttachment(ws: HibernatableWebSocket): Attachment | null {
  const raw = ws.deserializeAttachment();
  if (typeof raw !== 'object' || raw === null || !('connId' in raw)) return null;
  return raw as Attachment;
}
