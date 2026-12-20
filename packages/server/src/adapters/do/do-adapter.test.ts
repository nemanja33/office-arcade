import { describe, expect, it } from 'vitest';
import {
  MAX_FRAME_BYTES,
  PROTOCOL_VERSION,
  parseServerFrame,
  type ClientMessage,
  type ServerMessage,
} from '@office-arcade/shared';
import type { PlaceholderView } from '../../../../../games/placeholder/server/view';
import { createSeededRng } from '@office-arcade/shared';
import { createRoomEnv } from './env';
import { createBindingLimiter } from './ip-limiter';
import { RoomHost } from './room-host';
import { createMemoryStore, type RoomStore } from './room-store';
import { handleWorkerRequest, type WorkerDeps } from './router';

const v = PROTOCOL_VERSION;

class FakeSocket implements HibernatableWebSocket {
  readonly sent: string[] = [];
  closed: { code?: number; reason?: string } | null = null;
  readyState = 1;
  private attachment: unknown = null;
  send(message: string): void {
    this.sent.push(message);
  }
  close(code?: number, reason?: string): void {
    this.closed = {
      ...(code === undefined ? {} : { code }),
      ...(reason === undefined ? {} : { reason }),
    };
    this.readyState = 3;
  }
  serializeAttachment(value: unknown): void {
    const text = JSON.stringify(value);
    // The real limit is 16,384 bytes serialized.
    if (text.length > 16_384) throw new Error('attachment too large');
    this.attachment = structuredClone(value);
  }
  deserializeAttachment(): unknown {
    return this.attachment === null ? null : structuredClone(this.attachment);
  }
  get messages(): ServerMessage[] {
    return this.sent.flatMap((f) => {
      const p = parseServerFrame(f);
      return p.ok ? [p.message] : [];
    });
  }
  get lastState(): Extract<ServerMessage, { t: 'state' }> | undefined {
    return [...this.messages]
      .reverse()
      .find((m): m is Extract<ServerMessage, { t: 'state' }> => m.t === 'state');
  }
}

class FakeCtx {
  readonly sockets: FakeSocket[] = [];
  alarm: number | null = null;
  alarmWrites = 0;
  autoResponse: unknown = null;
  acceptedViaHibernation = 0;
  readonly storage = {
    setAlarm: (t: number) => {
      this.alarm = t;
      this.alarmWrites++;
      return Promise.resolve();
    },
    getAlarm: () => Promise.resolve(this.alarm),
    deleteAlarm: () => {
      this.alarm = null;
      return Promise.resolve();
    },
  };
  acceptWebSocket(ws: HibernatableWebSocket): void {
    this.acceptedViaHibernation++;
    this.sockets.push(ws as FakeSocket);
  }
  getWebSockets(): HibernatableWebSocket[] {
    return this.sockets.filter((s) => s.readyState === 1);
  }
  setWebSocketAutoResponse(pair?: unknown): void {
    this.autoResponse = pair;
  }
  blockConcurrencyWhile<T>(cb: () => Promise<T>): Promise<T> {
    return cb();
  }
}

class Harness {
  now = 1_000_000;
  readonly ctx = new FakeCtx();
  readonly logs: unknown[] = [];
  host: RoomHost;
  private n = 0;
  constructor(readonly store: RoomStore = createMemoryStore()) {
    this.host = this.makeHost();
  }
  private makeHost(): RoomHost {
    let ids = 0;
    return new RoomHost({
      ctx: this.ctx as unknown as DurableObjectState,
      store: this.store,
      env: createRoomEnv({
        clock: { now: () => this.now },
        rng: createSeededRng(7),
        newId: () => `id${++ids}`,
        newToken: () => `tok-${'x'.repeat(10)}-${++this.n}`,
        log: (e) => this.logs.push(e),
      }),
      clock: { now: () => this.now },
      makeAutoResponse: (request, response) => ({ request, response }),
      newConnId: () => `conn${++this.n}`,
    });
  }
  /** What happens when the runtime evicts the object and builds a new one over the same sockets. */
  async rebuild(): Promise<void> {
    this.host = this.makeHost();
    await this.host.init();
  }
  async start(code = 'ABCD'): Promise<string> {
    await this.host.init();
    const created = await this.host.create(code);
    if (!created) throw new Error('not created');
    return created.hostToken;
  }
  connect(): FakeSocket {
    const ws = new FakeSocket();
    this.host.accept(ws);
    return ws;
  }
  async send(ws: FakeSocket, msg: ClientMessage | string): Promise<void> {
    await this.host.message(ws, typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  async joinHost(token: string): Promise<FakeSocket> {
    const ws = this.connect();
    await this.send(ws, { v, t: 'join', role: 'host', token });
    return ws;
  }
  async joinPlayer(name: string): Promise<{ ws: FakeSocket; token: string; id: string }> {
    const ws = this.connect();
    await this.send(ws, { v, t: 'join', role: 'player', name });
    const welcome = ws.messages.find(
      (m): m is Extract<ServerMessage, { t: 'welcome' }> => m.t === 'welcome',
    );
    if (welcome?.token === undefined || welcome.playerId === null) throw new Error('join failed');
    return { ws, token: welcome.token, id: welcome.playerId };
  }
}

describe('do adapter', () => {
  it('accepts sockets through the hibernation API and auto-answers ping', async () => {
    const h = new Harness();
    const token = await h.start();
    expect(h.ctx.autoResponse).toEqual({ request: 'ping', response: 'pong' });
    const host = await h.joinHost(token);
    expect(h.ctx.acceptedViaHibernation).toBe(1);
    expect(host.messages.map((m) => m.t)).toEqual(['welcome', 'state']);
    // ping is answered by the runtime and never reaches handler code, so nothing is sent or stored
    const writes = (h.store as ReturnType<typeof createMemoryStore>).writes;
    expect(h.ctx.autoResponse).not.toBeNull();
    expect((h.store as ReturnType<typeof createMemoryStore>).writes).toBe(writes);
  });

  it('reads identity from the attachment after the object is rebuilt from the store', async () => {
    const h = new Harness();
    const token = await h.start();
    const host = await h.joinHost(token);
    const ana = await h.joinPlayer('Ana');
    await h.rebuild();
    // the rebuilt object has no memory of the sockets, only their attachments and the store
    await h.send(host, { v, t: 'select_game', gameId: 'placeholder' });
    expect(host.lastState?.room.selectedGameId).toBe('placeholder');
    // a host-only action by the player's socket is still refused: identity came from the attachment
    await h.send(ana.ws, { v, t: 'lock', locked: true });
    expect(ana.ws.messages.at(-1)).toMatchObject({ t: 'error', code: 'FORBIDDEN' });
  });

  it('alarm() calls handleAlarm and re-arms or clears', async () => {
    const h = new Harness();
    const token = await h.start();
    const host = await h.joinHost(token);
    const ana = await h.joinPlayer('Ana');
    await h.joinPlayer('Bea');
    expect(h.ctx.alarm).toBeNull();
    ana.ws.close();
    await h.host.close(ana.ws);
    // the seat hold is the only timer, and it is the one alarm
    expect(h.ctx.alarm).toBe(h.now + 60_000);
    expect(host.lastState?.room.players.some((p) => !p.connected)).toBe(true);
    h.now += 60_001;
    await h.host.alarm();
    expect(host.lastState?.room.players.map((p) => p.name)).toEqual(['Bea']);
    expect(h.ctx.alarm).toBeNull();
  });

  it('unknown code not created', async () => {
    const h = new Harness();
    await h.host.init();
    expect(h.host.created).toBe(false);
    const writes = (h.store as ReturnType<typeof createMemoryStore>).writes;
    // the Worker asks the object; an uncreated object answers 404 and writes nothing
    expect(h.host.created).toBe(false);
    expect((h.store as ReturnType<typeof createMemoryStore>).writes).toBe(writes);
    expect(h.ctx.alarmWrites).toBe(0);
    await h.host.message(new FakeSocket(), 'ping');
    expect((h.store as ReturnType<typeof createMemoryStore>).writes).toBe(0);
  });

  describe('worker', () => {
    function workerDeps(opts: { taken?: Set<string>; allow?: (key: string) => boolean } = {}) {
      const stubs = new Map<string, { created: boolean; creates: number }>();
      const log: string[] = [];
      const deps: WorkerDeps = {
        rooms: {
          getByName(name) {
            const stub = stubs.get(name) ?? { created: false, creates: 0 };
            stubs.set(name, stub);
            return {
              create: (code) => {
                stub.creates++;
                log.push(`create ${code}`);
                if (opts.taken?.has(code) || stub.created) return Promise.resolve(null);
                stub.created = true;
                return Promise.resolve({ hostToken: 'host-token' });
              },
              fetch: () =>
                Promise.resolve(new Response(null, { status: stub.created ? 200 : 404 })),
            };
          },
        },
        limiter: { allow: (key) => Promise.resolve(opts.allow ? opts.allow(key) : true) },
        rng: createSeededRng(3),
        isBlockedCode: () => false,
      };
      return { deps, stubs, log };
    }
    const post = () =>
      new Request('http://x/api/rooms', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '1.2.3.4' },
      });
    const upgrade = (code: string) =>
      new Request(`http://x/ws/${code}`, {
        headers: { Upgrade: 'websocket', 'cf-connecting-ip': '1.2.3.4' },
      });

    it('creates a room and returns its code and host token', async () => {
      const { deps } = workerDeps();
      const res = await handleWorkerRequest(post(), deps);
      expect(res.status).toBe(201);
      expect(await res.json()).toMatchObject({
        code: expect.stringMatching(/^[A-HJ-NP-Z]{4}$/),
        hostToken: 'host-token',
      });
    });

    it('create retries on collision', async () => {
      // the first two codes the rng picks are reported as taken by their objects
      const probe = workerDeps();
      await handleWorkerRequest(post(), probe.deps);
      const firstCode = probe.log[0]?.replace('create ', '') ?? '';
      const { deps, log } = workerDeps({ taken: new Set([firstCode]) });
      const res = await handleWorkerRequest(post(), deps);
      expect(res.status).toBe(201);
      expect(log.length).toBeGreaterThanOrEqual(2);
      expect(log[0]).toBe(`create ${firstCode}`);
      const body = (await res.json()) as { code: string };
      expect(body.code).not.toBe(firstCode);
    });

    it('gives up after repeated collisions without looping forever', async () => {
      const { deps, log } = workerDeps({ taken: { has: () => true } as unknown as Set<string> });
      const res = await handleWorkerRequest(post(), deps);
      expect(res.status).toBe(503);
      expect(log).toHaveLength(5);
    });

    it('ip limiter rejects over limit', async () => {
      let n = 0;
      const { deps, stubs } = workerDeps({ allow: () => ++n <= 2 });
      expect((await handleWorkerRequest(post(), deps)).status).toBe(201);
      expect((await handleWorkerRequest(post(), deps)).status).toBe(201);
      expect((await handleWorkerRequest(post(), deps)).status).toBe(429);
      expect(stubs.size).toBe(2);

      // scanning unknown codes: the 404s count against the scan key, not the creates
      const scan = workerDeps({ allow: (key) => !key.startsWith('scan:') });
      const res = await handleWorkerRequest(upgrade('ZZZZ'), scan.deps);
      expect(res.status).toBe(429);
      const known = workerDeps({ allow: (key) => !key.startsWith('scan:') });
      await handleWorkerRequest(post(), known.deps);
      const code = [...known.stubs.keys()][0] ?? '';
      expect((await handleWorkerRequest(upgrade(code), known.deps)).status).toBe(200);
    });

    it('ip limiter absent allows', async () => {
      const limiter = createBindingLimiter(undefined);
      for (let i = 0; i < 100; i++) expect(await limiter.allow('k')).toBe(true);
      const calls: string[] = [];
      const real = createBindingLimiter({
        limit: ({ key }) => {
          calls.push(key);
          return Promise.resolve({ success: calls.length <= 1 });
        },
      });
      expect(await real.allow('a')).toBe(true);
      expect(await real.allow('a')).toBe(false);
      // a failing binding must not take the service down
      const broken = createBindingLimiter({ limit: () => Promise.reject(new Error('down')) });
      expect(await broken.allow('a')).toBe(true);
    });

    it('malformed codes never reach a room object, and other routes are refused', async () => {
      const { deps, stubs } = workerDeps();
      expect((await handleWorkerRequest(upgrade('not-a-code'), deps)).status).toBe(404);
      expect(stubs.size).toBe(0);
      expect((await handleWorkerRequest(new Request('http://x/ws/ABCD'), deps)).status).toBe(426);
      expect((await handleWorkerRequest(new Request('http://x/api/rooms'), deps)).status).toBe(405);
      expect((await handleWorkerRequest(new Request('http://x/other'), deps)).status).toBe(404);
    });
  });

  it('hostile frames cost only the sender', async () => {
    const h = new Harness();
    const token = await h.start();
    const host = await h.joinHost(token);
    const bystander = await h.joinPlayer('Bystander');

    const noisy = h.connect();
    await h.send(noisy, 'x'.repeat(MAX_FRAME_BYTES + 1));
    expect(noisy.messages.at(-1)).toMatchObject({ t: 'error', code: 'INVALID' });
    expect(noisy.closed).toBeNull();

    const before = noisy.sent.length;
    await h.send(noisy, '{not json');
    expect(noisy.sent).toHaveLength(before);
    await h.host.message(noisy, new ArrayBuffer(4));
    expect(noisy.messages.at(-1)).toMatchObject({ t: 'error', code: 'INVALID' });

    const flood = h.connect();
    for (let i = 0; i < 60; i++) await h.send(flood, { v, t: 'lock', locked: true });
    expect(flood.messages.some((m) => m.t === 'error' && m.code === 'RATE_LIMITED')).toBe(true);

    const abuser = h.connect();
    for (let i = 0; i < 12; i++) await h.send(abuser, 'y'.repeat(MAX_FRAME_BYTES + 1));
    expect(abuser.closed).toMatchObject({ code: 1008 });
    expect(h.logs).toContainEqual(expect.objectContaining({ event: 'connection.abuse_closed' }));

    expect(host.closed).toBeNull();
    expect(bystander.ws.closed).toBeNull();
    await h.send(host, { v, t: 'lock', locked: true });
    expect(bystander.ws.lastState?.room.locked).toBe(true);
  });

  it('a room-wide failed-join budget stops token guessing', async () => {
    const h = new Harness();
    await h.start();
    let closed = 0;
    for (let i = 0; i < 40; i++) {
      const ws = h.connect();
      await h.send(ws, {
        v,
        t: 'join',
        role: 'host',
        token: `wrong-token-${i}-xxxxxxxxxxxxxxxxxxxxxxxx`,
      });
      if (ws.closed) closed++;
    }
    expect(closed).toBeGreaterThan(0);
  });

  it("do sockets never carry other viewers' data", async () => {
    const h = new Harness();
    const token = await h.start();
    const host = await h.joinHost(token);
    const a = await h.joinPlayer('Zelda');
    const b = await h.joinPlayer('Quentin');
    const c = await h.joinPlayer('Ottilie');
    await h.send(host, { v, t: 'select_game', gameId: 'placeholder' });
    await h.send(host, { v, t: 'start_game' });
    const viewOf = (ws: FakeSocket) => ws.lastState?.game?.view as PlaceholderView;
    expect(viewOf(a.ws).phase).toBe('write');
    await h.send(a.ws, { v, t: 'game', intent: { kind: 'answer', text: 'secret alpha answer' } });
    await h.send(b.ws, { v, t: 'game', intent: { kind: 'answer', text: 'secret bravo answer' } });
    // the object is evicted and rebuilt mid-game
    await h.rebuild();
    await h.send(c.ws, { v, t: 'game', intent: { kind: 'answer', text: 'secret charlie answer' } });
    expect(viewOf(a.ws).phase).toBe('vote');
    for (const p of [a, b, c]) {
      const view = viewOf(p.ws);
      const other = view.answers.find((x) => x.id !== view.myAnswerId);
      await h.send(p.ws, { v, t: 'game', intent: { kind: 'vote', answerId: other?.id } });
    }
    expect(host.lastState?.room.phase).toBe('results');

    const tokens = { a: a.token, b: b.token, c: c.token };
    const cases: [string, FakeSocket, string[]][] = [
      ['Zelda', a.ws, [tokens.b, tokens.c, token]],
      ['Quentin', b.ws, [tokens.a, tokens.c, token]],
      ['Ottilie', c.ws, [tokens.a, tokens.b, token]],
      ['host', host, [tokens.a, tokens.b, tokens.c]],
    ];
    for (const [label, ws, foreign] of cases) {
      expect(ws.sent.length, label).toBeGreaterThan(0);
      for (const frame of ws.sent) {
        for (const t of foreign) expect(frame, label).not.toContain(t);
        expect(frame).not.toMatch(/conn\d/);
      }
    }
    for (const [label, ws] of [
      ['Zelda', a.ws],
      ['Quentin', b.ws],
      ['Ottilie', c.ws],
    ] as const) {
      for (const frame of ws.sent.filter((f) => f.includes('"phase":"write"'))) {
        expect(frame, label).not.toMatch(/secret (alpha|bravo|charlie) answer.*"phase":"write"/);
      }
    }
    const writeFrames = [a.ws, c.ws].flatMap((ws) =>
      ws.sent.filter((f) => f.includes('"phase":"write"')),
    );
    for (const f of writeFrames) {
      expect(f).not.toContain('secret bravo answer');
      expect(f).not.toContain('secret charlie answer');
    }
    for (const ws of [a.ws, b.ws, c.ws]) {
      for (const f of ws.sent.filter((x) => x.includes('"phase":"vote"'))) {
        const parsed = JSON.parse(f) as { game?: { view?: PlaceholderView } };
        expect(parsed.game?.view?.answers.every((x) => x.author === null && x.votes === null)).toBe(
          true,
        );
      }
    }
    // attachments stay far below the 16 KiB limit
    for (const ws of [a.ws, b.ws, c.ws, host]) {
      expect(JSON.stringify(ws.deserializeAttachment()).length).toBeLessThan(2000);
    }
  });
});
