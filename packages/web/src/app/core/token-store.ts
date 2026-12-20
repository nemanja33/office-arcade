import { Injectable } from '@angular/core';
import type { Role } from '@office-arcade/shared';

/** Where reconnect tokens live. Tokens are secrets: never log them or put them in signals. */
export abstract class TokenStore {
  abstract get(code: string, role: Role): string | null;
  abstract set(code: string, role: Role, token: string): void;
  abstract clear(code: string, role: Role): void;
}

const key = (code: string, role: Role): string => `office-arcade:${code}:${role}`;

/** `localStorage`, tolerating it being missing or throwing (private mode, blocked storage). */
@Injectable({ providedIn: 'root' })
export class LocalTokenStore extends TokenStore {
  get(code: string, role: Role): string | null {
    try {
      return globalThis.localStorage.getItem(key(code, role));
    } catch {
      return null;
    }
  }
  set(code: string, role: Role, token: string): void {
    try {
      globalThis.localStorage.setItem(key(code, role), token);
    } catch {
      // Without storage the session still works; it just cannot survive a page reload.
    }
  }
  clear(code: string, role: Role): void {
    try {
      globalThis.localStorage.removeItem(key(code, role));
    } catch {
      // nothing to clear
    }
  }
}

export class MemoryTokenStore extends TokenStore {
  private readonly map = new Map<string, string>();
  get(code: string, role: Role): string | null {
    return this.map.get(key(code, role)) ?? null;
  }
  set(code: string, role: Role, token: string): void {
    this.map.set(key(code, role), token);
  }
  clear(code: string, role: Role): void {
    this.map.delete(key(code, role));
  }
  get size(): number {
    return this.map.size;
  }
}
