---
id: 0001
title: Monorepo root tooling
role: platform-engineer
status: review
owner: claude
size: M
depends_on: []
touches:
  - package.json
  - pnpm-workspace.yaml
  - pnpm-lock.yaml
  - tsconfig.base.json
  - eslint.config.js
  - prettier.config.js
  - .prettierignore
  - .editorconfig
  - .nvmrc
  - .gitignore
must_not_touch:
  - packages/**
  - games/**
  - docs/**
  - mocks/**
  - .claude/**
read_first:
  - CLAUDE.md
  - docs/ROADMAP.md
  - docs/DECISIONS.md
  - docs/ARCHITECTURE.md
  - .claude/rules/server-typescript.md
  - packages/server/CLAUDE.md
---

## Goal
A fresh clone can `pnpm install` and run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm format:check` from the root, with strict shared TypeScript and lint config that every package extends. The root `package.json` also satisfies the global `~/.claude/CLAUDE.md` `@package.json` import.

## Context
- `pnpm-workspace.yaml` lists `packages/*` only; games are plain folders compiled through path aliases (see Implementation notes).
- Dependencies approved for this ticket (named by the Phase 0 scaffold item in `docs/ROADMAP.md` and the owner's seed): `typescript`, `eslint`, `typescript-eslint`, `prettier`, `vitest`. Nothing else. If you think you need anything else, set `status: blocked` with the question.
- Pin Node in `.nvmrc` to the current Active LTS line; check Angular 22's supported Node range first (`ng` is installed by 0003, so read the Angular docs/release notes, do not guess). Record the choice in the handoff.
- Root scripts delegate with `pnpm -r --if-present <script>` so they pass while no package exists yet.

## Non-goals
- Does not create any package (0002, 0003), CI (0004), or Angular-specific lint config (0003 adds `angular-eslint` inside `packages/web`).
- Does not decide how the Node adapter runs TypeScript (0016).

## Acceptance criteria
- [ ] When a clean clone runs `pnpm install --frozen-lockfile`, then it succeeds and `.nvmrc` matches the Node version used. Proof: command output.
- [ ] Root `package.json` has scripts `dev`, `typecheck`, `lint`, `test`, `format`, `format:check`, a `packageManager` field, `private: true`, and `engines.node` matching `.nvmrc`. `dev` fails loudly with a message naming ticket 0028 (it is wired there). Proof: `pnpm run` lists them; `pnpm dev` exits non-zero with that message.
- [ ] `tsconfig.base.json` enables `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `verbatimModuleSyntax`, `isolatedModules`, `skipLibCheck: false`, and defines `paths` aliases `@office-arcade/shared` -> `packages/shared/src/index.ts` and `@games/*` -> `games/*` (targets may not exist yet). Proof: `pnpm exec tsc -p tsconfig.base.json --showConfig` shows them.
- [ ] ESLint flat config bans `any` (`@typescript-eslint/no-explicit-any` error), `@ts-ignore`/`@ts-nocheck`, and default exports (except config files), and enforces the layering from `.claude/rules/server-typescript.md` with `no-restricted-imports`: `packages/shared/**` imports no other workspace code; `games/*/server/**` imports only `@office-arcade/shared`, never `@angular/*`, `packages/server`, `packages/web` or another game; `packages/server/src/**` outside `adapters/**` never imports `ws` or `cloudflare:*`/`@cloudflare/*`. Proof: temporarily add an offending file for each rule, show `pnpm lint` fails, delete the file; paste the three failing outputs in the handoff.
- [ ] `.prettierrc`-equivalent config and `.editorconfig` agree (2 spaces, LF, single quotes, final newline); `pnpm format:check` passes on the repo. Proof: command output.
- [ ] `.gitignore` covers `node_modules`, `dist`, `.angular`, `.wrangler`, `.dev.vars`, `.env*`, `coverage`, `playwright-report`, `test-results`. Proof: `git check-ignore -v` for each.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
- ESLint flat config at the root should expose per-area blocks (shared, server, games server, games web) so packages and 0003 can extend rather than copy. Games' web code is linted by `packages/web` (0003), not here.
- Path aliases in `tsconfig.base.json` only declare intent; each package's Vitest config must mirror them with `resolve.alias` (no `vite-tsconfig-paths`, that would be a new dependency). 0002 and 0003 do that.
- Keep the config small; no plugin beyond the approved list.

## Verification commands
- `pnpm install --frozen-lockfile`
- `pnpm typecheck && pnpm lint && pnpm test && pnpm format:check`
- `pnpm dev; echo $?`

## Handoff report
- What changed: `package.json` (scripts, `packageManager: pnpm@12.30.1`, pinned devDeps eslint 10.17.0, prettier 3.10.3, typescript 6.0.3, typescript-eslint 8.76.0, vitest 5.1.2), `pnpm-workspace.yaml` (`packages/*`), `pnpm-lock.yaml`, `tsconfig.base.json` (strict flags, `@office-arcade/shared` and `@games/*` paths (`./` prefixed, `baseUrl` removed by 0002); a base config alone has no inputs, so `tsc -p tsconfig.base.json --showConfig` errors TS18003, and the flags and aliases were proven through a temp config that extends it), `eslint.config.js` (exported `baseRules`, `sharedBlock`, `serverBlock`, `gamesServerBlock` for packages to extend), `prettier.config.js`, `.prettierignore`, `.editorconfig`, `.nvmrc` (24.24.0), `.gitignore` (+`playwright-report/`, `test-results/`).
- Commands run and results: `pnpm install --frozen-lockfile` ok; `pnpm typecheck`, `lint`, `test`, `format:check` exit 0 (no workspace packages yet, so `pnpm -r` reports "No projects matched"); `pnpm dev` exits 1 with the 0028 message. Layering proof: temporary files failed lint with `no-restricted-imports` (`ws` in `server/src/room`; `@angular/*` and `@games/*` in `games/foo/server`; relative import of `server` from `shared`), plus `no-explicit-any`, `ban-ts-comment` (`@ts-ignore`) and default-export errors; files removed. `git check-ignore` confirms every required pattern.
- Decisions and deviations: Node pinned to 24.24.0, not the current 24.14.0 install: Angular 22 CLI/core require `^22.22.3 || ^24.15.0 || >=26` (npm `engines`). `engines.node` is `>=24.24.0`. TypeScript is 6.0.3, not latest 7.x: `typescript-eslint` 8.76 supports `<6.1` and Angular 22's compiler-cli requires `>=6.0 <6.1`. `@types/node` is not added (not approved); the Node adapter ticket (0016) will need it and should ask. Markdown (`*.md`), `docs`, `tickets`, `.claude` and `mocks` are in `.prettierignore` so format checks do not rewrite docs. ESLint ignores `packages/web` and `games/*/web` (0003 owns it). pnpm was missing on the machine; installed with `corepack enable` (owner approved); pnpm store lives in `/run/media/dothog/New Volume/.pnpm-store`. Run `nvm use` (24.24.0) first.
- Follow-up tickets proposed: none. 0016 must request `@types/node`.
