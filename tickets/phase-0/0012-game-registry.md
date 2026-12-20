---
id: 0012
title: Game registry
role: platform-engineer
status: todo
owner:
size: S
depends_on: [0006]
touches:
  - packages/server/src/games/registry.ts
  - packages/server/src/games/registry.test.ts
must_not_touch:
  - packages/shared/**
  - packages/server/src/room/**
  - packages/server/src/adapters/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/ARCHITECTURE.md
  - .claude/rules/games.md
  - .claude/rules/server-typescript.md
---

## Goal
The server can look up a `GamePlugin` by `gameId` through one validated registry whose set of games always matches the shared manifests.

## Context
- `createGameRegistry(plugins)` returns `{ get(id), list() }`; it throws at creation when ids repeat, when a plugin's `manifest` is not the entry in `GAME_MANIFESTS` for its id, or when a plugin id has no manifest. No module-level mutable state; no `Map` exposed in persisted state (a Map inside the registry object is fine, it is rebuilt at start).
- Type erasure without `any`: use the erased plugin type from 0006 so plugins with different state/intent/view types fit one registry.
- The default registry instance (which imports the placeholder game) is created by 0014, because it depends on 0013.

## Non-goals
- No game code, no room integration, no default instance.

## Acceptance criteria
- [ ] Duplicate ids, a plugin without a manifest entry, or a manifest mismatch throw at creation with a clear message; a valid set works and `get('missing')` returns `undefined`. Proof: `pnpm --filter @office-arcade/server test -- registry`.
- [ ] `list()` returns manifests in `GAME_MANIFESTS` order. Proof: test `list order`.
- [ ] The registry file imports nothing from `adapters/`. Proof: `pnpm lint`.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Tests use tiny inline fake plugins built with the type helper from 0006.

## Verification commands
- `pnpm --filter @office-arcade/server test -- registry`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
