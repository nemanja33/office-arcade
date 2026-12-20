---
id: 0002
title: Server and shared package skeletons
role: platform-engineer
status: review
owner: claude
size: M
depends_on: [0001]
touches:
  - packages/shared/**
  - packages/server/**
  - pnpm-lock.yaml
must_not_touch:
  - packages/web/**
  - games/**
  - docs/**
  - tickets/**
read_first:
  - CLAUDE.md
  - packages/server/CLAUDE.md
  - docs/ARCHITECTURE.md
  - .claude/rules/server-typescript.md
  - .claude/rules/durable-objects.md
  - docs/TESTING.md
---

## Goal
`packages/shared` (`@office-arcade/shared`) and `packages/server` (`@office-arcade/server`) exist as empty, strictly typed, linted packages with the folder layout from `packages/server/CLAUDE.md`, each with one passing smoke test, so later tickets only add files inside them.

## Context
- `shared` is consumed as TypeScript source (its `exports` point at `src/index.ts`), no build step.
- `server` includes `../../games/*/server/**` in its `tsconfig`, ESLint and Vitest `include`, so a game's rules are typechecked, linted and tested by the server package without per-game config edits.
- Pre-define every `packages/server` script now so later adapter tickets never edit `package.json` scripts: `dev` (`wrangler dev`), `dev:node` (runs `src/adapters/node/main.ts`; fails with a clear message until 0016), `test`, `typecheck`, `lint`, `deploy` (must print "deploys are owner-run, see ticket 0031" and exit non-zero).
- `wrangler` is approved. Create `wrangler.jsonc` as a stub: name `office-arcade`, `compatibility_date` set to the day you do this, a `main` pointing at `src/adapters/do/worker.ts`, NO bindings or migrations yet (0017 adds the Room class and first migration). Do not run `wrangler deploy`.
- Types for Workers come from `wrangler types` (approved tool), not from `@cloudflare/workers-types` (not approved).

## Non-goals
- `pnpm-lock.yaml` is shared with 0003, which may run in parallel: after a rebase conflict, regenerate it with `pnpm install`, never hand-merge.
- No protocol, plugin types or room code (0005 onward). No adapter code. No Node-adapter dependency (`ws`, 0016).

## Acceptance criteria
- [ ] `packages/shared/src/index.ts` exists (can be empty export `export {}`) and `packages/shared/package.json` has name `@office-arcade/shared`, `type: module`, `exports` -> `./src/index.ts`, scripts `typecheck`, `lint`, `test`. Proof: `pnpm --filter @office-arcade/shared typecheck lint test` passes.
- [ ] `packages/server/src/` contains the folders `room/`, `games/`, `adapters/do/`, `adapters/node/`, `lib/` (each with a `.gitkeep` or its first real file), matching `packages/server/CLAUDE.md`. Proof: `ls` output in the handoff.
- [ ] Each package has exactly one smoke test that imports through the `@office-arcade/shared` alias from the server package, proving the alias resolves in Vitest, `tsc` and ESLint. Proof: `pnpm --filter @office-arcade/server test` passes and the test file imports `@office-arcade/shared`.
- [ ] A deliberately failing type in `packages/shared/src` makes `pnpm typecheck` fail from the root (then revert). Proof: pasted failing output.
- [ ] `pnpm --filter @office-arcade/server exec wrangler --version` runs and `wrangler types` (or the documented equivalent) can be run without a Cloudflare login; if it needs login, record that and the workaround. Proof: command output.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Read the current Wrangler docs for config format before writing `wrangler.jsonc`; do not rely on memory. Vitest `resolve.alias` must mirror `tsconfig.base.json` paths. If `exports` pointing at `.ts` does not work with Vitest or Angular later, record it; 0003 will hit it first for web.

## Verification commands
- `pnpm --filter @office-arcade/shared test`
- `pnpm --filter @office-arcade/server test`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed: `packages/shared` (package.json, tsconfig, vitest config with alias mirror, eslint config re-exporting root, `src/index.ts` = `export {}`, smoke test). `packages/server` (same plus `wrangler.jsonc` stub: name `office-arcade`, main `src/adapters/do/worker.ts`, `compatibility_date` 2026-12-20, no bindings; scripts `dev`, `dev:node`, `typecheck`, `lint`, `test`, `deploy`; `src/{room,games,adapters/do,adapters/node,lib}` with `.gitkeep`; smoke test imports `@office-arcade/shared`). Server tsconfig, ESLint and Vitest include `../../games/*/server/**`. `wrangler` 4.176.0 added as a server devDependency.
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` green (one test in each package). A temp `const bad: number = 'x'` in shared failed root typecheck with TS2322 (reverted); a temp import of a missing export from `@office-arcade/shared` in server failed with TS2305 (alias resolves in tsc). `pnpm --filter @office-arcade/server exec wrangler --version` prints 4.176.0; `wrangler types` ran without a Cloudflare login (output file `worker-configuration.d.ts` deleted, not committed; `types: []` in tsconfig so nothing uses it yet; 0017 decides whether to generate it). `pnpm --filter @office-arcade/server run deploy` prints the owner-run message and exits 1. Note: use `pnpm run deploy`; bare `pnpm deploy` is a built-in pnpm command.
- Decisions and deviations: (1) Two edits outside `touches`, both required to make the ticket pass: `pnpm-workspace.yaml` gained `allowBuilds: {esbuild: true, workerd: true}` (pnpm 12 refuses to install otherwise; approved via `pnpm approve-builds`), and `tsconfig.base.json` dropped `baseUrl` (deprecated in TypeScript 6, error TS5101) and now uses `./`-prefixed `paths`. (2) `shared` package scripts use per-package `eslint.config.js` that re-exports the root config. (3) Server vitest inlines `@office-arcade/shared` so the TS-source `exports` resolves; `exports` pointing at `.ts` works in Vitest and tsc, 0003 should check Angular. (4) No `@types/node` (not approved); `types: []` so Node globals are unavailable until asked.
- Follow-up tickets proposed: none.
