# Testing

Agents test first and prove with commands. See ticket rules in `docs/TICKETS.md`.

## Layers
- **Unit (Vitest):** game rules, room logic, schemas, bots. Rules are pure and deterministic: inject `ctx.now` and `ctx.rng`. This is where most tests live.
- **Leak tests (required for every game):** for each viewer role, assert `viewFor` output contains none of the hidden fields (roles, secret votes, unrevealed text, which entities are human). Fail if a new hidden field is added without a test.
- **Protocol tests:** every message schema accepts valid input and rejects malformed, oversized and out-of-phase input.
- **Simulation tests:** tick-based games run N ticks with scripted inputs and a seed; assert outcomes (scores, eliminations, laps).
- **Component tests:** Angular components render the view they are given and emit the right intents; no game rules.
- **E2E (Playwright):** create room, 3 browser contexts join, play a short game, reconnect one player mid-game, assert results. Runs against the Node adapter locally; a smoke test runs against the deployed worker.
- **Manual/browser verification:** UI changes are checked at 375, 768, 1440 px with screenshots (see `docs/DESIGN.md`).

## Rules
- Test behaviour, not implementation. No snapshots of large DOM.
- Never delete or skip a failing test to get green; fix it or block the ticket.
- Flaky tests are bugs: fix or quarantine with a ticket, not a retry loop.
- Load/soak: before public launch, simulate many rooms with bot clients and record per-room CPU and memory.
