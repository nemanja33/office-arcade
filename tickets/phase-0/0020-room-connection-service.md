---
id: 0020
title: RoomConnection service
role: angular-engineer
status: review
owner: claude
size: M
depends_on: [0003, 0005]
touches:
  - packages/web/src/app/core/**
must_not_touch:
  - packages/shared/**
  - packages/server/**
  - packages/web/src/app/features/**
  - packages/web/src/styles/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/web/CLAUDE.md
  - docs/ARCHITECTURE.md
  - .claude/rules/realtime-and-services.md
  - .claude/rules/signals-and-templates.md
  - .claude/rules/testing-web.md
  - .claude/rules/protocol-and-validation.md
---

## Goal
One service owns the WebSocket, the reconnect token, backoff and the latest room view as signals, so pages and games only read signals and call `send`, and a phone that locks its screen rejoins seamlessly.

## Context
- The only code that opens a WebSocket. Abstract class (also the DI token) `RoomConnection` with a real `WebSocketRoomConnection` and a `FakeRoomConnection` in `core/testing/` (settable signals, records sent messages) used by every other web ticket's tests.
- API: `connect({code, role: 'host'|'player', name?})`, `disconnect()`, `send(message)` (typed from `@office-arcade/shared`), signals `status` (`idle|connecting|open|reconnecting|closed|kicked|rejected`), `room` (the `RoomView | null`), `game` (`{id, view: unknown} | null`), `you` (`{playerId|null, role}`), `lastError` (the typed code only), plus `RoomApi.createRoom()` (`POST /api/rooms`).
- Token storage: `localStorage` key `office-arcade:<code>:<role>` for the token (host token stored right after `createRoom`); wrapped in a tiny injectable `TokenStore` so tests use memory. Never log tokens. Reading tokens must tolerate storage being unavailable.
- Inbound frames: size-guard, parse with the shared server-frame schemas, drop and `console.warn` (dev only) on invalid. Outbound messages validated with client schemas in dev.
- Reconnect: exponential backoff with jitter (base 500 ms, cap 10 s, reset on a successful `state`), immediate retry on `online` and `visibilitychange -> visible`; always re-sends `join` with the stored token; the server replays the current view, so handle repeated `welcome`/`state` and ignore `state` with `seq` lower than the last seen. No retry after `kicked` or on `NOT_FOUND`/`FULL`/`FORBIDDEN` join rejection (`status = rejected`, `lastError` set).
- Keepalive: send the `ping` text frame every 25 s while open (client-driven, answered by platform auto-response); this is not game logic.
- Config: `core/config.ts` provides `apiBaseUrl` and `wsBaseUrl` defaults derived from `location` (same origin; the dev proxy is 0028).
- Injectable seams for tests: WebSocket factory, timers/scheduler, `TokenStore`, `Visibility/Online` event source.

## Non-goals
- No UI. No game-specific parsing of `game.view`. No lobby/phase logic beyond exposing `room`.

## Acceptance criteria
- [ ] When `connect` is called, a `join` with the stored token (or name) is sent on open and `welcome` + `state` update `you`, `room`, `game`, `status = open`. Proof: `pnpm --filter @office-arcade/web test -- room-connection` test `joins and exposes view` with a fake socket.
- [ ] When the socket drops, `status` becomes `reconnecting`, retries follow the backoff schedule (assert delays with fake timers, jitter seeded or bounded), a retry re-sends the token, and the replayed `state` restores signals. Proof: tests `backoff schedule`, `rejoins with token`.
- [ ] `visibilitychange -> visible` and `online` trigger an immediate attempt when not open; no attempt while the page is hidden other than a scheduled one. Proof: test `reconnects on wake`.
- [ ] `kicked` stops retries and clears the token; join `NOT_FOUND`/`FULL`/`FORBIDDEN` set `status = rejected` with the code and stop retries. Proof: tests `kicked is final`, `rejection is final`.
- [ ] Out-of-order `state` (lower `seq`) is ignored; invalid or unknown frames are dropped without throwing. Proof: tests `stale state ignored`, `bad frames dropped`.
- [ ] Tokens are persisted and never appear in `console` calls or signals. Proof: test spying on `console.*` while running a session; the `FakeRoomConnection` is exported and used in one example component test. Proof: test `fake connection works in TestBed`.
- [ ] No `setInterval` except the keepalive; no WebSocket opened outside this service. Proof: `grep -rn 'new WebSocket' packages/web/src games` shows only the factory in `core/`.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Zoneless: update signals from socket callbacks directly; no `NgZone`. Keep files small: `room-connection.ts` (abstract), `web-socket-room-connection.ts`, `backoff.ts`, `token-store.ts`, `room-api.ts`.

## Verification commands
- `pnpm --filter @office-arcade/web test -- core`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed (`packages/web/src/app/core/`): `room-connection.ts` (abstract class and DI token, types), `web-socket-room-connection.ts` (the real service), `backoff.ts`, `token-store.ts` (`TokenStore`, `LocalTokenStore`, `MemoryTokenStore`), `room-api.ts` (`RoomApi.createRoom()`), `platform.ts` (injectable socket factory, scheduler, page events, random, fetch), `config.ts` (`APP_CONFIG`, same-origin defaults), `provide-room-connection.ts`, `testing/fake-room-connection.ts` (`FakeRoomConnection`), `testing/manual-platform.ts` (fake socket, virtual-time scheduler, fake page events), `room-connection.spec.ts` (24 tests).
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0 (web: 32 tests). `grep -rn 'new WebSocket' packages/web/src games` finds only the factory in `core/platform.ts` (and its doc comment); the only `setInterval` is the keepalive. Named tests present: `joins and exposes view`, `backoff schedule`, `rejoins with token`, `reconnects on wake`, `kicked is final`, `rejection is final`, `stale state ignored`, `bad frames dropped`, `tokens are persisted and never appear in console calls or signals`, `fake connection works in TestBed`.
- Decisions and deviations:
  1. `status` becomes `open` on `welcome` (not on socket open), so pages never see `open` before the server has admitted the client.
  2. Backoff: 500 ms doubling to a 10 s cap with "equal jitter" (between half and all of the step), reset when a `state` arrives. `online` and `visibilitychange -> visible` retry immediately only while not open and only if the page is visible; the already scheduled timer still fires while hidden.
  3. Rejection rules: `NOT_FOUND`, `FULL`, `FORBIDDEN` in reply to `join` (or before the connection is open) set `rejected` and stop retrying; the stored token is cleared except for `FULL` (the seat may still be theirs later). Other errors only set `lastError`. A host with no stored token is rejected as `FORBIDDEN` before anything is sent.
  4. A browser hides the HTTP status of a refused upgrade, so an unknown code looks like a connection that never opens. If a first connection (never welcomed) fails to open 4 times in a row, the service sets `rejected` with `NOT_FOUND`. A phone that is simply offline during its first connect would also hit this after about 4 tries; acceptable for Phase 0, flagged for the join page (0021) to word carefully.
  5. Keepalive: client `ping` every 25 s while a socket is open (never when none). `pong` frames are ignored before parsing.
  6. Outgoing messages are validated against the client schema in dev mode only, and dropped with a warning that names only the message type.
  7. `provideRoomConnection()` exists in `core/` but is not added to `app.config.ts` (outside this ticket's `touches`); 0021 or whoever first needs it must add it to the app providers.
  8. The service is not `providedIn: 'root'` on purpose: the abstract class is the token, so tests swap in `FakeRoomConnection`.
- Follow-up tickets proposed: none.
