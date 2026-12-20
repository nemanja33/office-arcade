---
id: 0013
title: Placeholder game rules (server)
role: game-engineer
status: todo
owner:
size: M
depends_on: [0006, 0007]
touches:
  - games/placeholder/server/**
must_not_touch:
  - packages/**
  - games/placeholder/web/**
  - docs/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/ARCHITECTURE.md
  - docs/TESTING.md
  - docs/games/reply-all.md
  - .claude/rules/games.md
  - .claude/rules/testing-server.md
  - .claude/rules/server-security.md
---

## Goal
A small, fully tested `placeholder` game (write, vote, results) that exercises every platform seam Reply All needs: private per-player data, timers, text moderation, secret votes, bots, scores, and a leak-free `viewFor`.

## Context
- Pure `GamePlugin` from `@office-arcade/shared` (0006); id `placeholder`, manifest already exists in shared. Imports only `@office-arcade/shared`. No Angular, no server imports.
- Rules: **write** phase: every participant (humans and bots) sees one prompt chosen with `ctx.rng` from a small built-in list of clean office prompts (data file, 8 or more) and submits one short answer (<= 80 chars, `ctx.moderate` applied; rejected text -> intent ignored with state unchanged). **vote** phase: answers are shown anonymously in a stable shuffled order; each participant votes for one answer that is not their own (server-enforced), once, changeable until the phase ends. **results** phase: authors revealed, votes counted, 1 point per vote received, 1 bonus point for a unanimous winner; then the `end` effect with the scores.
- Timers via `schedule`: write 30 s, vote 20 s by default (constants; `InitCtx.config.writeMs/voteMs` may override for tests). A phase ends early as soon as every participant has acted. Late timers for a phase that already advanced must be ignored (stale `timerId` includes the phase name and round).
- Hidden state: authors until results, votes until the vote phase closes, and each player's own unsubmitted draft is never stored. Viewers: host, each player, audience. Views have a fixed shape (no field appears or disappears based on hidden facts).
- Bots: `bots.decide` submits a canned answer in write and votes uniformly at random (via `ctx.rng`) among legal answers. Disconnected humans are handled by `onPlayerStatus`: a disconnect during write auto-submits a canned answer for them.
- Participants come from `ctx.players` at init (min 2, max 8 per manifest).

## Non-goals
- No Angular views (0026), no room wiring or registry entry (0014), no tick logic, no new shared types or manifests.

## Acceptance criteria
- [ ] When all participants submit, the game moves to vote without waiting for the timer; when the timer fires first, missing humans get a canned answer and the game moves on. Proof: `pnpm --filter @office-arcade/server test -- placeholder` tests `early advance` and `timeout fills missing`.
- [ ] Voting for your own answer, voting twice in a way that counts twice, voting outside the vote phase, submitting outside write, an over-long or filtered text, and an unknown player/actor are all rejected with state unchanged. Proof: parameterised test `intent validation`.
- [ ] Leak test: during write and vote, for the viewers host, player A, player B and audience, the serialized `viewFor` contains no author ids/names for any answer and no other player's vote or draft; at results it does contain authors. Proof: test `viewFor never leaks hidden fields` (one assertion per viewer per phase).
- [ ] Fixed shape: the set of keys in a view is identical before and after hidden facts change (e.g. a vote is cast). Proof: test `view shape is stable`.
- [ ] Serialization: after every step `assertJsonRoundTrip(state)` passes, and a game replayed from a mid-game JSON copy finishes with identical scores to one that was not copied. Proof: test `survives hibernation`.
- [ ] Determinism: two full simulated games with the same seed and scripted intents produce identical states and scores; no `Date.now`/`Math.random` in `games/placeholder/server`. Proof: test `deterministic game` and `grep`.
- [ ] Bots alone (2 humans + bots via `createTestCtx`) can finish a game; bots never vote for themselves. Proof: test `bots finish a game`.
- [ ] The `end` effect is emitted exactly once with scores for every participant. Proof: test `emits end once`.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Files: `plugin.ts` (the GamePlugin), `state.ts`, `view.ts` (view types, exported for the web views), `bots.ts`, `prompts.ts`, `index.ts`, plus colocated `*.test.ts`. Export the plugin as `placeholderPlugin` from `index.ts`. Keep the view types in `view.ts` free of server-only types so `games/placeholder/web` can `import type` them (0026).

## Verification commands
- `pnpm --filter @office-arcade/server test -- placeholder`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
