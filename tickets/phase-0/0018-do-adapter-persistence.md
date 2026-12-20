---
id: 0018
title: Durable Object persistence, rehydration, idle cleanup, cost guard
role: platform-engineer
status: todo
owner:
size: M
depends_on: [0017]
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
  - docs/ROADMAP.md
---

## Goal
A Room Durable Object survives hibernation and eviction: every state change is persisted, the constructor rehydrates, creation is race-safe, idle rooms clean themselves up, and per-room cost limits are configurable so a public room cannot run up the bill.

## Context
- Implement `RoomStore` from 0017 on Durable Object storage (SQLite-backed storage, read the current docs for the API and size limits; state is one JSON value or a few keys, record the choice). `save` after every `RoomResult` that changed state, before sending frames when feasible; `blockConcurrencyWhile` for the constructor load.
- Race-safe create: `create` writes only if no state exists; a second create returns a collision.
- Idle cleanup: when no sockets are connected and `idleTtlMs` (default 15 minutes, config) passes, the alarm deletes all storage (`deleteAll`) so the object disappears; any activity re-arms. The idle alarm and room timers share the one alarm: use `min(nextDueAt, idleDeadline)` and keep the logic in a small pure helper that is unit tested.
- Cost guard config (all in one exported config object with defaults and comments; values are product limits, not Cloudflare numbers): `maxRoomLifetimeMs` (default 2 hours, then the room ends and closes sockets), `idleTtlMs`, `maxPlayers` (from `RoomEnv.config`), `maxMessagesPerSecond` (from 0008 config). Enforced here, overridable by env vars in `wrangler.jsonc` `vars` (non-secret).
- Before finishing, re-verify in the Cloudflare docs the points `docs/ROADMAP.md` item 8 lists (pricing, limits, hibernation behaviour) and write a short note in the handoff for 0031. Do not write numbers into code comments as facts without a doc link and date.

## Non-goals
- No deploy. No analytics. No ticking rooms. No changes to room logic.

## Acceptance criteria
- [ ] When the faked storage holds a mid-game room and the object is reconstructed, then the next message is handled from the persisted state and the sender receives the correct current view. Proof: `pnpm --filter @office-arcade/server test -- do-persistence` test `rehydrates mid-game`.
- [ ] Every state-changing message writes storage exactly once; read-only messages (pings, rejected frames) write none. Proof: test `writes on change only` counting `put`s.
- [ ] Create is race-safe: two concurrent creates for one code, one wins, one reports collision. Proof: test `create is exclusive`.
- [ ] Idle room: no sockets and `idleTtlMs` elapsed -> `deleteAll` called and a later join is `NOT_FOUND`; activity before the deadline re-arms. Proof: tests `idle cleanup`, `activity rearms`.
- [ ] Max lifetime ends a room and closes sockets with a final state; config can be overridden by `vars`. Proof: tests `max lifetime`, `config overrides`.
- [ ] Against `wrangler dev` with persistence on: create a room, join, restart `wrangler dev`, reconnect with the token, and see the same room. Proof: scripted smoke output (extend `scripts/`) pasted in the handoff; if local persistence behaves differently from production, say so.
- [ ] Docs re-check note for 0031 is in the handoff with links and the date. Proof: handoff text.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
`wrangler.jsonc` is shared with 0017; this ticket runs after it, so edits are safe.

## Verification commands
- `pnpm --filter @office-arcade/server test -- do-persistence`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
