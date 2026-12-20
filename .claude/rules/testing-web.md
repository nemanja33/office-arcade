---
paths:
  - "packages/web/**/*.spec.ts"
  - "games/*/web/**/*.spec.ts"
  - "e2e/**"
---

# Web testing

- Vitest with TestBed (zoneless). Test behaviour: given this view, the component shows X and emits intent Y. No snapshots of large DOM.
- Provide a fake `RoomConnection` exposing signals; never open real sockets in unit tests.
- Playwright e2e: create a room, three browser contexts join, play a short game, reconnect one player, assert results. Include an axe pass on each screen and a "no icon-only controls" check.
- Never delete or skip a failing test to get green. Flaky tests are bugs: fix or quarantine with a ticket.
- Full strategy: `docs/TESTING.md`.
