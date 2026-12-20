import { z } from 'zod';
import { ERROR_CODES, ROLES, ROOM_PHASES } from './constants';
import { NameSchema, normalizeText } from './text';
import { RoomCodeSchema } from './room-code';

export const ErrorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const RoleSchema = z.enum(ROLES);
export type Role = z.infer<typeof RoleSchema>;

export const RoomPhaseSchema = z.enum(ROOM_PHASES);
export type RoomPhase = z.infer<typeof RoomPhaseSchema>;

export const PlayerIdSchema = z.string().min(1).max(64);
export const GameIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/);
export const TokenSchema = z.string().min(1).max(128);

/** What every viewer may know about a player. Never contains tokens or connection ids. */
export const PlayerViewSchema = z.object({
  id: PlayerIdSchema,
  name: z.string().transform(normalizeText),
  connected: z.boolean(),
  isBot: z.boolean(),
  score: z.number(),
});
export type PlayerView = z.infer<typeof PlayerViewSchema>;

/** The room as shown to any viewer. The host is not a player and is not listed. */
export const RoomViewSchema = z.object({
  code: RoomCodeSchema,
  phase: RoomPhaseSchema,
  locked: z.boolean(),
  hostConnected: z.boolean(),
  selectedGameId: GameIdSchema.nullable(),
  maxPlayers: z.number().int().positive(),
  players: z.array(PlayerViewSchema),
});
export type RoomView = z.infer<typeof RoomViewSchema>;

export { NameSchema };
