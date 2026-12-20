import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import {
  MAX_FRAME_BYTES,
  PROTOCOL_VERSION,
  parseServerFrame,
  type ClientMessage,
  type CreateRoomResponse,
  type ServerMessage,
} from '@office-arcade/shared';
import type { PlaceholderView } from '../../../../../games/placeholder/server/view';
import type { LogEntry } from '../../room';
import { createNodeServer, type NodeServer, type NodeServerOptions } from './server';

const v = PROTOCOL_VERSION;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let running: NodeServer | null = null;
const logs: LogEntry[] = [];

async function start(
  options: NodeServerOptions = {},
): Promise<{ port: number; server: NodeServer }> {
  logs.length = 0;
  const server = createNodeServer({ log: (e) => logs.push(e), ...options });
  running = server;
  return { port: await server.listen(), server };
}

afterEach(async () => {
  await running?.close();
  running = null;
});

async function createRoom(port: number): Promise<CreateRoomResponse> {
  const res = await fetch(`http://127.0.0.1:${port}/api/rooms`, { method: 'POST' });
  expect(res.status).toBe(201);
  return (await res.json()) as CreateRoomResponse;
}

class Client {
  readonly messages: ServerMessage[] = [];
  readonly raw: string[] = [];
  closed: { code: number; reason: string } | null = null;

  private constructor(readonly ws: WebSocket) {
    ws.on('message', (data) => {
      const text = data.toString('utf8');
      this.raw.push(text);
      const parsed = parseServerFrame(text);
      if (parsed.ok) this.messages.push(parsed.message);
    });
    ws.on('close', (code, reason) => {
      this.closed = { code, reason: reason.toString('utf8') };
    });
  }

  static connect(port: number, code: string): Promise<Client> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/${code}`);
      const client = new Client(ws);
      ws.once('open', () => resolve(client));
      ws.once('error', reject);
      ws.once('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    });
  }

  send(msg: ClientMessage | string): void {
    this.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }

  async waitFor<T extends ServerMessage>(
    pred: (m: ServerMessage) => m is T,
    timeoutMs?: number,
  ): Promise<T>;
  async waitFor(pred: (m: ServerMessage) => boolean, timeoutMs?: number): Promise<ServerMessage>;
  async waitFor(pred: (m: ServerMessage) => boolean, timeoutMs = 2000): Promise<ServerMessage> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = this.messages.find(pred);
      if (found) return found;
      if (Date.now() > deadline)
        throw new Error(`timed out; got ${JSON.stringify(this.messages.map((m) => m.t))}`);
      await sleep(5);
    }
  }

  async waitForClose(timeoutMs = 2000): Promise<{ code: number; reason: string }> {
    const deadline = Date.now() + timeoutMs;
    while (this.closed === null) {
      if (Date.now() > deadline) throw new Error('socket did not close');
      await sleep(5);
    }
    return this.closed;
  }

  /** The most recent `state` message. */
  latestState(): Extract<ServerMessage, { t: 'state' }> | undefined {
    return [...this.messages]
      .reverse()
      .find((m): m is Extract<ServerMessage, { t: 'state' }> => m.t === 'state');
  }

  close(): void {
    this.ws.close();
  }
}

const isWelcome = (m: ServerMessage): m is Extract<ServerMessage, { t: 'welcome' }> =>
  m.t === 'welcome';
const isState = (m: ServerMessage): m is Extract<ServerMessage, { t: 'state' }> => m.t === 'state';
const isError = (m: ServerMessage): m is Extract<ServerMessage, { t: 'error' }> => m.t === 'error';

async function joinHost(port: number, room: CreateRoomResponse): Promise<Client> {
  const host = await Client.connect(port, room.code);
  host.send({ v, t: 'join', role: 'host', token: room.hostToken });
  await host.waitFor(isWelcome);
  return host;
}

async function joinPlayer(
  port: number,
  code: string,
  name: string,
): Promise<{ client: Client; token: string; id: string }> {
  const client = await Client.connect(port, code);
  client.send({ v, t: 'join', role: 'player', name });
  const welcome = await client.waitFor(isWelcome);
  if (welcome.token === undefined || welcome.playerId === null) throw new Error('no token');
  return { client, token: welcome.token, id: welcome.playerId };
}

describe('node adapter', () => {
  it('creates a room and lets the host join', async () => {
    const { port, server } = await start();
    const room = await createRoom(port);
    expect(room.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(room.hostToken.length).toBeGreaterThanOrEqual(32);
    expect(server.roomCount()).toBe(1);

    const host = await Client.connect(port, room.code);
    host.send({ v, t: 'join', role: 'host', token: room.hostToken });
    const welcome = await host.waitFor(isWelcome);
    expect(welcome).toMatchObject({ code: room.code, role: 'host', playerId: null });
    const state = await host.waitFor(isState);
    expect(state.room).toMatchObject({
      code: room.code,
      phase: 'lobby',
      hostConnected: true,
      players: [],
    });
    host.close();
  });

  it('answers ping with pong, and rejects binary frames', async () => {
    const { port } = await start();
    const room = await createRoom(port);
    const client = await Client.connect(port, room.code);
    client.send('ping');
    await sleep(60);
    expect(client.raw).toContain('pong');
    client.ws.send(Buffer.from([1, 2, 3]));
    await client.waitFor(isError);
    expect(client.closed).toBeNull();
  });

  it('handles CORS preflight only for the configured origin and limits room creation', async () => {
    const { port } = await start({
      corsOrigin: 'http://localhost:4200',
      createLimit: { ratePerSec: 0.001, burst: 3 },
    });
    const url = `http://127.0.0.1:${port}/api/rooms`;
    const pre = await fetch(url, {
      method: 'OPTIONS',
      headers: { origin: 'http://localhost:4200' },
    });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-origin')).toBe('http://localhost:4200');
    const other = await fetch(url, {
      method: 'OPTIONS',
      headers: { origin: 'http://evil.example' },
    });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();

    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await fetch(url, { method: 'POST' })).status);
    expect(statuses).toEqual([201, 201, 201, 429, 429]);
    expect((await fetch(url, { method: 'GET' })).status).toBe(405);
    expect((await fetch(`http://127.0.0.1:${port}/nope`)).status).toBe(404);
  });

  it('unknown code not created', async () => {
    const { port, server } = await start();
    await expect(Client.connect(port, 'ZZZZ')).rejects.toThrow('HTTP 404');
    await expect(Client.connect(port, 'abcd')).rejects.toThrow('HTTP 404');
    await expect(Client.connect(port, 'not-a-code')).rejects.toThrow('HTTP 404');
    expect(server.roomCount()).toBe(0);
  });

  it('join scan is rate limited', async () => {
    const { port, server } = await start();
    const statuses: string[] = [];
    for (let i = 0; i < 20; i++) {
      const code = ['A', 'B', 'C', 'D']
        .map((_, j) => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[(i + j * 3) % 24])
        .join('');
      statuses.push(
        await Client.connect(port, code).then(
          () => 'open',
          (e: Error) => e.message,
        ),
      );
    }
    expect(statuses.slice(0, 10).every((s) => s === 'HTTP 404')).toBe(true);
    expect(statuses.slice(10).every((s) => s === 'HTTP 429')).toBe(true);
    expect(server.roomCount()).toBe(0);
  });

  it('hostile frames cost only the sender', async () => {
    const { port } = await start();
    const room = await createRoom(port);
    const host = await joinHost(port, room);
    const bystander = await joinPlayer(port, room.code, 'Bystander');

    // oversized frame: error INVALID, connection stays open
    const noisy = await Client.connect(port, room.code);
    noisy.send('x'.repeat(MAX_FRAME_BYTES + 1));
    const err = await noisy.waitFor(isError);
    expect(err.code).toBe('INVALID');
    expect(noisy.closed).toBeNull();

    // invalid JSON: dropped without a reply
    const before = noisy.messages.length;
    noisy.send('{not json');
    await sleep(80);
    expect(noisy.messages).toHaveLength(before);
    expect(noisy.closed).toBeNull();

    // a flood above the bucket is told RATE_LIMITED
    const flood = await Client.connect(port, room.code);
    for (let i = 0; i < 60; i++) flood.send({ v, t: 'lock', locked: true });
    const limited = await flood.waitFor(
      (m): m is Extract<ServerMessage, { t: 'error' }> =>
        m.t === 'error' && m.code === 'RATE_LIMITED',
    );
    expect(limited.in).toBe('lock');

    // repeated violations close the socket
    const abuser = await Client.connect(port, room.code);
    for (let i = 0; i < 12; i++) abuser.send('y'.repeat(MAX_FRAME_BYTES + 1));
    const closed = await abuser.waitForClose();
    expect(closed.code).toBe(1008);

    // none of that affected anyone else
    expect(host.closed).toBeNull();
    expect(bystander.client.closed).toBeNull();
    host.send({ v, t: 'lock', locked: true });
    await bystander.client.waitFor((m) => m.t === 'state' && m.room.locked);
    expect(logs.some((l) => l.event === 'connection.abuse_closed')).toBe(true);
  });

  it('a connection that never joins is closed', async () => {
    const { port } = await start({ joinTimeoutMs: 80 });
    const room = await createRoom(port);
    const idle = await Client.connect(port, room.code);
    const closed = await idle.waitForClose();
    expect(closed).toMatchObject({ code: 1008, reason: 'join timeout' });
  });

  it('fires room alarms: an abandoned seat expires on its own', async () => {
    const { port } = await start({ roomConfig: { seatHoldMs: 120 } });
    const room = await createRoom(port);
    const host = await joinHost(port, room);
    const ana = await joinPlayer(port, room.code, 'Ana');
    await joinPlayer(port, room.code, 'Bea');
    await host.waitFor((m) => m.t === 'state' && m.room.players.length === 2);
    ana.client.close();
    await host.waitFor((m) => m.t === 'state' && m.room.players.some((p) => !p.connected));
    await host.waitFor(
      (m) => m.t === 'state' && m.room.players.length === 1 && m.room.players[0]?.name === 'Bea',
      3000,
    );
    expect(host.latestState()?.room.players.map((p) => p.name)).toEqual(['Bea']);
  });

  it('drops an empty room after the grace period', async () => {
    const { port, server } = await start({ emptyRoomGraceMs: 100 });
    const room = await createRoom(port);
    const host = await joinHost(port, room);
    host.close();
    await sleep(40);
    expect(server.roomCount()).toBe(1);
    await sleep(200);
    expect(server.roomCount()).toBe(0);
    await expect(Client.connect(port, room.code)).rejects.toThrow('HTTP 404');
  });

  it('a room nobody ever joins is dropped too', async () => {
    const { port, server } = await start({ emptyRoomGraceMs: 80 });
    await createRoom(port);
    expect(server.roomCount()).toBe(1);
    await sleep(200);
    expect(server.roomCount()).toBe(0);
  });

  describe('a full game over real sockets', () => {
    const viewOf = (c: Client): PlaceholderView | null =>
      (c.latestState()?.game?.view ?? null) as PlaceholderView | null;
    const waitForView = async (c: Client, pred: (view: PlaceholderView) => boolean) => {
      const deadline = Date.now() + 3000;
      for (;;) {
        const view = viewOf(c);
        if (view && pred(view)) return view;
        if (Date.now() > deadline)
          throw new Error(`view never matched; last ${JSON.stringify(view)}`);
        await sleep(5);
      }
    };

    async function playGame() {
      const { port } = await start();
      const room = await createRoom(port);
      const host = await joinHost(port, room);
      const players = [
        await joinPlayer(port, room.code, 'Zelda'),
        await joinPlayer(port, room.code, 'Quentin'),
        await joinPlayer(port, room.code, 'Ottilie'),
      ];
      const [a, b, c] = players as [
        (typeof players)[number],
        (typeof players)[number],
        (typeof players)[number],
      ];
      host.send({ v, t: 'select_game', gameId: 'placeholder' });
      host.send({ v, t: 'start_game' });
      for (const p of players) await waitForView(p.client, (view) => view.phase === 'write');

      // Zelda and Ottilie answer, Quentin answers then loses his socket mid-game
      a.client.send({ v, t: 'game', intent: { kind: 'answer', text: 'secret alpha answer' } });
      b.client.send({ v, t: 'game', intent: { kind: 'answer', text: 'secret bravo answer' } });
      await waitForView(host, (view) => view.submittedCount === 2);
      b.client.ws.terminate();
      await host.waitFor((m) => m.t === 'state' && m.room.players.some((p) => !p.connected));

      // he comes back with his token on a new socket and is replayed the current view
      const back = await Client.connect(port, room.code);
      back.send({ v, t: 'join', role: 'player', token: b.token });
      const welcome = await back.waitFor(isWelcome);
      expect(welcome.playerId).toBe(b.id);
      const replay = await waitForView(back, (view) => view.phase === 'write');
      expect(replay.mySubmitted).toBe(true);

      c.client.send({ v, t: 'game', intent: { kind: 'answer', text: 'secret charlie answer' } });
      const voters = [a.client, back, c.client];
      for (const client of voters) await waitForView(client, (view) => view.phase === 'vote');
      for (const client of voters) {
        const view = viewOf(client);
        const other = view?.answers.find((x) => x.id !== view.myAnswerId);
        client.send({ v, t: 'game', intent: { kind: 'vote', answerId: other?.id } });
      }
      await host.waitFor((m) => m.t === 'state' && m.room.phase === 'results');
      return { host, a, back, c, b, room };
    }

    it('plays a full game over sockets', async () => {
      const { host, a, back, c } = await playGame();
      const results = host.latestState();
      expect(results?.room.phase).toBe('results');
      expect(results?.game).toBeNull();
      const total = results?.room.players.reduce((n, p) => n + p.score, 0) ?? 0;
      expect(total).toBeGreaterThanOrEqual(3);
      expect(results?.room.players.map((p) => p.name)).toEqual(['Zelda', 'Quentin', 'Ottilie']);
      for (const client of [a.client, back, c.client]) {
        expect(client.latestState()?.room.phase).toBe('results');
      }
      host.send({ v, t: 'back_to_lobby' });
      await a.client.waitFor((m) => m.t === 'state' && m.room.phase === 'lobby');
    });

    it("sockets never carry other viewers' data", async () => {
      const { host, a, back, c, b } = await playGame();
      const tokens = { a: a.token, b: b.token, c: c.token };
      const all: [string, Client, string[]][] = [
        ['Zelda', a.client, [tokens.b, tokens.c]],
        ['Quentin', back, [tokens.a, tokens.c]],
        ['Ottilie', c.client, [tokens.a, tokens.b]],
        ['host', host, [tokens.a, tokens.b, tokens.c]],
      ];
      for (const [label, client, foreignTokens] of all) {
        expect(client.raw.length, label).toBeGreaterThan(0);
        for (const frame of client.raw) {
          for (const token of foreignTokens)
            expect(frame, `${label} must not see another token`).not.toContain(token);
          expect(frame).not.toContain('connectionId');
          expect(frame).not.toContain('"hostToken"');
        }
      }
      // the host never gets any player's token, the room's host token never reaches players
      const hostToken = host.raw.find((f) => f.includes('"welcome"'));
      expect(hostToken).toBeDefined();
      for (const [label, client] of [
        ['Zelda', a.client],
        ['Ottilie', c.client],
      ] as const) {
        // draft text typed by someone else never appears in a view before the vote phase
        const writePhase = client.raw.filter((f) => f.includes('"phase":"write"'));
        for (const frame of writePhase) {
          expect(frame, label).not.toContain('secret bravo answer');
          expect(frame, label).not.toContain('secret charlie answer');
          expect(frame, label).not.toContain('secret alpha answer');
        }
        // before results no frame links an answer to its author
        for (const frame of client.raw.filter((f) => f.includes('"phase":"vote"'))) {
          const parsed = JSON.parse(frame) as { game?: { view?: PlaceholderView } };
          expect(
            parsed.game?.view?.answers.every((x) => x.author === null && x.votes === null),
            label,
          ).toBe(true);
        }
      }
      // each player only ever got their own token, and only in their own welcome frame
      const ownToken = (client: Client, token: string) =>
        client.raw.filter((f) => f.includes(token));
      expect(ownToken(a.client, tokens.a).every((f) => f.includes('"welcome"'))).toBe(true);
      expect(ownToken(c.client, tokens.c).every((f) => f.includes('"welcome"'))).toBe(true);
    });
  });
});
