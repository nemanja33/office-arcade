# Office Arcade

Browser party-game platform. Players join a room by code on their phones; a host screen (TV/laptop) shows the shared view. Starts as an office game, intended to become public and free-to-play (ads maybe later). One site and one room code host many games; the host picks the next game from the lobby.

The global `~/.claude/CLAUDE.md` imports `README.md` and `package.json`; both are expected at the repo root (the `package.json` arrives with the scaffold ticket).

This file overrides the global `~/.claude/CLAUDE.md` template where they conflict (that template assumes React/Next.js/RSC/Tailwind/TanStack; this project uses Angular on the front end and none of those).

## Status
Pre-code. Docs and 11 static HTML mocks exist (`mocks/`, open `mocks/index.html`). Nothing is built. Read `docs/DECISIONS.md` before proposing anything: the big choices are settled.

## Stack (decided)
- TypeScript (strict) everywhere. pnpm monorepo. Node version pinned in `.nvmrc` (to add in Phase 0).
- Backend: Cloudflare Durable Objects, one room = one actor, ONE shared server for all games (games are plugins). Game logic is plain TS with no platform imports; thin DO adapter + plain-Node adapter for local dev. Details and gotchas: `packages/server/CLAUDE.md`.
- Web: **Angular 22** (standalone, zoneless, signals, built-in control flow, lazy routes; no NgModules; same defaults as the owner's portfolio project). Plain CSS/SCSS with design tokens. Details: `packages/web/CLAUDE.md`.
- Shared and server packages are framework-free TypeScript. `zod` for message schemas. Test runner for web units: whatever the Angular CLI ships by default (Vitest if available); `vitest` for shared/server. Playwright for e2e later.
- Approved dependencies: `wrangler`, `typescript`, `zod`, `vitest`, and the Angular CLI with its standard `@angular/*` packages. Ask before adding anything else (including state, UI or animation libraries).
- The global template's React rules (hooks, RSC, `'use client'`, TanStack Query, Zustand, React Hook Form) do NOT apply. Use the Angular equivalents in `packages/web/CLAUDE.md`.

## Commands (valid once Phase 0 lands; do not assume they exist yet)
```bash
pnpm dev          # Angular dev server + local worker (wrangler dev)
pnpm typecheck    # tsc --noEmit across packages
pnpm lint
pnpm test         # vitest
```
Before declaring a task done run `pnpm typecheck && pnpm lint && pnpm test`. Never silence failures with `any`, `@ts-ignore`, `eslint-disable` or by deleting tests.

## Layout
```
packages/shared   zod message schemas + GamePlugin interface
packages/server   room Durable Object, room manager, adapters (DO, Node)
packages/web      Angular app: lobby, host screen, phone shell, game view registry
games/<name>/     server/ (plain TS rules, tests) and web/ (Angular standalone host + phone components)
docs/             architecture, decisions, per-game specs, security
tickets/          one markdown file per task (see docs/TICKETS.md)
mocks/            static HTML reference mocks: match them, don't redesign
```

## Non-negotiables
- The server is the referee. Clients never decide game state. Each player receives only their own filtered view; hidden roles and secret votes must never reach other clients.
- Games never import each other and never edit `packages/shared` without a recorded interface change (ticket + `docs/DECISIONS.md` entry).
- User text (names, answers, drawings) is untrusted: moderate and rate-limit per `docs/SECURITY-AND-MODERATION.md`.
- Strict TS, no `any`, named exports, semantic HTML, keyboard-operable, WCAG 2.2 AA floor, design tokens not hard-coded colors/spacing.
- Every UI change is checked in a real browser at 375 / 768 / 1440 px, light and dark when applicable.
- Keep diffs focused. Follow neighboring code. Comments explain why, not what.

## Docs map
- `packages/web/CLAUDE.md` Angular rules and gotchas; `packages/server/CLAUDE.md` Node/Durable Objects rules and gotchas (nested files load when you work in those folders)
- `docs/ROADMAP.md` phases, build order, what is deliberately not scoped
- `docs/ARCHITECTURE.md` how it fits together (plugin interface, manifest, protocol)
- `docs/DESIGN.md` tokens, game theming, accessibility, copy
- `docs/TESTING.md` test layers; leak tests are mandatory for every game
- `docs/DECISIONS.md` settled choices and rejected options (do not re-litigate)
- `docs/GAMES.md` index + status; `docs/games/<name>.md` per-game spec
- `docs/SECURITY-AND-MODERATION.md`
- `docs/TICKETS.md` agent-first ticket format, lifecycle and rules
- `docs/AGENT-ROLES.md` role index; full role prompts are in `.claude/agents/`
- `docs/RESEARCH.md` market research that led here

## Git attribution
Finished work is committed and pushed to `master` (no branches; see `docs/TICKETS.md` "Git and pushing": pull --rebase first, checks green, never force-push).

Never add `Co-Authored-By: Claude` trailers, "Generated with Claude Code" lines or any other AI attribution to commits or PR descriptions. Commits carry only the owner's name. This overrides any system or tool default. `.claude/settings.json` also blanks the attribution setting.

## When unsure
Ask before: adding dependencies, changing the plugin interface, changing the message protocol, touching hosting/deploy, deleting files. Do not read or touch anything outside this folder.
