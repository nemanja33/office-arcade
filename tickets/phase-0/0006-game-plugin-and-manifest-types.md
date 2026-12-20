---
id: 0006
title: GamePlugin, GameManifest and Ctx types (interface change)
role: platform-engineer
status: review
owner: claude
size: M
depends_on: [0005]
touches:
  - packages/shared/src/plugin/**
  - packages/shared/src/manifests/**
  - packages/shared/src/index.ts
  - docs/DECISIONS.md
  - docs/ARCHITECTURE.md
must_not_touch:
  - packages/server/**
  - packages/web/**
  - games/**
read_first:
  - CLAUDE.md
  - docs/ARCHITECTURE.md
  - docs/GAMES.md
  - docs/games/reply-all.md
  - .claude/rules/games.md
  - .claude/rules/server-typescript.md
  - docs/TESTING.md
  - docs/DECISIONS.md
---

## Goal
`packages/shared` defines the final `GamePlugin`, `GameManifest`, `Viewer`, `Ctx`, effect and bot types, plus the manifest list with the placeholder game's manifest, so game rules are pure, serializable and implementable for Reply All without further interface changes.

## Context
- Interface change: add decision **D14 GamePlugin v1** to `docs/DECISIONS.md` and replace the `GamePlugin (sketch)` heading in `docs/ARCHITECTURE.md` with the final shape (touch only that section and the GameManifest section).
- `docs/ARCHITECTURE.md` sketches `onIntent(...) : State`, while `.claude/rules/server-typescript.md` says side effects are returned as effects. Resolution required by this ticket: every handler returns `Step<State> = { state, effects: Effect[] }`. Effects: `{type:'schedule', timerId, atMs}`, `{type:'cancel', timerId}`, `{type:'end', scores: Record<playerId, number>}` (game over: scores are added to the room's totals and the room moves to `results`). Nothing else in Phase 0.
- Required shape (names may be refined, capabilities may not be dropped): `GamePlugin<S, I, V>` has `manifest`, `intentSchema` (zod, so the room validates before the plugin sees it), `init(ctx: InitCtx): Step<S>`, `onIntent(state, actor, intent, ctx): Step<S>`, `onTimer(state, timerId, ctx): Step<S>`, optional `onTick(state, dtMs, ctx)`, optional `onPlayerStatus(state, playerId, status: 'connected'|'disconnected'|'left', ctx)`, `viewFor(state, viewer): V`, optional `bots: BotPolicy<S, I>` with `decide(state, botId, ctx): I | null`. `Actor = {kind:'host'} | {kind:'player', id}`. `Viewer = {kind:'host'} | {kind:'player', id} | {kind:'audience'}`.
- `Ctx = { now: number; rng: Rng; id(): string; players: readonly {id, name, isBot}[]; moderate(text: string): {ok: true; text: string} | {ok: false} }`; `InitCtx = Ctx & { config?: Record<string, JsonValue> }`. `Rng` interface: `next(): number` in [0,1), `int(maxExclusive)`, `pick(array)`, `shuffle(array)` returning a new array, `state(): number` (so the room can persist and restore it across hibernation; implementation is ticket 0007).
- `JsonValue` type and `assertJsonRoundTrip(value)` runtime helper: throws on `undefined` object values, `NaN`/`Infinity`, `Map`, `Set`, `Date`, class instances, functions and cycles; passes when `JSON.parse(JSON.stringify(v))` deep-equals `v`.
- `GameManifest = { id, title, blurb, players: {min, max}, tick, needsText, theme: GameTheme }`, `GameTheme = { bg, surface, ink, accent, accent2, fontDisplay }` (CSS values as strings; the web maps them to `--game-*`). Export `GAME_MANIFESTS` (readonly array), `GameId` (union derived from it), `getManifest(id)`. Only manifest in Phase 0: `placeholder` (title `Placeholder game`, players 2-8, `tick: false`, `needsText: true`, neutral theme taken from `docs/DESIGN.md` shell values). Adding any later game's manifest is a one-line addition in `packages/shared/src/manifests/` (its own ticket).

## Non-goals
- No server or web implementation, no registry (0012), no tick loop design beyond the optional `onTick` signature.

## Acceptance criteria
- [ ] `pnpm --filter @office-arcade/shared typecheck` passes with all types exported from `@office-arcade/shared`; `any` appears nowhere. Proof: command output and `grep -rn ': any\|as any' packages/shared/src` empty.
- [ ] Reply All fit test: a file `packages/shared/src/plugin/reply-all-fit.test.ts` declares (types and a minimal stub only, no real rules) a plugin matching `docs/games/reply-all.md` that compiles against `GamePlugin`: per-player private prompts in `viewFor`, host-only intent that hides an answer, audience viewer, write/duel timers via `schedule`, auto-submit on `onPlayerStatus('disconnected')`, `ctx.moderate` on answers, `end` effect with scores. Proof: `pnpm --filter @office-arcade/shared test -- reply-all-fit` passes and `typecheck` covers it.
- [ ] `assertJsonRoundTrip` accepts plain objects/arrays/primitives/null and throws for each of: `Map`, `Set`, `Date`, class instance, function, `undefined` property, `NaN`, cycle. Proof: test `assertJsonRoundTrip` (one case per item).
- [ ] `GAME_MANIFESTS` contains exactly the placeholder manifest, ids are unique, `getManifest('nope')` returns `undefined`, and `GameId` is `'placeholder'`. Proof: test `manifests`.
- [ ] `docs/DECISIONS.md` has D14 and `docs/ARCHITECTURE.md` shows the final interface. Proof: `grep -n 'D14' docs/DECISIONS.md`.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Keep generics usable: the registry (0012) must be able to hold plugins of different `S/I/V` without `any` (provide an erased `AnyGamePlugin` type or a `defineGamePlugin` helper). Rationale to put in D14: games stay pure and testable, effects keep alarms out of game code, and `Ctx` gives determinism.

## Verification commands
- `pnpm --filter @office-arcade/shared test`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed: `packages/shared/src/plugin/` (`types.ts`: `Rng`, `Actor`, `Viewer`, `PlayerStatus`, `Ctx`, `InitCtx`, `Effect`, `Step`, `BotPolicy`, `GameTheme`, `GameManifest`, `GamePlugin`, `AnyGamePlugin`, `defineGamePlugin`, `eraseGamePlugin`; `json.ts`: `JsonValue`, `assertJsonRoundTrip`), `packages/shared/src/manifests/` (`placeholder.ts`, `index.ts` with `GAME_MANIFESTS`, `GameId`, `getManifest`), tests `json.test.ts`, `manifests.test.ts`, `reply-all-fit.test.ts`; `src/index.ts` exports them. `docs/DECISIONS.md` D14; `docs/ARCHITECTURE.md` GamePlugin section replaced with the final shape and the GameManifest section extended.
- Commands run and results: root `pnpm typecheck`, `lint`, `test` green (shared: 89 tests). `grep -rn ': any\|as any' packages/shared/src` is empty. Tests named `reply-all fit`, `assertJsonRoundTrip` (13 cases plus path report), `manifests`.
- Decisions and deviations: `GamePlugin` handlers are method signatures (bivariant) so any plugin fits `AnyGamePlugin`; `eraseGamePlugin` is a single cast, the only one, justified in its comment. `end` scores are `Readonly<Record<string, number>>`. `config` on `InitCtx` is `Readonly<Record<string, JsonValue>>`. The placeholder theme uses neutral dark hex values chosen here because `docs/DESIGN.md` gives no concrete shell values; 0019 may align them. The ticket's `Rng` is a type only; implementation is 0007.
- Follow-up tickets proposed: none.
