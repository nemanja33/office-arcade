---
id: 0029
title: End-to-end: three browsers play the placeholder game
role: qa-engineer
status: todo
owner:
size: M
depends_on: [0016, 0026, 0027, 0028, 0015]
touches:
  - packages/web/e2e/**
  - packages/web/playwright.config.ts
  - package.json
must_not_touch:
  - packages/web/src/**
  - packages/server/src/**
  - packages/shared/**
  - games/**
  - docs/**
read_first:
  - CLAUDE.md
  - docs/TESTING.md
  - packages/web/CLAUDE.md
  - .claude/rules/testing-web.md
  - .claude/rules/accessibility.md
  - .claude/rules/ui-verification.md
  - docs/games/reply-all.md
---

## Goal
One automated test proves the platform: a host creates a room, three players join from separate browser contexts, they play the placeholder game to results, one player drops and reconnects mid-game, and every screen passes axe.

## Context
- Playwright config from 0003 is extended: `webServer` starts the Node adapter and the web dev/build per `E2E_TARGET=node|wrangler` (default `node`; `wrangler` target runs against `wrangler dev` for adapter parity). Root script `test:e2e` runs the web package's `test:e2e`. Run on chromium; the install command is documented in the handoff.
- You write tests only (role rule). If the app has a bug, set this ticket back with exact evidence and propose a follow-up ticket; do not edit app code.
- Mobile contexts use a 375x667 viewport with touch; the host context uses 1440x900.
- The placeholder ends phases early when everyone acts, so the whole flow takes seconds; do not rely on long sleeps (use web-first assertions).
- Reconnect: simulate with `context.setOffline(true)` then back online (and a variant with `page.reload()`); the player must return to the same seat and phase without re-entering a name.
- Leak check at the wire: capture WebSocket frames per player page (`page.on('websocket')`) and assert, during the vote phase, none contains the author names of answers and none contains another player's token.

## Non-goals
- No cross-browser matrix (chromium only), no deployed-URL smoke (that belongs to 0031), no CI job (propose it as a follow-up).

## Acceptance criteria
- [ ] When the scenario runs, then: host creates a room from `/`, sees the code and QR, 3 players join by code and name, host selects `placeholder` and starts, all three submit and vote, results appear on host and phones, scores sum correctly for the scripted votes. Proof: `pnpm test:e2e` passes (paste output).
- [ ] A player goes offline mid-vote and returns: they are back in the same phase with their prior submission intact and the game still finishes. Proof: test `reconnects mid-game`.
- [ ] axe runs with zero violations on: join page, host lobby, phone name entry, phone waiting, phone write, phone vote, host write/vote, results (host and phone). No suppression of rules. Proof: tests `axe on every screen`.
- [ ] Every `button` on every visited screen has non-empty visible text (no icon-only controls). Proof: test `no icon-only controls`.
- [ ] Wire leak check as described passes; also assert a kicked player lands on the kicked screen and cannot rejoin with the old token. Proof: tests `no leaks on the wire`, `kick is final`.
- [ ] The test is not flaky: 5 consecutive runs pass, without retries configured to hide failures. Proof: output of 5 runs.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Prefer role/label locators. Put reusable page actions in `e2e/support/`. Screenshots at each phase go to the handoff (host 1440, phone 375).

## Verification commands
- `pnpm --filter @office-arcade/web exec playwright install chromium`
- `pnpm test:e2e`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
