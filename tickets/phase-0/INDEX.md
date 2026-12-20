# Phase 0 ticket index

Thirty-two tickets for the platform skeleton (`docs/ROADMAP.md` Phase 0). Format and rules: `docs/TICKETS.md`. Each ticket file is `tickets/phase-0/<id>-<slug>.md`. Phase 0 is done when three real browsers play the placeholder game through a deployed URL and all checks are green.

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
- 0016 Node adapter (ws) running the same room (platform-engineer, M) depends_on: [0014]
- 0017 Durable Object adapter core (hibernation, attachments, alarms) (platform-engineer, M) depends_on: [0014]
- 0018 Durable Object persistence, rehydration, idle cleanup, cost guard (platform-engineer, M) depends_on: [0017]

## Web platform
- 0019 Design tokens and shell styles (angular-engineer, M) depends_on: [0003]
- 0020 RoomConnection service (angular-engineer, M) depends_on: [0003, 0005]
- 0021 Join / create page (angular-engineer, S) depends_on: [0019, 0020, 0032]
- 0022 Local QR code encoder and component (angular-engineer, M) depends_on: [0003]
- 0023 Host lobby screen (angular-engineer, M) depends_on: [0006, 0019, 0020, 0022, 0032]
- 0024 Phone shell: name entry, waiting, reconnecting (angular-engineer, M) depends_on: [0019, 0020, 0032]
- 0025 Game view registry and outlet (angular-engineer, M) depends_on: [0006, 0021, 0023, 0024]
- 0026 Placeholder game host and phone views (angular-engineer, M) depends_on: [0013, 0025]
- 0027 Results and scoreboard screens (angular-engineer, S) depends_on: [0025, 0032]
- 0032 Shell mocks in `mocks/shell/` (angular-engineer, M) depends_on: [] (owner approves the mocks before 0021, 0023, 0024, 0027 start)

## Quality and release
- 0028 One-command local dev and dev proxy (platform-engineer, S) depends_on: [0003, 0017]
- 0029 End-to-end: three browsers play the placeholder game (qa-engineer, M) depends_on: [0016, 0026, 0027, 0028, 0015]
- 0030 Security review of the Phase 0 platform (security-reviewer, M) depends_on: [0008, 0009, 0013, 0014, 0016, 0017]
- 0031 Deploy to Cloudflare (owner-approved only) (platform-engineer, M) depends_on: [0018, 0029, 0030] **[blocked: owner approval, deferred until local testing is done]**

## Parallelism
A ticket can start once every `depends_on` ticket is `done`. Waves below assume each earlier wave is finished; tickets in the same wave have disjoint `touches` (the only shared path is `pnpm-lock.yaml`, regenerated with `pnpm install` after a rebase, never hand-merged).
- Wave 1: 0001, 0032 (0032 stays in `review` until the owner approves the mocks; 0021, 0023, 0024, 0027 wait for it)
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
- 0016 (Node adapter) and 0017/0018 (Durable Object adapter) run in parallel after 0014. `ws` is approved (owner, 2026-12-20).
- 0023 and 0024 run in parallel; 0026 and 0027 run in parallel after 0025.
- 0031 stays blocked until the owner approves a deploy (deferred: nothing is deployed until the owner has tested locally).

## Critical path
0001 -> 0002 -> 0005 -> 0006 -> 0007 -> 0010 -> 0011 -> 0014 -> 0017 -> 0028 -> 0029 -> 0031 (12 tickets). Lengthening risks: 0016 also gates 0029. 0018 and 0030 must finish before 0031.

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
- 0016 (Node adapter) was created `status: blocked` pending approval of `ws`; the owner approved it on 2026-12-20, so it is `todo`.
- New 0032 `shell-mocks` (owner asked for a shell mock first, 2026-12-20): static HTML mocks in `mocks/shell/`; the shell UI tickets 0021, 0023, 0024 and 0027 depend on it.
- Interface tickets 0005 and 0006 record D13 and D14 in `docs/DECISIONS.md`; 0025 records D15; 0031 records D16.

## Owner decisions (2026-12-20)
- `ws` and `@types/ws` approved for 0016; `tsx` only if native TypeScript stripping cannot run the workspace.
- Tooling dependencies listed in the earlier question 2 are fine. Angular 22 confirmed.
- Shell mocks first: new ticket 0032; UI tickets match them.
- Manifests: one line per game in `packages/shared/src/manifests/`, done by that game's own ticket.
- Room lifetime is 2 hours (0018); every other default stays: lobby-only joining with token rejoin, 60 s seat hold, 12 players, 15 min idle cleanup, 16-char names, 200-char text, 4096-byte frames, bots shown as bots.
- Global per-IP scan limit: use the Cloudflare Workers Rate Limiting binding behind an `IpLimiter` interface (0017).
- Placeholder game is hidden from the public lobby on deploy (0031).
- Filter list review (0009) is postponed until before public launch.
- Deploy (0031): deferred; nothing is deployed until the owner has tested locally.

## Open questions for the owner
1. Content tone and the filter list (0009) need review before public launch.
2. Deploy approval (0031): account, web hosting choice and timing, when the owner is ready. Also the git remote and Actions access for 0004's first run.
3. Open items already in `docs/DECISIONS.md` (licence, content tone, ticket tool, direct-to-master once CI exists) are unchanged.
