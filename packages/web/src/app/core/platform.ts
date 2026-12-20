import { InjectionToken } from '@angular/core';

/** The slice of the browser WebSocket the service uses. The only place `new WebSocket` appears. */
export interface SocketLike {
  onopen: (() => void) | null;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  send(data: string): void;
  close(): void;
}
export type SocketFactory = (url: string) => SocketLike;

export const SOCKET_FACTORY = new InjectionToken<SocketFactory>('SOCKET_FACTORY', {
  providedIn: 'root',
  factory: () => (url) => {
    const ws = new WebSocket(url);
    // A thin wrapper keeps the app's code independent of the DOM event types.
    const socket: SocketLike = {
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
      send: (data) => ws.send(data),
      close: () => ws.close(),
    };
    ws.onopen = () => socket.onopen?.();
    ws.onmessage = (event: MessageEvent<unknown>) => socket.onmessage?.({ data: event.data });
    ws.onclose = () => socket.onclose?.();
    ws.onerror = () => socket.onerror?.();
    return socket;
  },
});

/** Timers, injectable so tests can drive time. */
export interface Scheduler {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  setInterval(fn: () => void, ms: number): number;
  clearInterval(id: number): void;
}

export const SCHEDULER = new InjectionToken<Scheduler>('SCHEDULER', {
  providedIn: 'root',
  factory: () => ({
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: (id) => globalThis.clearInterval(id),
  }),
});

/** "The phone woke up or got its network back." */
export interface PageEvents {
  isVisible(): boolean;
  /** Calls `callback` on `online` and when the page becomes visible. Returns an unsubscribe. */
  onWake(callback: () => void): () => void;
}

export const PAGE_EVENTS = new InjectionToken<PageEvents>('PAGE_EVENTS', {
  providedIn: 'root',
  factory: () => ({
    isVisible: () => globalThis.document.visibilityState === 'visible',
    onWake: (callback) => {
      const onVisibility = (): void => {
        if (globalThis.document.visibilityState === 'visible') callback();
      };
      globalThis.addEventListener('online', callback);
      globalThis.document.addEventListener('visibilitychange', onVisibility);
      return () => {
        globalThis.removeEventListener('online', callback);
        globalThis.document.removeEventListener('visibilitychange', onVisibility);
      };
    },
  }),
});

export const RANDOM = new InjectionToken<() => number>('RANDOM', {
  providedIn: 'root',
  factory: () => () => Math.random(),
});

export const FETCH = new InjectionToken<typeof fetch>('FETCH', {
  providedIn: 'root',
  factory: () => (input, init) => globalThis.fetch(input, init),
});
