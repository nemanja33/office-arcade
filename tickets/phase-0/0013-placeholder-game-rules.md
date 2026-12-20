---
id: 0013
title: Placeholder game rules (server)
role: game-engineer
status: review
owner: claude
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
- What changed: `games/placeholder/server/` : `plugin.ts` (`placeholderPlugin`, `placeholderIntentSchema`), `state.ts` (state types, constants, `cannedAnswer`), `view.ts` (view and intent types only, for the web views to `import type`), `bots.ts`, `prompts.ts` (10 prompts, 10 canned answers), `index.ts`, tests `placeholder.test.ts` (37 tests) and helper `test-game.ts` (drives the plugin, asserts a JSON round trip after every step, can simulate hibernation). Root `package.json` gained `zod` 4.6.7 as a devDependency (see deviations).
- Rules as built: write (30 s, `config.writeMs` overrides) with one answer of at most 80 characters per participant, moderated through `ctx.moderate`; vote (20 s, `config.voteMs`) over answers in a shuffled stable order, one changeable vote each, never for your own; results: 1 point per vote received, plus 1 bonus point when exactly one answer was picked by every other participant (only with 3 or more participants), then a single `end` effect with scores for every participant. A phase ends early when every active participant has acted. Timer ids are `write:<round>` and `vote:<round>`, so a late timer for an earlier phase is ignored.
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` exit 0 (server package runs the game tests: 130 tests in total). Named tests present: `early advance`, `timeout fills missing`, `intent validation` (8 parameterised cases plus separate ones for double submit, over-long, empty, filtered text), `viewFor never leaks hidden fields` (host, player A, player B, audience in write, vote and results), `view shape is stable`, `survives hibernation` (hibernating before each of 6 steps), `deterministic game`, `bots finish a game`, `emits end once`. `grep -rn 'Date.now\|Math.random' games` is empty.
- Decisions and deviations: (1) Root `package.json` change: games compile outside any package, so `zod` imports in `games/*/server` could not resolve; a root devDependency fixes it for every game. (2) Before results the view contains no player ids or names at all (only counts and the viewer's own facts), which makes the leak check a plain text search; names and authors come with the results view. Answer ids are assigned after the shuffle, so they say nothing about submit order. (3) The viewer's own answer id (`myAnswerId`) and vote (`myVote`) are included, for the phone UI. (4) A player who leaves (`status: left`) stops holding up early advance; a plain disconnect during write submits a canned answer, a disconnect during vote does nothing (the timer covers it). (5) Intents from the host or an unknown player are ignored with the state object unchanged (`toBe`). (6) The `end` effect is emitted when the game moves to its `results` phase, together with the final scores; the room's own `results` phase then follows (0014). The game's reveal view exists in the game state at that moment; 0014 must decide whether to keep showing it before clearing game state (the ticket text says the room clears it), so 0027 may need the scores from room state instead.
- Follow-up tickets proposed: none (0014 should read deviation 6).
