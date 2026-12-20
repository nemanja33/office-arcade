import { describe, expect, it } from 'vitest';
import { CLIENT_SAMPLES, SERVER_SAMPLES } from './samples';
import {
  ClientMessageSchema,
  CreateRoomResponseSchema,
  MAX_FRAME_BYTES,
  NAME_MAX_LENGTH,
  PROTOCOL_VERSION,
  RoomCodeSchema,
  ServerMessageSchema,
  TEXT_MAX_LENGTH,
  NameSchema,
  TextSchema,
  encodeFrame,
  normalizeText,
  parseClientFrame,
  parseServerFrame,
  wsPath,
  type ClientMessage,
} from './index';

const v = PROTOCOL_VERSION;

describe('parseClientFrame', () => {
  it('accepts a valid frame', () => {
    const r = parseClientFrame('{"v":1,"t":"start_game"}');
    expect(r).toEqual({ ok: true, message: { v: 1, t: 'start_game' } });
  });

  it('rejects an oversized frame first, even if it is not JSON', () => {
    const r = parseClientFrame('x'.repeat(MAX_FRAME_BYTES + 1));
    expect(r).toEqual({ ok: false, code: 'INVALID', reason: 'size' });
  });

  it('counts bytes, not characters', () => {
    const r = parseClientFrame('é'.repeat(MAX_FRAME_BYTES / 2 + 1));
    expect(r).toMatchObject({ ok: false, reason: 'size' });
  });

  it('rejects non-string input without throwing', () => {
    expect(parseClientFrame(new ArrayBuffer(4))).toMatchObject({ ok: false, reason: 'size' });
    expect(parseClientFrame(undefined)).toMatchObject({ ok: false, code: 'INVALID' });
  });

  it('rejects non-JSON', () => {
    expect(parseClientFrame('{nope')).toEqual({ ok: false, code: 'INVALID', reason: 'json' });
  });

  it.each(['null', '[]', '"x"', '7'])('rejects a non-object envelope %s', (raw) => {
    expect(parseClientFrame(raw)).toMatchObject({ ok: false, reason: 'envelope' });
  });

  it('rejects a wrong or missing version', () => {
    expect(parseClientFrame('{"v":2,"t":"start_game"}')).toMatchObject({ reason: 'envelope' });
    expect(parseClientFrame('{"t":"start_game"}')).toMatchObject({ reason: 'envelope' });
    expect(parseClientFrame('{"v":"1","t":"start_game"}')).toMatchObject({ reason: 'envelope' });
  });

  it('rejects a missing or unknown type', () => {
    expect(parseClientFrame('{"v":1}')).toMatchObject({ reason: 'envelope' });
    expect(parseClientFrame('{"v":1,"t":"teleport"}')).toMatchObject({ reason: 'schema' });
  });

  it('rejects a schema-invalid frame and unknown extra keys', () => {
    expect(parseClientFrame('{"v":1,"t":"kick"}')).toMatchObject({ reason: 'schema' });
    expect(parseClientFrame('{"v":1,"t":"start_game","admin":true}')).toMatchObject({
      reason: 'schema',
    });
  });

  it('keeps game intents opaque', () => {
    const r = parseClientFrame('{"v":1,"t":"game","intent":{"vote":"a"}}');
    expect(r).toEqual({ ok: true, message: { v: 1, t: 'game', intent: { vote: 'a' } } });
  });

  it('respects a per-call frame cap', () => {
    expect(parseClientFrame('{"v":1,"t":"start_game"}', 5)).toMatchObject({ reason: 'size' });
  });
});

describe('client message schemas', () => {
  it.each(Object.entries(CLIENT_SAMPLES))('accepts a valid %s', (_t, sample) => {
    expect(ClientMessageSchema.safeParse(sample).success).toBe(true);
  });

  it('covers every client message type', () => {
    const types = ClientMessageSchema.options.map((o) => o.shape.t.value).sort();
    expect(Object.keys(CLIENT_SAMPLES).sort()).toEqual(types);
  });

  const bad: [string, unknown][] = [
    ['join with bad role', { v, t: 'join', role: 'admin' }],
    [
      'join with a name over the limit',
      { v, t: 'join', role: 'player', name: 'a'.repeat(NAME_MAX_LENGTH + 1) },
    ],
    ['join with an empty name', { v, t: 'join', role: 'player', name: ' \u200B ' }],
    ['join with a numeric token', { v, t: 'join', role: 'player', token: 5 }],
    ['kick with an empty id', { v, t: 'kick', playerId: '' }],
    ['kick with a numeric id', { v, t: 'kick', playerId: 3 }],
    ['lock with a string', { v, t: 'lock', locked: 'yes' }],
    ['select_game with uppercase id', { v, t: 'select_game', gameId: 'Reply All' }],
    ['select_game without id', { v, t: 'select_game' }],
  ];
  it.each(bad)('rejects %s', (_name, msg) => {
    expect(ClientMessageSchema.safeParse(msg).success).toBe(false);
  });

  it('normalizes the join name', () => {
    const r = ClientMessageSchema.parse({ v, t: 'join', role: 'player', name: '  Ana   Maria ' });
    expect(r).toMatchObject({ name: 'Ana Maria' });
  });
});

describe('server message schemas', () => {
  it.each(Object.entries(SERVER_SAMPLES))('accepts a valid %s', (_t, sample) => {
    expect(ServerMessageSchema.safeParse(sample).success).toBe(true);
    expect(parseServerFrame(encodeFrame(sample as never))).toMatchObject({ ok: true });
  });

  it('covers every server message type', () => {
    const types = ServerMessageSchema.options.map((o) => o.shape.t.value).sort();
    expect(Object.keys(SERVER_SAMPLES).sort()).toEqual(types);
  });

  const bad: [string, unknown][] = [
    ['welcome with a bad code', { ...SERVER_SAMPLES.welcome, code: 'ABCI' }],
    ['welcome without serverNow', { ...SERVER_SAMPLES.welcome, serverNow: undefined }],
    ['state with a negative seq', { ...SERVER_SAMPLES.state, seq: -1 }],
    ['state with a fractional seq', { ...SERVER_SAMPLES.state, seq: 1.5 }],
    [
      'state with an unknown phase',
      { ...SERVER_SAMPLES.state, room: { ...SERVER_SAMPLES.state.room, phase: 'paused' } },
    ],
    [
      'state with a wrongly typed player',
      { ...SERVER_SAMPLES.state, room: { ...SERVER_SAMPLES.state.room, players: [{ id: 1 }] } },
    ],
    ['error with free text code', { v, t: 'error', code: 'oops' }],
    ['error with a very long "in"', { v, t: 'error', code: 'INVALID', in: 'x'.repeat(100) }],
  ];
  it.each(bad)('rejects %s', (_name, msg) => {
    expect(ServerMessageSchema.safeParse(msg).success).toBe(false);
  });

  it('offers exactly the six error codes', () => {
    for (const code of ['INVALID', 'PHASE', 'FORBIDDEN', 'FULL', 'RATE_LIMITED', 'NOT_FOUND']) {
      expect(ServerMessageSchema.safeParse({ v, t: 'error', code }).success).toBe(true);
    }
  });

  it('room view has no secrets', () => {
    const json = encodeFrame(SERVER_SAMPLES.state);
    expect(json).not.toContain('"token"');
    expect(json).not.toContain('connectionId');
    // A view that smuggles secrets in is stripped when parsed.
    const dirty = {
      ...SERVER_SAMPLES.state,
      room: {
        ...SERVER_SAMPLES.state.room,
        players: [
          {
            id: 'p1',
            name: 'Ana',
            connected: true,
            isBot: false,
            score: 0,
            token: 'secret',
            connectionId: 'c1',
          },
        ],
      },
    };
    const parsed = ServerMessageSchema.parse(dirty);
    const out = JSON.stringify(parsed);
    expect(out).not.toContain('secret');
    expect(out).not.toContain('connectionId');
  });
});

describe('text', () => {
  it('normalizeText strips', () => {
    expect(normalizeText('  A\u0000  b\u200B ')).toBe('A b');
    expect(normalizeText('a\t\nb')).toBe('a b');
    expect(normalizeText('e\u0301')).toBe('\u00e9');
  });

  it('name rejects empty', () => {
    expect(NameSchema.safeParse('   ').success).toBe(false);
    expect(NameSchema.safeParse('\u0000\u200B').success).toBe(false);
    expect(NameSchema.parse('  A\u0000  b\u200B ')).toBe('A b');
  });

  it('name enforces the max length in characters', () => {
    expect(NameSchema.safeParse('a'.repeat(NAME_MAX_LENGTH)).success).toBe(true);
    expect(NameSchema.safeParse('a'.repeat(NAME_MAX_LENGTH + 1)).success).toBe(false);
    expect(NameSchema.safeParse('😀'.repeat(NAME_MAX_LENGTH)).success).toBe(true);
  });

  it('text enforces the max length', () => {
    expect(TextSchema.safeParse('a'.repeat(TEXT_MAX_LENGTH)).success).toBe(true);
    expect(TextSchema.safeParse('a'.repeat(TEXT_MAX_LENGTH + 1)).success).toBe(false);
    expect(TextSchema.safeParse(42).success).toBe(false);
  });
});

describe('room code schema', () => {
  it('accepts valid codes and uppercases', () => {
    expect(RoomCodeSchema.parse('ABCD')).toBe('ABCD');
    expect(RoomCodeSchema.parse('abcd')).toBe('ABCD');
  });

  it.each(['ABC', 'ABCDE', 'ABC1', 'ABCI', 'ABCO', 'abio', '', 'AB D'])('rejects %j', (code) => {
    expect(RoomCodeSchema.safeParse(code).success).toBe(false);
  });
});

describe('http', () => {
  it('validates the create-room response and builds the ws path', () => {
    expect(CreateRoomResponseSchema.safeParse({ code: 'ABCD', hostToken: 't' }).success).toBe(true);
    expect(CreateRoomResponseSchema.safeParse({ code: 'ABCD' }).success).toBe(false);
    expect(wsPath('ABCD')).toBe('/ws/ABCD');
  });
});

describe('types', () => {
  it('client messages are inferred from schemas', () => {
    const m: ClientMessage = { v: 1, t: 'lock', locked: true };
    expect(m.t).toBe('lock');
  });
});
