---
id: 0003
title: Angular 22 web scaffold
role: angular-engineer
status: review
owner: claude
size: M
depends_on: [0001]
touches:
  - packages/web/**
  - pnpm-lock.yaml
must_not_touch:
  - packages/shared/**
  - packages/server/**
  - games/**
  - docs/**
read_first:
  - CLAUDE.md
  - packages/web/CLAUDE.md
  - docs/ARCHITECTURE.md
  - docs/DESIGN.md
  - .claude/rules/angular-components.md
  - .claude/rules/routing.md
  - .claude/rules/testing-web.md
  - .claude/rules/accessibility.md
---

## Goal
`packages/web` is an Angular 22 workspace (standalone, zoneless, signals) created with the CLI, with lint, unit test, Playwright + axe config and three stub routes in place, so every web ticket after this adds files without editing app wiring.

## Context
- Create with the Angular CLI (`pnpm dlx @angular/cli@22 new ...` inside `packages/web`, skipping git init; pick zoneless, SCSS or plain CSS per the CLI defaults but prefer plain CSS, Vitest as the unit runner, no SSR). If Angular 22 is not available from the registry, set `status: blocked` with that question; do not substitute another version.
- Dependencies approved here: the Angular CLI and its standard `@angular/*` packages, `angular-eslint` (via `ng add angular-eslint`), and `@playwright/test` plus `@axe-core/playwright` (named in `packages/web/CLAUDE.md` and `docs/TESTING.md` as the web e2e stack; this ticket only configures them). Anything else: ask.
- `pnpm-lock.yaml` is shared with 0002, which may run in parallel: after a rebase conflict, regenerate the lockfile with `pnpm install`, never hand-merge it. Do not change root scripts.
- Pre-wire so later tickets do not collide: `app.routes.ts` with lazy routes `/` -> `features/join/pages/join-page.ts`, `/host/:code` -> `features/host/pages/host-page.ts`, `/play/:code` -> `features/phone/pages/phone-page.ts`, each a minimal stub component (visible heading with the route name) that its owning ticket (0021, 0023, 0024) replaces; `app.config.ts` with `provideZonelessChangeDetection` (if still needed in 22), router with `withComponentInputBinding`; `src/styles/index.css` referenced by `angular.json` (0019 fills it); `core/`, `shared/`, `features/`, `games/registry.ts` (empty typed stub) folders per `packages/web/CLAUDE.md`.
- Path aliases: web tsconfig extends `tsconfig.base.json`, resolves `@office-arcade/shared` and `@games/*`, and includes `../../games/*/web/**` in build, lint and unit-test globs.

## Non-goals
- No design tokens (0019), no RoomConnection (0020), no real pages. No e2e scenarios beyond a smoke (0029).

## Acceptance criteria
- [ ] `pnpm --filter @office-arcade/web build` succeeds and `pnpm --filter @office-arcade/web start` serves the stub pages at `/`, `/host/ABCD` and `/play/ABCD`. Proof: build output; curl or browser load of each route.
- [ ] The app is zoneless and standalone, no NgModules, no `zone.js` in the bundle. Proof: `grep -r zone.js packages/web/package.json packages/web/angular.json` returns nothing; app bootstraps.
- [ ] `pnpm --filter @office-arcade/web lint` runs angular-eslint including template accessibility rules and the root layering rules; adding `<button><img src=x></button>` or an `any` fails it (then revert). Proof: pasted failing output.
- [ ] One passing unit test (stub page renders its heading, zoneless TestBed) and one passing component that imports `@office-arcade/shared` through the alias (compile-time proof only; no schema needed yet). Proof: `pnpm --filter @office-arcade/web test`.
- [ ] Playwright config exists (`packages/web/playwright.config.ts`, tests in `packages/web/e2e/`) with chromium project and axe helper; one smoke e2e loads `/` against the production build and runs axe with zero violations. Browsers installed with `playwright install` (document the command in the handoff). Not part of `pnpm test`; script `test:e2e` exists in the web package. Proof: `pnpm --filter @office-arcade/web test:e2e` passes.
- [ ] Web `typecheck` script runs `tsc --noEmit` (or `ng build` type pass) and is picked up by root `pnpm typecheck`. Proof: root run output.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Prefer `ng generate` for boilerplate. Note the e2e folder is `packages/web/e2e/`, a deliberate reading of the `e2e/**` rule glob; record in the handoff if the rule globs need updating (propose a follow-up, do not edit `.claude/`).

## Verification commands
- `pnpm --filter @office-arcade/web build`
- `pnpm --filter @office-arcade/web test:e2e`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed: `packages/web` created with `ng new` (Angular CLI 22.3.2, plain CSS, no SSR, Vitest, zoneless by default in v22 so no zone provider or `zone.js`). `package.json` (`@office-arcade/web`, scripts `start`, `build`, `typecheck`, `lint`, `test`, `test:e2e`), `angular.json` (styles `src/styles/index.css`; unit-test include also globs `../../games/*/web/**/*.spec.ts`), tsconfigs extending `tsconfig.base.json` with the `@office-arcade/shared` and `@games/*` aliases and games web globs, `eslint.config.js` (angular-eslint TS + template + accessibility rules, root `baseRules`, no server/ws/cloudflare imports), `playwright.config.ts` + `e2e/axe.ts` + `e2e/smoke.spec.ts`, `src/app/{app.ts,app.config.ts,app.routes.ts}` (lazy `/`, `/host/:code`, `/play/:code`, `withComponentInputBinding`), stub pages in `features/{join,host,phone}/pages/`, `games/registry.ts` (typed empty `gameRegistry`), `core/` and `shared/` (`.gitkeep`), `styles/index.css` (empty, 0019). Two specs (3 tests).
- Commands run and results: root `pnpm typecheck`, `lint`, `test`, `format:check` all green (web 3 tests, shared 1, server 1). `pnpm --filter @office-arcade/web build` ok, three lazy chunks (join-page, host-page, phone-page), initial 198 kB raw. `grep -r zone.js packages/web/package.json packages/web/angular.json` returns nothing. Lint proof: a temp `<button><img src="x"></button>` template failed with `@angular-eslint/template/alt-text`, a temp `v: any` failed with `no-explicit-any` (files removed). `pnpm --filter @office-arcade/web test:e2e` passed: 1 test, axe WCAG 2.2 AA zero violations and no console errors on `/`. Routes `/host/ABCD` and `/play/ABCD` are only verified through the build's lazy chunks and routing config, not loaded in a browser (the stubs are replaced by 0023 and 0024).
- Browsers: `pnpm --filter @office-arcade/web exec playwright install chromium` (downloads to `~/.cache/ms-playwright`).
- Decisions and deviations: (1) `pnpm-workspace.yaml` (outside `touches`) gained `allowBuilds` entries set to `false` for `@parcel/watcher`, `lmdb`, `msgpackr-extract`, matching what the Angular CLI generates; pnpm 12 refuses to install without a decision. (2) `packages/web/package.json` has `"type": "module"` so ESLint loads its ESM config without a warning. (3) Exact pinned Angular versions (22.3.2), `typescript` 6.0.3 (Angular 22 compiler requires `>=6.0 <6.1`). (4) `jsdom` `^31.0.0` kept as the Angular CLI generated it for Vitest. (5) The root ESLint config ignores `packages/web`; the web config reuses only `baseRules`, so root layering blocks for shared/server/games are not applied to web. (6) `games/*/web` files are in the web tsconfig, ESLint is run from `packages/web` so those games' files outside that folder are not yet linted (`eslint .` only covers `packages/web`); proposed follow-up. (7) The e2e folder is `packages/web/e2e/`; the rule glob `e2e/**` in `.claude/rules/testing-web.md` does not match it, propose `packages/web/e2e/**`. (8) `ng new` set up `.prettierrc`, `.vscode` etc. which were not copied.
- Follow-up tickets proposed: lint `games/*/web/**` from the web ESLint config when the first game web ticket lands; update the `e2e/**` rule glob in `.claude/rules/testing-web.md`.
