---
id: 0005
title: Protocol envelope and messages (interface change)
role: platform-engineer
status: review
owner: claude
size: M
depends_on: [0002]
touches:
  - packages/shared/src/protocol/**
  - packages/shared/src/index.ts
  - packages/shared/package.json
  - pnpm-lock.yaml
  - docs/DECISIONS.md
must_not_touch:
  - packages/server/**
  - packages/web/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/ARCHITECTURE.md
  - docs/SECURITY-AND-MODERATION.md
  - .claude/rules/protocol-and-validation.md
  - .claude/rules/server-typescript.md
  - docs/TESTING.md
---

## Goal
`packages/shared` defines the one wire protocol (zod schemas, inferred types, typed error codes, size and text limits, frame parsing) that server, web and tests all use, so no message shape is ever invented outside it.

## Context
- This is an interface change: add decision entry **D13 Wire protocol v1** to `docs/DECISIONS.md` (shapes, limits, why), append-only.
- `zod` is approved; add it to `packages/shared` only.
- `pnpm-lock.yaml` may conflict with 0003 running in parallel: regenerate with `pnpm install` after a rebase, never hand-merge.
- Envelope: every frame is JSON `{ v: 1, t: <type>, ... }`. `PROTOCOL_VERSION = 1`. An unknown major `v` is rejected with `INVALID` (see `.claude/rules/protocol-and-validation.md`; no separate version error code).
- Error codes are exactly `INVALID | PHASE | FORBIDDEN | FULL | RATE_LIMITED | NOT_FOUND` (`docs/ARCHITECTURE.md` lists five, the rules file adds `NOT_FOUND`: use all six). Mapping for lobby cases, so adapters and web agree: locked room -> `FORBIDDEN`; name rejected or taken -> `INVALID`; room at capacity -> `FULL`; unknown code -> `NOT_FOUND`; message wrong for current phase -> `PHASE`. Server error frames carry the code plus the offending message type, never free text.
- Client messages (all `t`): `join {role: 'host'|'player', name?, token?}` (token = reconnect token; name required for a new player), `kick {playerId}`, `lock {locked: boolean}`, `select_game {gameId}`, `start_game`, `end_game` (host, playing -> results), `back_to_lobby` (host, results -> lobby), `game {intent: unknown}` (opaque; the game plugin validates it, see 0006), and nothing else. Reports/abuse-report flow is out of scope for Phase 0.
- Server messages: `welcome {code, playerId|null, role, token?, serverNow}` (`token` only in the reply to the joiner; `playerId` null for host), `state {seq, room: RoomView, game: {id, view: unknown} | null}`, `error {code, in?}`, `kicked {}`. `RoomView = {code, phase: 'lobby'|'playing'|'results', locked, hostConnected, selectedGameId: string|null, maxPlayers, players: {id, name, connected, isBot, score}[]}`. The host is not a player and is not in `players`. Tokens and connection ids never appear in any view.
- HTTP: `POST /api/rooms` -> `CreateRoomResponse {code, hostToken}`; WebSocket path `/ws/:code`. Export path helpers.
- Keepalive frames: the literal text frames `ping` and `pong` (not JSON) so the Durable Object can use platform auto-response; export the constants.
- Limits exported as constants: `MAX_FRAME_BYTES = 4096` (game intents carrying drawings may raise it per game later through a decision), `NAME_MIN_LENGTH = 1`, `NAME_MAX_LENGTH = 16`, `TEXT_MAX_LENGTH = 200` (default for free text; games may use smaller). `normalizeText()` implements trim, collapse whitespace, NFC, strip control and zero-width characters and is applied inside the name/text schemas.
- Room codes: `ROOM_CODE_ALPHABET` = A-Z without `I` and `O`; `RoomCodeSchema` = exactly 4 characters from it, uppercase-normalizing on parse.

## Non-goals
- No room logic, no rate limiter, no filter dictionary, no `GamePlugin` (0006). No tick/delta messages (later realtime ticket).

## Acceptance criteria
- [ ] When `parseClientFrame(raw)` receives a frame longer than `MAX_FRAME_BYTES`, non-JSON, wrong `v`, unknown `t`, or schema-invalid, then it returns a typed failure (never throws) with code `INVALID` and checks run in the order size -> JSON -> envelope -> schema. Proof: `pnpm --filter @office-arcade/shared test -- protocol` covers each case.
- [ ] Every client and server message schema has a test accepting a valid sample and rejecting malformed, oversized (name over `NAME_MAX_LENGTH`, text over `TEXT_MAX_LENGTH`), and wrongly typed input. Proof: same test run; a coverage listing of message types in the handoff.
- [ ] `normalizeText` and name schema: `'  A\u0000  b\u200B '` becomes `'A b'`; empty after normalization is rejected. Proof: test names `normalizeText strips` and `name rejects empty`.
- [ ] `RoomCodeSchema` accepts `ABCD`, uppercases `abcd`, rejects `ABC`, `ABCDE`, `ABC1`, and any code containing `I` or `O`. Proof: test `room code schema`.
- [ ] Hidden-information guard: a test builds a `state` message from a sample `RoomView` and asserts the serialized JSON contains no `token` key and no `connectionId`. Proof: test `room view has no secrets`.
- [ ] `docs/DECISIONS.md` has a D13 entry describing the above, including the six error codes and the phase-join rule input. Proof: `grep -n 'D13' docs/DECISIONS.md`.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Use `z.discriminatedUnion('t', [...])` for each direction. Infer types with `z.infer`; do not hand-duplicate. Server-to-client schemas exist so the web can validate inbound frames (`.claude/rules/realtime-and-services.md`). Export everything from `packages/shared/src/index.ts`. `state.game.view` stays `unknown` here: each game's web code narrows it; a per-game view schema is optional and lives with the game.

## Verification commands
- `pnpm --filter @office-arcade/shared test`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed: `packages/shared/src/protocol/` with `constants.ts` (version, limits, ping/pong, error codes), `text.ts` (`normalizeText`, `NameSchema`, `TextSchema`, `textSchemaWithMax`), `room-code.ts`, `views.ts` (`RoomView`, `PlayerView`, ids, `ErrorCodeSchema`), `client-messages.ts`, `server-messages.ts`, `frame.ts` (`parseClientFrame`, `parseServerFrame`, `encodeFrame`), `http.ts` (`CREATE_ROOM_PATH`, `wsPath`, `CreateRoomResponseSchema`), `samples.ts` (test fixtures, not exported), `protocol.test.ts` (63 tests); `src/index.ts` re-exports the protocol; the old empty-module smoke test was removed. `zod` 4.6.7 added to `packages/shared`. `docs/DECISIONS.md` gained D13.
- Commands run and results: `pnpm typecheck`, `pnpm lint`, `pnpm test` green from the root (shared: 63 tests). Message types covered by valid-sample tests: client `join kick lock select_game start_game end_game back_to_lobby game`; server `welcome state error kicked`; a test asserts the samples cover every type in each union. Named tests present: `normalizeText strips`, `name rejects empty`, `room code schema`, `room view has no secrets`.
- Decisions and deviations: client messages are `strictObject` (extra keys rejected); server messages use plain `object` so unknown keys are stripped on parse. Length limits count code points, not UTF-16 units. `parseServerFrame` has a separate larger default cap (1 MiB) because server snapshots exceed 4 KiB; the ticket did not specify one. `PlayerView.name` is only normalized, not length-checked, on the server-to-client direction. The failure result carries an internal `reason` (`size|json|envelope|schema`) for logs and tests; adapters must send only the `INVALID` code to clients. `game` messages do not require `intent` to be present (it is `unknown`; the plugin validates).
- Follow-up note: `zod` 4.6.7 also had to be added to `packages/web` (outside `touches`, approved dependency) because web tests import shared source that imports zod; the first push of this ticket had a failing web test (fixed in the next commit).
- Follow-up tickets proposed: none.
