import { Injectable, inject } from '@angular/core';
import {
  CREATE_ROOM_PATH,
  CreateRoomResponseSchema,
  type CreateRoomResponse,
} from '@office-arcade/shared';
import { APP_CONFIG } from './config';
import { FETCH } from './platform';
import { TokenStore } from './token-store';

export class CreateRoomError extends Error {
  constructor(readonly status: number) {
    super(`create room failed (${status})`);
  }
}

@Injectable({ providedIn: 'root' })
export class RoomApi {
  private readonly config = inject(APP_CONFIG);
  private readonly doFetch = inject(FETCH);
  private readonly tokens = inject(TokenStore);

  /** Creates a room and stores the host token, so the host screen can connect and reconnect. */
  async createRoom(): Promise<CreateRoomResponse> {
    const response = await this.doFetch(`${this.config.apiBaseUrl}${CREATE_ROOM_PATH}`, {
      method: 'POST',
    });
    if (!response.ok) throw new CreateRoomError(response.status);
    const parsed = CreateRoomResponseSchema.safeParse(await response.json());
    if (!parsed.success) throw new CreateRoomError(502);
    this.tokens.set(parsed.data.code, 'host', parsed.data.hostToken);
    return parsed.data;
  }
}
