# CLAUDE.md — Angular front end (packages/web and games/*/web)

> Loads when you work under `packages/web/` or a game's `web/` folder. The repo root `CLAUDE.md` still applies; this file adds the Angular specifics. Detailed rules live in `.claude/rules/` and load only when you touch matching files.
> Anything ESLint, Prettier or `tsc` already enforces is NOT repeated here.
> Adapted from the owner's `portfolio` Angular setup (Angular 22 defaults). Re-check version-specific rules after any Angular upgrade.

You are an expert in TypeScript, Angular, and scalable web application development. You write functional, maintainable, performant, and accessible code following Angular and TypeScript best practices.

## Project

The player-facing app for Office Arcade: join/create page, lobby, **host screen** (shared TV/laptop view, read from across a room) and **phone controller** (primary UI, one thumb), plus each game's host and phone views. The server is the referee; this app renders the view it is sent and emits intents.

**Angular version: 22** (check `package.json`). **Stack:** Angular 22, TypeScript strict, zoneless, standalone components, signals, plain CSS/SCSS with tokens (`docs/DESIGN.md`), `zod` shared message schemas, Vitest, Playwright + axe. No Tailwind, no NgRx, no UI kit unless decided (ask).
**Package manager:** pnpm (repo-wide). **Node:** pinned in `.nvmrc`; run `nvm use` first.

## Commands (valid once the scaffold ticket lands)

```bash
pnpm --filter web start        # ng serve (dev server) — or `pnpm dev` from the root for web + worker
pnpm --filter web build        # production build
pnpm --filter web test         # unit tests (Vitest)
pnpm --filter web lint         # ESLint (angular-eslint, incl. template a11y rules)
pnpm --filter web test:e2e     # Playwright (+ axe) against the build
pnpm --filter web exec ng generate component <path/name>   # scaffold with the CLI
```

Before declaring a task done run `pnpm typecheck && pnpm lint && pnpm test` from the root. Fix failures; never silence them with `any`, `@ts-ignore`, `eslint-disable`, or by deleting tests.

## Layout and where new code goes

```
packages/web/src/app/
  core/               # singletons: RoomConnection, config, layout shell, error handling
  shared/             # reusable dumb UI (components/directives/pipes), no feature knowledge
  features/<name>/    # join/, lobby/, host/, phone/, results/ — pages/, components/, data/, models/, <name>.routes.ts
  games/registry.ts   # gameId -> lazy loadComponent for each game's host and phone view
packages/web/src/styles/   # global styles, design tokens (docs/DESIGN.md)
games/<game>/web/     # that game's Angular host + phone components (compiled by this workspace)
```

- Organize by feature, not by type. Promote to `shared/` only when a second feature needs it.
- Features and games lazy-load via `loadChildren`/`loadComponent`. They never import each other's internals; a game never imports the shell's features.
- File names are lowercase-hyphenated and match the class: `ReplyAllHost` lives in `host.ts` (+ `.html`, `.css`, `.spec.ts`). Avoid `helpers.ts`, `utils.ts`, `common.ts`.

## Core rules (universal)

- Standalone components only; signals for state; native control flow (`@if`/`@for`/`@switch`); `inject()` for DI.
- Don't set `standalone: true` (default). Don't set `changeDetection: OnPush` on v22+ (default); on older versions you must.
- `input()` / `output()` / `model()` functions, never the decorators. Host bindings in the `host` object, never `@HostBinding`/`@HostListener`.
- TypeScript strict; no `any` (use `unknown`); prefer inference when obvious.
- **Components render, they do not decide.** No game rules in components. Read the viewer's filtered view from `RoomConnection` and call `send(intent)`. Never open a WebSocket outside `RoomConnection`.
- Must pass axe and WCAG 2.2 AA (focus management, contrast, ARIA). No icon-only controls: every button shows words saying what it does.
- Don't add a dependency without asking; prefer Angular/CDK/native APIs. Keep diffs focused; follow neighbouring code over inventing patterns.

## UI work: load the design skill and verify visually

- Before writing UI code, load the `frontend-design` skill.
- Match the game's mock in `mocks/`; don't "improve" it. Ask if ambiguous.
- **Every UI change is verified in a real browser** (Playwright MCP): run the dev server, screenshot, compare to the mock, fix, repeat. Check 375 / 768 / 1440 px (phone first), light and dark where the shell supports it, review console errors (including Angular runtime errors such as `NG0100`), run an a11y snapshot. Passing unit tests alone never means UI work is done.
- Full procedure: `.claude/rules/ui-verification.md`. Tokens and theming: `docs/DESIGN.md`.

## Rule files (path-scoped, auto-loaded)

| File | Loads when touching | Covers |
|---|---|---|
| `angular-components.md` | `packages/web/**/*.ts`, `games/*/web/**/*.ts`, `*.html` | standalone, inputs/outputs, host, DI, naming |
| `signals-and-templates.md` | same | signals, computed, linkedSignal, control flow, `@defer`, bindings |
| `realtime-and-services.md` | `core/**`, `games/*/web/**` | `RoomConnection`, reconnect, interpolation, canvas, rAF |
| `routing.md` | `*.routes.ts`, `app.config.ts`, `games/registry.ts` | lazy routes, guards, params, game registry |
| `accessibility.md` | `*.html`, `*.ts`, styles | WCAG 2.2 AA, focus, keyboard, reduced motion |
| `testing-web.md` | `*.spec.ts`, `e2e/**` | Vitest, TestBed zoneless, Playwright + axe |
| `ui-verification.md` | `*.html`, styles | screenshot loop, viewports, mock comparison |

## Git and workflow

- Work and push to `master` as in `docs/TICKETS.md` (pull --rebase first, checks green, never force-push). Conventional Commits referencing the ticket id; no AI attribution lines.
- Upgrades: use `ng update` and read its migration output; don't hand-edit Angular versions in `package.json`.
- Non-trivial work: plan first (affected files and approach), then implement in small steps, running build/lint/test between steps.

## Angular tooling for the agent

- Prefer `ng generate` over hand-writing boilerplate so files follow current schematics.
- The Angular CLI ships an MCP server (best practices, doc search); not set up here yet. Official LLM instructions: https://angular.dev/ai/develop-with-ai (this setup extends them).

## Repo gotchas

- The phone must never scroll during play and must survive the screen locking: on reconnect, `RoomConnection` re-sends the private token and the server replays the latest view. Never assume the first `state` message is the only one.
- Host and phone are different routes with different layouts. Do not build one responsive view for both.
- Hidden information is never in the client's other-player data because the server never sends it. Do not "hide" things with CSS or `@if`; if it is in the payload, it leaked.
- Realtime canvas views must stop drawing when nothing moves and clean up on destroy (no orphaned `requestAnimationFrame`).
- Each game's theme is set through `--game-*` variables on its root element; never hard-code colours in TypeScript.

## When unsure

Ask before: adding dependencies, changing the design system or global styles, altering routing or the `RoomConnection` contract, upgrading Angular major versions, or deleting files.

## Maintaining this setup

- Update these files in the same change that alters what they describe; add a rule when Claude makes a repeatable mistake.
- Prune every ~6 months; keep rule-file globs tight (never `**/*`); never put secrets in these files.
- Personal preferences go in `CLAUDE.local.md` (gitignored) or `~/.claude/CLAUDE.md`.
