---
id: 0014
title: Room game runner: start, intents, views, timers, results
role: platform-engineer
status: todo
owner:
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
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
