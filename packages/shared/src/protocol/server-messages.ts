import { z } from 'zod';
import { PROTOCOL_VERSION } from './constants';
import { RoomCodeSchema } from './room-code';
import {
  ErrorCodeSchema,
  GameIdSchema,
  PlayerIdSchema,
  RoleSchema,
  RoomViewSchema,
  TokenSchema,
} from './views';

const v = z.literal(PROTOCOL_VERSION);

export const ServerMessageSchema = z.discriminatedUnion('t', [
  z.object({
    v,
    t: z.literal('welcome'),
    code: RoomCodeSchema,
    /** Null for the host, who is not a player. */
    playerId: PlayerIdSchema.nullable(),
    role: RoleSchema,
    /** Only in the reply to the joiner; never broadcast. */
    token: TokenSchema.optional(),
    serverNow: z.number(),
  }),
  z.object({
    v,
    t: z.literal('state'),
    seq: z.number().int().nonnegative(),
    room: RoomViewSchema,
    /** The viewer's filtered game view. Each game narrows `view` itself. */
    game: z.object({ id: GameIdSchema, view: z.unknown() }).nullable(),
  }),
  /** Typed code plus the offending message type; never free text. */
  z.object({ v, t: z.literal('error'), code: ErrorCodeSchema, in: z.string().max(32).optional() }),
  z.object({ v, t: z.literal('kicked') }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;
export type ServerMessageType = ServerMessage['t'];
