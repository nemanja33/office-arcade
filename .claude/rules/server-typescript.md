---
paths:
  - "packages/server/**"
  - "packages/shared/**"
  - "games/*/server/**"
---

# Server TypeScript and layering

- Strict TS, ESM, no `any` (use `unknown` and narrow), named exports. Infer types from zod schemas (`z.infer`), don't duplicate them.
- Layers (down only): `games/*/server` → `shared`; `room` → `shared` + games via the registry; `adapters/*` → everything. Only `adapters/` imports Cloudflare or `ws`. Games never import each other or `@angular/*`.
- Persisted and sent state is plain JSON: no `Map`, `Set`, `Date`, class instances, functions or cycles. A hibernated room is rebuilt from storage, so anything that cannot round-trip through JSON will break in production but pass locally.
- No module-level mutable state; one Room's data must be unreachable from another.
- Determinism: no `Date.now()`, `Math.random()` or `crypto.randomUUID()` in game logic. Use injected `ctx.now`, `ctx.rng`, `ctx.id()`.
- Pure functions for rules (`(state, intent, ctx) => state`). Side effects (send, persist, schedule alarm) are returned as effects or done by the room, not inside rules.
- Interface changes (`GamePlugin`, `GameManifest`, message schemas) need their own ticket and a `docs/DECISIONS.md` entry.
