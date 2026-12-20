import { z } from 'zod';
import { RoomCodeSchema } from './room-code';
import { TokenSchema } from './views';

export const CREATE_ROOM_PATH = '/api/rooms';

/** WebSocket path for a room, e.g. `/ws/ABCD`. */
export const wsPath = (code: string): string => `/ws/${code}`;

export const CreateRoomResponseSchema = z.object({ code: RoomCodeSchema, hostToken: TokenSchema });
export type CreateRoomResponse = z.infer<typeof CreateRoomResponseSchema>;
