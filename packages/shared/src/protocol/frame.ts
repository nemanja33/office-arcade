import type { z } from 'zod';
import { MAX_FRAME_BYTES, PROTOCOL_VERSION } from './constants';
import { ClientMessageSchema, type ClientMessage } from './client-messages';
import { ServerMessageSchema, type ServerMessage } from './server-messages';

/** Why a frame was refused. Internal (logs and tests); clients only ever see code INVALID. */
export type FrameFailureReason = 'size' | 'json' | 'envelope' | 'schema';

export type ParseResult<T> =
  | { readonly ok: true; readonly message: T }
  | { readonly ok: false; readonly code: 'INVALID'; readonly reason: FrameFailureReason };

const encoder = new TextEncoder();

function parseFrame<S extends z.ZodType>(
  raw: unknown,
  schema: S,
  maxBytes: number,
): ParseResult<z.infer<S>> {
  const fail = (reason: FrameFailureReason): ParseResult<z.infer<S>> => ({
    ok: false,
    code: 'INVALID',
    reason,
  });
  // 1. size
  if (typeof raw !== 'string' || encoder.encode(raw).byteLength > maxBytes) return fail('size');
  // 2. JSON
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return fail('json');
  }
  // 3. envelope
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return fail('envelope');
  const env = json as Record<string, unknown>;
  if (env['v'] !== PROTOCOL_VERSION || typeof env['t'] !== 'string') return fail('envelope');
  // 4. schema
  const parsed = schema.safeParse(json);
  return parsed.success ? { ok: true, message: parsed.data } : fail('schema');
}

/** Never throws. Checks run in order: size, JSON, envelope, schema. */
export function parseClientFrame(
  raw: unknown,
  maxBytes: number = MAX_FRAME_BYTES,
): ParseResult<ClientMessage> {
  return parseFrame(raw, ClientMessageSchema, maxBytes);
}

/** For the web app to validate inbound frames. Server frames can be larger than client frames. */
export function parseServerFrame(
  raw: unknown,
  maxBytes: number = 1_048_576,
): ParseResult<ServerMessage> {
  return parseFrame(raw, ServerMessageSchema, maxBytes);
}

export function encodeFrame(message: ClientMessage | ServerMessage): string {
  return JSON.stringify(message);
}
