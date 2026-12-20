---
id: 0011
title: Timer schedule, seat expiry and room phases
role: platform-engineer
status: todo
owner:
size: M
depends_on: [0010]
touches:
  - packages/server/src/room/schedule.ts
  - packages/server/src/room/phase.ts
  - packages/server/src/room/schedule.test.ts
  - packages/server/src/room/phase.test.ts
  - packages/server/src/room/room.ts
  - packages/server/src/room/room-state.ts
  - packages/server/src/room/room-env.ts
  - packages/server/src/room/index.ts
must_not_touch:
  - packages/shared/**
  - packages/server/src/adapters/**
  - packages/server/src/lib/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/ARCHITECTURE.md
  - .claude/rules/durable-objects.md
  - .claude/rules/server-typescript.md
  - .claude/rules/testing-server.md
---

## Goal
The room owns time without owning a clock: pending timers live in JSON state, the room reports the next due time, and a single `handleAlarm(state, now)` fires everything due, so Durable Object alarms and a Node `setTimeout` drive identical logic. Room phases (`lobby -> playing -> results -> lobby`) become an explicit, validated machine.

## Context
- Durable Objects allow one alarm at a time (`.claude/rules/durable-objects.md`), so the abstraction is: state holds `timers: Record<timerId, dueAtMs>`; every `RoomResult` carries `alarmAt: number | null` (= earliest due, or null); adapters set or clear their single alarm from it; `handleAlarm(state, now, env) -> RoomResult` fires all due timers in due-time order, then recomputes. No `setTimeout` in `room/`.
- Timer ids are namespaced: `room:seat:<playerId>` (this ticket) and `game:<timerId>` (0014). Exported helpers `scheduleTimer`, `cancelTimer`, `nextDueAt`.
- Seat expiry: when a player disconnects, schedule `room:seat:<id>` at `now + seatHoldMs`; reconnecting cancels it; firing it removes the player from the room (scores kept in a `departed` list is NOT required) and broadcasts. When the host disconnects nothing expires here (idle cleanup is 0018).
- Phase machine: `transition(state, to)` allows only `lobby->playing`, `playing->results`, `results->lobby`; anything else throws a typed internal error that callers turn into `PHASE`. Phase changes bump `state.seq`.
- This ticket edits 0010's `room.ts`, `room-state.ts` and `room-env.ts` (allowed because 0011 depends on 0010 and nothing else touches them in parallel).

## Non-goals
- No game timers yet (0014 registers `game:*`). No Durable Object alarm calls, no Node timers (adapters).

## Acceptance criteria
- [ ] When a player disconnects and `seatHoldMs` elapses (manual clock), then `handleAlarm` removes them and broadcasts; if they reconnect first, the seat survives and the timer is cancelled. Proof: `pnpm --filter @office-arcade/server test -- schedule` tests `seat expiry` and `reconnect cancels expiry`.
- [ ] `RoomResult.alarmAt` equals the earliest pending timer after every operation, and is null with none; two timers due at once fire in order in one `handleAlarm`. Proof: test `alarmAt tracks earliest` and `fires all due`.
- [ ] Illegal phase transitions (`lobby->results`, `playing->lobby`) are rejected, legal ones succeed; `transition` never mutates its input. Proof: `-- phase` tests.
- [ ] Timers survive hibernation: after `JSON.parse(JSON.stringify(state))` pending timers still fire at the same time. Proof: test `timers round trip`.
- [ ] No `setTimeout`, `setInterval`, `Date.now` in `packages/server/src/room`. Proof: `grep` in the handoff.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Idempotent alarm handling matters: a spurious or late `handleAlarm` with nothing due returns the state unchanged and the correct next `alarmAt`.

## Verification commands
- `pnpm --filter @office-arcade/server test -- room`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
