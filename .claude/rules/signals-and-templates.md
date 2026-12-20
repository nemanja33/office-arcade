---
paths:
  - "packages/web/**/*.ts"
  - "packages/web/**/*.html"
  - "games/*/web/**"
---

# Signals and templates

- Signals for all component and service state. `computed()` for derived values, `linkedSignal()` when a value resets from another signal, `effect()` only for side effects outside the template (never to set other signals as a workaround).
- The server's filtered view is the single source of truth. Never copy it into a second mutable store; derive with `computed()`.
- Native control flow: `@if`, `@for` (always with a stable `track`, e.g. player id), `@switch`. `@defer` for heavy, non-critical parts. No `*ngIf`/`*ngFor`.
- No function calls in templates for non-trivial work; use `computed()`.
- Prefer `async`-free templates: read signals directly. If RxJS is needed (sockets, timers), convert at the edge with `toSignal`/`toObservable`.
- Handle loading, error, empty and success states for every view, plus reconnecting and waiting-for-host.
- Never hide secrets with `@if` or CSS. If it is in the payload it leaked.
- Bind classes and styles with `[class.x]` / `[style.x]`, not `ngClass`/`ngStyle`.
