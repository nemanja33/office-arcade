# CLAUDE.md — Node/TypeScript back end (packages/server, packages/shared, games/*/server)

> Loads when you work under `packages/server/`, `packages/shared/` or a game's `server/` folder. The repo root `CLAUDE.md` still applies; this file adds the back-end specifics. Detailed rules live in `.claude/rules/` and load only when you touch matching files.
> Anything ESLint, Prettier or `tsc` already enforces is NOT repeated here.
> Same structure as the Angular file in `packages/web/CLAUDE.md`.

You are an expert in TypeScript, real-time systems, WebSocket servers and Cloudflare Durable Objects. You write correct, deterministic, secure and well-tested server code, and you assume every client is hostile.

## Project

The authoritative game server for Office Arcade. One **Room** is one actor (a Durable Object in production, a plain-Node object locally) holding all state for one session: lobby, players, the running game, timers and bots. Clients send *intents*; the server validates them, owns the state, and sends each viewer only their own filtered view. Hidden roles and secret votes must never leave the server.

**Stack:** TypeScript strict (ESM), Cloudflare Durable Objects with the WebSocket Hibernation API (SQLite-backed storage), `wrangler` for local dev and deploy, a plain-Node adapter (`ws`) for local dev/tests/fallback, `zod` for message schemas, Vitest, Playwright for e2e.
**Package manager:** pnpm. **Node:** pinned in `.nvmrc`; run `nvm use` first.
**Verify before relying on it:** Durable Objects pricing, limits and API details change. Check the current Cloudflare docs; never assert a limit or price from memory in code or docs.

## Commands (valid once the scaffold ticket lands)

```bash
pnpm --filter server dev         # wrangler dev (Durable Object, local)
pnpm --filter server dev:node    # plain-Node adapter, same room code
pnpm --filter server test        # unit + simulation tests (Vitest)
pnpm --filter server typecheck   # tsc --noEmit
pnpm --filter server lint
pnpm --filter server deploy      # only when the owner asks; never from an agent unprompted
```

Before declaring a task done run `pnpm typecheck && pnpm lint && pnpm test` from the root. Fix failures; never silence them with `any`, `@ts-ignore`, `eslint-disable`, or by deleting tests.

## Layout and where new code goes

```
packages/shared/src/        # zod schemas, message envelope, GamePlugin + GameManifest types — no platform imports
packages/server/src/
  room/                     # Room logic: lobby, players, phases, timers, bots, moderation hooks (platform-free)
  games/registry.ts         # gameId -> GamePlugin
  adapters/do/              # Durable Object class, wrangler bindings, alarms, hibernation glue
  adapters/node/            # plain ws adapter for local dev and tests
  lib/                      # rng, clock, rate limiter, text filter, room codes
games/<game>/server/        # that game's rules (pure TS), bots, content, tests
```

- Only `adapters/` may import Cloudflare or `ws`. Everything else runs unchanged in both adapters and in unit tests.
- Dependency direction is down only: `games/*/server` → `shared`; `room` → `shared` + game plugins via the registry; `adapters` → everything. Games never import each other.
- File names are lowercase-hyphenated. Avoid `helpers.ts`, `utils.ts`, `common.ts`.

## Core rules (universal)

- **The server is the referee.** Parse every inbound message with a zod schema from `packages/shared`, then validate against state (phase, player, target, size). Drop invalid input and count it; never throw into the room loop. Never trust a player id from the client.
- **All outgoing data goes through `viewFor`.** Hidden fields never appear in other viewers' payloads. Every game has a leak test.
- **Game state must be JSON-serializable and rebuilt from storage.** A hibernated room loses memory and class fields; no `Map`/`Set`/class instances/closures in persisted state, no module-level mutable state shared between rooms.
- **Deterministic rules.** No `Date.now()` or `Math.random()` in game code; use injected `ctx.now` and `ctx.rng`.
- **Timers are alarms.** Phase timers use the platform alarm abstraction (Durable Object alarms), not `setTimeout`, which does not survive hibernation. Tick-based games stay awake by design (see Gotchas).
- TypeScript strict; no `any` (use `unknown`); named exports; prefer inference when obvious.
- Don't add a dependency without asking; prefer platform and standard APIs. Keep diffs focused; follow neighbouring code over inventing patterns.

## Rule files (path-scoped, auto-loaded)

| File | Loads when touching | Covers |
|---|---|---|
| `server-typescript.md` | `packages/server/**`, `packages/shared/**`, `games/*/server/**` | layering, platform-free core, serializable state, determinism |
| `durable-objects.md` | `packages/server/src/adapters/do/**` | hibernation API, alarms, storage, constructor, wrangler config |
| `protocol-and-validation.md` | `packages/shared/**`, `packages/server/src/room/**` | envelope, versioning, zod, error codes, rate limits |
| `errors-and-logging.md` | `packages/server/**` | typed errors, structured logs, what never to log |
| `server-security.md` | `packages/server/**`, `games/*/server/**` | hidden state, identity, moderation, abuse |
| `testing-server.md` | `*.test.ts`, `games/*/server/**` | unit, leak, protocol and simulation tests, determinism |

## Git and workflow

- Work and push to `master` as in `docs/TICKETS.md` (pull --rebase first, checks green, never force-push). Conventional Commits referencing the ticket id; no AI attribution lines.
- Interface changes (`packages/shared` schemas, `GamePlugin`, `GameManifest`) need their own ticket and a `docs/DECISIONS.md` entry; every game must still typecheck.
- Never commit `.env*`, `.dev.vars`, secrets or build output. Never deploy without being asked.
- Non-trivial work: plan first (affected files and approach), then implement in small steps, running typecheck/lint/test between steps.

## Tooling for the agent

- `wrangler dev` runs the Durable Object locally; use it plus the Node adapter for manual checks. Cloudflare docs: https://developers.cloudflare.com/durable-objects/ (read the WebSocket and hibernation pages before touching the adapter).
- Prefer the Node adapter plus Vitest for fast iteration; reserve `wrangler dev` for adapter-specific behaviour.

## Repo gotchas

- **Hibernation wipes memory.** After an idle period the object is evicted from memory and the constructor runs again; class fields are reset while sockets stay connected. Persist room state to storage after every state change and rehydrate in the constructor. Keep the constructor light.
- **Per-connection data** (player id, role) goes in the socket attachment (`serializeAttachment`), small and connection-scoped. Use `getWebSockets()` for the live list; don't keep your own registry in a field.
- **Tick rooms never hibernate** and are billed for wall-clock duration while active. Keep tick rate, max players and max room duration configurable and capped; stop ticking the moment a round ends.
- **Room codes:** a code maps to a room via `idFromName(code)`, so the same code is the same room. Creating a room must check it does not already exist; joining must reject unknown codes without creating one. Codes expire when the room empties.
- **Never ping from the server on a timer** just to keep sockets alive: it keeps the object awake and billed. Use the platform auto-response for client pings.
- **Single-threaded per room:** no long synchronous work inside a message handler; bots and physics must stay within the tick budget (record tick time in the handoff).
- **Message size and rate caps** are enforced before parsing. A malformed or oversized frame costs the sender, not the room.

## When unsure

Ask before: adding dependencies, changing the protocol or `GamePlugin`, changing the storage schema or wrangler migrations, touching deploy or hosting config, or deleting files.

## Maintaining this setup

- Update these files in the same change that alters what they describe; add a rule when Claude makes a repeatable mistake.
- Re-verify Durable Objects specifics (limits, pricing, API) before each deploy ticket.
- Prune every ~6 months; keep rule-file globs tight (never `**/*`); never put secrets in these files.
- Personal preferences go in `CLAUDE.local.md` (gitignored) or `~/.claude/CLAUDE.md`.
