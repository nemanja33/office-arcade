import { Injectable, inject, isDevMode, signal, type OnDestroy } from '@angular/core';
import {
  PING_FRAME,
  PONG_FRAME,
  PROTOCOL_VERSION,
  encodeFrame,
  parseClientFrame,
  parseServerFrame,
  wsPath,
  type ClientMessage,
  type ErrorCode,
  type RoomView,
  type ServerMessage,
} from '@office-arcade/shared';
import { backoffDelay } from './backoff';
import { APP_CONFIG } from './config';
import { PAGE_EVENTS, RANDOM, SCHEDULER, SOCKET_FACTORY, type SocketLike } from './platform';
import {
  RoomConnection,
  type ConnectParams,
  type ConnectionStatus,
  type GameSlot,
  type YouView,
} from './room-connection';
import { TokenStore } from './token-store';

const KEEPALIVE_MS = 25_000;
/** Join errors that mean "this will never work": stop retrying and tell the user. */
const FINAL_JOIN_ERRORS: readonly ErrorCode[] = ['NOT_FOUND', 'FULL', 'FORBIDDEN'];
/** A first connection that never even opens this many times in a row is treated as an unknown room. */
const MAX_FIRST_CONNECT_FAILURES = 4;

@Injectable()
export class WebSocketRoomConnection extends RoomConnection implements OnDestroy {
  private readonly config = inject(APP_CONFIG);
  private readonly makeSocket = inject(SOCKET_FACTORY);
  private readonly scheduler = inject(SCHEDULER);
  private readonly page = inject(PAGE_EVENTS);
  private readonly random = inject(RANDOM);
  private readonly tokens = inject(TokenStore);

  private readonly statusSignal = signal<ConnectionStatus>('idle');
  private readonly roomSignal = signal<RoomView | null>(null);
  private readonly gameSignal = signal<GameSlot | null>(null);
  private readonly youSignal = signal<YouView | null>(null);
  private readonly errorSignal = signal<ErrorCode | null>(null);

  readonly status = this.statusSignal.asReadonly();
  readonly room = this.roomSignal.asReadonly();
  readonly game = this.gameSignal.asReadonly();
  readonly you = this.youSignal.asReadonly();
  readonly lastError = this.errorSignal.asReadonly();

  private params: ConnectParams | null = null;
  private socket: SocketLike | null = null;
  private retryTimer: number | null = null;
  private keepAlive: number | null = null;
  private attempt = 0;
  private lastSeq = -1;
  private welcomed = false;
  private failedFirstConnects = 0;
  private stopWake: (() => void) | null = null;

  connect(params: ConnectParams): void {
    this.teardown();
    this.params = params;
    this.attempt = 0;
    this.lastSeq = -1;
    this.welcomed = false;
    this.failedFirstConnects = 0;
    this.roomSignal.set(null);
    this.gameSignal.set(null);
    this.youSignal.set(null);
    this.errorSignal.set(null);
    this.statusSignal.set('connecting');
    this.stopWake = this.page.onWake(() => this.onWake());
    this.open();
  }

  disconnect(): void {
    this.teardown();
    this.params = null;
    this.statusSignal.set('closed');
  }

  send(message: ClientMessage): boolean {
    if (this.socket === null || this.statusSignal() !== 'open') return false;
    const frame = encodeFrame(message);
    if (isDevMode() && !parseClientFrame(frame).ok) {
      console.warn('dropped an outgoing message that fails the protocol schema:', message.t);
      return false;
    }
    this.socket.send(frame);
    return true;
  }

  ngOnDestroy(): void {
    this.teardown();
  }

  // ---- socket lifecycle ----

  private open(): void {
    const params = this.params;
    if (params === null) return;
    const socket = this.makeSocket(`${this.config.wsBaseUrl}${wsPath(params.code)}`);
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.sendJoin(socket, params);
      this.keepAlive = this.scheduler.setInterval(() => {
        if (this.socket === socket) socket.send(PING_FRAME);
      }, KEEPALIVE_MS);
    };
    socket.onmessage = (event) => {
      if (this.socket === socket) this.onFrame(event.data);
    };
    const lost = (): void => {
      if (this.socket === socket) this.onLost();
    };
    socket.onclose = lost;
    socket.onerror = lost;
  }

  private sendJoin(socket: SocketLike, params: ConnectParams): void {
    const token = this.tokens.get(params.code, params.role);
    if (params.role === 'host' && token === null) {
      // A host without its token can never be admitted; say so instead of retrying.
      this.reject('FORBIDDEN');
      return;
    }
    socket.send(
      encodeFrame({
        v: PROTOCOL_VERSION,
        t: 'join',
        role: params.role,
        ...(token !== null ? { token } : params.name !== undefined ? { name: params.name } : {}),
      }),
    );
  }

  private onFrame(data: unknown): void {
    if (data === PONG_FRAME) return;
    const parsed = parseServerFrame(data);
    if (!parsed.ok) {
      if (isDevMode()) console.warn('dropped an invalid server frame:', parsed.reason);
      return;
    }
    this.apply(parsed.message);
  }

  private apply(message: ServerMessage): void {
    const params = this.params;
    if (params === null) return;
    switch (message.t) {
      case 'welcome':
        this.welcomed = true;
        this.failedFirstConnects = 0;
        if (message.token !== undefined) this.tokens.set(params.code, params.role, message.token);
        this.youSignal.set({ playerId: message.playerId, role: message.role });
        this.errorSignal.set(null);
        this.statusSignal.set('open');
        return;
      case 'state':
        if (message.seq < this.lastSeq) return;
        this.lastSeq = message.seq;
        this.attempt = 0;
        this.roomSignal.set(message.room);
        this.gameSignal.set(message.game);
        return;
      case 'error':
        this.errorSignal.set(message.code);
        if (
          FINAL_JOIN_ERRORS.includes(message.code) &&
          (message.in === 'join' || this.statusSignal() !== 'open')
        ) {
          // A refused token will never become valid; forget it so the user can start fresh.
          if (message.code !== 'FULL') this.tokens.clear(params.code, params.role);
          this.reject(message.code);
        }
        return;
      case 'kicked':
        this.tokens.clear(params.code, params.role);
        this.stopRetrying();
        this.statusSignal.set('kicked');
        return;
    }
  }

  private reject(code: ErrorCode): void {
    this.errorSignal.set(code);
    this.stopRetrying();
    this.statusSignal.set('rejected');
  }

  /** Final states: close the socket and never retry. */
  private stopRetrying(): void {
    this.clearTimers();
    this.stopWake?.();
    this.stopWake = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      detach(socket);
      socket.close();
    }
  }

  private onLost(): void {
    this.clearKeepAlive();
    const socket = this.socket;
    this.socket = null;
    if (socket) detach(socket);
    if (this.params === null) return;
    if (!this.welcomed) {
      this.failedFirstConnects++;
      if (this.failedFirstConnects >= MAX_FIRST_CONNECT_FAILURES) {
        // The upgrade was refused every time (an unknown code answers HTTP 404, which browsers hide).
        this.reject('NOT_FOUND');
        return;
      }
    }
    this.statusSignal.set(this.welcomed ? 'reconnecting' : 'connecting');
    this.scheduleRetry();
  }

  private scheduleRetry(): void {
    this.clearRetry();
    const delay = backoffDelay(this.attempt, this.random);
    this.attempt++;
    this.retryTimer = this.scheduler.setTimeout(() => {
      this.retryTimer = null;
      this.open();
    }, delay);
  }

  /** The phone woke up or came back online: do not wait out the backoff. */
  private onWake(): void {
    const status = this.statusSignal();
    if (this.params === null || (status !== 'reconnecting' && status !== 'connecting')) return;
    if (this.socket !== null || !this.page.isVisible()) return;
    this.clearRetry();
    this.open();
  }

  private teardown(): void {
    this.stopRetrying();
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) this.scheduler.clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private clearKeepAlive(): void {
    if (this.keepAlive !== null) this.scheduler.clearInterval(this.keepAlive);
    this.keepAlive = null;
  }

  private clearTimers(): void {
    this.clearRetry();
    this.clearKeepAlive();
  }
}

function detach(socket: SocketLike): void {
  socket.onopen = null;
  socket.onmessage = null;
  socket.onclose = null;
  socket.onerror = null;
}
