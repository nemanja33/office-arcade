---
id: 0008
title: Rate limiter, payload cap and abuse tracking
role: platform-engineer
status: review
owner: claude
size: S
depends_on: [0005]
touches:
  - packages/server/src/lib/rate-limiter.ts
  - packages/server/src/lib/rate-limiter.test.ts
must_not_touch:
  - packages/shared/**
  - packages/server/src/room/**
  - packages/server/src/adapters/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/SECURITY-AND-MODERATION.md
  - .claude/rules/server-security.md
  - .claude/rules/protocol-and-validation.md
  - .claude/rules/testing-server.md
---

## Goal
Pure, serializable limiter primitives the room and adapters use so a hostile client can cost only itself: per-connection token bucket, frame-size cap, per-phase intent cap and repeated-abuse escalation.

## Context
- Pure functions over plain-JSON state with injected `now` (they will live in socket attachments or room state, which must survive hibernation): `consume(bucketState, now, config) -> {state, allowed}`; `createBucket(config, now)`.
- `checkFrameSize(byteLength, max)`: also export `byteLengthOf(text)` using `TextEncoder` (no Node `Buffer`).
- Per-phase intent cap: `countIntent(counter, phaseKey, intentType, caps) -> {counter, allowed}`; the counter resets when `phaseKey` changes (so "one vote per phase" is enforceable without game code).
- Abuse tracker: `recordViolation(tracker, now, config) -> {tracker, action: 'ok'|'drop'|'disconnect'}`; repeated violations inside a window escalate to `disconnect`.
- Default configs exported as named constants with a comment on why each number: sustained 20 messages/s, burst 40, disconnect after 10 violations in 10 s. These are our own product limits, not Cloudflare limits; adjust only with a note.
- Per-IP join-attempt limiting reuses `consume` but is wired by adapters (0016, 0017); not here.

## Non-goals
- No wiring into the room or adapters. No IP handling. No Cloudflare binding.

## Acceptance criteria
- [ ] When a bucket receives more than burst messages instantly, then `allowed` becomes false after the burst and refills over time at the configured rate. Proof: `pnpm --filter @office-arcade/server test -- rate-limiter` test `token bucket burst and refill` using a manual `now`.
- [ ] Bucket state, counter and tracker survive `JSON.parse(JSON.stringify(x))` and behave identically afterwards. Proof: test `limiter state round trips` using `assertJsonRoundTrip`.
- [ ] A second `vote` in the same `phaseKey` is rejected when the cap is 1, and allowed again after `phaseKey` changes. Proof: test `intent cap resets per phase`.
- [ ] A frame of `max + 1` bytes (including multibyte characters) is rejected before any parsing; exactly `max` is accepted. Proof: test `frame size counts bytes`.
- [ ] Repeated violations escalate `drop` -> `disconnect`; spaced-out violations decay and do not. Proof: test `abuse escalation`.
- [ ] No `Date.now`, `Math.random` or Node-only import in the file. Proof: `grep` in the handoff.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Keep each function tiny and individually tested. Do not add a class; plain data in, plain data out.

## Verification commands
- `pnpm --filter @office-arcade/server test -- rate-limiter`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed: `packages/server/src/lib/rate-limiter.ts` (token bucket: `createBucket`, `consume`, `DEFAULT_BUCKET_CONFIG` 20/s burst 40; `byteLengthOf`, `checkFrameSize`; per-phase `createIntentCounter`, `countIntent`; abuse: `createAbuseTracker`, `recordViolation`, `DEFAULT_ABUSE_CONFIG` 10 violations in 10 s) and `rate-limiter.test.ts` (11 tests: token bucket burst and refill, limiter state round trips, intent cap resets per phase, frame size counts bytes, abuse escalation, plus edge cases).
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` green (server 22 tests). `grep -n 'Date.now\|Math.random\|node:' packages/server/src/lib/rate-limiter.ts` is empty.
- Decisions and deviations: intent counter keys are prefixed `k:` so a client-chosen intent type such as `__proto__` cannot touch the object prototype (tested). The abuse tracker keeps at most `disconnectAfter` timestamps so a flood cannot grow state. `recordViolation` returns only `drop` or `disconnect`; `ok` stays in the `AbuseAction` type as the ticket listed it but is never returned (documented). Time going backwards refills nothing.
- Follow-up tickets proposed: none.
