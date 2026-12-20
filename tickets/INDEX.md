# Phase 0 ticket index

Thirty-one tickets for the platform skeleton (`docs/ROADMAP.md` Phase 0). Format and rules: `docs/TICKETS.md`. Each ticket file is `tickets/<id>-<slug>.md`. Phase 0 is done when three real browsers play the placeholder game through a deployed URL and all checks are green.

## Foundation
- 0001 Monorepo root tooling (platform-engineer, M) depends_on: []
- 0002 Server and shared package skeletons (platform-engineer, M) depends_on: [0001]
- 0003 Angular 22 web scaffold (angular-engineer, M) depends_on: [0001]
- 0004 CI workflow (platform-engineer, S) depends_on: [0002, 0003]

## Shared contracts (interface changes, block every game)
- 0005 Protocol envelope and messages (interface change) (platform-engineer, M) depends_on: [0002]
- 0006 GamePlugin, GameManifest and Ctx types (interface change) (platform-engineer, M) depends_on: [0005]

## Server platform
- 0007 Room codes, seeded RNG, injectable clock (platform-engineer, S) depends_on: [0005, 0006]
- 0008 Rate limiter, payload cap and abuse tracking (platform-engineer, S) depends_on: [0005]
- 0009 Name and text filter (platform-engineer, M) depends_on: [0005]
- 0010 Room core: lobby, players, reconnect, kick, lock (platform-engineer, M) depends_on: [0005, 0006, 0007, 0008, 0009]
- 0011 Timer schedule, seat expiry and room phases (platform-engineer, M) depends_on: [0010]
- 0012 Game registry (platform-engineer, S) depends_on: [0006]
- 0013 Placeholder game rules (server) (game-engineer, M) depends_on: [0006, 0007]
- 0014 Room game runner: start, intents, views, timers, results (platform-engineer, M) depends_on: [0011, 0012, 0013]
- 0015 Bot seat filling and bot driving (platform-engineer, S) depends_on: [0014]
- 0016 Node adapter (ws) running the same room (platform-engineer, M) depends_on: [0014] **[blocked: owner question]**
- 0017 Durable Object adapter core (hibernation, attachments, alarms) (platform-engineer, M) depends_on: [0014]
- 0018 Durable Object persistence, rehydration, idle cleanup, cost guard (platform-engineer, M) depends_on: [0017]

## Web platform
- 0019 Design tokens and shell styles (angular-engineer, M) depends_on: [0003]
- 0020 RoomConnection service (angular-engineer, M) depends_on: [0003, 0005]
- 0021 Join / create page (angular-engineer, S) depends_on: [0019, 0020]
- 0022 Local QR code encoder and component (angular-engineer, M) depends_on: [0003]
- 0023 Host lobby screen (angular-engineer, M) depends_on: [0006, 0019, 0020, 0022]
- 0024 Phone shell: name entry, waiting, reconnecting (angular-engineer, M) depends_on: [0019, 0020]
- 0025 Game view registry and outlet (angular-engineer, M) depends_on: [0006, 0021, 0023, 0024]
- 0026 Placeholder game host and phone views (angular-engineer, M) depends_on: [0013, 0025]
- 0027 Results and scoreboard screens (angular-engineer, S) depends_on: [0025]

## Quality and release
- 0028 One-command local dev and dev proxy (platform-engineer, S) depends_on: [0003, 0017]
- 0029 End-to-end: three browsers play the placeholder game (qa-engineer, M) depends_on: [0016, 0026, 0027, 0028, 0015]
- 0030 Security review of the Phase 0 platform (security-reviewer, M) depends_on: [0008, 0009, 0013, 0014, 0016, 0017]
- 0031 Deploy to Cloudflare (owner-approved only) (platform-engineer, M) depends_on: [0018, 0029, 0030] **[blocked: owner question]**

## Parallelism
A ticket can start once every `depends_on` ticket is `done`. Waves below assume each earlier wave is finished; tickets in the same wave have disjoint `touches` (the only shared path is `pnpm-lock.yaml`, regenerated with `pnpm install` after a rebase, never hand-merged).
- Wave 1: 0001
- Wave 2: 0002, 0003
- Wave 3: 0004, 0005, 0019, 0022
- Wave 4: 0006, 0008, 0009, 0020
- Wave 5: 0007, 0012, 0021, 0023, 0024
- Wave 6: 0010, 0013, 0025
- Wave 7: 0011, 0026, 0027
- Wave 8: 0014
- Wave 9: 0015, 0016, 0017
- Wave 10: 0018, 0028, 0030
- Wave 11: 0029
- Wave 12: 0031

Practical notes:
- After 0001, the server track (0002) and the web track (0003) run in parallel; after 0006 the platform splits into four lanes: limits and filter (0008, 0009), registry and placeholder rules (0012, 0013), room core (0007 -> 0010 -> 0011), and web (0019, 0020, 0022 can start much earlier, right after 0003 and 0005).
- 0016 (Node adapter) and 0017/0018 (Durable Object adapter) run in parallel after 0014. 0016 cannot start until the owner approves `ws`.
- 0023 and 0024 run in parallel; 0026 and 0027 run in parallel after 0025.
- 0031 stays blocked until the owner approves a deploy.

## Critical path
0001 -> 0002 -> 0005 -> 0006 -> 0007 -> 0010 -> 0011 -> 0014 -> 0017 -> 0028 -> 0029 -> 0031 (12 tickets). Lengthening risks: 0016 (blocked on the `ws` approval) also gates 0029, so it is effectively on the path until approved. 0018 and 0030 must finish before 0031.

## Deviations from the seed breakdown
- Seed 0012 (registry and placeholder game, game-engineer) is split in two: 0012 `game-registry` (platform, S, server code) and 0013 `placeholder-game-rules` (game-engineer, M). The registry is platform code under `packages/server`; a game-engineer must not touch it.
- New 0014 `room-game-runner`: the seed had nothing that wires a plugin into the room (start, intent routing, per-viewer views, plugin timers to room timers, scores, back to lobby). Without it the placeholder game could not run.
- New 0015 `bot-seat-filling`: bots (needed so games work with 2 players) are driven by the room, not by adapters; kept separate to keep 0014 at size M.
- Seed 0011 `phase-machine-and-timers` became 0011 `scheduler-and-room-phase`: timers are JSON in room state plus `alarmAt` on every result (Durable Objects have one alarm), with seat expiry.
- Seed 0007 `room-codes-rng-clock` now also depends on 0006 and touches `packages/shared` (seeded `Rng` and `createTestCtx`), because game tests in `games/` may only import shared. The `Rng` state is a single number so it survives hibernation.
- Seed 0013, 0014 and 0015 (adapters) are now 0016, 0017 and 0018, and the Durable Object adapter is split differently: 0017 uses a `RoomStore` interface with an in-memory store, 0018 adds the real storage, race-safe create, idle cleanup and cost guard. Do not deploy 0017 without 0018.
- Seed 0016-0021 web tickets renumbered 0019-0027. New 0022 `local-qr-encoder` (decision: implement a minimal local QR encoder, no dependency; if that proves unreliable the ticket blocks and asks). The seed's 0021 is split: 0025 `game-view-registry-and-outlet` (the contract, lazy registry, outlet, error recovery, D15) and 0026 `placeholder-game-views`; 0027 `results-and-scoreboard-screens` is new because the room-level results phase needs a screen.
- Seed 0024 `deploy-cloudflare` is 0031, created with `status: blocked`, with the doc re-verification as its first step.
- New 0028 `dev-command-and-proxy`: `pnpm dev` and the web-to-worker proxy had no owner in the seed.
- 0003 pre-wires the three stub routes and `games/registry.ts` so the web tickets never edit `app.routes.ts` in parallel. 0002 pre-defines all server package scripts so adapter tickets never edit `package.json` scripts.
- Seed 0023 (security review) is now 0030. The `security-reviewer` role is read-only and cannot create ticket files, so findings go into its handoff and a ticket-author run (or the owner) turns them into tickets.
- 0016 (Node adapter) is created `status: blocked`: `ws` is not on the approved dependency list in the root `CLAUDE.md`.
- Interface tickets 0005 and 0006 record D13 and D14 in `docs/DECISIONS.md`; 0025 records D15; 0031 records D16.

## Open questions for the owner
1. **Approve `ws` and `@types/ws`** (and `tsx` only if Node's native type stripping cannot run the workspace) for the Node adapter, ticket 0016. It is named in `packages/server/CLAUDE.md` but not in the root approved list. Until answered, 0016, and with it 0029 (e2e), cannot complete. (Alternative: run e2e against `wrangler dev` only; 0029 supports `E2E_TARGET=wrangler`.)
2. **Tooling dependencies treated as approved**: `eslint`, `typescript-eslint`, `prettier` (0001, named by the roadmap and your seed), `angular-eslint`, `@playwright/test` and `@axe-core/playwright` (0003, named in `packages/web/CLAUDE.md` and `docs/TESTING.md`). Veto any of these before 0001 or 0003 starts. `@cloudflare/workers-types` and `@cloudflare/vitest-pool-workers` were NOT assumed; types come from `wrangler types` and the Durable Object adapter is tested with fakes.
3. **Angular 22 availability**: 0003 blocks itself if the registry has no Angular 22. Confirm 22 is the intended major.
4. **Shell design**: no mock exists for join, host lobby, phone shell or results, so tickets 0019-0027 match `docs/DESIGN.md` only. Do you want a shell mock first (a design ticket) or is a designed-by-doc shell fine for Phase 0?
5. **Manifests live in `packages/shared`** (per `docs/ARCHITECTURE.md`), which conflicts with 'games never edit shared without an interface change'. Resolution used: adding a game's manifest is a one-line change inside `packages/shared/src/manifests/`, done by that game's own ticket, serialized because the list file is shared. Confirm.
6. **Join policy**: new players may join only in the lobby; returning players rejoin any time with their token (0010). Seat hold 60 s, 12 players max per room, 4-hour room lifetime and 15-minute idle cleanup are defaults (0010, 0018) you may want to change.
7. **Bots are disclosed** in the player list (`isBot`, 0015). Confirm that is the intended product behaviour.
8. **Content tone and filter list** (0009): a small conservative built-in list; you must review it before public launch. Name length 16, free text 200 and frame cap 4096 bytes are defaults (0005).
9. **Per-IP join scanning limit** at the Worker level needs either a Cloudflare rate-limiting binding or an extra object (0017 implements per-room limits and writes a recommendation). Decide before the public launch.
10. **Placeholder game visibility**: 0031 asks whether to hide it from the public lobby. Also: git remote and Actions access for 0004's first run.
11. **Deploy approval** (0031): account, hosting for the web build, and when.
12. Open items already in `docs/DECISIONS.md` (licence, content tone, ticket tool, direct-to-master once CI exists) are unchanged.
