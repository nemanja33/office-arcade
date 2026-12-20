import { InjectionToken } from '@angular/core';

export interface AppConfig {
  /** Origin of the HTTP API, no trailing slash. */
  readonly apiBaseUrl: string;
  /** Origin of the WebSocket endpoint (`ws:` or `wss:`), no trailing slash. */
  readonly wsBaseUrl: string;
}

/** Same origin as the page; the dev proxy (0028) makes this work locally too. */
export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG', {
  providedIn: 'root',
  factory: () => {
    const { origin, protocol, host } = globalThis.location;
    return { apiBaseUrl: origin, wsBaseUrl: `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}` };
  },
});
