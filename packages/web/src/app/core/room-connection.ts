import type { Signal } from '@angular/core';
import type { ClientMessage, ErrorCode, Role, RoomView } from '@office-arcade/shared';

export type ConnectionStatus =
  'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed' | 'kicked' | 'rejected';

export interface ConnectParams {
  readonly code: string;
  readonly role: Role;
  /** A new player's display name. Reconnects use the stored token instead. */
  readonly name?: string;
}

export interface YouView {
  readonly playerId: string | null;
  readonly role: Role;
}

export interface GameSlot {
  readonly id: string;
  /** Narrowed by the game's own components; the shell never looks inside. */
  readonly view: unknown;
}

/**
 * The one door to the room. Pages and games read these signals and call `send`; they never open a
 * socket. Also the DI token: provide `WebSocketRoomConnection` for real, `FakeRoomConnection` in tests.
 */
export abstract class RoomConnection {
  abstract readonly status: Signal<ConnectionStatus>;
  abstract readonly room: Signal<RoomView | null>;
  abstract readonly game: Signal<GameSlot | null>;
  abstract readonly you: Signal<YouView | null>;
  /** The latest typed error code from the server (never free text), or null. */
  abstract readonly lastError: Signal<ErrorCode | null>;

  abstract connect(params: ConnectParams): void;
  abstract disconnect(): void;
  /** Returns false if the message was not sent (socket not open, or invalid in dev). */
  abstract send(message: ClientMessage): boolean;
}
