---
id: 0025
title: Game view registry and outlet
role: angular-engineer
status: todo
owner:
size: M
depends_on: [0006, 0021, 0023, 0024]
touches:
  - packages/web/src/app/games/registry.ts
  - packages/web/src/app/games/registry.spec.ts
  - packages/web/src/app/core/game-outlet/**
  - packages/web/src/app/features/host/pages/**
  - packages/web/src/app/features/phone/pages/**
  - packages/web/src/app/features/results/**
  - docs/DECISIONS.md
must_not_touch:
  - packages/shared/**
  - packages/server/**
  - packages/web/src/styles/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/web/CLAUDE.md
  - docs/ARCHITECTURE.md
  - .claude/rules/routing.md
  - .claude/rules/realtime-and-services.md
  - .claude/rules/angular-components.md
  - docs/DESIGN.md
  - docs/DECISIONS.md
---

## Goal
When the room phase is `playing`, the host and phone pages lazily load the selected game's view component by `gameId`, feed it the viewer's filtered view, forward its intents, and apply the game's theme, with recoverable errors instead of blank screens.

## Context
- Interface decision (web side, record as **D15 Game view component contract** in `docs/DECISIONS.md`): a game view component is standalone with `view = input.required<V>()` and `intent = output<I>()` (the outlet applies the theme, so there is no theme input); the outlet wires `intent` to `RoomConnection.send({v:1, t:'game', intent})`. Components never inject `RoomConnection` (keeps them testable and prevents sockets in games). Realtime/canvas games later may be granted extra inputs by a new decision.
- `games/registry.ts`: `GAME_VIEWS satisfies Record<GameId, {host: () => Promise<Type<unknown>>, phone: () => Promise<Type<unknown>>}>`, so adding a manifest without views fails typecheck, and there is no second hand-written id list. Initially it needs an entry for `placeholder`; 0026 supplies the real components. This ticket registers a tiny built-in fallback component pair for `placeholder` inside `core/game-outlet/` clearly named `PlaceholderFallback`, which 0026 replaces by editing the registry entry.
- `GameOutlet` component (`core/game-outlet/`): inputs `role: 'host'|'phone'`; reads `RoomConnection.game()` and `.room()`, resolves the loader, renders with `NgComponentOutlet` (or `@defer` with dynamic import; choose and justify), sets `--game-*` custom properties on the `.game-root` wrapper from `getManifest(id).theme` (no hard-coded colors in TS: map manifest strings to custom properties only), shows a loading state, and on unknown id or chunk-load failure shows "This game didn't load." with a `Try again` button and the host chrome still offers `End game`.
- Edits the host and phone pages to render the outlet for phase `playing` and the results components for `results`; creates `features/results/` with a minimal `Results` stub (`app-results`, role input, renders the scores list as plain text) that 0027 completes.
- Host chrome while playing: a visible `End game` button (sends `end_game`) and the game title.

## Non-goals
- No real game views (0026), no results design (0027), no tick/canvas support.

## Acceptance criteria
- [ ] `GAME_VIEWS` covers every `GameId`; removing an entry or adding a manifest without views fails `pnpm typecheck`. Proof: a type-level test file `registry.spec.ts` plus a deliberate-failure demonstration pasted in the handoff.
- [ ] When `game = {id:'placeholder', view}` and phase `playing`, the outlet loads the fallback view lazily, passes `view`, and an emitted intent calls `send` with a `game` message; the game chunk is not requested before the phase is `playing`. Proof: `pnpm --filter @office-arcade/web test -- game-outlet` tests `renders and forwards`, `loads lazily`.
- [ ] Unknown id or a rejecting loader shows the recoverable error with `Try again`, and retry re-attempts the load. Proof: tests `unknown game`, `chunk failure retry`.
- [ ] Theme: the wrapper has `--game-*` values from the manifest theme, none hard-coded in the component. Proof: test `theme vars from manifest`; `grep` for hex colors in `core/game-outlet` empty.
- [ ] Host pages show `End game` during play; results phase renders the results component on host and phone. Proof: tests `host chrome`, `phase switch`.
- [ ] `docs/DECISIONS.md` has D15 describing the view contract. Proof: `grep -n 'D15' docs/DECISIONS.md`.
- [ ] (UI) Matches `docs/DESIGN.md` (there is no shell mock (the 11 mocks in `mocks/` are per-game); match `docs/DESIGN.md` and use `mocks/index.html` only for overall feel); checked in a real browser at 375 / 768 / 1440 px (light and dark where the shell supports it), console clean, keyboard pass, accessibility snapshot clean; screenshots attached to the handoff report. Check host and phone with the fallback view.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
This is the only ticket (besides 0026 for its own entry) that edits `games/registry.ts`. Edits to `host-page` and `phone-page` are small: replace the marked seams only.

## Verification commands
- `pnpm --filter @office-arcade/web test -- game`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
