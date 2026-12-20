import type { Provider } from '@angular/core';
import { RoomConnection } from './room-connection';
import { WebSocketRoomConnection } from './web-socket-room-connection';

/** Add to the app's providers: one real connection for the whole app. */
export function provideRoomConnection(): Provider[] {
  return [{ provide: RoomConnection, useClass: WebSocketRoomConnection }];
}
