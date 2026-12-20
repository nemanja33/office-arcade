import { z } from 'zod';
import { PROTOCOL_VERSION } from './constants';
import { GameIdSchema, NameSchema, PlayerIdSchema, RoleSchema, TokenSchema } from './views';

const v = z.literal(PROTOCOL_VERSION);

/** Everything a client may send. Anything else is INVALID. */
export const ClientMessageSchema = z.discriminatedUnion('t', [
  z.strictObject({
    v,
    t: z.literal('join'),
    role: RoleSchema,
    /** Required for a new player; the room checks that. */
    name: NameSchema.optional(),
    /** Reconnect token from an earlier `welcome`. */
    token: TokenSchema.optional(),
  }),
  z.strictObject({ v, t: z.literal('kick'), playerId: PlayerIdSchema }),
  z.strictObject({ v, t: z.literal('lock'), locked: z.boolean() }),
  z.strictObject({ v, t: z.literal('select_game'), gameId: GameIdSchema }),
  z.strictObject({ v, t: z.literal('start_game') }),
  z.strictObject({ v, t: z.literal('end_game') }),
  z.strictObject({ v, t: z.literal('back_to_lobby') }),
  /** Opaque to the platform; the game plugin validates `intent`. */
  z.strictObject({ v, t: z.literal('game'), intent: z.unknown() }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;
export type ClientMessageType = ClientMessage['t'];
