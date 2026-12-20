---
paths:
  - "games/**"
---

# Rules for game code

- A game is a `GamePlugin` (see `docs/ARCHITECTURE.md`): `server/` rules (plain TS, tests) and `web/` Angular standalone host and phone views (`host.ts`, `phone.ts`; see `packages/web/CLAUDE.md`). Read `docs/games/<name>.md` and the matching mock in `mocks/` first; match them.
- Server code in `server/` must not import `@angular/*`. Web code in `web/` must not contain game rules: it renders the view the server sent and emits intents.
- Canvas/realtime views (cursor, race, physics) draw on a canvas with `requestAnimationFrame` and interpolate server state; UI chrome stays in templates. Angular details: `.claude/rules/realtime-and-services.md`.
- Game state must be plain JSON (it is persisted and rebuilt after hibernation). Details: `packages/server/CLAUDE.md`.
- Never import another game. Shared needs go to `packages/shared` through a ticket and a `docs/DECISIONS.md` entry.
- Rules are pure functions of state. No network, no `Date.now()`, no `Math.random()` directly: use the injected `ctx.now` and `ctx.rng` so tests are deterministic.
- All outgoing data goes through `viewFor`. Add a test proving hidden fields never appear in other viewers' views.
- Validate every intent (phase, player, target, size). Never trust the client.
- User text goes through the moderation helper before storing or showing.
- Provide a bot policy so the game works with 2 humans.
- Verify host and phone views in a browser at 375 / 768 / 1440 px.
