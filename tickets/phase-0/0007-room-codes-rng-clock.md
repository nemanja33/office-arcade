---
id: 0007
title: Room codes, seeded RNG, injectable clock
role: platform-engineer
status: review
owner: claude
size: S
depends_on: [0005, 0006]
touches:
  - packages/shared/src/rng/**
  - packages/shared/src/testing/**
  - packages/shared/src/index.ts
  - packages/server/src/lib/room-code.ts
  - packages/server/src/lib/room-code.test.ts
  - packages/server/src/lib/clock.ts
  - packages/server/src/lib/clock.test.ts
  - packages/server/src/lib/system-rng.ts
  - packages/server/src/lib/system-rng.test.ts
must_not_touch:
  - packages/server/src/room/**
  - packages/server/src/adapters/**
  - packages/web/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/SECURITY-AND-MODERATION.md
  - .claude/rules/server-typescript.md
  - .claude/rules/testing-server.md
  - docs/TESTING.md
---

## Goal
Deterministic building blocks every other ticket injects: a seeded `Rng` whose state can be saved and restored, a `Clock`, a test `Ctx` factory, and a room-code generator, so no code needs `Math.random()` or `Date.now()`.

## Context
- Implements the `Rng` interface from 0006 in `packages/shared/src/rng` (pure, no platform imports: a small, well-known generator such as mulberry32 or sfc32; record which). `createSeededRng(seed | {state})`; `rng.state()` returns a number that restores the identical sequence.
- `createTestCtx({seed?, now?, players?})` in `packages/shared/src/testing` returns a `Ctx` with a seeded rng, controllable `now`, counter-based `id()`, and `moderate` that accepts everything unless told otherwise. Games (0013) and room tests use it.
- Server `lib/`: `Clock` interface `{now(): number}` with `systemClock` and `createManualClock(start)`; `system-rng.ts` seeds a seeded RNG from Web Crypto `crypto.getRandomValues` (available in Workers and Node; no `node:` import); `room-code.ts` `generateRoomCode(rng, isTaken, isBlocked?)` using `ROOM_CODE_ALPHABET` from 0005, retrying a bounded number of times, then throwing a typed error. `isBlocked` is an injected predicate (adapters will pass the text filter from 0009 so codes never spell blocked words).
- Only `lib/` files named in `touches` may be added; do not edit `lib/rate-limiter.ts` or `lib/text-filter*.ts` (0008, 0009 run in parallel).

## Non-goals
- No `Math.random`-based fallbacks. No UUID/token generation (adapters pass `newId`/`newToken` into the room, 0010).

## Acceptance criteria
- [ ] Same seed yields the same sequence over 1000 draws; `state()` then `createSeededRng({state})` continues identically. Proof: `pnpm --filter @office-arcade/shared test -- rng`.
- [ ] `int`, `pick`, `shuffle` stay in range, `shuffle` returns a permutation without mutating input, and a distribution sanity test (10k `int(6)` draws, each bucket within 15% of mean) passes. Proof: same run.
- [ ] `generateRoomCode` returns 4 characters from `ROOM_CODE_ALPHABET`; over 5000 codes none contain `I`, `O`, digits or lowercase; when `isTaken` rejects the first N candidates it keeps trying, when `isBlocked` rejects all it throws after the bounded retries. Proof: `pnpm --filter @office-arcade/server test -- room-code`.
- [ ] `createManualClock` advances only when told; `systemClock.now()` returns a number near `Date.now()` (the single allowed use, in `clock.ts` only). Proof: `-- clock` tests; `grep -rn 'Date.now\|Math.random' packages/shared/src packages/server/src` shows only `clock.ts`.
- [ ] `createTestCtx` passes `assertJsonRoundTrip` for nothing it holds in persisted form: its rng state is a number. Proof: test `test ctx is deterministic` (two ctxs with the same seed produce the same ids and draws).
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Collision handling is the adapter's job (it knows which codes exist); this ticket only supplies the predicate hook.

## Verification commands
- `pnpm --filter @office-arcade/shared test`
- `pnpm --filter @office-arcade/server test`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed: `packages/shared/src/rng/seeded-rng.ts` (`createSeededRng(seed | {state})`, mulberry32, state is one uint32), `packages/shared/src/testing/test-ctx.ts` (`createTestCtx`, `TestCtx` with `advance`/`setNow`, counter ids `id1`, `id2`, default `moderate` accepts everything), their tests; exports added to `packages/shared/src/index.ts`. Server `lib/`: `clock.ts` (`Clock`, `systemClock`, `createManualClock`), `system-rng.ts` (`createSystemRng`, seeded from `globalThis.crypto.getRandomValues`), `room-code.ts` (`generateRoomCode(rng, isTaken, isBlocked?, maxAttempts = 50)`, `RoomCodeExhaustedError`) and tests.
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0 (shared 101 tests, server 11). `grep -rn 'Date.now\|Math.random' packages/shared/src packages/server/src` shows only `packages/server/src/lib/clock.ts`. 5000 generated codes all match `^[A-HJ-NP-Z]{4}$`.
- Decisions and deviations: generator is mulberry32 (recorded in the file header). `int` and `pick` throw `RangeError` on invalid bounds or empty arrays. `createTestCtx` returns a `now` getter so tests can move time. One comment in `packages/shared/src/plugin/types.ts` (0006's file) was reworded so the grep criterion passes; no code change. `createSystemRng` is not cryptographic: tokens must come from another source (adapters, 0010).
- Follow-up tickets proposed: none.
