---
id: 0016
title: Node adapter (ws) running the same room
role: platform-engineer
status: blocked
owner:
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

## Blocking question for the owner
May we add `ws` and `@types/ws` to `packages/server` for the Node adapter (named in `packages/server/CLAUDE.md`, absent from the root approved list)? And may we add `tsx` as a dev dependency if Node's native TypeScript type stripping cannot run the workspace code? Until answered, do not install anything.

## Context
- **Blocked on owner approval.** `ws` (and `@types/ws`) are named in `packages/server/CLAUDE.md` as the Node adapter stack but are not in the approved dependency list in the root `CLAUDE.md`. Node has no built-in WebSocket server. Question for the owner: *May we add `ws` and `@types/ws` to `packages/server`? Also, if Node's native TypeScript type stripping cannot run the workspace code (aliases, extensionless imports), may we add `tsx` as a dev dependency to run `dev:node`?* When the owner answers yes, set `status: todo` and record the approval line in this ticket's Context before installing anything.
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
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
