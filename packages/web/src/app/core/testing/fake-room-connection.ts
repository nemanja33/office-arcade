import { Injectable, signal } from '@angular/core';
import type { ClientMessage, ErrorCode, RoomView } from '@office-arcade/shared';
import {
  RoomConnection,
  type ConnectParams,
  type ConnectionStatus,
  type GameSlot,
  type YouView,
} from '../room-connection';

/**
 * A RoomConnection for component tests: set the signals directly, read what the component sent.
 * Provide it with `{ provide: RoomConnection, useClass: FakeRoomConnection }`.
 */
@Injectable()
export class FakeRoomConnection extends RoomConnection {
  readonly status = signal<ConnectionStatus>('idle');
  readonly room = signal<RoomView | null>(null);
  readonly game = signal<GameSlot | null>(null);
  readonly you = signal<YouView | null>(null);
  readonly lastError = signal<ErrorCode | null>(null);

  readonly sent: ClientMessage[] = [];
  connectedWith: ConnectParams | null = null;
  disconnects = 0;

  connect(params: ConnectParams): void {
    this.connectedWith = params;
    this.status.set('connecting');
  }

  disconnect(): void {
    this.disconnects++;
    this.status.set('closed');
  }

  send(message: ClientMessage): boolean {
    this.sent.push(message);
    return true;
  }
}
