import type { Provider } from '@angular/core';
import {
  PAGE_EVENTS,
  RANDOM,
  SCHEDULER,
  SOCKET_FACTORY,
  type PageEvents,
  type Scheduler,
  type SocketLike,
} from '../platform';

export class FakeSocket implements SocketLike {
  onopen: (() => void) | null = null;
  onmessage: ((event: { readonly data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  readonly sent: string[] = [];
  closed = false;
  constructor(readonly url: string) {}
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.closed = true;
  }
  /** Test helpers: what the network does. */
  open(): void {
    this.onopen?.();
  }
  receive(data: unknown): void {
    this.onmessage?.({ data });
  }
  receiveMessage(message: object): void {
    this.receive(JSON.stringify(message));
  }
  drop(): void {
    this.onclose?.();
  }
  /** The parsed JSON messages the client sent (pings excluded). */
  get messages(): { t: string; [key: string]: unknown }[] {
    return this.sent.filter((s) => s !== 'ping').map((s) => JSON.parse(s) as { t: string });
  }
}

/** Virtual time: nothing runs until `advance`. */
export class ManualScheduler implements Scheduler {
  now = 0;
  private nextId = 1;
  private readonly timers = new Map<number, { at: number; fn: () => void; every: number | null }>();

  setTimeout(fn: () => void, ms: number): number {
    const id = this.nextId++;
    this.timers.set(id, { at: this.now + ms, fn, every: null });
    return id;
  }
  setInterval(fn: () => void, ms: number): number {
    const id = this.nextId++;
    this.timers.set(id, { at: this.now + ms, fn, every: ms });
    return id;
  }
  clearTimeout(id: number): void {
    this.timers.delete(id);
  }
  clearInterval(id: number): void {
    this.timers.delete(id);
  }
  /** Milliseconds until the next one-shot timer, or null. */
  get nextTimeoutIn(): number | null {
    const due = [...this.timers.values()]
      .filter((t) => t.every === null)
      .map((t) => t.at - this.now);
    return due.length === 0 ? null : Math.min(...due);
  }
  get pendingIntervals(): number {
    return [...this.timers.values()].filter((t) => t.every !== null).length;
  }
  advance(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      const next = [...this.timers.entries()]
        .filter(([, t]) => t.at <= end)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      const [id, timer] = next;
      this.now = timer.at;
      if (timer.every === null) this.timers.delete(id);
      else timer.at += timer.every;
      timer.fn();
    }
    this.now = end;
  }
}

export class FakePageEvents implements PageEvents {
  visible = true;
  private readonly callbacks = new Set<() => void>();
  isVisible(): boolean {
    return this.visible;
  }
  onWake(callback: () => void): () => void {
    this.callbacks.add(callback);
    return () => this.callbacks.delete(callback);
  }
  get listeners(): number {
    return this.callbacks.size;
  }
  /** The page became visible, or the network came back. */
  wake(): void {
    for (const cb of [...this.callbacks]) cb();
  }
}

export interface Harness {
  readonly sockets: FakeSocket[];
  readonly scheduler: ManualScheduler;
  readonly page: FakePageEvents;
  readonly providers: Provider[];
  readonly last: () => FakeSocket;
}

export function createHarness(random: () => number = () => 1): Harness {
  const sockets: FakeSocket[] = [];
  const scheduler = new ManualScheduler();
  const page = new FakePageEvents();
  return {
    sockets,
    scheduler,
    page,
    last: () => {
      const socket = sockets[sockets.length - 1];
      if (!socket) throw new Error('no socket opened yet');
      return socket;
    },
    providers: [
      {
        provide: SOCKET_FACTORY,
        useValue: (url: string) => {
          const socket = new FakeSocket(url);
          sockets.push(socket);
          return socket;
        },
      },
      { provide: SCHEDULER, useValue: scheduler },
      { provide: PAGE_EVENTS, useValue: page },
      { provide: RANDOM, useValue: random },
    ],
  };
}
