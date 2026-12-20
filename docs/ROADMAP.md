# Roadmap

Single source for what gets built and in what order. Games are built one at a time (decision D6). Tickets are cut from this file by the `ticket-author` role.

## Phase 0: platform skeleton (blocks everything)
Goal: a lobby that works end to end with a placeholder game, locally and on Cloudflare.
1. **Repo scaffold:** pnpm workspace, TypeScript strict config, ESLint, Vitest, `.nvmrc`, Angular workspace in `packages/web`, wrangler config. CI workflow running typecheck, lint, test.
2. **Shared interfaces:** zod message schemas and envelope (see `docs/ARCHITECTURE.md` Protocol), `GamePlugin`, `GameManifest`, bot interface. These block every game ticket.
3. **Room core:** create/join by 4-letter code, player list, host vs player roles, reconnect token, server-owned phase machine and timers, host kick.
4. **Adapters:** Durable Object adapter and Node adapter running the same room code; one command starts everything locally.
5. **Web shells:** join/create page, host screen (QR + code + player list), phone shell (name entry, waiting states), `RoomConnection` service, lazy game view registry, design tokens (`docs/DESIGN.md`).
6. **Moderation and limits:** name filter, rate limiter, payload caps, kick/lock (`docs/SECURITY-AND-MODERATION.md`).
7. **Placeholder game** exercising lobby, phases, voting and results; e2e test with 3 browser contexts.
8. **Deploy to Cloudflare** (owner has an account). Before this: verify current Durable Objects pricing, limits and hibernation behaviour, and add the per-room cost guard (idle timeout, max duration).

Phase 0 is done when three real browsers play the placeholder game through a deployed URL, and all checks are green.

## Game order
1. Reply All
2. Cursor Royale base (cursor layer + Pop the pink), then Herd the Intern, Team Tug-of-War, The Floor Is Lava
3. Who Pushed to Prod?
4. Meeting Bingo, Crowd Control, Whisper Sketch, Chair Derby
5. Blend In (playtest the mock's idea first)

Each game: spec in `docs/games/<name>.md`, mock in `mocks/`, tickets for server rules, Angular views, bots, content, tests, then a QA and security review.

## After the first games ship (not scoped)
Accounts and persistence, leaderboards, daily challenge, custom content packs, ads and consent management, a spectator/audience mode, localisation, analytics. Each needs a decision entry before work starts.

## Open
Project name, licence, content tone, ticket tool beyond repo markdown.
