---
id: 0017
title: Durable Object adapter core (hibernation, attachments, alarms)
role: platform-engineer
status: review
owner: claude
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
- What changed: `packages/server/src/adapters/do/`: `room-host.ts` (`RoomHost`: all DO logic, no `cloudflare:workers` import, so it is testable with a faked `DurableObjectState`), `room-durable-object.ts` (`Room extends DurableObject`, delegates only, ~60 lines), `router.ts` (`handleWorkerRequest`: `POST /api/rooms`, `/ws/:code`), `worker.ts` (default export + `Room` re-export), `env.ts` (bindings type, `createRoomEnv`), `ip-limiter.ts` (`IpLimiter`, `createBindingLimiter`), `room-store.ts` (`RoomStore`, in-memory JSON-round-trip store), `cloudflare-workers.d.ts` (minimal hand-written runtime types), `do-adapter.test.ts` (13 tests). `scripts/smoke-ws.ts`. `wrangler.jsonc`.
- Docs read (2026-12-20, `dateModified` as shown on each page): https://developers.cloudflare.com/durable-objects/best-practices/websockets/ (2026-12-18), /durable-objects/api/state/, /durable-objects/api/alarms/, /durable-objects/api/base/, /durable-objects/get-started/, /durable-objects/platform/limits/, /durable-objects/platform/pricing/, https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/. Facts used: hibernation via `ctx.acceptWebSocket`; attachments max 16,384 bytes; one alarm per object; `ratelimits` binding with `period` 10 or 60 and counts that are per location and eventually consistent; RPC methods on the stub; `getByName`.
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0. `wrangler dev --port 8787` then `tsx scripts/smoke-ws.ts` against the real local workerd: created room, host + Ana + Bea got `welcome` and `state` (output pasted above in the run; Ana's token is redacted by the script), host saw both players, unknown code refused, `smoke ok`. `grep -n 'secret\|token' packages/server/wrangler.jsonc` is empty.
- Tests present: `accepts sockets through the hibernation API and auto-answers ping`, identity from the attachment after rebuild, `alarm() calls handleAlarm and re-arms or clears`, `unknown code not created`, `create retries on collision`, `ip limiter rejects over limit`, `ip limiter absent allows`, `hostile frames cost only the sender`, a room-wide failed-join budget, `do sockets never carry other viewers' data` (3 players, the object rebuilt mid-game), plus worker routing.
- Decisions and deviations:
  1. Runtime types are hand-written (`cloudflare-workers.d.ts`) rather than from `wrangler types` or `@cloudflare/workers-types` (not approved; wrangler's generated runtime globals clash with Node typings used by the Node adapter and Vitest). They cover only what the adapter touches.
  2. `wrangler.jsonc` has the `ROOMS` binding, migration `v1` (`new_sqlite_classes: ["Room"]`) and the `IP_LIMITER` rate-limit binding (limit 20 per 60 s, namespace 1001), as the ticket approved. I also added `"tsconfig": "tsconfig.json"`: without it, wrangler's bundler could not resolve `@office-arcade/shared` from `games/**`, which sit outside this package (a real failure seen in `wrangler dev`). This extra key is not in the ticket; please confirm.
  3. `eslint.config.js` (outside `touches`): added a narrow override allowing the default export in `**/adapters/do/worker.ts`, because the Workers runtime requires it.
  4. The compatibility date is 2026-12-20 (today). The docs pages give no recommended date.
  5. No join timeout in the DO: it would need a timer, and `setTimeout` is forbidden because it blocks hibernation. A never-joined socket holds no state and costs nothing while hibernating; a later ticket could fold join deadlines into the single alarm.
  6. The failed-join limiter is in memory per object instance, so it resets if the object is evicted; it is a cheap guard on top of the Worker's per-IP limit.
  7. The `IP_LIMITER` binding counts per Cloudflare location and is eventually consistent, so it blunts scanning but is not an exact global cap. Unknown-code probes still wake a Room object once (to ask), after which the 404 counts against `scan:<ip>`; malformed codes are refused in the Worker before any object is touched.
  8. The frame pipeline is duplicated from the Node adapter (it cannot live in `room/` or `lib/` under this ticket's `must_not_touch`). Follow-up: extract a shared pipeline helper.
  9. **This DO uses the in-memory store and must not be deployed before 0018.** The class is `Room`; `RoomStore` is the seam.
  10. Alarm errors are caught and a retry is scheduled 5 s later instead of throwing, to avoid replaying a failing step through the runtime's backoff.
- Follow-up tickets proposed: extract the shared frame pipeline for both adapters; add join deadlines to the single alarm.
