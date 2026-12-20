import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PROTOCOL_VERSION, type RoomView } from '@office-arcade/shared';
import { BACKOFF_CAP_MS, backoffDelay } from './backoff';
import { APP_CONFIG } from './config';
import { FETCH } from './platform';
import { RoomApi } from './room-api';
import { RoomConnection } from './room-connection';
import { FakeRoomConnection } from './testing/fake-room-connection';
import { createHarness, type Harness } from './testing/manual-platform';
import { MemoryTokenStore, TokenStore } from './token-store';
import { WebSocketRoomConnection } from './web-socket-room-connection';

const v = PROTOCOL_VERSION;
const room = (over: Partial<RoomView> = {}): RoomView => ({
  code: 'ABCD',
  phase: 'lobby',
  locked: false,
  hostConnected: true,
  selectedGameId: null,
  maxPlayers: 12,
  players: [],
  ...over,
});
const welcome = (over: object = {}) => ({
  v,
  t: 'welcome',
  code: 'ABCD',
  playerId: 'p1',
  role: 'player',
  token: 'secret-token-1',
  serverNow: 1,
  ...over,
});
const state = (seq: number, over: Partial<RoomView> = {}, game: object | null = null) => ({
  v,
  t: 'state',
  seq,
  room: room(over),
  game,
});

function setup(random: () => number = () => 1) {
  const harness: Harness = createHarness(random);
  const tokens = new MemoryTokenStore();
  TestBed.configureTestingModule({
    providers: [
      ...harness.providers,
      { provide: TokenStore, useValue: tokens },
      {
        provide: APP_CONFIG,
        useValue: { apiBaseUrl: 'http://app.test', wsBaseUrl: 'ws://app.test' },
      },
      WebSocketRoomConnection,
    ],
  });
  return { h: harness, tokens, conn: TestBed.inject(WebSocketRoomConnection) };
}

/** Connected as a player and welcomed, with the first state received. */
function joined(s: ReturnType<typeof setup>) {
  s.conn.connect({ code: 'ABCD', role: 'player', name: 'Ana' });
  s.h.last().open();
  s.h.last().receiveMessage(welcome());
  s.h.last().receiveMessage(state(1));
}

describe('backoff', () => {
  it('doubles from 500 ms up to the 10 s cap, with bounded jitter', () => {
    const top = [0, 1, 2, 3, 4, 5, 6, 10].map((n) => backoffDelay(n, () => 1));
    expect(top).toEqual([
      500,
      1000,
      2000,
      4000,
      8000,
      BACKOFF_CAP_MS,
      BACKOFF_CAP_MS,
      BACKOFF_CAP_MS,
    ]);
    expect([0, 1, 2, 5].map((n) => backoffDelay(n, () => 0))).toEqual([250, 500, 1000, 5000]);
    for (let n = 0; n < 12; n++) {
      const d = backoffDelay(n, () => 0.37);
      expect(d).toBeGreaterThanOrEqual(Math.min(BACKOFF_CAP_MS, 500 * 2 ** n) / 2);
      expect(d).toBeLessThanOrEqual(BACKOFF_CAP_MS);
    }
  });
});

describe('RoomConnection', () => {
  it('joins and exposes view', () => {
    const s = setup();
    expect(s.conn.status()).toBe('idle');
    s.conn.connect({ code: 'ABCD', role: 'player', name: 'Ana' });
    expect(s.conn.status()).toBe('connecting');
    expect(s.h.last().url).toBe('ws://app.test/ws/ABCD');
    s.h.last().open();
    expect(s.h.last().messages).toEqual([{ v, t: 'join', role: 'player', name: 'Ana' }]);

    s.h.last().receiveMessage(welcome());
    expect(s.conn.status()).toBe('open');
    expect(s.conn.you()).toEqual({ playerId: 'p1', role: 'player' });
    s.h
      .last()
      .receiveMessage(
        state(2, { phase: 'playing' }, { id: 'placeholder', view: { phase: 'write' } }),
      );
    expect(s.conn.room()?.phase).toBe('playing');
    expect(s.conn.game()).toEqual({ id: 'placeholder', view: { phase: 'write' } });
    expect(s.tokens.get('ABCD', 'player')).toBe('secret-token-1');
  });

  it('a stored token is sent instead of a name', () => {
    const s = setup();
    s.tokens.set('ABCD', 'player', 'stored-token');
    s.conn.connect({ code: 'ABCD', role: 'player', name: 'Ana' });
    s.h.last().open();
    expect(s.h.last().messages).toEqual([{ v, t: 'join', role: 'player', token: 'stored-token' }]);
  });

  it('a host without a token is rejected, not retried', () => {
    const s = setup();
    s.conn.connect({ code: 'ABCD', role: 'host' });
    s.h.last().open();
    expect(s.conn.status()).toBe('rejected');
    expect(s.conn.lastError()).toBe('FORBIDDEN');
    expect(s.h.scheduler.nextTimeoutIn).toBeNull();
  });

  it('backoff schedule', () => {
    const s = setup(() => 1);
    joined(s);
    const delays: number[] = [];
    for (let i = 0; i < 7; i++) {
      s.h.last().drop();
      expect(s.conn.status()).toBe('reconnecting');
      delays.push(s.h.scheduler.nextTimeoutIn ?? -1);
      s.h.scheduler.advance(s.h.scheduler.nextTimeoutIn ?? 0); // the retry opens a socket that never connects
    }
    expect(delays).toEqual([500, 1000, 2000, 4000, 8000, 10_000, 10_000]);
    // a successful state resets the schedule
    s.h.last().open();
    s.h.last().receiveMessage(welcome());
    s.h.last().receiveMessage(state(5));
    s.h.last().drop();
    expect(s.h.scheduler.nextTimeoutIn).toBe(500);
  });

  it('rejoins with token', () => {
    const s = setup();
    joined(s);
    const first = s.h.last();
    first.drop();
    expect(s.conn.status()).toBe('reconnecting');
    // signals keep the last view while reconnecting
    expect(s.conn.room()?.code).toBe('ABCD');
    s.h.scheduler.advance(500);
    expect(s.h.sockets).toHaveLength(2);
    s.h.last().open();
    expect(s.h.last().messages).toEqual([
      { v, t: 'join', role: 'player', token: 'secret-token-1' },
    ]);
    s.h.last().receiveMessage(welcome({ token: undefined }));
    s.h.last().receiveMessage(state(1, { phase: 'results' }));
    expect(s.conn.status()).toBe('open');
    expect(s.conn.room()?.phase).toBe('results');
  });

  it('reconnects on wake', () => {
    const s = setup();
    joined(s);
    s.h.last().drop();
    expect(s.h.sockets).toHaveLength(1);
    // hidden page: the wake event does nothing; only the scheduled attempt will
    s.h.page.visible = false;
    s.h.page.wake();
    expect(s.h.sockets).toHaveLength(1);
    // visible again: immediate attempt, no waiting out the backoff
    s.h.page.visible = true;
    s.h.page.wake();
    expect(s.h.sockets).toHaveLength(2);
    // and no second attempt is queued for the old timer
    s.h.scheduler.advance(20_000);
    expect(s.h.sockets).toHaveLength(2);
    // an open connection ignores wake events
    s.h.last().open();
    s.h.last().receiveMessage(welcome());
    s.h.page.wake();
    expect(s.h.sockets).toHaveLength(2);
  });

  it('a scheduled attempt still fires while the page is hidden', () => {
    const s = setup();
    joined(s);
    s.h.page.visible = false;
    s.h.last().drop();
    s.h.scheduler.advance(500);
    expect(s.h.sockets).toHaveLength(2);
  });

  it('kicked is final', () => {
    const s = setup();
    joined(s);
    const socket = s.h.last();
    socket.receiveMessage({ v, t: 'kicked' });
    expect(s.conn.status()).toBe('kicked');
    expect(s.tokens.get('ABCD', 'player')).toBeNull();
    expect(socket.closed).toBe(true);
    socket.drop();
    s.h.scheduler.advance(60_000);
    expect(s.h.sockets).toHaveLength(1);
    expect(s.h.page.listeners).toBe(0);
  });

  it('rejection is final', () => {
    for (const code of ['NOT_FOUND', 'FULL', 'FORBIDDEN'] as const) {
      TestBed.resetTestingModule();
      const s = setup();
      s.conn.connect({ code: 'ABCD', role: 'player', name: 'Ana' });
      s.h.last().open();
      s.h.last().receiveMessage({ v, t: 'error', code, in: 'join' });
      expect(s.conn.status(), code).toBe('rejected');
      expect(s.conn.lastError(), code).toBe(code);
      s.h.scheduler.advance(60_000);
      expect(s.h.sockets, code).toHaveLength(1);
    }
  });

  it('a rejected token is forgotten, a full room keeps it', () => {
    const s = setup();
    s.tokens.set('ABCD', 'player', 'old');
    s.conn.connect({ code: 'ABCD', role: 'player' });
    s.h.last().open();
    s.h.last().receiveMessage({ v, t: 'error', code: 'FORBIDDEN', in: 'join' });
    expect(s.tokens.get('ABCD', 'player')).toBeNull();
  });

  it('an error after joining only sets lastError', () => {
    const s = setup();
    joined(s);
    s.h.last().receiveMessage({ v, t: 'error', code: 'FORBIDDEN', in: 'lock' });
    expect(s.conn.status()).toBe('open');
    expect(s.conn.lastError()).toBe('FORBIDDEN');
    s.h.last().receiveMessage({ v, t: 'error', code: 'RATE_LIMITED', in: 'game' });
    expect(s.conn.status()).toBe('open');
  });

  it('an unknown room that never opens is rejected after a few tries', () => {
    const s = setup();
    s.conn.connect({ code: 'ZZZZ', role: 'player', name: 'Ana' });
    for (let i = 0; i < 6 && s.conn.status() !== 'rejected'; i++) {
      s.h.last().drop();
      s.h.scheduler.advance(20_000);
    }
    expect(s.conn.status()).toBe('rejected');
    expect(s.conn.lastError()).toBe('NOT_FOUND');
  });

  it('stale state ignored', () => {
    const s = setup();
    joined(s);
    s.h.last().receiveMessage(state(5, { phase: 'playing' }));
    s.h.last().receiveMessage(state(4, { phase: 'lobby' }));
    expect(s.conn.room()?.phase).toBe('playing');
    s.h.last().receiveMessage(state(5, { phase: 'results' })); // a replay of the same seq is accepted
    expect(s.conn.room()?.phase).toBe('results');
  });

  it('bad frames dropped', () => {
    const s = setup();
    joined(s);
    const before = s.conn.room();
    for (const bad of [
      '{nope',
      '[]',
      '"x"',
      JSON.stringify({ v: 2, t: 'state' }),
      JSON.stringify({ v, t: 'state', seq: 'x' }),
      JSON.stringify({ v, t: 'mystery' }),
      new ArrayBuffer(4),
      42,
      null,
      'pong',
      'x'.repeat(2_000_000),
    ]) {
      expect(() => s.h.last().receive(bad)).not.toThrow();
    }
    expect(s.conn.room()).toBe(before);
    expect(s.conn.status()).toBe('open');
  });

  it('keeps the connection alive with a ping every 25 s and stops when closed', () => {
    const s = setup();
    joined(s);
    s.h.scheduler.advance(25_000);
    s.h.scheduler.advance(25_000);
    expect(s.h.last().sent.filter((f) => f === 'ping')).toHaveLength(2);
    expect(s.h.scheduler.pendingIntervals).toBe(1);
    s.h.last().drop();
    expect(s.h.scheduler.pendingIntervals).toBe(0);
    s.conn.disconnect();
    expect(s.conn.status()).toBe('closed');
    expect(s.h.scheduler.nextTimeoutIn).toBeNull();
  });

  it('send only works while open and validates what it sends', () => {
    const s = setup();
    s.conn.connect({ code: 'ABCD', role: 'player', name: 'Ana' });
    expect(s.conn.send({ v, t: 'lock', locked: true })).toBe(false);
    s.h.last().open();
    s.h.last().receiveMessage(welcome());
    expect(s.conn.send({ v, t: 'lock', locked: true })).toBe(true);
    expect(s.h.last().messages.at(-1)).toEqual({ v, t: 'lock', locked: true });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(s.conn.send({ v, t: 'lock', locked: 'yes' } as never)).toBe(false);
    warn.mockRestore();
  });

  it('connect again starts clean and ignores the old socket', () => {
    const s = setup();
    joined(s);
    const old = s.h.last();
    s.conn.connect({ code: 'WXYZ', role: 'player', name: 'Bea' });
    expect(s.conn.room()).toBeNull();
    expect(old.closed).toBe(true);
    old.receiveMessage(state(9, { phase: 'results' }));
    old.drop();
    expect(s.conn.room()).toBeNull();
    expect(s.h.sockets).toHaveLength(2);
  });

  it('tokens are persisted and never appear in console calls or signals', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    const s = setup();
    joined(s);
    s.h.last().receive('garbage');
    s.h.last().drop();
    s.h.scheduler.advance(500);
    s.h.last().open();
    s.h.last().receive(JSON.stringify({ v, t: 'error', code: 'FORBIDDEN', in: 'join' }));
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    expect(logged).not.toContain('secret-token-1');
    const signals = JSON.stringify([
      s.conn.status(),
      s.conn.room(),
      s.conn.game(),
      s.conn.you(),
      s.conn.lastError(),
    ]);
    expect(signals).not.toContain('secret-token-1');
    spies.forEach((spy) => spy.mockRestore());
    // persisted before the rejection cleared it
    TestBed.resetTestingModule();
    const t = setup();
    joined(t);
    expect(t.tokens.get('ABCD', 'player')).toBe('secret-token-1');
  });
});

describe('RoomApi', () => {
  function apiSetup(response: Response) {
    const tokens = new MemoryTokenStore();
    const calls: [string, RequestInit | undefined][] = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: TokenStore, useValue: tokens },
        {
          provide: APP_CONFIG,
          useValue: { apiBaseUrl: 'http://app.test', wsBaseUrl: 'ws://app.test' },
        },
        {
          provide: FETCH,
          useValue: (url: string, init?: RequestInit) => {
            calls.push([url, init]);
            return Promise.resolve(response);
          },
        },
      ],
    });
    return { api: TestBed.inject(RoomApi), tokens, calls };
  }

  it('creates a room and stores the host token', async () => {
    const { api, tokens, calls } = apiSetup(
      new Response(JSON.stringify({ code: 'ABCD', hostToken: 'host-secret' }), { status: 201 }),
    );
    expect(await api.createRoom()).toEqual({ code: 'ABCD', hostToken: 'host-secret' });
    expect(calls).toEqual([['http://app.test/api/rooms', { method: 'POST' }]]);
    expect(tokens.get('ABCD', 'host')).toBe('host-secret');
  });

  it('fails with the status, and rejects a malformed body', async () => {
    await expect(
      apiSetup(new Response('{}', { status: 429 })).api.createRoom(),
    ).rejects.toMatchObject({ status: 429 });
    TestBed.resetTestingModule();
    const bad = apiSetup(
      new Response(JSON.stringify({ code: 'no', hostToken: '' }), { status: 201 }),
    );
    await expect(bad.api.createRoom()).rejects.toMatchObject({ status: 502 });
    expect(bad.tokens.size).toBe(0);
  });
});

describe('FakeRoomConnection', () => {
  @Component({
    selector: 'app-probe',
    template: '<p>{{ conn.status() }} {{ conn.room()?.code }}</p>',
  })
  class Probe {
    protected readonly conn = inject(RoomConnection);
    start(): void {
      this.conn.connect({ code: 'ABCD', role: 'player', name: 'Ana' });
    }
  }

  it('fake connection works in TestBed', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: RoomConnection, useClass: FakeRoomConnection }],
    });
    const fake = TestBed.inject(RoomConnection) as FakeRoomConnection;
    const fixture = TestBed.createComponent(Probe);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('idle');
    fixture.componentInstance.start();
    fake.room.set(room());
    fake.status.set('open');
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('open ABCD');
    expect(fake.connectedWith).toEqual({ code: 'ABCD', role: 'player', name: 'Ana' });
    fake.send({ v, t: 'lock', locked: true });
    expect(fake.sent).toEqual([{ v, t: 'lock', locked: true }]);
  });
});
