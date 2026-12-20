/** Wire protocol version. A frame with any other `v` is rejected as INVALID. */
export const PROTOCOL_VERSION = 1;

/** Largest accepted inbound frame in UTF-8 bytes. Games needing more raise it through a decision. */
export const MAX_FRAME_BYTES = 4096;

export const NAME_MIN_LENGTH = 1;
export const NAME_MAX_LENGTH = 16;
/** Default cap for free text; games may use smaller. */
export const TEXT_MAX_LENGTH = 200;

/** Keepalive frames are plain text so a Durable Object can auto-respond without waking. */
export const PING_FRAME = 'ping';
export const PONG_FRAME = 'pong';

export const ERROR_CODES = [
  'INVALID',
  'PHASE',
  'FORBIDDEN',
  'FULL',
  'RATE_LIMITED',
  'NOT_FOUND',
] as const;

export const ROOM_PHASES = ['lobby', 'playing', 'results'] as const;
export const ROLES = ['host', 'player'] as const;
