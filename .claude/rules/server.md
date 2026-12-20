---
paths:
  - "packages/server/**"
  - "packages/shared/**"
---

# Rules for server and shared code

- Room and game logic is platform-free TypeScript. Only files under `adapters/` may import Cloudflare or `ws` APIs.
- One Room = one actor. No cross-room state, no module-level mutable state shared between rooms.
- Every inbound message is parsed with a `zod` schema from `packages/shared` before use. Unknown or invalid messages are dropped and counted, never thrown.
- Timers and ticks are owned by the room. Clients only render the phase they receive.
- Changing a schema or `GamePlugin` is an interface change: needs its own ticket and a `docs/DECISIONS.md` entry, and every game must still typecheck.
- Never log player-provided text unescaped, secrets, or reconnect tokens.
- Rate limit per connection (message rate, payload size, intents per phase). See `docs/SECURITY-AND-MODERATION.md`.
