---
id: 0018
title: Durable Object persistence, rehydration, idle cleanup, cost guard
role: platform-engineer
status: review
owner: claude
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
- What changed (all in `packages/server/src/adapters/do/`): `cost-guard.ts` (config object with defaults, `resolveCostGuard(vars)`, pure `planAlarm` and `dueAction`), `room-store.ts` (`RoomStore` now stores a `StoredRoom {state, createdAt, lastActiveAt}`; `createStorageStore` over DO storage; memory store for tests), `room-host.ts` (persistence only on state change, race-safe create with rollback, one alarm shared by room timers, idle deadline and lifetime cap, expiry and idle deletion), `room-durable-object.ts` and `env.ts` (storage store, `vars`), `test-harness.ts` (fakes shared by both test files), `do-persistence.test.ts` (10 tests), `cloudflare-workers.d.ts` (storage get/put/deleteAll), `scripts/smoke-persist.ts`, a comment in `wrangler.jsonc` listing the `vars` names.
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0 (do tests: 23). Named tests present: `rehydrates mid-game`, `writes on change only`, `create is exclusive`, `idle cleanup`, `activity rearms`, `max lifetime`, `config overrides`. Local persistence: `wrangler dev --persist-to <dir>`: `smoke-persist.ts create` printed `created MBTU and joined as Persisted Pat`; wrangler stopped and started again; `rejoin` with the saved token printed `rejoined MBTU {... "players":[{"name":"Persisted Pat","connected":true ...}]}` and `persistence ok`. Local persistence is workerd's own SQLite files, so it proves rehydration but not production storage timing or billing.
- Decisions and deviations:
  1. Storage choice: the whole room is one value under one key (`room`), so each change is exactly one `put` (one row written, atomic). Size is far below the 8 MB key+value limit.
  2. `lastActiveAt` is stamped only when state is saved, so it adds no extra writes. A room is idle when no sockets are connected and `idleTtlMs` (15 min) has passed since the last saved change. Disconnecting the last socket is itself a saved change, so the clock starts then.
  3. Cleanup calls `deleteAlarm()` then `deleteAll()`; per the docs the object ceases to exist once storage is empty. A later join gets 404 because `created` is false.
  4. Lifetime end: the protocol has no "room ended" message, so sockets receive `kicked` and are closed with code 1000, reason `room expired`. The ticket said "a final state"; a real final-state message would need a protocol change (ask-first). Proposed follow-up.
  5. There is now always an alarm armed (at minimum the lifetime cap) while a room exists. The alarm is one `setAlarm` row write per state change; this is a billing item for 0031.
  6. The message rate limit `maxMessagesPerSecond` becomes the bucket rate with burst twice that. `maxPlayers` feeds `RoomEnv.config`. Invalid or non-positive `vars` keep the default (never disable the guard). I did not put values in `vars` (they would duplicate the defaults); the names are listed in a `wrangler.jsonc` comment.
  7. A first save that fails rolls the claimed code back (create rethrows).
- Docs re-check note for 0031 (read 2026-12-20; `dateModified` shown in brackets):
  - https://developers.cloudflare.com/durable-objects/platform/pricing/ [2026-12-11]: SQLite storage billing: rows read free 5M/day, rows written free 100k/day, stored data billed from the paid tier's 5 GB-month; each `setAlarm()` is one row written, deletes count as rows written. The page says storage billing was to be enabled in January 2026 with a target date of 7 January 2026 and does not state whether it is live; confirm before launch. Requests: 100k/day free; WebSocket messages bill at 20:1; hibernation-eligible idle objects are not billed duration; outgoing messages and incoming protocol pings are not charged. Free plan: past a free limit, operations "may fail with an error"; daily limits reset 00:00 UTC.
  - https://developers.cloudflare.com/durable-objects/platform/limits/ [2026-11-13]: 32,768 WebSocket connections per object, received message size 32 MiB, key+value 8 MB, soft ~1,000 requests/s per object, alarm wall time 15 min. The page is inconsistent on free per-object storage (1 GB vs 5 GB total).
  - https://developers.cloudflare.com/durable-objects/best-practices/websockets/ [2026-12-18]: hibernation; `setTimeout`/`setInterval`, alarms and outbound sockets block hibernation; attachments max 16,384 bytes.
  - https://developers.cloudflare.com/durable-objects/best-practices/access-durable-objects-storage/ [2026-11-18]: an object ceases to exist only when its storage is empty (`deleteAll`, plus `deleteAlarm`).
  - https://developers.cloudflare.com/durable-objects/api/storage-api/ [2026-12-17]: `deleteAll` is atomic on SQLite; with compatibility date 2026-02-24 or later it also deletes the alarm (ours is 2026-12-20).
  - Not verified (docs pages say nothing): whether the paid plan's $5 minimum applies to this account; local `wrangler dev` persistence location (I used `--persist-to`).
- Follow-up tickets proposed: a protocol message for "room ended" (final state) for the web client; shared frame pipeline for both adapters (from 0017).
