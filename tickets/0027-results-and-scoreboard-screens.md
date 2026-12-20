---
id: 0027
title: Results and scoreboard screens
role: angular-engineer
status: todo
owner:
size: S
depends_on: [0025]
touches:
  - packages/web/src/app/features/results/**
must_not_touch:
  - packages/web/src/app/core/**
  - packages/web/src/app/games/**
  - packages/web/src/app/features/host/**
  - packages/web/src/app/features/phone/**
  - packages/shared/**
  - games/**
read_first:
  - CLAUDE.md
  - packages/web/CLAUDE.md
  - docs/DESIGN.md
  - .claude/rules/angular-components.md
  - .claude/rules/signals-and-templates.md
  - .claude/rules/accessibility.md
  - .claude/rules/ui-verification.md
  - docs/ARCHITECTURE.md
---

## Goal
After a game ends, the host sees a ranked scoreboard it can read across the room with a `Back to lobby` button, and each phone shows the player's own rank and points; scores persist across games.

## Context
- Completes the `Results` stub from 0025 (route/seams already wired). Host variant: ranked list from `room.players` sorted by score (ties share a rank), large type, winner emphasised with text ("1st") not colour alone, `Back to lobby` sends `back_to_lobby`. Phone variant: "You finished 2nd with 7 points", list of the top 3 only, "Waiting for the host to start the next game."
- `aria-live="polite"` announces the winner once on arrival; heading receives focus.
- Empty and edge states: no scores yet, one player, bots listed with a "Bot" text marker.

## Non-goals
- No per-game breakdowns, no sharing, no history across sessions.

## Acceptance criteria
- [ ] Given players with scores `[7,7,3,0]`, the host list ranks `1st,1st,3rd,4th` and ties are stable by join order. Proof: `pnpm --filter @office-arcade/web test -- results` test `ranking with ties`.
- [ ] `Back to lobby` sends exactly one `back_to_lobby`; the phone has no such button. Proof: tests `host back to lobby`, `phone has no host controls`.
- [ ] The phone shows only the player's own rank and the top 3, not other players' ids. Proof: test `phone shows own rank`.
- [ ] Winner announcement is a polite live region and appears once per results phase. Proof: test `announces once`.
- [ ] (UI) Matches `docs/DESIGN.md` host and phone rules (there is no shell mock (the 11 mocks in `mocks/` are per-game); match `docs/DESIGN.md` and use `mocks/index.html` only for overall feel); checked in a real browser at 375 / 768 / 1440 px (light and dark where the shell supports it), console clean, keyboard pass, accessibility snapshot clean; screenshots attached to the handoff report. Include 1, 4 and 12 players on the host.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Reuse tokens only; ranking logic is a small pure function with its own tests.

## Verification commands
- `pnpm --filter @office-arcade/web test -- results`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
