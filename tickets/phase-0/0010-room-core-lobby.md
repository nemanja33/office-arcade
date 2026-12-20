---
id: 0010
title: Room core: lobby, players, reconnect, kick, lock
role: platform-engineer
status: review
owner: claude
size: M
depends_on: [0005, 0006, 0007, 0008, 0009]
touches:
  - packages/server/src/room/room.ts
  - packages/server/src/room/room-state.ts
  - packages/server/src/room/lobby.ts
  - packages/server/src/room/room-env.ts
  - packages/server/src/room/index.ts
  - packages/server/src/room/room.test.ts
  - packages/server/src/room/lobby.test.ts
must_not_touch:
  - packages/shared/**
  - packages/server/src/adapters/**
  - packages/server/src/lib/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/ARCHITECTURE.md
  - docs/SECURITY-AND-MODERATION.md
  - .claude/rules/server-security.md
  - .claude/rules/protocol-and-validation.md
  - .claude/rules/durable-objects.md
  - .claude/rules/testing-server.md
---

## Goal
A platform-free room that accepts joins by code, tracks host and players, issues private reconnect tokens, and supports kick, lock, capacity and game selection, as pure functions over JSON state so a hibernating Durable Object and a Node process run identical code.

## Context
- Reducer style, not a class with fields (hibernation wipes fields): `createRoom(env, {code}) -> {state, hostToken}`; `handleMessage(state, conn, msg, env) -> RoomResult`; `handleDisconnect(state, conn, env) -> RoomResult`. `RoomResult = { state, sends: {to: ConnectionId, msg: ServerMessage}[], close: {conn, reason}[], bind?: {conn, identity: {kind:'host'}|{kind:'player', id}} }`. `conn = {id: ConnectionId, identity: Identity | null}`; the adapter stores `identity` in the socket attachment after a `bind`. 0011 extends `RoomResult` additively with timers; 0014 adds game routing via the `onGameMessage` seam below.
- `RoomEnv` (injected, in `room-env.ts`): `clock`, `rng`, `newId()`, `newToken()` (crypto-strength, supplied by adapters; not `Math.random`), `filter` (from 0009), `config { maxPlayers = 12, seatHoldMs = 60000 }`, `manifests`.
- Join rules (the product decisions made here, record them in the handoff): new players may join only while `phase = 'lobby'`; a valid token reconnects at any time. Duplicate names (case-insensitive after normalization) are rejected `INVALID`; locked -> `FORBIDDEN`; full -> `FULL`; not in lobby -> `PHASE`. The host joins only with the `hostToken`; a second host connection replaces the first (old one is closed).
- Only the host may `kick`, `lock`, `select_game`; non-host -> `FORBIDDEN`. `select_game` accepts only ids in `GAME_MANIFESTS`, only in lobby. A kicked player receives `kicked`, is closed, and their token stops working.
- Seam for later tickets: messages the lobby does not own (`start_game`, `end_game`, `back_to_lobby`, `game`) go to an injectable `env.onGameMessage` that defaults to returning `error PHASE`. 0014 implements it. Leave the hook, do not implement game logic.
- Seat expiry on disconnect is 0011. Here a disconnect only sets `connected = false` and broadcasts.
- Every state change increments `state.seq` and broadcasts a `state` message to all bound connections.

## Non-goals
- No game start, no timers, no alarms, no bots, no sockets. No IP limiting (adapters). Per-connection rate limiting is wired by adapters with 0008, not here.

## Acceptance criteria
- [ ] When two players join with different names, then both receive `welcome` (with their own token only) and everyone receives a `state` listing both. Proof: `pnpm --filter @office-arcade/server test -- room` test `join and broadcast`.
- [ ] When a player reconnects with a valid token, then the seat is reused, `connected` flips, and the player gets `welcome` and the current `state`; an invalid or kicked token is `NOT_FOUND`/`FORBIDDEN` as documented in the handoff. Proof: test `reconnect with token`.
- [ ] Join errors: locked -> `FORBIDDEN`, 13th player -> `FULL`, duplicate name -> `INVALID`, banned name -> `INVALID`, after start (phase not lobby) without token -> `PHASE`, unknown message from a non-bound connection -> `FORBIDDEN`. Proof: parameterised test `join errors`.
- [ ] Host-only: kick, lock and select_game from a player are `FORBIDDEN` and change nothing; from the host they work, and `select_game` with an unknown id is `INVALID`. Proof: tests `host only controls`, `select game validates id`.
- [ ] Leak test: for 3 players + host, serialize every `sends[].msg` across a scripted session; assert no token other than the recipient's own `welcome.token`, no `hostToken`, and no connection ids appear anywhere. Proof: test `room never leaks tokens`.
- [ ] State is JSON-serializable: after every step `assertJsonRoundTrip(state)` passes and continuing from the parsed copy yields identical results. Proof: test `room state round trips`.
- [ ] Platform-free: no `ws`, `cloudflare:*`, `node:*` imports in `room/` (lint rule from 0001 enforces). Proof: `pnpm lint`.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Tokens are compared in constant time where practical. Store tokens only in room state, never in views or logs. Keep `lobby.ts` for lobby rules and `room.ts` as the dispatcher so 0011 and 0014 add files rather than rewrite these.

## Verification commands
- `pnpm --filter @office-arcade/server test -- room`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed: `packages/server/src/room/` : `room-state.ts` (`RoomState`, `PlayerRecord`, `Conn`, `Identity`, `RoomResult`, `buildRoomView`, `errorMessage`), `room-env.ts` (`RoomEnv`, `RoomConfig`, `DEFAULT_ROOM_CONFIG` 12 players / 60 s seat hold, `GameMessageHandler` seam), `lobby.ts` (join, kick, lock, select_game, lobby disconnect, `commit` broadcast helper, `tokensEqual`), `room.ts` (`createRoom`, `handleMessage` dispatcher, `handleDisconnect`), `index.ts`, tests `room.test.ts` (23 tests incl. parameterised `join errors`), `lobby.test.ts`, and a test helper `test-session.ts` (a fake adapter: tracks identities, applies `bind` and `close`, records every send).
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` green (server 60 tests). Named tests present: `join and broadcast`, `reconnect with token`, `join errors`, `host only controls`, `select game validates id`, `room never leaks tokens`, `room state round trips`. No `ws`, `cloudflare:*` or `node:*` imports in `room/`.
- Product decisions made here: new players join only in `lobby`; a valid token reconnects in any phase, also while locked. Join check order for a new player: `PHASE` (not lobby) -> `FORBIDDEN` (locked) -> `FULL` (players >= `maxPlayers`, bots included) -> `INVALID` (missing, banned, reserved or duplicate name; duplicates are case-insensitive after normalization). Unknown token (never issued, or the player was kicked) is `NOT_FOUND`; kicking deletes the player and token, and frees the name. Host join without or with a wrong `hostToken` is `FORBIDDEN`; a new host connection replaces and closes the old one (`reason: 'replaced'`); the host `welcome` has `playerId: null` and no token. Same rule for a player reconnecting while an older socket is open. A bound connection sending `join` again is `INVALID`; an unbound connection sending anything else is `FORBIDDEN`. Kick of an unknown player is `NOT_FOUND`. `lock` and `select_game` that change nothing are silent no-ops (no seq bump). `select_game` is host only, lobby only (`PHASE` otherwise), id must be in `env.manifests` (`INVALID`). Messages `start_game`, `end_game`, `back_to_lobby`, `game` go to `env.onGameMessage`, default `error PHASE`.
- Decisions and deviations: (1) `RoomState.connections` stores bound `{id, identity}` pairs because a pure reducer needs the recipient list; this duplicates the socket attachments (adapters keep both in step through `bind` and `close`). (2) `RoomResult.bind` is a single binding, which is enough because one message binds at most one connection. (3) A stale or already-replaced connection's `handleDisconnect` is a no-op, so replacing a socket never marks a player disconnected. (4) `state` messages carry `game: null` for now; 0014 builds per-viewer game views. (5) Added `test-session.ts`, which is not in `touches`; it is a test-only helper and 0011/0014 tests can reuse it. (6) Time-to-live of idle rooms and seat expiry are not here (0011, 0018). (7) Per-connection rate limiting and violation counting are adapter work.
- Follow-up tickets proposed: none.
