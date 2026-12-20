---
id: 0026
title: Placeholder game host and phone views
role: angular-engineer
status: todo
owner:
size: M
depends_on: [0013, 0025]
touches:
  - games/placeholder/web/**
  - packages/web/src/app/games/registry.ts
must_not_touch:
  - games/placeholder/server/**
  - packages/web/src/app/core/**
  - packages/web/src/app/features/**
  - packages/shared/**
  - docs/**
read_first:
  - CLAUDE.md
  - packages/web/CLAUDE.md
  - docs/GAMES.md
  - docs/DESIGN.md
  - .claude/rules/games.md
  - .claude/rules/angular-components.md
  - .claude/rules/accessibility.md
  - .claude/rules/ui-verification.md
  - docs/DECISIONS.md
  - docs/games/reply-all.md
  - mocks/1-reply-all.html
---

## Goal
The placeholder game is playable in the browser: a host view and a phone view for write, vote and results, following the game view contract, so the whole platform can be exercised end to end.

## Context
- Components `host.ts` and `phone.ts` (+ `.html`, `.css`, `.spec.ts`) in `games/placeholder/web/`, standalone, following D15: `view = input.required<PlaceholderView>()`, `intent = output<PlaceholderIntent>()`. Import view and intent types with `import type` from `games/placeholder/server` (same game only); no rules in components.
- Host: shows phase, the prompt big, how many have answered/voted, during vote the anonymous answers with their order, at results answers with authors and vote counts. Phone: write phase has a textarea with a visible character counter (limit from the view) and `Send answer` button; after sending shows "Answer sent. Waiting for others."; vote phase shows each answer as a large labelled button (own answer absent, as the server already omits it); results shows your points. A countdown from `endsAt` in the view (display-only, no game logic; the server decides when phases end) as visible text, not colour alone.
- Theme comes from the outlet; use only `--game-*` and shell tokens. The mock reference is only for tone: `mocks/1-reply-all.html` (the placeholder is not a mock-driven game; do not copy its palette).
- Replace the registry's placeholder entry with lazy imports of these components (edit only that entry).

## Non-goals
- No new shared types, no server edits, no canvas, no sounds, no animation beyond a short `prefers-reduced-motion`-safe reveal.

## Acceptance criteria
- [ ] Given a write-phase view, the phone shows the prompt, textarea and counter, `Send answer` emits `{type:'submit', text}` (the placeholder's intent shape) once and disables afterwards; over-limit text is blocked client-side with an inline message. Proof: `pnpm --filter @office-arcade/web test -- placeholder` tests `write phone`, `answer limit`.
- [ ] Given a vote-phase view, each answer is a button with its text; clicking emits the vote intent for that answer id; the host shows the count of votes cast but no authors. Proof: tests `vote phone`, `host hides authors`.
- [ ] Given a results view the host shows authors and vote counts, and the phone shows own points. Proof: test `results views`.
- [ ] Components contain no rules (no scoring, no validation beyond display limits) and never import `RoomConnection`. Proof: `grep -rn 'RoomConnection' games/placeholder/web` empty; lint passes.
- [ ] The registry entry is lazy: building the app shows the placeholder views in a separate chunk. Proof: `pnpm --filter @office-arcade/web build` output lists the chunk.
- [ ] (UI) Matches `docs/DESIGN.md` phone and host rules and the game view contract D15; checked in a real browser at 375 / 768 / 1440 px (light and dark where the shell supports it), console clean, keyboard pass, accessibility snapshot clean; screenshots attached to the handoff report. Drive the views with fixture views (temporary route or Playwright fixture, reverted) for write, vote, results on host and phone; keyboard-complete a vote on the phone view.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Fixtures for each phase belong in the spec files, not the app. The full flow against a live server is covered by 0029.

## Verification commands
- `pnpm --filter @office-arcade/web test -- placeholder`
- `pnpm --filter @office-arcade/web build`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
