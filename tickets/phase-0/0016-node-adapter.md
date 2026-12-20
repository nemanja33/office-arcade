---
id: 0016
title: Node adapter (ws) running the same room
role: platform-engineer
status: review
owner: claude
size: M
depends_on: [0014]
touches:
  - packages/server/src/adapters/node/**
  - packages/server/package.json
  - pnpm-lock.yaml
must_not_touch:
  - packages/shared/**
  - packages/server/src/room/**
  - packages/server/src/adapters/do/**
  - packages/web/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/ARCHITECTURE.md
  - docs/SECURITY-AND-MODERATION.md
  - .claude/rules/protocol-and-validation.md
  - .claude/rules/server-security.md
  - .claude/rules/testing-server.md
---

## Goal
A plain-Node server runs the exact same room code with real WebSockets and the same HTTP create endpoint, so `pnpm --filter @office-arcade/server dev:node` gives a full local backend and e2e tests need no Cloudflare.

## Owner approval
Approved by the owner (2026-12-20): add `ws` and `@types/ws` to `packages/server`. `tsx` may be added as a dev dependency only if Node's native TypeScript type stripping cannot run the workspace code (aliases, extensionless imports); record why native stripping failed in the handoff. Nothing else may be added.

## Context
- `pnpm-lock.yaml` may conflict with other dependency-touching tickets: regenerate with `pnpm install` after a rebase, never hand-merge.
- Serves `POST /api/rooms` (creates a room: generate a code with 0007 using the filter predicate from 0009, check it is not in use, create via `createRoom`, return `CreateRoomResponse`) and WebSocket upgrades at `/ws/:code` (unknown code -> HTTP 404, never creates). In-memory room map keyed by code lives in this adapter only; rooms are removed when empty after a short grace (config).
- Per-frame pipeline from `.claude/rules/protocol-and-validation.md`: byte-size cap (0008) before parsing -> `parseClientFrame` -> per-connection token bucket + abuse tracker (0008) -> room. `ping` text frames answered with `pong`. Violations drop; repeated abuse closes the socket.
- Per-IP limiter (0008 `consume`) on `/api/rooms` and on `/ws/:code` upgrades that fail (unknown code), to blunt code scanning; IP comes from the socket address (and `X-Forwarded-For` only when an explicit `TRUST_PROXY=1` env is set).
- One alarm: a single `setTimeout` set from `RoomResult.alarmAt` (cleared and reset after every result); the timer calls `handleAlarm`.
- Adapter supplies `newId`/`newToken` using Web Crypto, `systemClock`, and the room `env` (including `env.log` as structured JSON lines with no user text).
- `main.ts` reads `PORT` (default 8788; confirm 0017's `wrangler dev` default does not clash) and starts the server. CORS: allow only the dev web origin from env.

## Non-goals
- No Durable Object code, no static file serving of the web build, no persistence across process restarts (local dev only).

## Acceptance criteria
- [ ] When the server starts, `POST /api/rooms` returns a valid `{code, hostToken}`, and a WebSocket to `/ws/<code>` can `join` as host with the token and receives `welcome` and `state`. Proof: `pnpm --filter @office-arcade/server test -- node-adapter` (starts the adapter on an ephemeral port; uses a real `ws` client).
- [ ] Unknown code -> 404 and no room is created; scanning 20 unknown codes in a second from one IP starts returning `RATE_LIMITED`/429. Proof: tests `unknown code not created`, `join scan is rate limited`.
- [ ] An oversized frame, invalid JSON, a flood above the bucket, and repeated violations are respectively dropped with `error INVALID`, dropped, rate-limited with `RATE_LIMITED`, and closed. Proof: test `hostile frames cost only the sender`.
- [ ] Full game over real sockets: host + 3 players play `placeholder` to results using the room code, with one player's socket dropped and rejoined by token mid-game. Proof: test `plays a full game over sockets`.
- [ ] Leak test over the wire: capture every frame each player socket receives during the game and assert none contains another player's hidden fields (use the placeholder's known secrets) or any token other than its own. Proof: test `sockets never carry other viewers' data`.
- [ ] `pnpm --filter @office-arcade/server dev:node` starts the server and prints the URL; lint confirms only `adapters/node` imports `ws`. Proof: command output and `pnpm lint`.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Keep the adapter thin: translate sockets to reducer calls and results to sends. If the approved route needs `tsx`, record why native stripping failed.

## Verification commands
- `pnpm --filter @office-arcade/server test -- node-adapter`
- `pnpm --filter @office-arcade/server dev:node`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed: `packages/server/src/adapters/node/`: `server.ts` (`createNodeServer(options)` with `listen`, `close`, `roomCount`), `main.ts` (reads `PORT` default 8788, `HOST`, `CORS_ORIGIN`, `TRUST_PROXY=1`; prints the URL), `ip-limiter.ts` (per-key token buckets), `node-adapter.test.ts` (12 tests over a real `ws` client on an ephemeral port). `packages/server/package.json`: `dev:node` is now `tsx src/adapters/node/main.ts`; dependencies `ws` 8.23.4, `@types/ws` 8.18.2 (exact), `tsx` 4.23.16 (dev, exact).
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0; `node-adapter` tests passed three runs in a row (12 tests, no flakiness seen). `pnpm --filter @office-arcade/server dev:node` (PORT=8799) printed `Office Arcade node server: http://127.0.0.1:8799 ...` and `POST /api/rooms` returned a code and host token; I stopped it with the `timeout`. Only `adapters/node` imports `ws` (grep outside it is empty; lint enforces it). Named tests: `unknown code not created`, `join scan is rate limited`, `hostile frames cost only the sender`, `plays a full game over sockets` (host + 3 players, one socket terminated mid-game and rejoined with its token), `sockets never carry other viewers' data`, plus ping/pong and binary frames, CORS and room-creation limit, join timeout, real alarm firing (seat expiry), empty-room removal.
- Why `tsx`: native type stripping failed. Probe: `node src/adapters/node/probe.ts` importing `../../lib/room-code` died with `ERR_MODULE_NOT_FOUND` because Node's ESM needs file extensions (`./x.ts`), and the workspace code uses extensionless imports (also inside `@office-arcade/shared`); parameter properties in `RoomCodeExhaustedError` are also unsupported by strip-only mode. `tsx` ran the same probe fine.
- Decisions and deviations: frame pipeline per connection: binary frame -> `error INVALID`; byte-size cap (4096) -> `error INVALID`; `ping` -> `pong`; JSON failure -> dropped silently; envelope or schema failure -> `error INVALID`; token bucket (20/s, burst 40) -> `error RATE_LIMITED`; every refusal is a violation, and 10 violations in 10 s close the socket with code 1008. The ws library payload cap is 4x the frame cap (16 KiB) so our own size answer is reachable; larger frames are closed by ws (1009). Per-IP limits (my choices, adjustable via options): room creation burst 5 then one per 5 s; failed WebSocket attempts at unknown codes burst 10 then one per second -> 429 (unknown code is 404 and never creates a room). A socket that has not joined within 10 s is closed. Empty rooms (and rooms nobody ever joins) are dropped after 2 minutes. IPs come from the socket, or the first `X-Forwarded-For` only with `TRUST_PROXY=1`. CORS allows only the configured `CORS_ORIGIN`. The room alarm is one `setTimeout` reset after every result, clamped to Node's maximum delay. Logs are JSON lines on stdout (no user text, no tokens). `@types/node` was not added directly: the `ws` types bring it in. 0028 must check that port 8788 does not clash with `wrangler dev`.
- Follow-up tickets proposed: none.
