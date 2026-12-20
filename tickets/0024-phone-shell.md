---
id: 0024
title: Phone shell: name entry, waiting, reconnecting
role: angular-engineer
status: todo
owner:
size: M
depends_on: [0019, 0020]
touches:
  - packages/web/src/app/features/phone/**
must_not_touch:
  - packages/web/src/app/core/**
  - packages/web/src/app/shared/**
  - packages/web/src/app/app.routes.ts
  - packages/web/src/styles/**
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
---

## Goal
A player on a phone opens `/play/<CODE>`, enters a name once, sees clear waiting and reconnecting states, and gets back into the same seat after the screen locks or the connection drops.

## Context
- Replaces the stub `features/phone/pages/phone-page.ts` from 0003. A stored player token means rejoin without asking for a name; otherwise show name entry (label "Your name", max `NAME_MAX_LENGTH`, button "Join game"), then `connect({code, role:'player', name})`.
- Screens/states as separate components: name entry (inline error mapped from codes: `INVALID` -> "That name isn't available. Try another.", `FULL` -> "This room is full.", `FORBIDDEN` -> "The host has locked this room.", `PHASE` -> "This game has already started. Ask the host to start a new round.", `NOT_FOUND` -> "We can't find that room. Check the code."), lobby waiting ("You're in. Waiting for the host to start."), reconnecting (banner with `aria-live`, keeps last content), kicked ("The host removed you from this room." + link to `/`).
- A marked `@switch (room().phase)` seam leaves `playing` and `results` to 0025 and 0027.
- Phone rules (`docs/DESIGN.md`): one-thumb reach, controls at least 48 px, no hover dependence, portrait and landscape, never scrolls in lobby/waiting; respects `viewport-fit` safe areas.
- Design reference: there is no shell mock (the 11 mocks in `mocks/` are per-game); match `docs/DESIGN.md` and use `mocks/index.html` only for overall feel.

## Non-goals
- No game UI or results (0025, 0027), no settings, no player-list view beyond a count.

## Acceptance criteria
- [ ] Name entry validates length client-side (shared schema) and shows the server's rejection messages above for each code. Proof: `pnpm --filter @office-arcade/web test -- phone-page` test `rejection messages`.
- [ ] With a stored token the page connects immediately without showing name entry; without one it shows name entry and connects on submit. Proof: tests `rejoin without name`, `first join`.
- [ ] When `status` is `reconnecting` a banner shows and content stays; when it becomes `open` the banner disappears; `kicked` shows the kicked screen and clears the stored token. Proof: tests `reconnecting state`, `kicked state`.
- [ ] Interactive targets are at least 48 px tall (computed style check in a browser, noted in the handoff) and the lobby/waiting screens do not scroll at 375x667 and 667x375. Proof: screenshots in both orientations.
- [ ] No other player's data is rendered (only count). Proof: test `phone shows only own seat`.
- [ ] (UI) Matches `docs/DESIGN.md` phone rules (there is no shell mock (the 11 mocks in `mocks/` are per-game); match `docs/DESIGN.md` and use `mocks/index.html` only for overall feel); checked in a real browser at 375 / 768 / 1440 px (light and dark where the shell supports it), console clean, keyboard pass, accessibility snapshot clean; screenshots attached to the handoff report.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` green from the repo root (paste the tail of each in the handoff).

## Implementation notes (optional)
Use `inert`/focus management when switching screens; move focus to the new screen heading (`.claude/rules/accessibility.md`).

## Verification commands
- `pnpm --filter @office-arcade/web test -- phone`
- `pnpm typecheck && pnpm lint && pnpm test`

## Handoff report
- What changed:
- Commands run and results:
- Decisions and deviations:
- Follow-up tickets proposed:
