---
id: 0017
title: Durable Object adapter core (hibernation, attachments, alarms)
role: platform-engineer
status: todo
owner:
size: M
depends_on: [0014]
touches:
  - packages/server/src/adapters/do/**
  - packages/server/wrangler.jsonc
  - packages/server/scripts/**
must_not_touch:
  - packages/shared/**
  - packages/server/src/room/**
  - packages/server/src/adapters/node/**
  - packages/server/package.json
  - packages/web/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - .claude/rules/durable-objects.md
  - docs/ARCHITECTURE.md
  - docs/SECURITY-AND-MODERATION.md
  - .claude/rules/protocol-and-validation.md
  - .claude/rules/testing-server.md
---

## Goal
The same room code runs inside a Cloudflare Durable Object using the WebSocket Hibernation API: a Worker routes `POST /api/rooms` and `/ws/:code`, the `Room` object accepts hibernatable sockets, keeps per-connection identity in attachments, and drives timers from its single alarm.

## Context
- Read the current Cloudflare Durable Objects docs (WebSockets, Hibernation, Alarms, SQLite storage, `wrangler` config, migrations) before coding; never assert limits or API names from memory. Record the doc URLs and the date checked in the handoff.
- Worker `worker.ts`: `POST /api/rooms` picks a code (0007 + filter predicate 0009), asks the DO stub for `idFromName(code)` to `create`, retries on collision, returns `CreateRoomResponse`; `GET /ws/:code` with `Upgrade: websocket` forwards to the DO; unknown or never-created code -> 404 (the DO must report "not created" without writing storage).
- `RoomDurableObject` class (SQLite-backed, new migration tag `v1` with `new_sqlite_classes` in `wrangler.jsonc`; changing migrations is ask-first, so this ticket is the explicit approval for exactly this one addition): `ctx.acceptWebSocket`, class methods `webSocketMessage/Close/Error`, `serializeAttachment` for `{connId, identity}`, `getWebSockets()` for the live set, `setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'))`, alarm handler calling `handleAlarm`, then `setAlarm(result.alarmAt)` or `deleteAlarm`.
- Persistence is behind a `RoomStore {load(): Promise<RoomState|null>; save(state): Promise<void>}` interface. This ticket provides an in-memory store and unit tests; **0018 provides the real storage-backed store and rehydration. Do not ship or deploy this ticket's DO without 0018.**
- Same per-frame pipeline and per-connection limiter as the Node adapter (0008). Limiter state lives in the attachment (small).
- Per-IP scanning limit (owner delegated the choice; decided: use the Cloudflare Workers Rate Limiting binding, because a stateless Worker cannot keep a global counter and a dedicated counter object adds cost and complexity). In the Worker, apply it to `POST /api/rooms` and to `/ws/:code` requests for unknown codes, behind a small `IpLimiter` interface (fake in tests; no-op when the binding is absent, e.g. plain `wrangler dev`). Verify the current binding name, `wrangler.jsonc` syntax and limits in the Cloudflare docs first and record the URL and date. This ticket is the explicit approval for adding exactly this one binding to `wrangler.jsonc`. Also keep a per-room failed-join limiter inside the DO.
- Types from `wrangler types` (generated file may be committed under `adapters/do/` if the repo convention needs it; say so).
- Do not send server pings on a timer. No `setTimeout` for game or seat timers.
- `scripts/smoke-ws.ts` (Node 22+ built-in `WebSocket` client, no dependency): creates a room against `wrangler dev`, joins host + 2 players, asserts `welcome`/`state`.

## Non-goals
- No storage-backed persistence or rehydration (0018). No deploy, no `wrangler deploy`, no secrets. No static asset hosting.

## Acceptance criteria
- [ ] `pnpm --filter @office-arcade/server dev` (`wrangler dev`) starts, and the smoke script creates a room, joins a host and two players, and prints the received `welcome` and `state` frames. Proof: script output in the handoff.
- [ ] Unit tests with a faked `DurableObjectState` (types from `wrangler types`; `@cloudflare/vitest-pool-workers` is not approved) show: sockets are accepted via the hibernation API, identity is read from the attachment after the object is reconstructed from the store, `alarm()` calls `handleAlarm` and re-arms or clears, ping text is auto-answered without waking handler code. Proof: `pnpm --filter @office-arcade/server test -- do-adapter`.
- [ ] Unknown code -> 404 with no storage writes; creating a code that already exists retries with a new code. Proof: tests `unknown code not created`, `create retries on collision`.
- [ ] Hostile frames behave as in the Node adapter: oversize/invalid/flood/repeat-abuse. Proof: test `hostile frames cost only the sender`.
- [ ] Leak test: with the faked state, a scripted game for 3 players produces per-socket frames none of which contain another viewer's hidden fields or foreign tokens. Proof: test `do sockets never carry other viewers' data`.
- [ ] `wrangler.jsonc` has exactly the Room DO binding and migration `v1`, nothing else; no secrets or `.dev.vars` committed. Proof: `git diff` of the file and `grep -rn 'secret\|token' packages/server/wrangler.jsonc` empty.
- [ ] Repeated `POST /api/rooms` or unknown-code upgrades from one IP are rejected with 429 once the limit is hit; with no binding configured the limiter allows traffic. Proof: tests `ip limiter rejects over limit`, `ip limiter absent allows`.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Keep the DO class under ~150 lines by delegating to the shared room reducers. Tick rooms are out of scope for Phase 0; note any assumption.

## Verification commands
- `pnpm --filter @office-arcade/server test -- do-adapter`
- `pnpm --filter @office-arcade/server dev (then run the smoke script)`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
