---
id: 0014
title: Room game runner: start, intents, views, timers, results
role: platform-engineer
status: review
owner: claude
size: M
depends_on: [0011, 0012, 0013]
touches:
  - packages/server/src/room/game-runner.ts
  - packages/server/src/room/game-runner.test.ts
  - packages/server/src/room/room.ts
  - packages/server/src/room/room-state.ts
  - packages/server/src/room/room-env.ts
  - packages/server/src/room/index.ts
  - packages/server/src/games/default-registry.ts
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
  - .claude/rules/protocol-and-validation.md
  - .claude/rules/server-security.md
  - .claude/rules/testing-server.md
  - .claude/rules/games.md
---

## Goal
The room can run a game plugin end to end: the host starts the selected game, intents are validated and routed, every viewer receives only their own filtered view, plugin timers become room timers, scores accumulate, and the room returns to the lobby.

## Context
- Implements `env.onGameMessage` from 0010 for `start_game`, `end_game`, `back_to_lobby` and `game {intent}`.
- Start: host only, lobby only, a game selected, participants within the manifest's `players` (humans only until 0015 adds bots; below min -> `INVALID`). Builds `Ctx` (`now` from the clock, `rng` restored from `state.rngState` and saved back after each step, `id`, `players`, `moderate` from the room filter), calls `init`, applies effects, moves phase `lobby -> playing`.
- Intents: size already checked by the adapter; parse `msg.intent` with the plugin's `intentSchema` (fail -> `INVALID`), apply the per-phase intent cap from 0008 only if the plugin declares caps (otherwise rely on adapter rate limiting), build the `Actor` from the connection identity (never from the message), call `onIntent`, apply effects.
- Effects: `schedule/cancel` map to room timers `game:<timerId>` (0011); `end` adds scores to `room.players[].score`, moves to `results`, cancels game timers, and clears game state.
- Views: after every step send each bound connection its own `state` message `{room, game: {id, view: plugin.viewFor(state, viewer)}}`. Viewer comes from connection identity (host, player id; no audience connections exist yet). The same code path serves reconnect replay.
- `game:*` timers fire through `handleAlarm` -> `onTimer`; `onPlayerStatus` is called on connect, disconnect and seat expiry.
- Robustness: a plugin that throws is caught; the state before the call is kept, an `error INVALID` goes to the sender, a structured log line is emitted through an injected `env.log` (no user text), and after 3 consecutive failures the game is ended safely (`results` with current scores). Never throw into the caller.
- Create `games/default-registry.ts` exporting the registry containing `placeholderPlugin` (this is the one place plugins are listed; later game tickets add one line). Persisted game state lives in `state.game = {id, state, rngState}`.
- Debug assertion: when `env.debug` is true, `assertJsonRoundTrip` runs on game state after each step.

## Non-goals
- No bots (0015), no ticking, no sockets, no persistence (adapters), no audience connections.

## Acceptance criteria
- [ ] When the host starts `placeholder` with 3 players, then all get a `state` whose `game.view` is their own view and `room.phase` is `playing`; non-host start -> `FORBIDDEN`, wrong phase -> `PHASE`, too few players -> `INVALID`. Proof: `pnpm --filter @office-arcade/server test -- game-runner` tests `start validation`.
- [ ] Leak test through the room: run a scripted full game with 3 players and the host; for every message sent to each connection assert it contains only that viewer's view (no other player's draft, vote or author before reveal, no tokens). Proof: test `room never sends another viewer's view`.
- [ ] Actor identity is taken from the connection: a player sending an intent while bound as another id (or unbound) is rejected; a `game` intent from the host that the plugin treats as player-only is rejected by the plugin. Proof: test `actor comes from connection`.
- [ ] Timers: plugin `schedule` appears in `alarmAt`; firing it via `handleAlarm` reaches `onTimer`; `cancel` removes it; stale timers are harmless. Proof: tests `plugin timers`.
- [ ] Finishing a game adds scores to room totals, moves to `results`, then `back_to_lobby` (host) returns to `lobby` keeping scores; a second game accumulates onto them. Proof: test `scores persist across games`.
- [ ] Hibernation: after serializing the whole room state mid-game, restoring it and continuing produces identical views and results (rng state restored). Proof: test `room survives hibernation mid-game`.
- [ ] A plugin that throws leaves state unchanged, returns `INVALID`, logs once, and three failures end the game safely. Proof: test `plugin errors are contained` using a fake plugin.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Keep orchestration in `game-runner.ts` and call it from `room.ts` through the seam; do not grow `room.ts`. 0015 adds `bots.ts` and a small hook in this file.

## Verification commands
- `pnpm --filter @office-arcade/server test -- room`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed: new `room/game-runner.ts` (`handleGameMessage` for `start_game`, `end_game`, `back_to_lobby`, `game`; `handleGameTimer`; `applyPlayerStatusHooks`; `attachGameViews`; `MAX_PLUGIN_FAILURES = 3`), `room/game-runner.test.ts` (16 tests), `games/default-registry.ts` (`createDefaultRegistry()` listing `placeholderPlugin`; relative import so it also works where tsconfig path aliases do not). Edited: `room-state.ts` (`GameSlot` and `RoomState.game = {id, state, rngState, failures} | null`), `room-env.ts` (required `registry`, optional `log` and `debug`, `LogEntry`; `onGameMessage` and `onGameTimer` stay as optional overrides for tests), `room.ts` (every operation now ends in `finalize`: status hooks, then game views; `handleAlarm` sends `game:*` timers to the runner), `index.ts`, `room.test.ts` (the default for game messages is now the runner, so `start_game` with no game is `INVALID`), `test-session.ts` (default registry).
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0 (server 147 tests). Named tests present: `start validation`, `room never sends another viewer's view`, `actor comes from connection`, `plugin timers`, `scores persist across games`, `room survives hibernation mid-game`, `plugin errors are contained`, plus status hooks (disconnect, replay on reconnect, kick, seat expiry), `end_game`, failing timers and init, non-JSON state in debug mode, a throwing `viewFor`.
- Decisions and deviations: (1) Game views are attached in one place, `attachGameViews`, which rewrites every outgoing `state` message from the final state (fresh seq, room view, the recipient's own view) and keeps only the last `state` per recipient per operation. This let me leave `lobby.ts` untouched (it is not in `touches`). (2) A rejected or no-op intent returns the same state object and sends nothing (only the saved rng position is updated), so rejected input is silent for everyone else. (3) Player changes (connect, disconnect, kick, seat expiry) are detected by comparing the room before and after an operation and are passed to `onPlayerStatus` as `connected`, `disconnected` or `left`. (4) The room starts a game with a seeded rng drawn from `env.rng`; the game's rng state is saved after every step. (5) `end` clears the game slot, as the ticket says, so the placeholder's own reveal view (authors and votes) is not available once the room is in `results`; the results screen (0027) must use the room scoreboard. If the TV should show the reveal, that is a follow-up. (6) The runner never calls the per-phase intent cap from 0008 because the placeholder declares none. (7) Logs carry only event, room code, game id and a code, never user text; thrown error messages are not logged. (8) A throwing `viewFor` logs and sends `game: null` rather than breaking the room. (9) Player count for start is all players (humans only until 0015).
- Follow-up tickets proposed: optional ticket to keep the final reveal visible on the host screen before the game slot is cleared (see 5).
