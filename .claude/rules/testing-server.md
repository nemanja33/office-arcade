---
paths:
  - "**/*.test.ts"
  - "games/*/server/**"
  - "packages/server/**"
---

# Server testing

- Vitest. Rules are pure and deterministic: inject `ctx.now` and `ctx.rng` with a seed so tests never depend on time or randomness.
- Test first: turn each acceptance criterion into a failing test, then implement.
- **Leak test per game and per viewer role:** assert `viewFor` output contains none of the hidden fields. Add the test when you add the field.
- **Protocol tests:** each message schema accepts valid input and rejects malformed, oversized and out-of-phase input.
- **Simulation tests** for tick games: run N ticks with scripted inputs and a seed; assert scores, eliminations, laps.
- **Serialization test:** a state round-trips through `JSON.stringify`/`parse` and the game continues identically (guards against hibernation bugs).
- Adapters: test the Node adapter in unit tests; DO-specific behaviour (hibernation, alarms) is checked with `wrangler dev` and the e2e smoke test. Using `@cloudflare/vitest-pool-workers` is an ask-first dependency.
- Never delete or skip a failing test to get green. Flaky tests are bugs.
- Full strategy: `docs/TESTING.md`.
